import test from 'node:test'
import assert from 'node:assert/strict'
import { advance, createGame, defaultDecision, restore, serialize } from '../src/engine/index.ts'
import { FAB_INSTALLMENTS, PACKAGE_COST, PACKAGE_INSTALLMENTS, RESEARCH_SPECS } from '../src/engine/ops-config.ts'
import { openOrg, initOrg } from '../src/engine/organization.ts'
import { near, PRODUCTS } from './checks.mjs'

const sasung = s => s.companies.find(c => c.id === 'sasung')
const closing = s => s.history.at(-1)
const post = (s, d = defaultDecision(s)) => advance(s, d, s.quarterIndex)

test('±50% 제시가격은 실제 판매·손익에 반영되며 가격을 번갈아 적용한 저장본도 같은 결산을 재생한다', () => {
  const outcomes = []
  for (const first of [-50, 50]) {
    let s = createGame(42)
    let loaded = createGame(42)
    for (let q = 0; q < 12; q++) {
      const premium = q % 2 ? -first : first
      const d = defaultDecision(s)
      for (const p of PRODUCTS) d.policy.sales[p] = premium
      s = post(s, d)
      loaded = post(loaded, structuredClone(d))
      const row = closing(s), m = row.market
      for (const p of PRODUCTS) {
        assert.equal(s.decisions[q].policy.sales[p], premium)
        near(m.byProductRevenue.sasung[p], m.sales.sasung[p] * m.quotes[p] * (1 + premium / 100), p + ' realised revenue')
      }
      near(row.accounts.sasung.revenue, Object.values(m.byProductRevenue.sasung).reduce((a, b) => a + b, 0))
      if ([1, 3, 8].includes(q)) loaded = restore(serialize(loaded))
      assert.deepEqual(loaded, s)
    }
    outcomes.push(s.history[0].market)
  }
  const [cheap, expensive] = outcomes
  assert.deepEqual(cheap.quotes, expensive.quotes)
  assert.ok(cheap.sales.sasung.NAND > expensive.sales.sasung.NAND)
  assert.ok(expensive.byProductRevenue.sasung.NAND / expensive.sales.sasung.NAND >
    cheap.byProductRevenue.sasung.NAND / cheap.sales.sasung.NAND)
})

test('같은 분기 패키징 증설과 공정 연구를 함께 집행하고 각각의 지급·가동·완료 시점을 지킨다', () => {
  const start = createGame(42)
  const oldPack = sasung(start).ops.capacity.packaging
  const d = defaultDecision(start)
  d.investment = 'packaging'
  d.research = 'yield'
  let s = post(start, d)
  const a = closing(s).accounts.sasung
  const initialProject = sasung(s).ops.projects.find(p => p.kind === 'packaging' && p.started === 0)
  assert.ok(initialProject)
  near(initialProject.paid, PACKAGE_COST * PACKAGE_INSTALLMENTS[0])
  // The opening campaign also has a predecessor's unpaid fab bill; a combined
  // plan cannot skip it by selecting research in the same quarter.
  const inherited = sasung(start).ops.projects.find(p => p.kind === 'fab')
  near(a.ops.capex, initialProject.paid + inherited.total * FAB_INSTALLMENTS[inherited.paidStages])
  assert.ok(a.ops.researchCash > 0 && a.ops.researchCash < RESEARCH_SPECS.yield.cost)
  near(sasung(s).ops.research.paid, a.ops.researchCash)
  near(a.cash, a.openingCash + a.subsidy + a.transfer + a.opCash - a.ops.capex - a.interest + a.borrowed - a.repaid)
  let researchCash = a.ops.researchCash
  for (let q = 1; q < 7; q++) {
    s = post(s)
    researchCash += closing(s).accounts.sasung.ops.researchCash
    if (s.quarterIndex < 4) near(sasung(s).ops.capacity.packaging, oldPack)
    if (s.quarterIndex === 4) assert.ok(sasung(s).ops.capacity.packaging > oldPack)
    if (s.quarterIndex < RESEARCH_SPECS.yield.minQuarters) assert.equal(sasung(s).ops.tech.yield, 0)
  }
  const finished = sasung(s)
  assert.equal(finished.ops.projects.find(p => p.id === initialProject.id).ready, 4)
  near(finished.ops.projects.find(p => p.id === initialProject.id).paid, PACKAGE_COST)
  assert.equal(finished.ops.tech.yield, 1)
  near(researchCash, RESEARCH_SPECS.yield.cost)
})

test('역삼 지시의 세 응답 미리보기는 원장을 바꾸지 않고 실제 승인·거절과 신뢰 변화를 재현한다', async () => {
  const { directivePreview } = await import('../src/ui/directives.ts')
  const s = createGame(42)
  const mandate = sasung(s).org.directives.find(x => x.kind === 'budget')
  const before = serialize(s)
  const statuses = []
  for (const response of ['accept', 'amend', 'reject']) {
    const d = defaultDecision(s)
    d.investment = 'packaging'
    d.responses[mandate.id] = response
    const predicted = directivePreview(s, d)
    assert.deepEqual(directivePreview(s, d), predicted)
    assert.equal(serialize(s), before)
    const actual = post(s, d)
    const org = sasung(actual).org
    near(predicted.company.org.trust, org.trust)
    near(predicted.company.org.budget, org.budget)
    near(predicted.transfer, closing(actual).accounts.sasung.transfer)
    const indicated = predicted.company.org.directives.find(x => x.id === mandate.id)
    assert.equal(indicated.status, org.directives.find(x => x.id === mandate.id).status)
    statuses.push(indicated.status)
  }
  assert.deepEqual(statuses, ['accepted', 'revised', 'rejected'])
})

test('그룹의 지원금 미리보기는 사업부·그룹의 반대 현금흐름을 예고하고 조회 횟수와 상관없이 한 번 집행된다', async () => {
  const { directivePreview } = await import('../src/ui/directives.ts')
  const s = createGame(42), c = sasung(s)
  c.cash = 100
  c.org = initOrg(c.id)
  openOrg(c, 0, s.seed)
  const mandate = c.org.directives.find(x => x.kind === 'support')
  assert.ok(mandate)
  const d = defaultDecision(s)
  d.responses[mandate.id] = 'accept'
  const a = directivePreview(s, d), b = directivePreview(s, d)
  near(a.transfer, mandate.amount)
  near(a.company.org.treasury, c.org.treasury - a.transfer)
  near(a.company.cash, c.cash + a.transfer)
  assert.deepEqual(a, b)
  const next = post(s, d)
  near(closing(next).accounts.sasung.transfer, a.transfer)
  near(sasung(next).org.treasury, a.company.org.treasury)
})

test('연례 팝업 확인은 해당 연도·정책에만 유효하고 재접속·구형 저장·마지막 분기에도 누락되지 않는다', async () => {
  const { needsAnnualReview, confirmAnnualReview } = await import('../src/ui/annual-review.ts')
  let state = createGame(42), confirmation = null
  let windows = 0
  while (state.status === 'playing') {
    const q = state.quarterIndex, d = defaultDecision(state)
    const isAnnual = q % 4 === 3
    assert.equal(needsAnnualReview(state, d, confirmation), isAnnual)
    if (isAnnual) {
      windows++
      // An old save with no confirmation must open the annual review.
      assert.equal(needsAnnualReview(state, d, null), true)
      confirmation = confirmAnnualReview(state, d)
      assert.equal(needsAnnualReview(state, d, confirmation), false)
      if (q === 3) {
        const reopened = restore(serialize(state))
        const stored = JSON.parse(JSON.stringify({ draft: d, confirmation }))
        assert.equal(needsAnnualReview(reopened, stored.draft, stored.confirmation), false)
        assert.equal(needsAnnualReview(reopened, stored.draft, null), true)
        for (const key of ['wageRaise', 'bonusRate']) {
          const changed = { ...d, [key]: d[key] + 1 }
          assert.equal(needsAnnualReview(reopened, changed, confirmation), true)
        }
        const production = structuredClone(d)
        production.policy.nandUtil = 0
        assert.equal(needsAnnualReview(reopened, production, confirmation), false)
      }
    } else assert.equal(confirmAnnualReview(state, d), null)
    state = post(state, d)
  }
  assert.equal(windows, 8)
  assert.equal(state.status, 'complete')
  assert.equal(needsAnnualReview(state, defaultDecision(state), null), false)
  assert.equal(sasung(state).org.awards.length, 8)
})
