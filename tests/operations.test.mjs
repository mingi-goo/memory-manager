import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, defaultDecision } from '../src/engine/index.ts'
import { openOps, runOps, sellGoods } from '../src/engine/operations.ts'
import { pricePressure } from '../src/engine/marketRules.ts'
import { DIES_PER_STACK } from '../src/engine/ops-config.ts'
import { near, PRODUCTS } from './checks.mjs'

const noGoods = () => Object.fromEntries(PRODUCTS.map(p => [p, 0]))

// A clean opening separates new lots from the prior CEO's actual starting WIP.
function fixture() {
  const s = createGame(31)
  const c = structuredClone(s.companies.find(c => c.id === 'sasung'))
  const d = defaultDecision(s)
  c.cash = 1_000_000
  c.ops.wip = []
  c.ops.projects = []
  c.ops.inventory = noGoods()
  c.ops.inventoryValue = noGoods()
  c.ops.dieBank = 0
  c.ops.dieValue = 0
  c.ops.dieSources = []
  d.investment = null
  d.research = null
  d.policy.hbmMix = 50
  d.policy.dramUtil = 90
  d.policy.nandUtil = 85
  return { c, d }
}
function run(c, q, d, cashAvailable = c.cash) {
  return runOps(c, q, d, { seed: 31, cashAvailable, capacityFactor: 1, researchFactor: 1 })
}

test('투입 로트는 연구 변경·후속 감산과 독립적으로 t+2 또는 HBM t+3 이후 완성된다', () => {
  const { c, d } = fixture()
  openOps(c, 12)
  run(c, 12, d)
  const frozen = structuredClone(c.ops.wip)
  assert.ok(frozen.some(lot => lot.product === 'HBM' && lot.due === 14))
  c.ops.tech.yield += 1
  d.policy.dramUtil = 0
  d.policy.nandUtil = 0
  const q13 = openOps(c, 13)
  assert.deepEqual(q13.completed, noGoods())
  run(c, 13, d)
  assert.deepEqual(c.ops.wip, frozen)
  const q14 = openOps(c, 14)
  assert.ok(q14.completed.DRAM > 0 && q14.completed.NAND > 0)
  near(q14.completed.HBM, 0)
  assert.ok(q14.receivedDies > 0 && q14.usedDies > 0)
  near(q14.dieBefore + q14.receivedDies, q14.usedDies + q14.dieAfter)
  near(q14.usedDies, DIES_PER_STACK * (q14.packagedGood + q14.packageScrap))
  run(c, 14, d)
  const q15 = openOps(c, 15)
  near(q15.completed.HBM, q14.packagedGood)
  near(q15.completed.DRAM + q15.completed.NAND, 0)
  const before = structuredClone(c.ops.inventory)
  const beforeCost = structuredClone(c.ops.inventoryValue)
  const half = Object.fromEntries(PRODUCTS.map(p => [p, before[p] / 2]))
  const cogs = sellGoods(c, half)
  near(cogs, Object.values(beforeCost).reduce((n, x) => n + x, 0) / 2)
  for (const p of PRODUCTS) {
    near(before[p], half[p] + c.ops.inventory[p])
    near(beforeCost[p] / 2, c.ops.inventoryValue[p])
  }
})

test('감산하면 변동비가 감소하고 단위 고정비가 상승하며 영투입에도 고정비가 남는다', () => {
  const operate = util => {
    const { c, d } = fixture()
    d.policy.dramUtil = d.policy.nandUtil = util
    openOps(c, 12)
    return run(c, 12, d)
  }
  const [full, reduced, idle] = [90, 55, 0].map(operate)
  assert.ok(full.variableCash > reduced.variableCash && reduced.variableCash > idle.variableCash)
  near(full.fixedCash, reduced.fixedCash)
  near(full.fixedCash, idle.fixedCash)
  assert.ok(full.fixedCash > 0 && reduced.unitFixed > full.unitFixed)
  near(idle.starts.DRAM + idle.starts.NAND + idle.starts.HBM, 0)
  assert.ok(idle.periodExpense > 0)
})

test('신규 팹의 첫 추가 투입은 t+8, 추가 DRAM은 t+10, 추가 HBM은 t+11에 도착한다', () => {
  const trajectories = [false, true].map(build => {
    const { c, d } = fixture()
    c.ops.baseCapacity.packaging = 500
    return Array.from({ length: 12 }, (_, q) => {
      const o = openOps(c, q + 12)
      d.investment = build && q === 0 ? 'fab' : null
      const r = run(c, q + 12, d)
      return { o, r }
    })
  })
  const [base, fab] = trajectories
  for (let q = 0; q < 8; q++) {
    near(fab[q].r.starts.DRAM, base[q].r.starts.DRAM, 'pre-commission DRAM')
    assert.ok(fab[q].r.capex > 0)
  }
  assert.ok(fab[8].r.starts.DRAM > base[8].r.starts.DRAM)
  for (let q = 0; q < 10; q++) near(fab[q].o.completed.DRAM, base[q].o.completed.DRAM)
  assert.ok(fab[10].o.completed.DRAM > base[10].o.completed.DRAM)
  for (let q = 0; q < 11; q++) near(fab[q].o.completed.HBM, base[q].o.completed.HBM)
  assert.ok(fab[11].o.completed.HBM > base[11].o.completed.HBM)
})

test('착공한 팹은 현금이 없어 분할지급을 건너뛰면 가동과 출하가 지연된다', () => {
  const { c, d } = fixture()
  const base = c.ops.capacity.dram
  for (let q = 0; q < 9; q++) {
    openOps(c, q + 12)
    d.investment = q === 0 ? 'fab' : null
    const r = run(c, q + 12, d, q >= 2 ? 0 : c.cash)
    if (q >= 2) near(r.capex, 0)
  }
  near(c.ops.capacity.dram, base)
  const p = c.ops.projects.find(x => x.kind === 'fab')
  assert.ok(p && p.paid < p.total && p.paidStages < 8)
})

test('일회성 수요 상승 때 선택한 신규 투입은 t+2부터 공급을 바꾸고, 남은 재고는 가격을 낮춘다', () => {
  // Apply the same reactive policy to two paths. Only path 1 receives a demand
  // pulse in t; demand is identical afterwards and no path learns future demand.
  const results = [false, true].map(pulse => {
    const { c, d } = fixture()
    const rows = []
    for (let k = 0; k < 4; k++) {
      const demand = pulse && !k ? 120 : 100
      d.policy.nandUtil = demand > 100 ? 100 : 60
      const o = openOps(c, k + 12)
      run(c, k + 12, d)
      rows.push(o.completed.NAND)
    }
    return rows
  })
  const [baseline, pulse] = results
  near(baseline[0], pulse[0])
  near(baseline[1], pulse[1])
  assert.ok(pulse[2] > baseline[2])
  const demand = baseline[2]
  const before = pricePressure(100, 100, demand, baseline[2], .32 * demand)
  const after = pricePressure(100, 100, demand, pulse[2], .32 * demand + pulse[2] - baseline[2])
  assert.ok(after.price < before.price)
})

test('기존 공사 납부 뒤 첫 납부액이 부족한 신규 투자는 미래 착공 목록에 남지 않는다', () => {
  const { c, d } = fixture()
  d.policy.dramUtil = d.policy.nandUtil = 0
  openOps(c, 12)
  d.investment = 'fab'
  const first = run(c, 12, d)
  assert.ok(first.capex > 0)
  openOps(c, 13)
  const cashForOneInstallment = first.fixedCash + first.capex + 1
  const next = run(c, 13, d, cashForOneInstallment)
  assert.equal(c.ops.projects.length, 1)
  assert.equal(c.ops.projects[0].paidStages, 2)
  near(next.capex, first.capex)
})
