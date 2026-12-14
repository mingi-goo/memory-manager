import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, defaultDecision } from '../src/engine/index.ts';
import { publicResults, resultsBoard } from '../src/ui/results-board.ts';

function play(n){
  let s=createGame(42,60);
  for(let i=0;i<n;i++)s=advance(s,defaultDecision(s),i);
  return s;
}
const firm=(board,id)=>board.firms.find(f=>f.id===id);
const shareHtml=(s,q,scope='quarter')=>resultsBoard(s,q,scope).body.split('<table class="rb-table rb-share">')[1].split('</table>')[0];

test('분기 판매량 점유율 증감은 분기별 제품 전체 출하량을 각각 분모로 쓴다',()=>{
  const s=play(2);
  const [a,b]=s.history;
  a.market.sold.NAND=100;b.market.sold.NAND=200;
  a.market.sales.sasung.NAND=20;b.market.sales.sasung.NAND=60;
  a.market.sales.kynix.NAND=40;b.market.sales.kynix.NAND=68;
  a.market.brandSales.liquidigm.NAND=14;b.market.brandSales.liquidigm.NAND=24;
  const view=publicResults(s,1), html=shareHtml(s,1);
  assert.ok(Math.abs(firm(view,'sasung').shareChange.NAND-10)<1e-8);
  assert.ok(Math.abs(firm(view,'kynix').shareChange.NAND+6)<1e-8);
  assert.equal(firm(view,'sasung').sales.NAND,60);
  assert.ok(!firm(view,'liquidigm'));
  assert.match(html,/30%<\/b><span class="rb-change rb-change-up">\+10.0%p<\/span><small>60천/);
  assert.match(html,/34%<\/b><span class="rb-change rb-change-down">−6.0%p<\/span><small>68천/);
});

test('첫 분기와 무거래는 증감을 만들지 않으며 신규 진입 및 출하 중단은 0점유율에서 비교한다',()=>{
  const s=play(10);
  assert.deepEqual(firm(publicResults(s,0),'sasung').shareChange,{});
  assert.doesNotMatch(shareHtml(s,0),/rb-change/);
  assert.doesNotMatch(shareHtml(s,3,'year'),/rb-change/);
  s.history[7].market.sold.HBM=0;
  const entry=s.history[8];
  assert.ok(entry.accounts.hmtc);
  const report=publicResults(s,8);
  assert.equal(firm(report,'sasung').shareChange.HBM,undefined);
  const newShare=100*entry.market.sales.hmtc.NAND/entry.market.sold.NAND;
  assert.ok(Math.abs(firm(report,'hmtc').shareChange.NAND-newShare)<1e-8);
  assert.match(shareHtml(s,8),/비교 불가/);
  const next=s.history[9];
  delete next.accounts.hmtc;
  delete next.market.sales.hmtc;
  const exited=firm(publicResults(s,9),'hmtc');
  assert.equal(exited.status,'영업 중단');
  assert.ok(exited.shareChange.NAND<0);
  next.market.sold.DRAM=0;
  assert.equal(firm(publicResults(s,9),'sasung').shareChange.DRAM,undefined);
  assert.match(shareHtml(s,9),/거래 없음/);
});

test('선택한 분기까지의 최신 연말 공시 현금·기준일만 표시하며 중도 진입·퇴출과 과거 조회를 구분한다',()=>{
  const s=play(13);
  const id='kynix';
  s.history[3].accounts[id].cash=12345;
  s.history[4].accounts[id].cash=23456;
  s.history[4].accounts[id].debt=34567;
  s.history[4].accounts[id].subsidy=45678;
  s.history[7].accounts[id].cash=56789;
  let b=publicResults(s,2);
  assert.equal(firm(b,id).disclosedCash,null);
  assert.doesNotMatch(resultsBoard(s,2).body,/최근 공시 현금/);
  b=publicResults(s,4);
  assert.deepEqual(firm(b,id).disclosedCash,{q:3,cash:12345});
  assert.equal(firm(b,id).cash,null);assert.equal(firm(b,id).debt,null);
  const html=resultsBoard(s,4).body;
  assert.match(html,/최근 공시 현금/);
  assert.match(html,/12,345<small>\+0년 4분기 말/);
  assert.doesNotMatch(html,/23,456|34,567|45,678|56,789/);
  assert.deepEqual(firm(publicResults(s,7),id).disclosedCash,{q:7,cash:56789});
  assert.ok(s.history[6].accounts.hmtc);
  assert.equal(firm(publicResults(s,6),'hmtc').disclosedCash,null);
  delete s.history[11].accounts[id];
  const stale=firm(publicResults(s,12),id).disclosedCash;
  assert.deepEqual(stale,{q:7,cash:56789});
  assert.match(resultsBoard(s,12).body,/56,789<small>\+1년 4분기 말/);
  assert.doesNotMatch(resultsBoard(s,7,'year').body,/최근 공시 현금/);
});
