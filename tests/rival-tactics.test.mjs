import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/engine/index.ts';
import { clearMarket, planRivalResearch, rivalPremium } from '../src/engine/market.ts';
import { activeResearch, runOps } from '../src/engine/operations.ts';
import { FAB_COST } from '../src/engine/ops-config.ts';
import { PRICE_ADJUSTMENT_LIMIT } from '../src/engine/market-config.ts';
import { baseDecision, goods } from '../src/engine/types.ts';

function scenario(id='kynix') {
  const {world,companies}=createGame(42,60);
  const c=companies.find(firm=>firm.id===id);
  if(c.leadership)c.leadership.style='growth';
  const research=(strategy='balance',q=1,horizon=60)=>{
    const d=baseDecision(c);
    planRivalResearch(c,world,q,d,strategy,horizon);
    return d;
  };
  return {world,companies,c,research};
}

test('완판 후 물량이 부족하면 점유율 방어를 위해 가격을 깎지 않는다',()=>{
  const {world,companies,c}=scenario();
  clearMarket(world,companies,0,goods());
  world.last.sales[c.id].HBM=world.previousOffers.HBM.find(o=>o.id===c.id).quantity;
  world.demand.HBM=80;
  c.ops.inventory.HBM=3;
  c.ops.inventoryValue.HBM=48;
  const before=structuredClone({world,c});
  const quote=strategy=>rivalPremium(c,world,'HBM',.2,.6,0,strategy);
  const bid=quote('defense');
  assert.ok(bid>0 && bid<=PRICE_ADJUSTMENT_LIMIT);
  assert.equal(bid,quote('margin'));
  assert.deepEqual({world,c},before);
});

test('재고가 많으면 생존 전략은 현금화를 우선하며 상대의 공개 호가에만 반응한다',()=>{
  const {world,companies,c}=scenario();
  clearMarket(world,companies,0,goods());
  world.demand.HBM=30;
  c.ops.inventory.HBM=30;
  c.ops.inventoryValue.HBM=480;
  const quote=strategy=>rivalPremium(c,world,'HBM',0,1.8,0,strategy);
  const liquidation=quote('survival');
  assert.ok(liquidation<quote('margin'));
  assert.ok(quote('defense')<=quote('margin'));
  for(const peer of companies)if(peer!==c)peer.policy.sales.HBM=30;
  assert.equal(quote('survival'),liquidation);
  for(const peer of world.previousOffers.HBM)if(peer.id!==c.id)peer.premium=30;
  assert.ok(quote('survival')>liquidation);
});

test('경쟁사의 인증 세대 공개 후에는 평소 연구 우선순위를 바꿀 수 있다',()=>{
  const {world,companies,research}=scenario();
  companies.find(firm=>firm.id==='sasung').ops.tech.nand=2;
  assert.equal(research().research,'stack');
  clearMarket(world,companies,0,goods());
  assert.equal(research().research,'nand');
});

test('기술 전략은 여력이 있으면 두 연구를 동시 발주하고 진행 중에는 중복 발주하지 않는다',()=>{
  const {c,research}=scenario();
  const d=research('technology',0);
  assert.equal(new Set(d.researches).size,2);
  assert.equal(d.research,d.researches[0]);
  runOps(c,0,d,{cashAvailable:10000,seed:42});
  assert.deepEqual(activeResearch(c.ops).map(r=>r.kind),d.researches);
  assert.equal(research('technology',1).research,null);
});

test('연구 인력과 현금, 캠페인 종료까지 남은 인증 기간이 발주를 제한한다',()=>{
  const {c,research}=scenario();
  assert.equal(research('technology',29,32).research,null);
  assert.equal(research('survival').research,null);
  const w=c.org.workforce;
  w.headcount*=.7;
  w.skilled*=.7;
  assert.equal(research('technology').researches.length,1);
  w.headcount*=.5;
  w.skilled*=.5;
  assert.equal(research('technology').research,null);
  const poor=scenario();
  poor.c.cash=10;
  assert.equal(poor.research('technology').research,null);
});

test('GXMT는 팹 4회차 납입부터 적층을 선행 연구하고 패키징 전에는 추가 적층 연구를 미룬다',()=>{
  const {c,research}=scenario('gxmt');
  c.active=true;
  c.entryStage=2;
  c.ops.tech.yield=2;
  c.cash=4000;
  const fab={kind:'fab',ready:null,paidStages:3,total:FAB_COST};
  c.ops.projects.push(fab);
  assert.equal(research('balance',24).research,null);
  fab.paidStages++;
  assert.equal(research('balance',25).research,'stack');
  c.ops.tech.stack=1;
  assert.equal(research('balance',32).research,null);
});
