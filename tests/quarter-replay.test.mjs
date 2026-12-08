import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame,advance,defaultDecision,serialize} from '../src/engine/index.ts';
import {quarterScenes,replayMarkup,playQuarterReplay,replayPreference,setReplayPreference} from '../src/ui/quarter-replay.ts';
import {executiveBriefing} from '../src/ui/executive-briefing.ts';
import {resultsBoard} from '../src/ui/results-board.ts';
const post=(s,d=defaultDecision(s))=>advance(s,d,s.quarterIndex);

test('결산 연출은 실제로 완성된 과거 로트·판매만 움직이고 현재 정책과 이후 분기를 참조하지 않는다',()=>{
  let s=createGame(42);const d=defaultDecision(s);d.policy.dramUtil=0;d.policy.nandUtil=0;
  s=post(s,d);const before=serialize(s),row=s.history[0],first=quarterScenes(row);
  assert.ok(first.incoming&&first.shipping);
  assert.ok(first.phases[0].lines.every(l=>l.includes('취임 전')));
  assert.ok(first.phases[2].lines.some(l=>l.includes('신규 웨이퍼 투입 0장')));
  const html=replayMarkup(first,'normal',false);
  assert.ok(first.phases.flatMap(p=>p.lines).every(l=>html.includes(l)));
  assert.equal(serialize(s),before);
  for(let q=1;q<5;q++)s=post(s);
  assert.deepEqual(quarterScenes(s.history[0]),first);
  assert.ok(!quarterScenes(s.history[2]).phases[0].lines.some(l=>/^NAND /.test(l)));
});

test('완납·공사비 지급과 실제 설비 가동 시점의 램프·정격을 구별하고 구형 원장에 준공을 만들지 않는다',()=>{
  let s=createGame(42);const d=defaultDecision(s);d.investment='packaging';s=post(s,d);
  for(let q=1;q<=4;q++)s=post(s);
  assert.equal(quarterScenes(s.history[2]).commissioning,false);
  assert.ok(s.history[2].accounts.sasung.ops.notes.some(n=>n.includes('마지막 투자대금')));
  const fab=quarterScenes(s.history[3]);assert.equal(fab.commissioning,true);
  assert.ok(fab.phases[2].lines.some(n=>n.includes('DRAM 팹')&&n.includes('9.5천 장 / 정격 38천 장')));
  assert.ok(!fab.phases[2].lines.some(n=>n.includes('패키징 가동 시작')));
  const install=quarterScenes(s.history[4]);assert.ok(install.phases[2].lines.some(n=>n.includes('패키징 가동 시작')&&n.includes('9천 스택 / 정격 9천 스택')));
  const old=structuredClone(s.history[3]);delete old.accounts.sasung.ops.opening.commissioned;
  assert.equal(quarterScenes(old).commissioning,false);
});

test('운반할 자재와 체결 판매가 없으면 이동을 멈추고 인력·현금·납품 사유를 실제 결산으로 표시한다',()=>{
  const s=post(createGame(42)),row=structuredClone(s.history[0]),a=row.accounts.sasung;
  const zero={DRAM:0,HBM:0,NAND:0};a.ops.completed=zero;a.ops.opening.receivedDies=0;a.inventory=zero;row.market.sales.sasung=zero;
  a.people.staffing=.75;a.people.closing=900;a.people.target=1200;a.ops.notes=['가용 현금에 맞춰 신규 웨이퍼 투입을 줄였습니다.'];
  const scene=quarterScenes(row);
  assert.ok(!scene.incoming&&!scene.shipping&&!scene.commissioning);
  assert.match(scene.phases[0].lines.join(''),/입고 대기/);
  assert.match(scene.phases[1].lines.join(''),/완제품이 없어 차량 대기/);
  assert.match(scene.phases[2].lines.join(''),/자금 부족/);assert.match(scene.phases[2].lines.join(''),/1,200명 중 900명/);
  a.inventory={DRAM:20,HBM:3,NAND:15};assert.match(quarterScenes(row).phases[1].lines.join(''),/판매 체결 0건/);
});

test('연출을 끄면 DOM 없이 완료되고 다시 켜도 경제 상태를 변경하지 않는다',async()=>{
  const s=post(createGame(42)),before=serialize(s);
  setReplayPreference('off');assert.equal(replayPreference(),'off');await playQuarterReplay(s.history[0]);
  setReplayPreference('fast');assert.equal(replayPreference(),'fast');setReplayPreference('bogus');assert.equal(replayPreference(),'fast');
  setReplayPreference('normal');assert.equal(serialize(s),before);
});

test('현장과 장사지원실은 같은 요청을 실제 수치로 비교하며 이전 기록의 명칭은 표시할 때만 바꾼다',()=>{
  let s=post(createGame(42)),a=s.history[0].accounts.sasung;
  a.groupClose.officeRequests=[{kind:'stockSale',title:'NAND 재고 시험 판매',deadline:0,status:'met',target:15,actual:18.5,product:'NAND'}];
  const history=serialize(s),b=executiveBriefing(s,0);
  assert.equal(b.voices[0].role,'회장(장사지원실)');assert.match(b.voices[0].evidence,/이행.*목표 15천 단위.*실제 판매 18.5천 단위/);
  assert.equal(b.voices[1].topic,'field-stockSale');assert.match(b.voices[1].evidence,/NAND 실제 판매.*기말 재고/);assert.equal(serialize(s),history);
  delete a.groupClose.officeRequests;a.notes.push('역삼 · HBM 패키징 투자 · 수정안 승인');
  const stored=serialize(s),display=resultsBoard(s,0).body;assert.ok(display.includes('장사지원실 · HBM 패키징 투자'));assert.ok(!display.includes('역삼'));
  assert.equal(serialize(s),stored);assert.ok(stored.includes('역삼 · HBM 패키징 투자'));
});
