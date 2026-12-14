import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame } from '../src/engine/index.ts';
import { goods, PRODUCTS } from '../src/engine/types.ts';
import { clearMarket, projectSales, rivalDecision, suggestSalesPrices } from '../src/engine/market.ts';
import { near } from './checks.mjs';

function hbmMarket(availablePerFirm, previousSupply) {
  // Keep every seller qualified for both HBM segments in these price tests.
  const s = createGame(42,32,'easy');
  s.world.prices = goods(15,34,10);
  s.world.demand.HBM = 100;
  s.world.initialSupply.HBM = previousSupply;
  for (const c of s.companies) {
    c.ops.inventory.HBM = c.active && c.ops.capacity.packaging ? availablePerFirm : 0;
    c.ops.inventoryValue.HBM = c.ops.inventory.HBM * 20;
  }
  return s;
}

test('재고·예산을 반영해 HBM 권고가가 바뀌며 매출 추천은 101개 허용 가격의 전역 최대값이다', () => {
  const loose = hbmMarket(65,155), tight = hbmMarket(15,40);
  const optimum = [];
  for (const s of [loose,tight]) {
    const before = JSON.stringify(s);
    const prices = suggestSalesPrices(s);
    const recommended = projectSales(s,prices);
    optimum.push(prices.HBM);
    for (let premium=-50; premium<=50; premium++) {
      const candidate = projectSales(s,goods(premium,premium,premium));
      for (const p of PRODUCTS) assert.ok(recommended[p].revenue + 1e-6 >= candidate[p].revenue);
    }
    assert.equal(JSON.stringify(s),before);
  }
  assert.ok(optimum[0] < 0 && optimum[1] > 10);
  const rival = s => rivalDecision(s.companies[1],s.world,s.quarterIndex,s.seed).policy.sales.HBM;
  assert.ok(rival(tight) > rival(loose));
});

test('대안 공급 부족 시에도 모든 구매자가 높은 제시가를 받아들이지 않는다', () => {
  const s = hbmMarket(120,100);
  // A sole seller can supply every potential buyer but only some can afford its premium.
  for (const c of s.companies.slice(1)) c.ops.inventory.HBM = 0;
  const normal = projectSales(s,goods(0,0,0)).HBM;
  const costly = projectSales(s,goods(0,50,0)).HBM;
  assert.ok(normal.quantity > 70 && normal.quantity <= 100);
  assert.ok(costly.quantity < 0.20 * normal.quantity);
  near(costly.revenue, costly.quantity*51);
  near(costly.available,costly.remaining+costly.quantity);
});

test('상위 구간 공급 소진 후에도 가격을 올려 판매량이 뛰지 않는다 (기존 2턴 DRAM 경계)', () => {
  // Keep every seller qualified for both HBM segments in these price tests.
  const s = createGame(42,32,'easy');
  s.world.prices.DRAM = 14.520807382347535;
  s.world.demand.DRAM = 153.87778986748472;
  s.world.initialSupply.DRAM = 141.773808;
  const quantities = [134.66009801362404,43.31764799999999,37.20816000000001];
  for (let i=0;i<3;i++) {
    s.companies[i].ops.inventory.DRAM = quantities[i];
    s.companies[i].policy.sales.DRAM = [0,-2,-1][i];
  }
  let before=Infinity;
  for (let p=-50;p<=50;p++) {
    const volume=projectSales(s,goods(p,0,0)).DRAM.quantity;
    assert.ok(volume<=before+1e-7,`가격 ${p-1}% → ${p}%에서 ${before} → ${volume}`);
    before=volume;
  }
});

test('실제 납품에서 얻은 고객 관계는 다음 주문 선호에만 반영되고 재고와 현금을 생성하지 않는다', () => {
  const s=hbmMarket(65,155);
  const initialCash=s.companies.map(c => c.cash);
  const row=clearMarket(s.world,s.companies,0,goods());
  near(s.world.customerShare.sasung.HBM,row.sales.sasung.HBM/row.sold.HBM);
  const stronger=structuredClone(s);
  stronger.world.customerShare.sasung.HBM = 0.75;
  const ordinary=projectSales(s,goods()).HBM;
  assert.ok(projectSales(stronger,goods()).HBM.quantity>ordinary.quantity);
  stronger.companies[0].ops.inventory.HBM=0;
  assert.equal(projectSales(stronger,goods()).HBM.revenue,0);
  assert.deepEqual(s.companies.map(c=>c.cash),initialCash);
});
