import assert from 'node:assert/strict';
import test from 'node:test';
import {createGame} from '../src/engine/index.ts';
import {availableOffers, clearMarket, effectiveOffers, forecastMarket, openWorld, pricePressure, rivalDecision} from '../src/engine/market.ts';
import {PRODUCTS, goods} from '../src/engine/types.ts';
import {near} from './checks.mjs';

function receipts(companies) {
  const actual=goods();
  for (const c of companies.filter(c=>c.active))
    for (const p of PRODUCTS) actual[p]+=c.ops.opening.completed[p];
  return actual;
}

test('고가 재고와 매입 가능한 공급량은 구분되고 보유·할인 매각 모두 현물 원장과 일치한다',()=>{
  // These fixtures isolate the price premium from the generation discount.
  const original=createGame(42,32,'easy');
  original.companies[0].ops.inventory.NAND=1000;
  const physical=availableOffers(original);
  const rows=[];
  for(const price of [50,-35]){
    const s=structuredClone(original), player=s.companies[0];
    player.policy.sales.NAND=price;
    const effective=effectiveOffers(s);
    const row=clearMarket(s.world,s.companies,0,receipts(s.companies));
    near(row.offered.NAND,physical.NAND);
    near(row.effectiveOffered.NAND,effective.NAND);
    for(const p of PRODUCTS){
      near(row.effectiveInventory[p]+row.overhang[p],row.offered[p]-row.sold[p]);
      assert.ok(row.effectiveProduction[p]>=0 && row.effectiveProduction[p]<=row.supply[p]+1e-8);
    }
    openWorld(s.world,s.companies,s.seed,1);
    rows.push({row,next:s.world.prices.NAND});
  }
  const [withheld,discounted]=rows;
  assert.ok(withheld.row.sales.sasung.NAND<discounted.row.sales.sasung.NAND);
  assert.ok(withheld.row.effectiveOffered.NAND<discounted.row.effectiveOffered.NAND-900);
  assert.ok(withheld.row.overhang.NAND>900 && discounted.row.overhang.NAND===0);
  assert.ok(withheld.next>discounted.next);
});

test('대규모 고가 재고의 유효 공급은 유한하고 광범위한 할인 물량은 반영한다',()=>{
  const s=createGame(11,32,'easy'),c=s.companies[0];
  c.policy.sales.NAND=50;
  c.ops.inventory.NAND=1e5;
  const first=effectiveOffers(s).NAND;
  c.ops.inventory.NAND=1e8;
  const second=effectiveOffers(s).NAND;
  assert.ok(second>=first && second-first<0.1);
  c.policy.sales.NAND=0;
  assert.ok(effectiveOffers(s).NAND>=1e8);
});

test('재고 압력이 큰 구간에서도 가격은 재고량에 따라 달라지고, 재고 감소 후에는 회복한다',()=>{
  const quote=stock=>pricePressure(6,10,100,110,stock);
  assert.ok(quote(600).price<quote(300).price);
  assert.ok(quote(300).price<quote(40).price);
  assert.ok(quote(5).price>6);
  assert.ok(pricePressure(10,10,100,105,32,0.04).price<pricePressure(10,10,100,105,32).price);
});

test('T+1 기준가는 이번 입고 및 현재 판매안으로 예측하고 경쟁사가 제시가를 유지하면 결산과 일치한다',()=>{
  const s=createGame(23), draft=goods(-15,10,50), before=JSON.stringify(s);
  const f=forecastMarket(s.world,s.companies,0,draft);
  assert.equal(f.length,5);
  assert.equal(JSON.stringify(s),before);
  assert.notDeepEqual(f[1].prices,forecastMarket(s.world,s.companies,0,goods()).at(1).prices);
  const closed=structuredClone(s);
  closed.companies[0].policy.sales=draft;
  clearMarket(closed.world,closed.companies,0,receipts(closed.companies));
  openWorld(closed.world,closed.companies,closed.seed,1);
  assert.deepEqual(f[1].prices,closed.world.prices);
});

test('복수 제품 경쟁사의 감산·제시가는 제품별 부족/과잉 방향에 반응한다',()=>{
  const s=createGame(11);
  const decision=(dram,nand)=>{
    const w=structuredClone(s.world);
    w.demand=goods(dram,30,nand);
    return rivalDecision(s.companies.find(c=>c.id==='nanocron'),w,0,11).policy;
  };
  const dramTight=decision(350,60), nandTight=decision(60,350);
  assert.ok(dramTight.dramUtil>nandTight.dramUtil);
  assert.ok(dramTight.nandUtil<nandTight.nandUtil);
  assert.ok(dramTight.sales.DRAM>nandTight.sales.DRAM);
  assert.ok(dramTight.sales.NAND<nandTight.sales.NAND);
});

test('후발사는 인증과 지급된 자본으로만 증설하고 후공정 없는 고대역폭 메모리를 투입하지 않는다',()=>{
  const s=createGame(53), c=s.companies.find(c=>c.id==='gxmt');
  c.active=true; c.cash=2400;
  s.world.demand.DRAM=500; s.world.demand.HBM=100;
  c.entryStage=1;
  assert.notEqual(rivalDecision(c,s.world,17,53).investment,'fab');
  c.entryStage=2;
  assert.equal(rivalDecision(c,s.world,22,53).investment,'fab');
  c.cash=0;
  assert.notEqual(rivalDecision(c,s.world,22,53).investment,'fab');
  c.entryStage=3; c.ops.tech.stack=1;
  assert.equal(rivalDecision(c,s.world,33,53).policy.hbmMix,0);
});
