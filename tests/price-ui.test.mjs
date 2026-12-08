import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { projectSales, recommendSalesPrices } from '../src/engine/market.ts';
import { dashboard } from '../src/ui/dashboard.ts';
import { renderPage } from '../src/ui/pages.ts';
import { num, recommendedSales } from '../src/ui/dashboard-controls.ts';

function priceComparison(html,p) {
  const start=html.indexOf(`<table data-price-comparison="${p}">`);
  assert.notEqual(start,-1);
  return html.slice(start,html.indexOf('</table>',start));
}
function metricNumbers(comparison,field) {
  const row=comparison.match(new RegExp(`<tr data-price-metric="${field}">([\\s\\S]*?)</tr>`));
  assert.ok(row,`missing ${field}`);
  return Array.from(row[1].matchAll(/<td(?: [^>]*)?>([^<]+)/g),cell=>cell[1]);
}

test('제품별 제시가 3안은 캠퍼스·시장 정보·생산에서 같은 당사 원가와 배분 원장으로 비교한다',()=>{
  const s=createGame(42), draft=defaultDecision(s);
  const initial=serialize(s);
  const {revenue,grossProfit}=recommendSalesPrices(s);
  assert.notEqual(revenue.NAND,grossProfit.NAND);
  draft.policy.sales.NAND=-31;
  const unchanged=structuredClone(draft);
  const options=[draft.policy.sales,revenue,grossProfit].map(prices=>projectSales(s,prices).NAND);
  const views=[dashboard(s,draft,'price','NAND','market'),renderPage('market',s,draft,'NAND'),renderPage('production',s,draft,'NAND')];
  for(const view of views) {
    const report=priceComparison(view,'NAND');
    for(const field of ['quantity','remaining','grossProfit','revenue'])
      assert.deepEqual(metricNumbers(report,field),options.map(estimate=>num(estimate[field],1)));
    for(const goal of ['revenue','grossProfit'])
      assert.ok(view.includes(`data-recommend="NAND" data-objective="${goal}"`));
    assert.match(view,/첫 분기는 경쟁사의 초기 할인·할증률/);
  }
  assert.deepEqual(draft,unchanged);
  assert.equal(serialize(s),initial);
});

test('추천안을 적용한 뒤 슬라이더로 수정하면 현재안만 바뀌고 다른 제품 정책은 보존된다',()=>{
  let s=createGame(42);
  s=advance(s,defaultDecision(s),s.quarterIndex);
  const d=defaultDecision(s), otherProducts=[d.policy.sales.DRAM,d.policy.sales.HBM];
  const rec=recommendedSales(s,'grossProfit');
  d.policy.sales.NAND=rec.NAND;
  const applied=renderPage('market',s,d,'NAND');
  assert.match(applied,/data-objective="grossProfit"[^>]+aria-disabled="true"/);
  assert.match(applied,/경쟁사가 직전 분기의 할인·할증률을 유지/);
  assert.equal(metricNumbers(priceComparison(applied,'NAND'),'quantity')[0],num(projectSales(s,rec).NAND.quantity,1));
  d.policy.sales.NAND=rec.NAND===50?49:rec.NAND+1;
  const manual=renderPage('market',s,d,'NAND');
  assert.match(manual,/data-objective="grossProfit"[^>]+aria-disabled="false"/);
  for(const field of ['quantity','revenue','grossProfit','remaining'])
    assert.deepEqual(metricNumbers(priceComparison(applied,'NAND'),field).slice(1),metricNumbers(priceComparison(manual,'NAND'),field).slice(1));
  assert.deepEqual([d.policy.sales.DRAM,d.policy.sales.HBM],otherProducts);
  assert.deepEqual(recommendedSales(s),recommendSalesPrices(s).revenue);
});
