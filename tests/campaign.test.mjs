import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, createGame, defaultDecision, preview, quarterLabel, restore, serialize } from '../src/engine/index.ts'
import { forecastMarket } from '../src/engine/market.ts'
import { projection } from '../src/engine/operations.ts'
import { choose, referenceSeed } from './policies.mjs'
import { near } from './checks.mjs'

const player = s => s.companies.find(c => c.id === 'sasung')

test('첫 분기에 판매할 완제품·WIP가 있고 분기 표기는 +0년 1분기에서 +14년 4분기까지 이어진다', () => {
  const s = createGame(31)
  assert.equal(quarterLabel(s.quarterIndex), '+0년 1분기')
  assert.equal(quarterLabel(59), '+14년 4분기')
  const c = player(s)
  assert.ok(c.ops.inventory.NAND > 0 && c.ops.wip.length > 0)
  const n = advance(s, defaultDecision(s), 0)
  assert.ok(n.history[0].accounts.sasung.revenue > 0)
  assert.throws(() => advance(n, defaultDecision(n), 0))
})

test('미리보기·시장 전망·생산 전망 조회와 JSON 저장 복원이 반복 실행/다음 분기 결과를 바꾸지 않는다', () => {
  let direct = createGame(37)
  let twin = createGame(37)
  for (let q = 0; q < 14; q++) {
    const d = choose(direct, 'expand')
    const prevSnapshot = JSON.stringify(twin)
    for (let i = 0; i < 3; i++) {
      preview(twin, d)
      forecastMarket(twin.world, twin.companies, q)
      projection(player(twin), q, d.policy)
    }
    assert.equal(JSON.stringify(twin), prevSnapshot)
    if ([2, 3, 4, 7, 12].includes(q)) {
      const actual = restore(serialize(twin))
      assert.deepEqual(actual, twin)
      twin = actual
    }
    direct = advance(direct, d, q)
    twin = advance(twin, structuredClone(d), q)
    assert.deepEqual(twin, direct)
  }
  assert.throws(() => restore('{'))
  const damaged = JSON.parse(serialize(twin))
  damaged.schemaVersion = 90001
  assert.throws(() => restore(JSON.stringify(damaged)))
})

test('기준 시드에서 전체 60분기의 연간 보상과 종료 후 이중 결산을 검증한다', () => {
  let s = createGame(referenceSeed, 60)
  for (let q = 0; q < 60; q++) {
    s = advance(s, choose(s, 'balanced'), q)
    assert.equal(player(s).org.awards.length, Math.floor((q + 1) / 4))
    if (q % 4 === 3) {
      const award = player(s).org.awards.at(-1)
      const sum = s.history.slice(-4).reduce((n, r) => n + r.accounts.sasung.preBonusProfit, 0)
      near(award.profitBeforeBonus, sum)
      near(award.awarded, s.history.at(-1).accounts.sasung.bonusExpense)
    }
  }
  assert.equal(s.status, 'complete')
  assert.equal(s.history.length, 60)
  assert.equal(s.decisions.length, 60)
  assert.equal(s.quarterIndex, 59)
  const award = player(s).org.awards[14]
  assert.equal(award.applied, false)
  assert.throws(() => advance(s, defaultDecision(s), 59))
  assert.deepEqual(restore(serialize(s)), s)
})

test('같은 시드의 동일 분기 변경은 경쟁사의 동시 결정이나 기존 로트의 이번 입고를 바꾸지 않는다', () => {
  const s = createGame(41)
  const a = defaultDecision(s), b = defaultDecision(s)
  a.policy.nandUtil = 0
  b.policy.nandUtil = 100
  a.policy.sales.NAND = 10
  b.policy.sales.NAND = -10
  const cuts = advance(s, a, 0), growth = advance(s, b, 0)
  assert.deepEqual(cuts.history[0].accounts.sasung.ops.completed, growth.history[0].accounts.sasung.ops.completed)
  for (const c of cuts.companies.filter(c => c.id !== 'sasung')) {
    assert.deepEqual(c.policy, growth.companies.find(peer => peer.id === c.id).policy)
  }
  assert.notDeepEqual(cuts.history[0].market.sales.sasung, growth.history[0].market.sales.sasung)
})

test('필수 지급액이 현금과 신용한도를 모두 넘으면 지급불능 사유를 남기고 추가 진행을 차단한다', () => {
  const s = createGame(31)
  const c = player(s)
  c.cash = -10_000
  c.debt = c.org.creditLimit
  const closed = advance(s, defaultDecision(s), 0)
  assert.equal(closed.status, 'insolvent')
  assert.ok(closed.reason.length > 0)
  assert.equal(closed.history.length, 1)
  assert.equal(closed.quarterIndex, 0)
  assert.throws(() => advance(closed, defaultDecision(closed), 0))
})

test('저장 키 순서와 미세한 소수점 차이는 복원하고 재생 순서·원장 금액·필드 변경은 거부한다', () => {
  const start = createGame(53)
  const next = advance(start, defaultDecision(start), 0)
  const saved = JSON.parse(serialize(next))
  const cash = saved.history[0].accounts.sasung.cash
  const account = saved.history[0].accounts.sasung
  const closeEnoughCash = cash + 1e-9
  account.cash = closeEnoughCash
  assert.notEqual(cash, closeEnoughCash)
  saved.history[0].accounts.sasung = Object.fromEntries(Object.entries(account).reverse())
  const reordered = Object.fromEntries(Object.entries(saved).reverse())
  const restored = restore(JSON.stringify(reordered))
  assert.deepEqual(restored, next)
  assert.equal(restored.history[0].accounts.sasung.cash, cash)

  for (const alter of [
    s => { s.history[0].accounts.sasung.cash += 1 },
    s => { s.companies.reverse() },
    s => { delete s.companies[0].org.trust },
    s => { s.companies[0].ops.extraStock = 200 },
  ]) {
    const altered = structuredClone(reordered)
    alter(altered)
    assert.throws(() => restore(JSON.stringify(altered)))
  }
  const nonfinite = JSON.stringify(reordered).replace('"cash":' + closeEnoughCash, '"cash":1e309')
  assert.notEqual(nonfinite, JSON.stringify(reordered))
  assert.throws(() => restore(nonfinite))
})
