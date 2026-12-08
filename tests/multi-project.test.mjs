import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, createGame, defaultDecision, restore, serialize } from '../src/engine/index.ts'
import { activeResearch, openOps, planProduction, runOps } from '../src/engine/operations.ts'
import { FAB_COST, PACKAGE_COST, FAB_INSTALLMENTS, PACKAGE_INSTALLMENTS, RESEARCH_SPECS } from '../src/engine/ops-config.ts'
import { toggleProject, investmentsOf, researchesOf } from '../src/engine/types.ts'
import { directivePreview } from '../src/ui/directives.ts'
import { investmentDialog, renderPage } from '../src/ui/pages.ts'
import { near } from './checks.mjs'

const kinds=['yield','stack','nand']
const totalResearch=kinds.reduce((sum,k)=>sum+RESEARCH_SPECS[k].cost,0)
function allOrders(s) {
  const d=defaultDecision(s)
  for (const item of ['fab','packaging']) toggleProject(d,'investment',item)
  for (const item of kinds) toggleProject(d,'research',item)
  return d
}
test('복수 착공·3개 독립 연구를 같은 분기에 집행하고, 승인액·분할 납부·저장 재생이 일치한다',()=>{
  let s=createGame(42)
  const d=allOrders(s), c=s.companies[0]
  d.responses[c.org.directives.find(x=>x.kind==='budget').id]='amend'
  const predicted=directivePreview(s,d)
  assert.deepEqual(predicted.allowedInvestments,['fab','packaging'])
  const modal=investmentDialog(s,d).body
  assert.equal((modal.match(/aria-pressed="true"/g)||[]).length,5)
  s=advance(s,d,0)
  const a=s.history[0].accounts.sasung, after=s.companies[0]
  const projects=after.ops.projects.filter(p=>p.started===0)
  assert.deepEqual(projects.map(p=>p.kind),['fab','packaging'])
  near(after.org.committed,FAB_COST+PACKAGE_COST)
  near(a.ops.capex,480+FAB_COST*FAB_INSTALLMENTS[0]+PACKAGE_COST*PACKAGE_INSTALLMENTS[0])
  assert.deepEqual(activeResearch(after.ops).map(r=>r.kind),kinds)
  const work=a.ops.researchSpending
  assert.equal(work.length,3)
  assert(work.every(p=>p.started && p.cash>0 && !p.completed))
  const normalized=work.reduce((sum,row)=>sum+row.progress*RESEARCH_SPECS[row.kind].minQuarters/row.target,0)
  assert(normalized>0 && normalized<=1.2+1e-8,'parallel projects share skilled capacity')
  near(a.ops.researchCash,work.reduce((sum,r)=>sum+r.cash,0))
  assert(renderPage('ledger',s,defaultDecision(s)).includes('패키징 증설 착공'))
  assert.deepEqual(restore(serialize(s)),s)
  let paid=a.ops.researchCash
  for(let q=1;q<28 && activeResearch(s.companies[0].ops).length;q++){
    const next=defaultDecision(s)
    s=advance(s,next,q)
    paid+=s.history.at(-1).accounts.sasung.ops.researchCash
  }
  assert.equal(activeResearch(s.companies[0].ops).length,0)
  assert.deepEqual(s.companies[0].ops.tech,{yield:1,stack:1,nand:1})
  near(paid,totalResearch)
})
test('한도가 모자라면 선택 순서대로 승인하고 비어 있는 연구 종류만 추가한다',()=>{
  const s=createGame(42), c=s.companies[0];c.org.budget=FAB_COST
  for(const [order,expected] of [
    [['fab','packaging'],['fab']],
    [['packaging','fab'],['packaging']]
  ]){
    const d=allOrders(s);d.investments=order
    const next=advance(s,d,0).companies[0]
    assert.deepEqual(next.ops.projects.filter(p=>p.started===0).map(p=>p.kind),expected)
    near(next.org.committed,expected[0]==='fab'?FAB_COST:PACKAGE_COST)
  }
  const first=defaultDecision(s);toggleProject(first,'research','yield')
  const s1=advance(s,first,0), next=defaultDecision(s1)
  toggleProject(next,'research','yield');toggleProject(next,'research','stack')
  const s2=advance(s1,next,1), tracks=activeResearch(s2.companies[0].ops)
  assert.deepEqual(tracks.map(r=>[r.kind,r.started]),[['yield',0],['stack',1]])
  const third=defaultDecision(s2)
  toggleProject(third,'research','yield');toggleProject(third,'research','nand');toggleProject(third,'research','yield')
  assert.deepEqual(researchesOf(third),['nand'])
  assert.deepEqual(investmentsOf(third),[])
})
test('현금 부족 시 기존 공사비를 먼저 내고 신규 착공과 연구비 합계는 가용액을 넘지 않는다',()=>{
  const s=createGame(42), c=s.companies[0], d=allOrders(s)
  openOps(c,0);d.policy.dramUtil=d.policy.nandUtil=0
  const plan=planProduction(c,d.policy)
  // 480 for inherited construction; 195 left covers packaging but not fab, and
  // the remaining 35 is below every new track's first-period funding requirement.
  const cash=plan.fixedCash+plan.variableCash+480+195
  const r=runOps(c,0,d,{cashAvailable:cash,seed:42})
  assert.deepEqual(c.ops.projects.filter(p=>p.started===0).map(p=>p.kind),['packaging'])
  near(r.capex,480+160);near(r.researchCash,0)
  assert.equal(activeResearch(c.ops).length,0)
  assert(r.capex+r.researchCash+r.fixedCash+r.variableCash<=cash+1e-8)
})
