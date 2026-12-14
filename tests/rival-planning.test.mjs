import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance } from '../src/engine/index.ts';
import { rivalDecision, openWorld } from '../src/engine/market.ts';
import { publicBuilds, rivalOutlook, RIVAL_PROFILES } from '../src/engine/rival-planning.ts';
import { FAB_UNITS } from '../src/engine/ops-config.ts';
import { choose } from './policies.mjs';

const company = (state,id) => state.companies.find(c=>c.id===id);

test('공개 착공 건은 납부 지연과 생산 시차만큼 늦게 전망에 반영된다',()=>{
  const state=createGame(42,60);
  const own=company(state,'sasung'), rival=company(state,'kynix');
  const builds=publicBuilds(state.companies,0);
  assert.deepEqual(builds,[{owner:'sasung',line:'dram',ready:3,units:FAB_UNITS}]);
  assert.equal(publicBuilds(state.companies,1)[0].ready,4);
  own.ops.projects.push({...own.ops.projects[0],started:0,paidStages:1});
  own.cash=0;
  own.policy.hbmMix=99;
  own.ops.wip[0].quantity=1e6;
  assert.deepEqual(publicBuilds(state.companies,0),builds);

  const outlook=projects=>rivalOutlook(rival,state.world,0,state.seed,projects);
  const noBuild=outlook([]);
  assert.deepEqual(outlook([{...builds[0],ready:8}]),noBuild);
  const withBuild=outlook(builds);
  assert.ok(withBuild.prices.DRAM<noBuild.prices.DRAM);
  assert.equal(withBuild.prices.NAND,noBuild.prices.NAND);
  assert.deepEqual(outlook(builds),withBuild);
});

test('회사별 전망은 발표 전 사건을 읽지 않고 시드와 공개 정보에만 반응한다',()=>{
  const state=createGame(42);
  const c=company(state,'kynix');
  for (const profile of Object.values(RIVAL_PROFILES)) {
    assert.ok(profile.horizon>=4 && profile.horizon<=8);
    assert.ok(profile.error>0);
  }
  const evaluate=seed=>rivalOutlook(c,state.world,0,seed,[]);
  const before=evaluate(state.seed);
  state.world.events.push({announced:1,start:2,end:5,effects:{DRAM:1,HBM:1.5,NAND:1}});
  assert.deepEqual(evaluate(state.seed),before);
  assert.notDeepEqual(evaluate(state.seed+1),before);
  state.world.events[0].announced=0;
  assert.ok(evaluate(state.seed).prices.HBM>before.prices.HBM);
});

test('DRAM 단일 라인 GXMT와 NAND 단일 라인 Hioxia는 미보유 설비에 조정비를 부과하지 않는다',()=>{
  let s=createGame(11,60);
  for (let q=0;q<19;q++) s=advance(s,choose(s,'balanced'),q);
  const builds=publicBuilds(s.companies,19);
  for (const [id,unrelated] of [['gxmt','NAND'],['hioxia','DRAM']]) {
    const c=company(s,id);
    assert.ok(c.active);
    const before=rivalDecision(c,s.world,19,s.seed,builds);
    for (const factor of [.2,.8,1.2,3]) {
      const world=structuredClone(s.world);
      world.demand[unrelated]*=factor;
      const after=rivalDecision(c,world,19,s.seed,builds);
      assert.deepEqual(after,before);
    }
  }
});

test('HBM 선도·수익성·NAND 집중 전략과 투자 회수 및 자금 제약이 구별된다',()=>{
  const s=createGame(42);
  const action=c=>rivalDecision(c,s.world,0,s.seed,publicBuilds(s.companies,0));
  const kynix=company(s,'kynix');
  const leader=action(kynix), profit=action(company(s,'nanocron')), nand=action(company(s,'hioxia'));
  assert.equal(leader.research,'stack');
  assert.equal(leader.investment,'packaging');
  assert.ok(leader.policy.hbmMix>profit.policy.hbmMix);
  assert.ok(profit.policy.nandUtil<nand.policy.nandUtil);
  assert.equal(nand.research,'nand');
  assert.equal(nand.policy.dramUtil,0);
  const poor=structuredClone(kynix);
  poor.cash=0;
  assert.equal(action(poor).investment,null);
  const inefficient=structuredClone(kynix);
  inefficient.ops.yields.HBM=.15;
  assert.notEqual(action(inefficient).investment,'packaging');
});

test('GXMT 고도화 지원과 적층 검증 지원은 단계별로 한 번만 지급되고 잔액을 넘지 않는다',()=>{
  const s=createGame(42,60);
  const g=company(s,'gxmt');
  g.active=true;
  g.entryStage=3;
  g.ops.projects=[{kind:'fab',paidStages:8,ready:26}];
  s.world.grantsPaid=['gxmt-pilot','gxmt-commercial','gxmt-foundation','gxmt-mobile'];
  g.subsidy=1000;
  const advanceGrants=q=>openWorld(s.world,[g],s.seed,q);
  const grants=advanceGrants(26);
  assert.equal(grants.length,1);
  assert.equal(grants[0].cash,600);
  assert.deepEqual(advanceGrants(27),[]);
  g.ops.tech.stack=2;
  assert.deepEqual(advanceGrants(28),[]);
  s.world.last={sales:{gxmt:{HBM:1}},quotes:s.world.prices,demand:s.world.demand,
    supply:s.world.initialSupply,offered:s.world.initialStock,sold:{DRAM:0,HBM:1,NAND:0}};
  assert.equal(advanceGrants(29)[0].cash,400);
  assert.equal(g.subsidy,0);
  assert.equal(g.cash,1000);
  assert.deepEqual(advanceGrants(30),[]);
});
