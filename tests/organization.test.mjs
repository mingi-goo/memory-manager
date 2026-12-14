import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, createGame, defaultDecision, restore, serialize } from '../src/engine/index.ts'
import { choose } from './policies.mjs'
import { closeOrg, initOrg, isAnnualQuarter, openOrg, outstandingAwards, payroll, resolveGroup, dismissalReason, trustLevel, directiveDetail } from '../src/engine/organization.ts'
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

test('그룹 신뢰 구간은 투자 한도·수정안 심사·개입 빈도에 적용된다', () => {
  const budgets=[]
  for(const [trust,label,threshold,interval] of [
    [19,'경영개선 명령',64,2],[20,'경영 개입',60,2],[40,'심사 강화',58,3],
    [60,'일반 경영',52,3],[80,'투자 자율',46,3]
  ]) {
    const {c}=fixture()
    c.org.trust=trust
    openOrg(c,0,42)
    const level=trustLevel(c.org)
    assert.equal(level.label,label)
    assert.equal(level.approval,threshold)
    assert.equal(level.requestInterval,interval)
    budgets.push(c.org.budget)
  }
  assert(budgets.every((budget,i)=>i===0 || budget>budgets[i-1]))
})

test('신뢰 위험과 연속 영업적자가 겹쳐야 해임되며 흑자와 신뢰 회복이 각각 심사를 해제한다', () => {
  const {c,d}=fixture()
  c.org.trust=19
  c.org.treasury=0
  for(let q=0;q<8;q++){
    openOrg(c,q,31)
    c.org.directives=[]
    closeOrg(c,d,q,q<4?200:-100)
    if(q<7)assert.equal(dismissalReason(c),null)
    if(q===6){
      for(const [trust,profit] of [[19,1],[20,-1]]){
        const recovered=structuredClone(c)
        recovered.org.trust=trust
        closeOrg(recovered,{...d,bonusRate:0},7,profit)
        assert.equal(recovered.org.reviewQuarters,0)
        assert.equal(dismissalReason(recovered),null)
      }
    }
  }
  assert.match(dismissalReason(c),/CEO 해임.*4분기/)
})

test('승인된 투자 한도는 발행 당시 문구 대신 현재 약정액을 안내한다', () => {
  const s=createGame(42),c=s.companies[0],d=defaultDecision(s)
  const mandate=c.org.directives.find(x=>x.kind==='budget')
  const original=mandate.amount
  d.investment='packaging'
  d.responses[mandate.id]='amend'
  resolveGroup(c,d,0,s.seed)
  assert.equal(mandate.status,'revised')
  assert(c.org.budget>original)
  assert(directiveDetail(mandate).includes(c.org.budget.toLocaleString('ko-KR')))
  assert(!directiveDetail(mandate).includes(original.toLocaleString('ko-KR')))
})

test('해임 결산은 지급불능과 구별되고 저장·복원 뒤에도 추가 분기를 열지 않는다', () => {
  let s=createGame(42,60)
  while(s.status==='playing'){
    const c=s.companies[0]
    const d=choose(s,'balanced')
    d.investment=null
    d.research=null
    d.responses={}
    for(const m of c.org.directives){
      if(m.status==='open' && m.kind==='budget')d.responses[m.id]='reject'
    }
    if(c.org.trust<20){
      d.policy.dramUtil=0
      d.policy.nandUtil=0
      d.policy.sales={DRAM:50,HBM:50,NAND:50}
    }
    s=advance(s,d,s.quarterIndex)
  }
  assert.equal(s.status,'dismissed')
  assert(s.companies[0].cash>0)
  assert.equal(s.companies[0].org.liquidity.defaultQ,null)
  assert(s.history.slice(-4).every(row=>row.accounts.sasung.operatingProfit<0 && row.accounts.sasung.groupClose.trust<20))
  assert.deepEqual(restore(serialize(s)),s)
  assert.throws(()=>advance(s,defaultDecision(s),s.quarterIndex))
})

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
