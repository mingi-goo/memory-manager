import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, defaultDecision } from '../src/engine/index.ts';
import { campaignMetrics, campaignScore } from '../src/ui/end-score.ts';
import { renderPage } from '../src/ui/pages.ts';
import { choose } from './policies.mjs';

function fixture(rows){
  const s=createGame(42,32);
  s.history=rows.map((values,q)=>({q,accounts:Object.fromEntries(Object.entries(values).map(([id,[profit,revenue]])=>[id,{operatingProfit:profit,revenue}]))}));
  s.status='complete';
  return s;
}
const firm=(view,id)=>view.firms.find(f=>f.id===id);

test('32분기 실제 원장의 누적 이익·가중 이익률을 집계하고 조회는 저장 상태를 바꾸지 않는다',()=>{
  let s=createGame(42,32);
  while(s.status==='playing')s=advance(s,choose(s,'balanced'),s.quarterIndex);
  assert.equal(s.history.length,32);
  const before=JSON.stringify(s),b=campaignMetrics(s);
  for(const c of s.companies){
    const expected=s.history.reduce((n,h)=>n+(h.accounts[c.id]?.operatingProfit??0),0);
    assert.equal(firm(b,c.id).profit,expected);
  }
  const peerOp=s.history.reduce((n,h)=>n+h.accounts.kynix.operatingProfit+h.accounts.nanocron.operatingProfit,0);
  const peerRev=s.history.reduce((n,h)=>n+h.accounts.kynix.revenue+h.accounts.nanocron.revenue,0);
  assert.ok(Math.abs(b.peerMargin-100*peerOp/peerRev)<1e-9);
  assert.equal(b.profitGap,b.own.profit-b.bestPeer.profit);
  assert.equal(b.firms.length,6);
  const html=renderPage('report',s,defaultDecision(s));
  assert.match(html,/CEO 경영 성적표/);
  assert.match(html,/잔여 설비 투자 약정/);
  assert.match(html,/누적 영업현금/);
  assert.equal(JSON.stringify(s),before);
});

test('경쟁사도 적자일 때 나눗셈 대신 이익 차이를 쓰고 동점은 공동 순위로 표시한다',()=>{
  const s=fixture([{sasung:[-100,500],kynix:[-100,400],nanocron:[-200,100]}]);
  const b=campaignMetrics(s);
  assert.equal(b.own.rank,1);
  assert.equal(b.own.tied,true);
  assert.equal(firm(b,'nanocron').rank,3);
  assert.equal(b.profitGap,0);
  assert.equal(b.peerMargin,-60);
  assert.equal(b.marginGap,40);
  assert.match(campaignScore(s),/완주 · 누적 적자/);
  assert.match(campaignScore(s),/공동 1위/);
  assert.doesNotMatch(campaignScore(s),/승리|우승/);
  s.history[0].accounts.kynix.operatingProfit=-50;
  assert.equal(campaignMetrics(s).profitGap,-50);
});

test('무매출 이익률은 계산하지 않고 첫 판매 전 후발업체는 순위에서 제외한다',()=>{
  const s=fixture([{sasung:[-100,0],kynix:[-50,0],hmtc:[0,0]}]);
  s.companies.find(c=>c.id==='hmtc').active=true;
  const b=campaignMetrics(s);
  assert.equal(b.own.margin,null);
  assert.equal(b.peerMargin,null);
  assert.equal(b.marginGap,null);
  assert.equal(firm(b,'hmtc').rank,null);
  assert.equal(firm(b,'hmtc').status,'첫 판매 전');
  const html=campaignScore(s);
  assert.doesNotMatch(html,/NaN|Infinity/);
  assert.match(html,/계산 불가/);
});

test('중도 진입은 준비 기간 적자를 포함하며 퇴출 회사의 과거 손익도 비교에 남긴다',()=>{
  const s=fixture([
    {sasung:[10,100],kynix:[30,100],hmtc:[-80,0]},
    {sasung:[20,100],hmtc:[20,60]}
  ]);
  s.companies.find(c=>c.id==='hmtc').active=true;
  s.companies.find(c=>c.id==='kynix').active=false;
  const b=campaignMetrics(s);
  assert.equal(firm(b,'hmtc').profit,-60);
  assert.equal(firm(b,'hmtc').eligible,true);
  assert.equal(firm(b,'kynix').status,'영업 중단');
  assert.equal(firm(b,'kynix').rank,1);
  assert.equal(b.own.tied,true);
  assert.equal(b.rankedCount,3);
});

test('누적 흑자 1위라도 지급불능이면 경영 중단으로 표시한다',()=>{
  const s=fixture([{sasung:[300,1000],kynix:[100,1000],nanocron:[-20,1000]}]);
  s.status='insolvent';
  const html=campaignScore(s);
  assert.match(html,/경영 중단 · 성과 기록/);
  assert.match(html,/중도 종료 기록은 완주 기록과 구분/);
  assert.doesNotMatch(html,/완주 · 누적 흑자|승리|우승/);
  s.status='complete';
  s.history[0].accounts.sasung.operatingProfit=0;
  assert.match(campaignScore(s),/완주 · 손익분기/);
});

test('결산 전에는 빈 순위를 처리하며 회사명 HTML을 이스케이프한다',()=>{
  const s=createGame(42);
  s.companies[0].name='<script>bad</script>';
  const b=campaignMetrics(s);
  assert.equal(b.own.rank,null);
  assert.equal(b.profitGap,null);
  assert.match(campaignScore(s),/결산 전/);
  assert.doesNotMatch(campaignScore(s),/<script>/);
});

test('이관한 장부의 비교 기준에는 실제 분기별 결산 엔진을 표시한다',()=>{
  const s=fixture(Array.from({length:8},()=>({sasung:[30,100],kynix:[20,100]})));
  s.v041Quarters=8;
  assert.match(campaignScore(s),/결산 엔진 0\.4\.1</);
  s.v04Quarters=3;s.v041Quarters=6;
  assert.match(campaignScore(s),/결산 엔진 0\.4\.0 \(3분기\) → 0\.4\.1 \(3분기\) → 0\.5\.0 \(2분기\)/);
});
