import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { fundedProduction, projection } from '../src/engine/operations.ts';
import { workforceFactors } from '../src/engine/organization.ts';
import { projectSales } from '../src/engine/market.ts';
import { dashboard } from '../src/ui/dashboard.ts';
import { num, productionEstimate } from '../src/ui/dashboard-controls.ts';
import { renderPage } from '../src/ui/pages.ts';

test('선택 제품의 판매단가·잔여 재고·현금·손익을 갱신하고 조회 중 경제 상태를 보존한다',()=>{
  const s=createGame(42), c=s.companies[0], d=defaultDecision(s);
  c.ops.inventoryValue.NAND=c.ops.inventory.NAND*100;
  const initial=serialize(s);
  d.policy.sales.NAND=-50;
  const forecast=projectSales(s,d.policy.sales).NAND;
  assert.ok(forecast.grossProfit<0 && forecast.quantity>0);
  for(const page of [dashboard(s,d,'price','NAND'),renderPage('production',s,d,'NAND')]) {
    assert.match(page,/data-focus-product="NAND" aria-pressed="true"/);
    assert.match(page,/data-policy="sales.NAND"/);
    assert.doesNotMatch(page,/data-policy="sales.DRAM"/);
    assert.ok(page.includes(`data-sales-unit="NAND">${num(forecast.unitPrice,2)}`));
    assert.ok(page.includes(`data-sales-revenue="NAND">${num(forecast.revenue,1)}`));
    assert.ok(page.includes(`매출총손실 ${num(-forecast.grossProfit,1)}억 원`));
    assert.ok(page.includes(`판매 후 재고</dt><dd>${num(forecast.remaining,1)}`));
  }
  assert.equal(serialize(s),initial);
});

test('현금 부족 시 대시보드와 생산 상세가 동일한 자금 반영 투입 및 분기별 확정·예상 물량을 표시한다',()=>{
  const s=createGame(42),c=s.companies[0],d=defaultDecision(s);
  c.cash=0;
  for(const p of ['DRAM','HBM','NAND'])d.policy.sales[p]=50;
  const forecast=productionEstimate(s,d);
  assert.ok(forecast.shortfall>0);
  assert.ok(forecast.funded.starts.NAND<forecast.requested.starts.NAND);
  const actualPlan=fundedProduction(c,d.policy,workforceFactors(c).capacityFactor,forecast.cashAvailable);
  assert.deepEqual(forecast.funded,actualPlan);
  const schedule=projection(c,s.quarterIndex,d.policy,actualPlan.starts);
  const a=dashboard(s,d,'supply','NAND'),b=renderPage('production',s,d,'NAND');
  const read=html=>html.match(/<table aria-label="NAND 향후 4분기 공급 전망">[\s\S]*?<\/table>/)?.[0];
  assert.ok(read(a));
  assert.equal(read(a),read(b));
  assert.match(a,/생산 자금 [\d,.]+억 원 부족 예상/);
  assert.ok(read(a).includes(`>${num(schedule[1].committed.NAND+schedule[1].planned.NAND,1)}</b>`));
});

test('산업 수급 그래프는 실물과 유효 공급을 구별하고 결산 원장은 재고평가와 감가상각을 표시한다',()=>{
  let s=createGame(42);
  for(let q=0;q<5;q++){
    const d=defaultDecision(s);
    for(const p of ['DRAM','HBM','NAND']){
      for(const html of [dashboard(s,d,'price',p),dashboard(s,d,'supply',p),renderPage('market',s,d,p),renderPage('production',s,d,p)]){
        assert.doesNotMatch(html,/NaN|undefined|Infinity/);
      }
    }
    const market=renderPage('market',s,d,'HBM');
    assert.match(market,/판매 가능 총량/);
    assert.match(market,/유효 공급 추정/);
    s=advance(s,d,q);
  }
  const d=defaultDecision(s);
  const report=renderPage('ledger',s,d);
  assert.match(report,/제품별 재고 평가비용/);
  assert.match(report,/설비 감가상각 발생액/);
  assert.match(dashboard(s,d,'price','DRAM'),/desk-x-axis/);
});
