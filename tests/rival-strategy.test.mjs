import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance } from '../src/engine/index.ts';
import { goods } from '../src/engine/types.ts';
import { rivalDecision } from '../src/engine/market.ts';
import { publicBuilds, RIVAL_PROFILES } from '../src/engine/rival-planning.ts';
import { planStrategy } from '../src/engine/rival-strategy.ts';
import { choose } from './policies.mjs';

const rival=(s,id='kynix')=>s.companies.find(c=>c.id===id);
function decide(s,id) {
  return rivalDecision(rival(s,id),s.world,s.quarterIndex,s.seed,
    publicBuilds(s.companies,s.quarterIndex),s.history.slice(-5,-1).map(r=>r.market),s.campaignLength);
}

test('생산·제품 배분·투자 대안은 동일한 기간과 시장을 바탕으로 비교되고 실주문에 연결된다',()=>{
  const state=createGame(42,60);
  const before=structuredClone(state);
  const d=decide(state);
  assert.deepEqual(d,decide(state));
  assert.deepEqual(state,before);
  const labels=d.plan.alternatives.map(o=>o.label);
  assert.ok(labels.includes('현 가동률 유지') && labels.includes('감산·현금 보존'));
  assert.ok(labels.includes('범용 DRAM 확대') && labels.includes('패키징 증설'));
  assert.equal(d.investment,'packaging');
  assert.ok(new Set(d.plan.alternatives.map(o=>o.profit)).size>=3);
  for (const id of ['kynix','nanocron','hioxia']) {
    const {plan}=decide(state,id);
    assert.equal(plan.horizon,RIVAL_PROFILES[id].horizon);
    assert.ok(plan.horizon>=4 && plan.horizon<=8);
    assert.ok(Number.isFinite(plan.forecast));
    for (const o of plan.alternatives) {
      assert.ok(Number.isFinite(o.profit));
      assert.ok(o.share>=0 && o.share<=1);
      assert.ok(o.risk>=0 && o.risk<=1);
    }
  }
  const settled=advance(state,choose(state,'balanced'),0);
  assert.deepEqual(rival(settled).policy,d.policy);
  assert.ok(rival(settled).ops.projects.some(p=>p.kind===d.investment && p.started===0));
  assert.equal(settled.history[0].accounts.kynix.management.candidates,labels.length);
  assert.equal('alternatives' in settled.history[0].accounts.kynix.management,false);
});

test('같은 분기에 바꾼 경쟁사 주문·사내 재공품·발표 전 사건은 전망과 전략에 반영되지 않는다',()=>{
  const state=createGame(42,60);
  const d=decide(state);
  const other=rival(state,'sasung');
  other.ops.wip[0].quantity=500000;
  other.ops.inventory.DRAM=1000000;
  other.cash=0;
  other.policy.sales=goods(-50,-50,-50);
  other.ops.projects.push({...other.ops.projects[0],started:0,paidStages:1});
  state.world.events.push({announced:1,start:2,end:5,effects:goods(1,2,1)});
  assert.deepEqual(decide(state),d);
  state.world.events.at(-1).announced=0;
  assert.notDeepEqual(decide(state).plan.alternatives,d.plan.alternatives);
});

function review() {
  const initial=createGame(42,60);
  const s=advance(initial,choose(initial,'balanced'),0);
  const c=rival(s),last=s.world.last,prior=[structuredClone(last)];
  Object.assign(c.leadership,{style:'finance',since:0,strategy:'balance',strategySince:0,
    recent:Array.from({length:4},(_,q)=>({q,profit:100,revenue:1000,share:.25,forecast:100}))});
  const evaluate=(builds=[],distress=0)=>planStrategy(c,s.world,4,prior,builds,goods(.15,.15,.15),distress);
  const strategy=(builds,distress)=>evaluate(builds,distress).strategy;
  return {strategy,evaluate,ceo:c.leadership,last};
}

test('가격 전쟁과 점유율 하락에는 방어, 업계 감산에는 증산, 경쟁사 증설에는 수익성 우선으로 전환한다',()=>{
  const {strategy,evaluate,ceo,last}=review();
  assert.equal(strategy(),'balance');
  assert.equal(strategy([{owner:'sasung',line:'dram',ready:6,units:90}]),'margin');
  assert.equal(strategy([{owner:'kynix',line:'dram',ready:6,units:90}]),'balance');
  const price=last.premiums.sasung.DRAM;
  last.premiums.sasung.DRAM=-40;
  assert.equal(strategy(),'defense');
  last.premiums.sasung.DRAM=price;
  ceo.recent.at(-1).share=.15;
  assert.equal(strategy(),'defense');
  assert.match(evaluate().reason,/매출 점유율이 10.0%p 하락/);
  ceo.recent.at(-1).share=.25;
  last.supply.DRAM*=.6;
  assert.equal(strategy(),'expansion');
});

test('4개 분기의 실적 오차와 전략 유지기간을 반영하고 유동성 위기 때 즉시 지출을 줄인다',()=>{
  const {strategy,evaluate,ceo}=review();
  assert.equal(strategy(),'balance');
  ceo.recent.forEach(r=>r.forecast+=300);
  assert.equal(strategy(),'margin');
  assert.match(evaluate().reason,/영업이익이 예상보다 낮아/);
  ceo.strategySince=2;
  assert.equal(strategy(),'balance');
  assert.equal(strategy([],.95),'survival');
  const s=createGame(42,60);
  const c=rival(s);
  c.cash=0;
  const d=decide(s);
  assert.equal(d.plan.strategy,'survival');
  assert.equal(d.investment,null);
  assert.equal(d.research,null);
  assert.ok(d.plan.alternatives.every(o=>o.risk>.5));
});

test('새 대표의 운영 성향은 첫 분기 의사결정부터 반영된다',()=>{
  const s=createGame(42,60);
  const c=rival(s);
  c.leadership.style='growth';
  const growth=decide(s);
  c.leadership.style='finance';
  const finance=decide(s);
  assert.notDeepEqual(growth.policy,finance.policy);
});
