import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, defaultDecision, serialize, restore } from '../src/engine/index.ts';
import { quarterLabel } from '../src/engine/types.ts';
import { executiveBriefing } from '../src/ui/executive-briefing.ts';
import { resultsBoard } from '../src/ui/results-board.ts';
import { handoverMetrics, renderPage } from '../src/ui/pages.ts';
import { choose } from './policies.mjs';

const post=(s,d=defaultDecision(s))=>advance(s,d,s.quarterIndex);
const closeTo=(x,y)=>assert.ok(Math.abs(x-y)<1e-6,`${x} and ${y}`);
const five=['회장(장사지원실)','전략마케팅실장','제조총괄','경영지원총괄','개발담당'];

test('회의는 당시 결산만 사용하며 같은 원장을 다시 보거나 복원해도 발언·발언 순서가 같다',()=>{
  let s=createGame(42),initial;
  assert.equal(executiveBriefing(s,0),null);
  for(let q=0;q<9;q++){
    s=post(s); if(q===1)initial=executiveBriefing(s,q);
  }
  const saved=serialize(s);
  assert.deepEqual(executiveBriefing(restore(saved),1),initial);
  assert.deepEqual(executiveBriefing(s,1),initial);
  assert.equal(serialize(s),saved);
  const oldLedger={history:s.history.slice(0,2),decisions:s.decisions.slice(0,2)};
  assert.deepEqual(executiveBriefing(oldLedger,1),initial);
  assert.deepEqual(initial.voices.map(v=>v.role),five);
  assert.ok(initial.leads.length>=1 && initial.leads.length<=2);
  assert.ok(initial.voices.every(v=>v.speech&&v.evidence));
  assert.match(resultsBoard(s,1).body,/경영회의 전체 회의록 · 5인/);
  assert.doesNotMatch(resultsBoard(s,3,'year').body,/data-council-q/);
  assert.equal(executiveBriefing(s,9),null);
});

test('감산 두 분기 후 제조 발언과 완료된 연구의 착수 시점은 실제 로트·집행 원장과 일치한다',()=>{
  let s=createGame(42),completed;
  for(let q=0;q<10;q++){
    const d=defaultDecision(s);
    if(q===0){d.policy.nandUtil=0;d.research='yield'}
    if(q===1)d.policy.nandUtil=90;
    s=post(s,d);
    if(q===2){
      const voice=executiveBriefing(s,2).voices[2];
      assert.equal(voice.topic,'lag-NAND');
      assert.match(voice.headline,/\+0년 1분기/);
      assert.match(voice.evidence,/NAND 가동률 0%.*NAND 입고 0천/);
      assert.equal(s.history[2].accounts.sasung.ops.completed.NAND,0);
    }
    if(s.history[q].accounts.sasung.ops.researchSpending?.some(r=>r.kind==='yield'&&r.completed))completed=q;
  }
  assert.ok(completed>0);
  const research=executiveBriefing(s,completed).voices[4];
  assert.equal(research.topic,'completed-yield');
  assert.match(research.speech,/\+0년 1분기에 착수/);
  assert.match(research.evidence,/100%/);
  assert.match(research.speech,/고객 인증에 2분기/);
});

test('반복되는 안건은 기록에 남고 주요 발언은 교대한다. 비교하는 재고는 해당 분기 기록이다',()=>{
  let s=createGame(42),met=[];
  for(let q=0;q<12;q++){
    const d=defaultDecision(s);
    if(q===0){d.policy.nandUtil=0;d.research='yield'}
    if(q===2)d.policy.nandUtil=95;
    s=post(s,d); met.push(executiveBriefing(s,q));
  }
  assert.ok(met.some((b,i)=>i>0&&b.voices.some(v=>met[i-1].leads.some(old=>old.topic===v.topic)&&!b.leads.some(lead=>lead.topic===v.topic))));
  const followup=met.find(b=>b.voices[1].topic.startsWith('stock-relief-'));
  assert.ok(followup);
  const earlier=met.slice(Math.max(0,followup.q-2),followup.q).findLast(b=>b.leads.some(v=>v.topic==='stock-NAND'));
  assert.ok(followup.voices[1].speech.includes(quarterLabel(earlier.q)));
  assert.ok(s.history[followup.q].accounts.sasung.inventory.NAND<s.history[earlier.q].accounts.sasung.inventory.NAND);
});

test('여러 분기 이어지는 재고 경고는 악화·회복 전까지 주요 발언을 다시 차지하지 않는다',()=>{
  const initial=post(createGame(42)),base=initial.history[0],order=initial.decisions[0];
  const ledger={history:[],decisions:[]};
  const leadTopics=[];
  for(const [q,stock] of [120,121,124,118,120,182,23].entries()){
    const row=structuredClone(base),a=row.accounts.sasung;
    row.q=q;delete row.forecastRevenue;delete a.people;delete a.liquidity;
    a.notes=[];a.opCash=100;a.operatingProfit=80;a.inventory={DRAM:0,HBM:0,NAND:stock};
    a.ops.opening.dieAfter=0;a.ops.researchSpending=[];a.ops.researchCash=0;
    row.market.sales.sasung.NAND=30;
    ledger.history.push(row);ledger.decisions.push(order);
    const b=executiveBriefing(ledger,q);leadTopics.push(b.leads.map(v=>v.topic));
    if(q===2)assert.equal(b.voices[1].topic,'stock-NAND');
  }
  assert.ok(leadTopics[0].includes('stock-NAND'));
  assert.ok(leadTopics.slice(1,5).every(topics=>!topics.includes('stock-NAND')));
  assert.ok(leadTopics.slice(1,5).some(topics=>topics.length===1));
  assert.ok(leadTopics[5].includes('stock-NAND'));
  assert.ok(leadTopics[6].includes('stock-relief-NAND'));
});

test('구형 원장에 인력·연구 진척·그룹 스냅샷이 없어도 이후 수치로 채우지 않는다',()=>{
  const s=post(createGame(42));
  const a=s.history[0].accounts.sasung;
  delete a.people; delete a.liquidity; delete a.groupClose; delete a.ops.researchSpending;
  s.companies[0].org.trust=12345;
  const brief=executiveBriefing(s,0);
  assert.equal(brief.voices.length,5);
  assert.doesNotMatch(JSON.stringify(brief),/12345|12,345|NaN|undefined/);
});

test('기말 감산의 현금 개선과 차기 공급 감소를 성과표가 함께 기록하며 미래분기를 실행하지 않는다',()=>{
  let s=createGame(11,32);
  for(let q=0;q<30;q++)s=post(s,choose(s,'balanced'));
  const finish=stop=>{let x=s; while(x.status==='playing'){
    const d=choose(x,'balanced');if(stop){d.policy.dramUtil=0;d.policy.nandUtil=0}x=post(x,d);
  }return x};
  const normal=finish(false),cut=finish(true),before=serialize(cut);
  const full=handoverMetrics(normal),h=handoverMetrics(cut),c=cut.companies[0];
  assert.equal(cut.status,'complete');
  assert.ok(c.cash>normal.companies[0].cash);
  assert.ok(h.wipValue<full.wipValue);
  closeTo(h.wipValue,c.ops.wip.reduce((n,l)=>n+l.cost,0));
  closeTo(h.dieValue,c.ops.dieValue);
  closeTo(h.finishedValue,Object.values(c.ops.inventoryValue).reduce((a,b)=>a+b,0));
  closeTo(h.operatingCash,cut.history.slice(-4).reduce((n,r)=>n+r.accounts.sasung.opCash,0));
  assert.equal(h.people.closing,cut.history.at(-1).accounts.sasung.people.closing);
  assert.deepEqual(h.pipeline.map(r=>r.q),[32,33,34]);
  assert.ok(h.pipeline.every(r=>r.finished.DRAM===0&&r.finished.NAND===0));
  assert.ok(full.pipeline[0].finished.DRAM>0&&full.pipeline[1].finished.NAND>0);
  assert.equal(h.pipeline[0].additionalStacks,0);
  assert.ok(h.pipeline[1].additionalStacks>0);
  for(const q of [30,31])assert.deepEqual(normal.history[q].market.sales.sasung,cut.history[q].market.sales.sasung);
  const page=renderPage('report',cut,defaultDecision(cut));
  for(const label of ['최근 4분기','매출 점유율','재공품 장부가','패키징 대기 HBM 다이 장부가','숙련 인원','추가 HBM 예상'])assert.ok(page.includes(label));
  assert.equal(serialize(cut),before);
});

test('유동성 경고·퇴출 분기의 제시가, 실현 ASP, 판매량, 설비 고정현금비는 같은 분기 원장만 사용한다',()=>{
  let s=createGame(42);
  while(s.status==='playing'){
    const d=defaultDecision(s);d.policy.sales={DRAM:50,HBM:50,NAND:50};s=post(s,d);
  }
  assert.equal(s.status,'insolvent');
  assert.doesNotMatch(resultsBoard(s,0).body,/data-crisis-q/);
  const stress=s.history.find(r=>r.accounts.sasung.liquidity.stressQuarters===1);
  const last=s.history.at(-1);
  assert.ok(stress.q<last.q);
  const fmt=(x,d)=>x.toLocaleString('ko-KR',{maximumFractionDigits:d});
  for(const r of [stress,last]){
    const a=r.accounts.sasung,html=resultsBoard(s,r.q).body;
    const section=html.split('<h3>당사 유동성</h3>')[1].split('</section>')[0];
    assert.ok(section.includes(`data-crisis-q="${r.q}"`));
    assert.ok(section.includes(`미사용 신용한도</dt><dd>${fmt(a.liquidity.remainingCredit,1)}억 원`));
    assert.ok(section.includes(`설비 고정 현금비</dt><dd>${fmt(a.ops.fixedCash-a.ops.carryingCash,1)}억 원`));
    for(const p of ['DRAM','HBM','NAND']){
      const sold=r.market.sales.sasung[p],offer=r.market.quotes[p]*1.5,asp=r.market.byProductRevenue.sasung[p]/sold;
      assert.ok(section.includes(`<th scope="row">${p}</th><td>${fmt(offer,2)}</td><td>${fmt(asp,2)}</td><td>${sold>0&&sold<.005?'0.01 미만':fmt(sold,2)}</td>`));
    }
  }
  // A pre-liquidity ledger still identifies default by negative closing cash.
  delete last.accounts.sasung.liquidity;delete last.accounts.sasung.ops.carryingCash;
  delete last.market.quotes.NAND;last.market.sales.sasung.NAND=0;last.market.byProductRevenue.sasung.NAND=0;
  const old=resultsBoard(s,last.q).body.split('<h3>당사 유동성</h3>')[1].split('</section>')[0];
  assert.match(old,/미사용 신용한도<\/dt><dd>미기록/);
  assert.match(old,/설비 고정 현금비<\/dt><dd>미기록/);
  assert.match(old,/NAND<\/th><td>미기록<\/td><td>거래 없음<\/td><td>0<\/td>/);
});
