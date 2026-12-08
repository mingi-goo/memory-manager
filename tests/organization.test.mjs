import assert from 'node:assert/strict'
import test from 'node:test'
import { createGame, defaultDecision } from '../src/engine/index.ts'
import { closeOrg, initOrg, isAnnualQuarter, openOrg, outstandingAwards, payroll, resolveGroup } from '../src/engine/organization.ts'
import { near } from './checks.mjs'

function fixture(id = 'sasung') {
  const s = createGame(31)
  const c = structuredClone(s.companies.find(c => c.id === id))
  c.org = initOrg(id)
  const d = defaultDecision(s)
  d.wageRaise = 6
  d.bonusRate = 10
  return { c, d }
}

test('연간 실적에는 적자 분기를 포함하고, 성과급 확정·임금 적용·현금 지급은 각 한 번만 한다', () => {
  const { c, d } = fixture()
  c.cash = 100000
  const initial = c.org.wageIndex
  const profits = [100, -80, -10, 190]
  for (let q = 0; q < 4; q++) {
    openOrg(c, q, 31)
    near(c.org.wageIndex, initial)
    const closed = closeOrg(c, d, q, profits[q])
    if (q < 3) {
      near(closed.bonusExpense, 0)
      near(closed.bonusPaid, 0)
      assert.equal(c.org.awards.length, 0)
    } else {
      near(closed.bonusExpense, 20)
      near(closed.bonusPaid, 0)
    }
  }
  near(c.org.wageIndex, initial)
  assert.equal(c.org.awards.length, 1)
  const award = c.org.awards[0]
  assert.equal(award.agreed, true)
  near(award.profitBeforeBonus, 200)
  near(outstandingAwards(c.org), 20)
  assert.throws(() => closeOrg(c, d, 3, 190))
  openOrg(c, 4, 31)
  near(c.org.wageIndex, award.nextWage)
  near(c.org.wageIndex, initial * 1.06)
  openOrg(c, 4, 31)
  near(c.org.wageIndex, initial * 1.06)
  const paid = closeOrg(c, d, 4, 25)
  near(paid.bonusPaid, 20)
  near(paid.bonusExpense, 0)
  near(outstandingAwards(c.org), 0)
  assert.equal(c.org.awards.length, 1)
  near(c.org.yearProfit, 25)
})

test('현금 부족은 확정 성과급을 지우지 않고 이후 여유 현금으로 같은 채무를 갚는다', () => {
  const { c, d } = fixture()
  for (let q = 0; q < 4; q++) {
    openOrg(c, q, 31)
    closeOrg(c, d, q, 25)
  }
  c.cash = 0
  openOrg(c, 4, 31)
  const waiting = closeOrg(c, d, 4, 0)
  near(waiting.bonusExpense, 0)
  assert.ok(outstandingAwards(c.org) > 0)
  c.cash += 10000
  openOrg(c, 5, 31)
  const settled = closeOrg(c, d, 5, 0)
  near(settled.bonusPaid + waiting.bonusPaid, 10)
  near(settled.bonusExpense, 0)
  near(outstandingAwards(c.org), 0)
})

test('60턴 중 매년 4분기에만 연례 결정을 열고 마지막 해의 차기 임금은 당기 급여로 잡지 않는다', () => {
  const { c, d } = fixture()
  c.cash = 100000
  const turns = []
  for (let q = 0; q < 60; q++) {
    openOrg(c, q, 31)
    const before = c.org.wageIndex
    closeOrg(c, d, q, 100)
    if (isAnnualQuarter(q)) turns.push(q + 1)
    assert.equal(c.org.awards.length, Math.floor((q + 1) / 4))
    near(c.org.wageIndex, before)
  }
  assert.deepEqual(turns, Array.from({ length: 15 }, (_, i) => 4 * (i + 1)))
  const last = c.org.awards.at(-1)
  assert.equal(last.year, 14)
  assert.equal(last.applied, false)
  near(last.awarded, 40)
  assert.equal(last.paid, 0)
  openOrg(c, 60, 31)
  assert.equal(last.applied, false)
})

test('역삼·수퍼스 모두 강제 투자 한도를 거절해도 초과 투자를 집행할 수 없다', () => {
  for (const id of ['sasung', 'kynix']) {
    const { c, d } = fixture(id)
    openOrg(c, 0, 31)
    const mandate = c.org.directives.find(m => m.kind === 'budget')
    c.org.committed = c.org.budget
    d.investment = 'fab'
    d.responses = { [mandate.id]: 'reject' }
    const funds = c.cash
    assert.equal(resolveGroup(c, d, 0, 31).investmentAllowed, false)
    const trust = c.org.trust
    assert.equal(resolveGroup(c, d, 0, 31).investmentAllowed, false)
    near(c.org.trust, trust)
    near(c.cash, funds)
  }
})

test('조건부 그룹 지원은 그룹 내 자금 보존을 지키고 반복 응답으로 다시 지급되지 않는다', () => {
  const { c, d } = fixture()
  c.cash = 100
  openOrg(c, 0, 31)
  const support = c.org.directives.find(m => m.kind === 'support')
  assert.ok(support)
  d.responses = { [support.id]: 'accept' }
  const totalCash = c.cash + c.org.treasury
  const paid = resolveGroup(c, d, 0, 31)
  assert.ok(paid.transfer > 0)
  near(c.cash + c.org.treasury, totalCash)
  const trust = c.org.trust
  near(resolveGroup(c, d, 0, 31).transfer, 0)
  near(c.org.trust, trust)
  near(c.cash, 100 + paid.transfer)
})

test('악화된 유동성에서 부결된 수정안 재제출은 같은 심사·지시·현금을 유지한다', () => {
  const { c, d } = fixture()
  c.cash = 10
  c.org.trust = 5
  openOrg(c, 0, 31)
  d.investment = 'fab'
  const mandate = c.org.directives.find(m => m.kind === 'budget')
  d.responses = { [mandate.id]: 'amend' }
  resolveGroup(c, d, 0, 31)
  assert.equal(mandate.status, 'open')
  const terms = structuredClone(mandate)
  resolveGroup(c, d, 0, 31)
  assert.deepEqual(mandate, terms)
  near(c.cash, 10)
  assert.ok(payroll(c) > 0)
})
