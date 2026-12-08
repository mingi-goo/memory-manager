import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { finalScore } from '../src/engine/final-score.ts';
import { renderPage } from '../src/ui/pages.ts';
import { resultsBoard } from '../src/ui/results-board.ts';
import { choose } from './policies.mjs';

function finish(length) {
  let s=createGame(11,length);
  while(s.status==='playing')s=advance(s,choose(s,'balanced'),s.quarterIndex);
  return s;
}

test('32·60분기 완주의 최종 결산과 성과표가 같은 총점, 4개 항목과 배점·근거를 표시한다',()=>{
  for(const length of [32,60]){
    const s=finish(length),q=s.history.at(-1).q,before=serialize(s);
    assert.equal(s.status,'complete');
    const score=finalScore(s);
    const last=resultsBoard(s,q),earlier=resultsBoard(s,q-1),annual=resultsBoard(s,q,'year');
    const report=renderPage('report',s,defaultDecision(s));
    const number=`aria-label="100점 만점에 ${score.total}점"`;
    assert.ok(last.body.includes(number));
    assert.ok(report.includes(number));
    assert.ok(report.indexOf('data-score-view="full"')<report.indexOf('class="mm-box mm-end-score"'));
    assert.match(last.foot,/data-page="report"/);
    assert.match(report,/전체 회사 누적 경영 성적/);
    assert.match(report,/항목별 배점과 계산식/);
    assert.doesNotMatch(earlier.body+annual.body,/data-score-view=/);
    for(const component of score.components){
      assert.ok(report.includes(`data-score-component="${component.id}"`));
      assert.ok(report.includes(`max="${component.max}" value="${component.points}"`));
      for(const item of component.evidence)assert.ok(report.includes(`<dt>${item.label}</dt>`));
    }
    assert.equal(serialize(s),before);
  }
});

test('진행 중에는 종합점수가 없고, 조기 지급불능은 경영한 분기 수와 감점·상한을 표시한다',()=>{
  let s=createGame(42,32);
  const c=s.companies[0];
  c.cash=0;
  c.debt=c.org.creditLimit;
  const first=renderPage('report',s,defaultDecision(s));
  assert.doesNotMatch(first,/data-score-view=/);
  while(s.status==='playing'){
    const d=defaultDecision(s);
    d.policy.sales={DRAM:50,HBM:50,NAND:50};
    s=advance(s,d,s.quarterIndex);
    if(s.status==='playing')assert.doesNotMatch(resultsBoard(s,s.history.at(-1).q).body,/data-score-view=/);
  }
  assert.equal(s.status,'insolvent');
  assert.equal(s.history.length,1);
  const score=finalScore(s);
  const last=resultsBoard(s,s.history.at(-1).q);
  const report=renderPage('report',s,defaultDecision(s));
  const a=s.history[0].accounts.sasung;
  const average=(a.payroll+a.ops.fixedCash).toLocaleString('ko-KR',{maximumFractionDigits:1});
  assert.match(report,/<dt>비용 집계 기간<\/dt><dd>1분기<\/dd>/);
  assert.ok(report.includes(`<dt>급여·고정 현금비 분기평균</dt><dd>${average} 억 원</dd>`));
  for(const html of [last.body,report]){
    assert.ok(html.includes(`${s.history.length} / ${s.campaignLength}분기 결산`));
    assert.ok(html.includes(`항목 합계 ${score.subtotal}점`));
    assert.ok(html.includes(`상한 ${score.adjustment.cap}점`));
    assert.ok(html.includes(`100점 만점에 ${score.total}점`));
  }
});
