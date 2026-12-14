import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, createGame, restore, serialize } from '../src/engine/index.ts';
import { campaignMetrics } from '../src/engine/campaign-metrics.ts';
import { finalScore } from '../src/engine/final-score.ts';
import { choose } from './policies.mjs';

const part=(score,id)=>score.components.find(c=>c.id===id);
const datum=(score,id,label)=>part(score,id).evidence.find(e=>e.label===label)?.value;
const book=(revenue,operatingProfit,values={})=>({revenue,operatingProfit,cash:270,debt:20,payroll:5,ops:{fixedCash:35},...values});
function closing(rows,length=32){
  const s=createGame(42,length);
  s.history=rows.map((accounts,q)=>({q,accounts}));
  s.quarterIndex=Math.max(0,s.history.length-1);
  s.status=s.history.length===length?'complete':'insolvent';
  const company=s.companies.find(c=>c.id==='sasung');
  company.ops.projects=[];
  company.org.awards=[];
  return s;
}
const period=(length,accounts)=>Array.from({length},()=>structuredClone(accounts));
const fingerprint=s=>JSON.stringify(s);
test('마지막 흑자 연도 성과 배분, 기술 단계와 신뢰를 독립적으로 채점한다',()=>{
  const s=closing(period(32,{sasung:book(100,20),kynix:book(100,20)}));
  const c=s.companies[0];
  c.org.awards=[{profitBeforeBonus:100,bonusPercent:0,awarded:0,paid:0}];
  c.org.trust=0;
  const before=finalScore(s);
  c.org.awards[0].bonusPercent=5;
  c.org.awards[0].awarded=5;
  c.org.trust=100;
  c.ops.tech={yield:5,stack:5,nand:5};
  const after=finalScore(s);
  assert.equal(part(after,'people').points-part(before,'people').points,2);
  assert.equal(part(after,'technology').points-part(before,'technology').points,10);
  assert.equal(part(after,'trust').points-part(before,'trust').points,5);
  c.org.awards=[{profitBeforeBonus:-100,bonusPercent:0,awarded:0,paid:0}];
  assert.equal(part(finalScore(s),'people').points,part(after,'people').points);
  s.status='dismissed';
  assert.equal(finalScore(s).adjustment.reason,'CEO 해임');
  assert.ok(finalScore(s).total<=39);
});
function assertReconciles(score){
  assert.equal(score.max,100);
  assert.deepEqual(score.components.map(x=>x.max),[30,20,15,15,10,5,5]);
  assert.equal(score.subtotal,score.components.reduce((n,c)=>n+c.points,0));
  assert.equal(score.total,score.subtotal+(score.adjustment?.points??0));
  for(const c of score.components){
    assert(Number.isInteger(c.points)&&c.points>=0&&c.points<=c.max);
    for(const e of c.evidence)assert(typeof e.value!=='number'||Number.isFinite(e.value));
  }
  assert(Number.isInteger(score.total)&&score.total>=0&&score.total<=100);
}

test('완주 산식은 일곱 정수 항목과 근거가 일치하고 지급 의무를 중복 차감하지 않는다',()=>{
  const s=closing(period(32,{sasung:book(100,20),kynix:book(100,10),nanocron:book(200,1)}));
  const own=s.companies[0];
  own.ops.projects=[{total:100,paid:40,ready:null},{total:800,paid:800,ready:1}];
  own.org.awards=[{awarded:50,paid:20},{awarded:45,paid:45}];
  const state=fingerprint(s),score=finalScore(s);
  assertReconciles(score);
  assert.deepEqual(score.components.map(c=>c.points),[23,13,8,8,0,5,3]);
  assert.equal(score.total,60);
  assert.equal(score.adjustment,null);
  assert.equal(datum(score,'competitiveness','비교 경쟁사'),'Kynix 그룹');
  assert.equal(datum(score,'liquidity','의무 차감 후 현금'),160);
  assert.equal(datum(score,'liquidity','급여·고정 현금비 분기평균'),40);
  assert.equal(datum(score,'liquidity','비용 집계 기간'),4);
  assert.equal(datum(score,'liquidity','비용 충당 가능 기간'),4);
  assert.equal(fingerprint(s),state);
  assert.deepEqual(finalScore(s),score);
});

test('최고 경쟁사는 성적표의 같은 집계값을 사용하며 퇴출·거래 전 손익·자회사 매출을 올바로 처리한다',()=>{
  const rows=period(32,{sasung:book(100,10),kynix:book(100,-1),nanocron:book(100,-2)});
  rows[0].gxmt=book(0,-50);
  rows[1].gxmt=book(100,100);
  rows[0].hmtc=book(0,500);
  const s=closing(rows);
  const subsidiary={...s.companies[0],id:'liquidigm',name:'Liquidigm'};
  s.companies.push(subsidiary);
  for(const row of s.history)row.accounts.liquidigm=book(250,500);
  const base=campaignMetrics(s),score=finalScore(s);
  assert.equal(base.bestPeer.id,'gxmt');
  assert.equal(datum(score,'competitiveness','경쟁사 누적 영업이익'),50);
  assert.equal(datum(score,'competitiveness','이익 격차'),base.profitGap);
  assert.equal(datum(score,'share','산업 매출'),1200);
});

test('이미 확정된 최근 네 분기만 비용과 점유율에 쓰며 짧은 캠페인은 실제 원장 수로 나눈다',()=>{
  const recent={sasung:book(20,0),kynix:book(60,0)};
  const prior={sasung:book(100000,-5,{payroll:50000}),kynix:book(1,0)};
  const long=finalScore(closing([...period(28,prior),...period(4,recent)]));
  const short=finalScore(closing(period(2,recent)));
  for(const score of [long,short]){
    assert.equal(datum(score,'liquidity','급여·고정 현금비 분기평균'),40);
    assert.equal(datum(score,'share','매출 점유율'),25);
  }
  assert.equal(datum(long,'share','산업 매출'),320);
  assert.equal(datum(short,'share','산업 매출'),160);
  assert.equal(datum(short,'liquidity','비용 집계 기간'),2);
});

test('이익 격차는 시장 내 두 회사 중 큰 누적 매출로 표준화하고 ±20%에서 점수를 제한한다',()=>{
  for(const [ownProfit,expected] of [[-100,0],[-20,0],[-10,4],[20,15],[40,23],[60,30],[80,30]]){
    const s=closing(period(32,{sasung:book(100,ownProfit),kynix:book(200,20)}));
    const score=finalScore(s);
    assert.equal(part(score,'competitiveness').points,expected);
    assert.equal(datum(score,'competitiveness','비교 기준 매출'),6400);
    assertReconciles(score);
  }
});

test('비교사·매출·분기 비용 부재는 산정 불가 근거로 표시하고 현금 부족을 양의 충당 기간으로 처리하지 않는다',()=>{
  const s=closing(period(32,{sasung:book(0,-10,{ops:{fixedCash:0},payroll:0,cash:0,debt:100})}));
  const score=finalScore(s);
  assertReconciles(score);
  assert.equal(score.total,8);
  assert.equal(part(score,'liquidity').points,0);
  assert.equal(datum(score,'competitiveness','비교 경쟁사'),null);
  assert.equal(datum(score,'margin','누적 영업이익률'),null);
  assert.equal(datum(score,'share','매출 점유율'),null);
  assert.equal(datum(score,'liquidity','비용 충당 가능 기간'),null);
  assert.equal(datum(score,'liquidity','의무 차감 후 현금'),-100);
  s.history.at(-1).accounts.sasung.ops.fixedCash=10;
  assert.equal(datum(finalScore(s),'liquidity','비용 충당 가능 기간'),0);
  assert.equal(finalScore(closing([])).total,0);
});

test('지급불능 점수는 완주 분모의 진행률과 39점 상한을 모두 적용하고 조정액으로 대사한다',()=>{
  const accounts={sasung:book(100,60,{cash:20000,debt:0}),kynix:book(70,1)};
  for(const length of [32,60]){
    for(let q=1;q<=length;q++){
      const s=closing(period(q,accounts),length);
      s.status='insolvent';
      s.companies[0].ops.tech={yield:5,stack:5,nand:5};
      s.companies[0].org.trust=100;
      const result=finalScore(s);
      assertReconciles(result);
      assert.equal(result.subtotal,100);
      assert.equal(result.total,Math.min(39,Math.round(100*q/length)));
      assert.equal(result.adjustment.completionRatio,q/length);
      assert.equal(result.adjustment.cap,39);
    }
  }
});

test('실제 32·60분기 캠페인의 조회는 진행 중 잠기고 종료 시 결산 재생·복원과 일치한다',()=>{
  for(const length of [32,60]){
    let s=createGame(41,length);
    while(s.status==='playing'){
      assert.equal(finalScore(s),null);
      s=advance(s,choose(s,'balanced'),s.quarterIndex);
    }
    const before=serialize(s),score=finalScore(s);
    assert.equal(s.status,'complete');
    assertReconciles(score);
    assert.equal(score.quarters,length);
    assert.deepEqual(finalScore(restore(before)),score);
    assert.equal(serialize(s),before);
  }
});
