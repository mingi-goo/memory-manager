import test from 'node:test';
import assert from 'node:assert/strict';
import {advance,createGame,defaultDecision,serialize} from '../src/engine/index.ts';
import {dashboard,mobileExecutiveBrief} from '../src/ui/dashboard.ts';

const next=s=>advance(s,defaultDecision(s),s.quarterIndex);

test('모바일 첫 보고는 시드 42의 실제 NAND 재고·시차를 설명하고 같은 재고를 조절하는 버튼을 지도 앞에 둔다',()=>{
  const s=createGame(42),d=defaultDecision(s),before=serialize(s),b=mobileExecutiveBrief(s,d);
  assert.equal(b.role,'제조총괄');
  assert(b.message.includes(s.companies[0].ops.inventory.NAND.toFixed(1)+'천 단위'));
  assert.match(b.message,/두 분기 뒤 입고/);
  assert.equal(b.action.attributes['data-action'],'directive-work');
  assert.equal(b.action.attributes['data-product'],'NAND');
  assert.equal(b.action.attributes['data-route'],'production');
  const html=dashboard(s,d,'supply');
  assert(html.indexOf('class="camp-mobile-brief"')<html.indexOf('class="camp-map-frame"'));
  assert.equal((html.match(/class="camp-mobile-brief"/g)??[]).length,1);
  assert.match(html,/aria-labelledby="camp-mobile-speaker camp-mobile-action" aria-describedby="camp-mobile-message"/);
  assert.match(html,/aria-controls="campus-inspector"/);
  assert.equal(serialize(s),before);
});

test('같은 마감이면 강제 한도를 우선하며 미응답 지시 버튼은 그 지시의 고유 ID에 연결한다',()=>{
  const s=next(createGame(42)),c=s.companies[0],d=defaultDecision(s);
  const hard=c.org.directives.find(m=>m.hard),soft=c.org.directives.find(m=>!m.hard);
  soft.deadline=s.quarterIndex;hard.deadline=s.quarterIndex;
  c.org.directives=[soft,hard];
  const b=mobileExecutiveBrief(s,d);
  assert.equal(b.action.attributes['data-action'],'directives');
  assert.equal(b.action.attributes['data-id'],hard.id);
  assert.match(b.message,/이번 분기 마감/);
  d.responses[hard.id]='accept';
  const second=mobileExecutiveBrief(s,d);
  assert.equal(second.action.attributes['data-id'],soft.id);
});

test('4분기 보고는 누적 실적과 연례 결정에 연결하고 완주·지급불능 뒤에는 성과표만 연다',()=>{
  let s=createGame(42,32);
  while(s.quarterIndex<3)s=next(s);
  const y=mobileExecutiveBrief(s,defaultDecision(s));
  assert.equal(y.action.attributes['data-action'],'annual');
  assert.match(y.message,/앞선 세 분기/);
  assert.equal(y.role,'경영지원총괄');
  while(s.status==='playing')s=next(s);
  assert.equal(s.status,'complete');
  const done=mobileExecutiveBrief(s,defaultDecision(s));
  assert.equal(done.action.attributes['data-page'],'report');
  assert.match(done.message,/32분기/);
  const failed={...s,status:'insolvent'};
  const stopped=mobileExecutiveBrief(failed,defaultDecision(failed));
  assert.equal(stopped.action.attributes['data-page'],'report');
  assert.match(stopped.message,/필수 지출/);
});
