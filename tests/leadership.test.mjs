import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, advance, restore, serialize } from '../src/engine/index.ts';
import { seatExecutives, settleBoard, styleNames } from '../src/engine/leadership.ts';
import * as old from '../src/legacy-v070/index.ts';
import { headlines } from '../src/ui/market-news.ts';
import { rivalWatch } from '../src/ui/rival-watch.ts';
import { cycleLengths } from '../analysis/balance-v08.mjs';
import { choose } from './policies.mjs';

const plan={strategy:'margin',reason:'수익성 우선',forecast:12.345,horizon:6,alternatives:[{},{}]};
const settle=(c,q,profit,canAppoint=true)=>settleBoard(c,{revenue:120,operatingProfit:profit},
  400,plan,q,42,canAppoint,q?'margin':undefined);

test('같은 시드에서 취임 성향을 재현하고 진입 전 기업과 플레이어를 제외한다',()=>{
  const initial=seed=>createGame(seed).companies.map(c=>c.leadership?.style);
  assert.deepEqual(initial(42),initial(42));
  assert.deepEqual([initial(42)[0],...initial(42).slice(4)],[undefined,undefined,undefined]);
  const drawn=new Set(Array.from({length:80},(_,seed)=>initial(seed)[1]));
  assert.deepEqual(drawn,new Set(Object.keys(styleNames)));
});

test('예측은 다음 분기 실적에 대조하고 연속 평가 부진으로만 교체한다',()=>{
  const c=createGame(42).companies[1];
  const board=c.leadership;
  assert.equal(settle(c,0,2).changed,false);
  assert.equal(board.recent[0].forecast,undefined);
  for(let q=1;q<4;q++)assert.equal(settle(c,q,-7).replacement,undefined);
  assert.equal(board.recent[1].forecast,12.35);
  assert.equal(board.review.profit,-19);
  assert.equal(board.review.weak,true);
  assert.ok(Math.abs(board.review.error+3*19.35)<1e-8);
  for(let q=4;q<7;q++)assert.equal(settle(c,q,q===4?2:-7).replacement,undefined);
  assert.match(settle(c,7,-7).replacement.reason,/경영평가/);
  assert.equal(c.leadership.since,8);
  assert.equal(c.leadership.weakReviews,0);
  assert.equal(settle(c,8,5).changed,false);
  assert.equal(c.leadership.recent.length,8);
  assert.equal(c.leadership.recent.at(-1).forecast,undefined);
});

test('양산 전 손실을 제외하고 연속 적자 6분기에 교체하되 회사 장부와 건설·연구는 유지한다',()=>{
  const s=createGame(42),c=s.companies.at(-1);
  c.active=true;
  seatExecutives(s);
  c.entryStage=3;
  for(let q=0;q<8;q++)assert.equal(settle(c,q,-80).replacement,undefined);
  assert.equal(c.leadership.losses,0);
  c.ops.capacity.dram+=38;
  c.ops.projects=structuredClone(s.companies[0].ops.projects);
  c.debt=130;
  const {leadership:outgoing,...books}=structuredClone(c);
  for(let q=8;q<13;q++)assert.equal(settle(c,q,-80).replacement,undefined);
  const result=settle(c,13,-80);
  assert.match(result.replacement.reason,/6분기/);
  assert.notEqual(outgoing.style,result.replacement.style);
  const {leadership:successor,...continued}=c;
  assert.deepEqual(continued,books);
  assert.equal(successor.term,2);
  assert.equal(successor.losses,0);
  assert.equal(successor.since,14);
  for(let q=14;q<20;q++)assert.equal(settle(c,q,-80,q!==19).replacement,undefined);
  assert.equal(c.leadership.term,2);
});

test('결산 발표와 뉴스는 대안·예상 이익을 숨기고 실제 전략 변경과 교체만 표시한다',()=>{
  let s=createGame(11,60),changes=0,appointments=0;
  while(s.status==='playing'){
    const prior=s.history.at(-1);
    s=advance(s,choose(s,'balanced'),s.quarterIndex);
    const row=s.history.at(-1);
    for(const [id,account] of Object.entries(row.accounts)){
      if(id==='sasung')continue;
      const current=account.management, prev=prior?.accounts[id]?.management;
      assert.equal(current.changed,!!prev&&current.strategy!==prev.strategy);
      assert.equal('forecast' in current || 'alternatives' in current,false);
      if(current.changed)changes++;
      if(current.replacement){
        appointments++;
        const name=s.companies.find(c=>c.id===id).name;
        assert.ok(headlines(s).some(h=>h.section==='CEO 교체'&&h.text.includes(name)));
        assert.ok(rivalWatch(s).includes(current.replacement.reason));
      }
    }
  }
  assert.ok(changes>0 && appointments>0);
  assert.match(rivalWatch(s),/CEO 교체 ·/);
  assert.deepEqual(restore(serialize(s)),s);
  s.companies[1].leadership.term++;
  assert.throws(()=>restore(serialize(s)),/원장/);
});

test('0.7에서 확정된 분기는 그대로 유지하고 새 경영진의 의사결정을 전환 시점부터 검증한다',()=>{
  let s=old.createGame(11,60);
  for(let q=0;q<12;q++)s=old.advance(s,choose(s,'balanced'),q);
  const exported=old.serialize(s);
  const start=restore(exported);
  assert.equal(start.v07Quarters,12);
  assert.equal(start.companies[1].leadership.since,12);
  assert.deepEqual(start.history,JSON.parse(exported).history);
  const next=advance(start,choose(start,'balanced'),12);
  assert.equal(next.history[11].accounts.kynix.management,undefined);
  assert.equal(next.history[12].accounts.kynix.management.changed,false);
  assert.deepEqual(restore(serialize(next)),next);
  for(const n of [-1,11,12.5,14,null])assert.throws(()=>restore(serialize({...next,v07Quarters:n})));
  next.history[12].accounts.kynix.management.changed=true;
  assert.throws(()=>restore(serialize(next)),/원장/);
});

test('가격 사이클은 15% 이상 하락·반등 후 다음 고점까지 확인됐을 때만 센다',()=>{
  assert.deepEqual(cycleLengths([100,87,100,82,95]),[]);
  assert.deepEqual(cycleLengths([90,100,85,85,100,84,96,110,90]),[3,3]);
});
