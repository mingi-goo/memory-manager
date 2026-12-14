import assert from 'node:assert/strict'
import test from 'node:test'
import {advance, createGame, restore, serialize} from '../src/engine/index.ts'
import {activeDirectives, officeTerms, officeText, refusalCost, silenceCost, trustLevel} from '../src/engine/organization.ts'
import {choose} from './policies.mjs'
import {near} from './checks.mjs'

const post=(s,d)=>advance(s,d,s.quarterIndex)
const own=s=>s.companies[0]
const record=(s,id)=>own(s).org.directives.find(d=>d.id===id)
function prefix(q,seed=42) {
  let s=createGame(seed,60)
  while(s.quarterIndex<q && s.status==='playing')s=post(s,choose(s,'balanced'))
  assert.equal(s.quarterIndex,q)
  return s
}
function officeAt(q,kind,seed=42) {
  const s=prefix(q,seed), m=activeDirectives(own(s).org).find(d=>d.kind===kind && d.issued===q)
  assert(m,kind+' issued at '+q)
  return {s,m}
}
function draft(s,m,response='accept') {
  const d=choose(s,'balanced')
  d.responses[m.id]=response
  return d
}

test('장사지원실 지시는 수퍼스와 구분되고, 수치·말투·발행 간격이 시드로 소급 재생된다',()=>{
  let s=createGame(42,60)
  assert.equal(own(s).org.groupName,'장사지원실')
  assert.equal(s.companies[1].org.groupName,'수퍼스')
  assert.equal(officeText('회장(역삼)'),'회장(장사지원실)')
  const budget=own(s).org.directives.find(d=>d.kind==='budget')
  assert.match(budget.detail,/납부 예정액은 480억 원/)
  const variants=new Set(Array.from({length:12},(_,seed)=>own(createGame(seed)).org.directives[0].detail))
  assert(variants.size>=2)
  while(s.status==='playing') {
    for(const c of s.companies)assert(activeDirectives(c.org).length<=2)
    s=post(s,choose(s,'balanced'))
  }
  const issued=own(s).org.directives.filter(d=>d.kind!=='budget')
  for(let i=1;i<issued.length;i++) {
    const prior=s.history[issued[i].issued-1].accounts.sasung.groupClose
    assert(issued[i].issued-issued[i-1].issued>=trustLevel(prior).requestInterval)
  }
  const other=prefix(13,41)
  const requests=[...issued,...own(other).org.directives]
  assert.deepEqual([...new Set(requests.filter(d=>d.office).map(d=>d.kind))].sort(),
    ['wageCap','bonusCap','waferCut','stockSale','researchFocus'].sort())
  assert(s.companies[1].org.directives.every(d=>!d.office))
  assert.deepEqual(restore(serialize(s)),s)
})

test('임금 상한은 Q3에 회신해도 Q4 실제 노사 합의로 판정하고, 동결을 강행한 실패에는 가점을 주지 않는다',()=>{
  const {s,m}=officeAt(6,'wageCap',10), rate=own(s).org.wageIndex
  const preliminary=draft(s,m)
  preliminary.wageRaise=0
  const q4=post(s,preliminary)
  assert.equal(record(q4,m.id).status,'accepted')
  assert.equal(own(q4).org.wageIndex,rate)
  for(const [proposal,expected] of [[0,'missed'],[m.amount,'met'],[8,'missed']]){
    const d=choose(q4,'balanced');d.wageRaise=proposal
    const next=post(q4,d), award=own(next).org.awards.at(-1)
    assert.equal(record(next,m.id).status,expected)
    assert.equal(own(next).org.awards.filter(a=>a.year===m.office.year).length,1)
    assert.equal(own(next).org.wageIndex,award.nextWage)
    near(next.history.at(-1).accounts.sasung.payroll,q4.companies[0].org.basePayroll*rate/100*
      q4.companies[0].org.workforce.headcount/q4.companies[0].org.workforce.baseline)
  }
})

test('성과급 지시는 연간 흑자에 대해 실제 확정된 금액으로 한 번 평가하며 적자에서는 절감 가점이 없다',()=>{
  const {s,m}=officeAt(15,'bonusCap')
  for(const [pct,expected] of [[m.amount,'met'],[m.office.baseline,'missed']]){
    const d=draft(s,m);d.bonusRate=pct
    const next=post(s,d), award=own(next).org.awards.find(a=>a.year===m.office.year)
    assert.equal(record(next,m.id).status,expected)
    assert(award.profitBeforeBonus>0)
    assert.equal(award.awarded,record(next,m.id).office.actual)
    assert.match(record(next,m.id).responseNote,/실제 확정/)
  }
  const loss=structuredClone(s)
  own(loss).org.yearProfit=-100000
  const d=draft(loss,m);d.bonusRate=15
  const next=post(loss,d)
  assert.equal(record(next,m.id).office.actual,0)
  assert.match(record(next,m.id).responseNote,/신뢰 변동 없음/)
})

test('제조 지시는 가동률 회신과 실제 투입을 검증하고 선행 WIP를 취소하지 않는다',()=>{
  const {s,m}=officeAt(8,'waferCut',23), d=draft(s,m)
  const noCut=post(s,d)
  assert.equal(record(noCut,m.id).status,'missed')
  d.policy.nandUtil=m.amount
  const cut=post(s,d), a=cut.history.at(-1).accounts.sasung
  assert.equal(record(cut,m.id).status,'met')
  assert.equal(record(cut,m.id).office.actual,a.ops.starts.NAND)
  assert(a.ops.starts.NAND<m.office.reference && a.ops.variableCash<noCut.history.at(-1).accounts.sasung.ops.variableCash)
  assert.deepEqual(a.ops.completed,noCut.history.at(-1).accounts.sasung.ops.completed)
  assert.deepEqual(a.ops.fixedCash,noCut.history.at(-1).accounts.sasung.ops.fixedCash)
})

test('지정 연구를 실제 집행해야 진척이 인정되며 수정은 같은 기한의 낮은 목표로 심사한다',()=>{
  const {s,m}=officeAt(12,'researchFocus'), d=draft(s,m,'amend')
  d.research=m.office.track;d.researches=[m.office.track]
  const next=post(s,d), accepted=record(next,m.id)
  assert.equal(accepted.amount,m.office.alternate)
  assert.equal(accepted.deadline,m.deadline)
  assert(['revised','met'].includes(accepted.status))
  assert(accepted.office.actual>0)
  assert.match(officeTerms(accepted).target,new RegExp(m.office.track==='yield'?'미세화':'진척'))
  let idle=s
  while(idle.quarterIndex<=m.deadline){
    const order=choose(idle,'balanced');order.research=null;order.researches=[]
    idle=post(idle,order)
  }
  assert.equal(record(idle,m.id).status,'missed')
})

test('선택형 재고 실험의 회신·거절·만료는 실적을 만들지 않으며 할인과 실판매가 모두 있어야 이행한다',()=>{
  const {s,m}=officeAt(12,'stockSale',41), p=m.office.product
  assert.equal(refusalCost(m),0);assert.equal(silenceCost(m),0)
  const endorsed=draft(s,m), skip=draft(s,m,'reject'), silent=draft(s,m)
  delete silent.responses[m.id]
  const nop=post(s,endorsed), denied=post(s,skip), expired=post(s,silent)
  assert.equal(record(nop,m.id).status,'missed')
  assert.equal(record(denied,m.id).status,'rejected')
  assert.equal(record(expired,m.id).status,'expired')
  assert.equal(own(denied).org.trust,own(expired).org.trust)
  endorsed.policy.sales[p]=m.office.reference-5
  const accepted=post(s,endorsed), done=record(accepted,m.id)
  assert.equal(done.status,'met')
  assert(Math.abs(done.office.actual-accepted.history.at(-1).market.sales.sasung[p])<1e-8)
  assert(done.office.actual>=m.amount)
  const none=structuredClone(s)
  own(none).ops.inventory[p]=0
  own(none).ops.opening.inventoryBefore[p]=0
  own(none).ops.opening.completed[p]=0
  assert.equal(record(post(none,endorsed),m.id).status,'missed')
})

test('큰 그룹 송금은 실제 가용현금과 두 통장에서만 정산된다',()=>{
  const {s,m}=officeAt(23,'transfer',53)
  assert(m.amount>500 && m.amount<own(s).cash)
  const accepted=post(s,draft(s,m)), denied=post(s,draft(s,m,'reject'))
  assert.equal(accepted.history.at(-1).accounts.sasung.transfer,-m.amount)
  assert.equal(denied.history.at(-1).accounts.sasung.transfer,0)
  assert.equal(own(accepted).org.treasury-own(denied).org.treasury,m.amount)
  assert.equal(accepted.history.at(-1).accounts.sasung.operatingProfit,denied.history.at(-1).accounts.sasung.operatingProfit)
})
