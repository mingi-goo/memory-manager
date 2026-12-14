import assert from 'node:assert/strict';
import test from 'node:test';
import {advance,createGame,defaultDecision,restore,serialize} from '../src/engine/index.ts';
import {projectSales,recommendSalesPrices,suggestSalesPrices} from '../src/engine/market.ts';
import {PRICE_ADJUSTMENT_LIMIT} from '../src/engine/market-config.ts';
import {goods,PRODUCTS} from '../src/engine/types.ts';
import {near} from './checks.mjs';

test('매출·매출총이익 추천은 기존 고객 재주문을 포함한 판매 전망의 제품별 전역 최대와 일치한다',()=>{
  const start=createGame(42), state=advance(start,defaultDecision(start),0);
  const recommendations=recommendSalesPrices(state);
  const revenue=projectSales(state,recommendations.revenue);
  const profit=projectSales(state,recommendations.grossProfit);
  assert.deepEqual(suggestSalesPrices(state),recommendations.revenue);
  assert.notEqual(recommendations.revenue.NAND,recommendations.grossProfit.NAND);
  assert.ok(revenue.NAND.revenue>profit.NAND.revenue);
  assert.ok(revenue.NAND.grossProfit<profit.NAND.grossProfit);
  for(let premium=-PRICE_ADJUSTMENT_LIMIT;premium<=PRICE_ADJUSTMENT_LIMIT;premium++){
    const candidate=projectSales(state,goods(premium,premium,premium));
    for(const p of PRODUCTS){
      assert.ok(revenue[p].revenue>=candidate[p].revenue-1e-7);
      assert.ok(profit[p].grossProfit>=candidate[p].grossProfit-1e-7);
      const fraction=candidate[p].quantity/state.companies[0].ops.inventory[p];
      near(candidate[p].grossProfit,candidate[p].revenue-state.companies[0].ops.inventoryValue[p]*fraction);
    }
  }
});

test('원가만 바뀌면 매출 추천은 같고 매출총이익 추천은 공개 장부 원가를 따른다',()=>{
  const state=createGame(42), ops=state.companies[0].ops;
  const original=recommendSalesPrices(state);
  ops.inventoryValue.NAND=0;
  const free=recommendSalesPrices(state);
  assert.deepEqual(free.revenue,original.revenue);
  assert.equal(free.grossProfit.NAND,free.revenue.NAND);
  // All allowable NAND selling prices are now below the unit carrying value.
  ops.inventoryValue.NAND=ops.inventory.NAND*state.world.prices.NAND*3;
  const expensive=recommendSalesPrices(state);
  assert.deepEqual(expensive.revenue,original.revenue);
  assert.equal(expensive.grossProfit.NAND,PRICE_ADJUSTMENT_LIMIT);
  const best=projectSales(state,expensive.grossProfit).NAND;
  assert.ok(best.grossProfit<0 && best.grossProfit>projectSales(state,expensive.revenue).NAND.grossProfit);
});

test('무재고와 무수요에서 동점인 두 추천은 제품별 기존 가격을 유지한다',()=>{
  const state=createGame(23), player=state.companies[0];
  player.policy.sales=goods(-14,7,32);
  player.ops.inventory.DRAM=0; player.ops.inventoryValue.DRAM=0;
  state.world.demand.HBM=0; state.world.demand.NAND=0;
  const result=recommendSalesPrices(state);
  assert.deepEqual(result.revenue,player.policy.sales);
  assert.deepEqual(result.grossProfit,player.policy.sales);
});

test('추천을 반복하거나 저장을 복원해도 향후 확정 결정·결산은 동일하다',()=>{
  const start=createGame(37), state=advance(start,defaultDecision(start),0);
  const snapshot=serialize(state), restored=restore(snapshot);
  const nextDecision=defaultDecision(state), expected=advance(state,nextDecision,state.quarterIndex);
  const first=recommendSalesPrices(restored);
  assert.deepEqual(first,recommendSalesPrices(restored));
  assert.deepEqual(first,recommendSalesPrices(state));
  assert.equal(serialize(state),snapshot);
  assert.equal(serialize(restored),snapshot);
  assert.equal(serialize(advance(restored,nextDecision,restored.quarterIndex)),serialize(expected));
});

test('양의 매출 동점에서도 마지막 확정 호가에 가까운 후보를 고른다',()=>{
  // The 49/50 tie below assumes equal certification and access to the full market.
  const state=createGame(42,32,'easy'), player=state.companies[0];
  player.ops.inventoryValue.HBM=0;
  const revenueAt=p=>projectSales(state,goods(0,p,0)).HBM.revenue;
  // Between one and two thousand units, +50% starts losing enough volume for
  // +49% to overtake it. Locate their positive revenue tie in the public forecast.
  let low=1,high=2;
  for(let i=0;i<50;i++){
    player.ops.inventory.HBM=(low+high)/2;
    if(revenueAt(50)>revenueAt(49)) low=player.ops.inventory.HBM;
    else high=player.ops.inventory.HBM;
  }
  near(revenueAt(49),revenueAt(50));
  assert.ok(revenueAt(49)>revenueAt(48));
  for(const current of [49,50]){
    player.policy.sales.HBM=current;
    const choice=recommendSalesPrices(state);
    assert.equal(choice.revenue.HBM,current);
    assert.equal(choice.grossProfit.HBM,current);
  }
});
