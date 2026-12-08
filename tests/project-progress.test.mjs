import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { activeResearch } from '../src/engine/operations.ts';
import { toggleProject } from '../src/engine/types.ts';
import { dashboard } from '../src/ui/dashboard.ts';
import { investmentDialog, renderPage } from '../src/ui/pages.ts';
import { constructionTrack, projectTracks, researchTrack } from '../src/ui/project-progress.ts';

function bars(html) {
  const matches = [...html.matchAll(/role="progressbar" aria-label="([^"]+)" [^>]*aria-valuenow="([\d.]+)"><i style="width:([\d.]+)%"/g)];
  for (const [,label,value,width] of matches) {
    assert.equal(width,value,label);
    assert(+value>=0 && +value<=100,label);
  }
  return matches.map(([,label,value])=>[label,Number(value)]);
}

test('공사는 분할금 액수 대신 납부 단계로 표시하고, 미납 시 가동 일정만 늦춘다',()=>{
  const s=createGame(42), p=s.companies[0].ops.projects[0];
  assert.equal(p.paid/p.total, .65);
  const initial=constructionTrack(p,0), delayed=constructionTrack({...p,delay:1},1);
  assert.equal(initial.percent,62.5);
  assert.equal(delayed.percent,initial.percent);
  assert.match(initial.status,/5\/8단계 · \+0년 4분기 가동 예정/);
  assert.match(delayed.status,/\+1년 1분기 가동 예정 · 누적 지연 1분기/);
  assert.equal(researchTrack({kind:'nand',started:0,total:230,paid:229.99,progress:99.99,target:100}).percent,99.9);
});

test('미확정 안은 0%로 구분하고 동시 착공·병행 연구를 메인과 시설, 계획 창, 투자 원장에 표시한다',()=>{
  const s=createGame(42), d=defaultDecision(s);
  d.responses[s.companies[0].org.directives.find(x=>x.kind==='budget').id]='amend';
  for (const k of ['fab','packaging']) toggleProject(d,'investment',k);
  for (const k of ['yield','stack','nand']) toggleProject(d,'research',k);
  const original=serialize(s);
  for (const html of [dashboard(s,d,'supply'),investmentDialog(s,d).body,renderPage('investment',s,d)]) {
    const rows=bars(html);
    assert.equal(rows.filter(([label,value])=>label.includes('분기 확정 전')&&value===0).length,5);
    assert(rows.some(([label,value])=>label.includes('취임 전 착공')&&value===62.5));
  }
  assert.equal(serialize(s),original);
  const after=advance(s,d,0), next=defaultDecision(after);
  const projects=after.companies[0].ops;
  const expected=[75,12.5,25,...activeResearch(projects).map(r=>Number((100*r.progress/r.target).toFixed(1)))].sort();
  for (const html of [dashboard(after,next,'supply'),dashboard(after,next,'supply','DRAM','construction'),
      dashboard(after,next,'supply','DRAM','research'),investmentDialog(after,next).body]) {
    assert.deepEqual(bars(html).map(([,value])=>value).sort(),expected);
    assert.doesNotMatch(html,/분기 확정 전[^<]*<\/b>/);
  }
  const ledger=renderPage('investment',after,next);
  assert.match(ledger,/1 \/ 4회 납부 · 25%<span class="project-rail construction"/);
  assert.equal(bars(ledger).filter(([label])=>label.includes('연구 중')).length,3);
});

test('이번에 끝난 공사와 연구는 한 분기 동안 100%로 남고, 다음 분기부터 현황판에서 빠진다',()=>{
  let s=createGame(42);
  const d=defaultDecision(s);
  toggleProject(d,'research','nand');
  s=advance(s,d,0);
  const done=[];
  for(let i=0;i<7;i++){
    const tracks=projectTracks(s,defaultDecision(s));
    for (const t of tracks.filter(t=>t.percent===100)) done.push(t.kind);
    s=advance(s,defaultDecision(s),s.quarterIndex);
  }
  assert.deepEqual(done.sort(),['fab','nand']);
  assert.equal(projectTracks(s,defaultDecision(s)).length,0);
});
