import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as previous from '../src/legacy-v041/index.ts';
import * as v05 from '../src/legacy-v050/index.ts';
import * as earlier from '../src/legacy-v03/index.ts';
import * as frozen from '../src/legacy-v040/index.ts';
import { restore, serialize, advance, defaultDecision, checkedDecision } from '../src/engine/index.ts';

test('v0.5 원장과 미확정 선택을 이어서 진행하고 양쪽 버전의 변조를 검출한다',()=>{
  for(const start of [v05.createGame(41,60),v05.restore(JSON.stringify(fixture('v040-migrated-v03').ledger))]){
    let old=start;
    while(old.history.length<13)old=v05.advance(old,v05.defaultDecision(old),old.quarterIndex);
    const pending=v05.defaultDecision(old);
    pending.policy.sales.HBM=21;
    pending.researches=['yield','stack'];
    pending.research='yield';
    const raw=v05.serialize(old), ledger=JSON.parse(raw);
    const moved=restore(raw);
    assert.equal(moved.v05Quarters,13);
    assert.deepEqual(moved.history,ledger.history);
    assert.deepEqual(checkedDecision(moved,pending),pending);
    const next=advance(moved,pending,13);
    assert.deepEqual(restore(serialize(next)),next);
    assert.deepEqual(next.history.slice(0,13),ledger.history);
    for(const q of [0,12,13]){
      const altered=structuredClone(next);
      altered.history[q].accounts.sasung.revenue+=10;
      assert.throws(()=>restore(serialize(altered)),/원장/);
    }
    for(const invalid of [-1,0.25,15,null]){
      assert.throws(()=>restore(serialize({...next,v05Quarters:invalid})),/전환 분기/);
    }
  }
});

function fixture(name){
  const data=readFileSync(new URL('fixtures/'+name+'.json.gz',import.meta.url));
  const {pendingDecision,annualReview,...ledger}=JSON.parse(gunzipSync(data));
  return {pendingDecision,annualReview,ledger};
}

test('v0.8 확정 원장의 정밀도를 유지하고 난이도 혜택 없이 다음 분기로 이어간다',()=>{
  const {ledger}=fixture('v080-native');
  assert.equal(ledger.engineVersion,'0.8.0');
  // Simulate the last decimal digits reported by another JS engine.
  ledger.history[0].accounts.sasung.revenue+=1e-11;
  const moved=restore(serialize(ledger));
  assert.equal(moved.difficulty,'easy');
  assert.equal(moved.v08Quarters,4);
  assert.deepEqual(moved.history,ledger.history);
  const next=advance(moved,defaultDecision(moved),4);
  assert.deepEqual(restore(serialize(next)),next);
  assert.deepEqual(next.history.slice(0,4),ledger.history);
  for(const q of [0,4]){
    const altered=structuredClone(next);
    altered.history[q].accounts.sasung.revenue+=1;
    assert.throws(()=>restore(serialize(altered)),/원장/);
  }
  assert.throws(()=>restore(serialize({...ledger,difficulty:'hell'})),/난이도/);
  assert.throws(()=>restore(serialize({...next,difficulty:'normal'})),/전환 분기/);
  for(const v08Quarters of [-1,0.5,6,null]){
    assert.throws(()=>restore(serialize({...next,v08Quarters})),/전환 분기/);
  }
});

test('v0.5의 0억 성과급 메모는 유지하며 실제 금액과 다른 메모의 변경은 거부한다',()=>{
  let old=v05.createGame(11,60);
  for(let i=0;i<6;i++) old=v05.advance(old,v05.defaultDecision(old),i);
  const data=JSON.parse(v05.serialize(old)), row=data.history[4];
  const note='기확정 성과급 0억 원 지급';
  row.accounts.sasung.notes.push(note);
  row.notes.push(note);
  const imported=restore(JSON.stringify(data));
  assert.deepEqual(restore(serialize(imported)).history,data.history);
  for(const field of ['bonusPaid','cash','debt']){
    const altered=structuredClone(data);
    altered.history[4].accounts.sasung[field]+=1;
    assert.throws(()=>restore(JSON.stringify(altered)),/원장/);
  }
  row.notes.push('임의로 추가한 메모');
  assert.throws(()=>restore(JSON.stringify(data)),/원장/);
});

// Immutable release 0.4.0 exports, including a campaign originally started in 0.3.0.
for(const [name,q03,q04] of [['v040-native',undefined,7],['v040-migrated-v03',3,8]]){
  test(name+' 경계에서 원장·지시·미확정 선택을 보존하고 새 분기를 재현한다',()=>{
    const {ledger,pendingDecision}=fixture(name);
    assert.equal(ledger.engineVersion,'0.4.0');
    assert.equal(frozen.serialize(frozen.restore(JSON.stringify(ledger))),JSON.stringify(ledger));
    const imported=restore(JSON.stringify(ledger));
    assert.equal(imported.engineVersion,'0.9.0');
    assert.equal(imported.legacyQuarters,q03);
    assert.equal(imported.v04Quarters,q04);
    assert.equal(imported.quarterIndex,q04);
    assert.deepEqual(imported.history,ledger.history);
    assert.deepEqual(imported.decisions,ledger.decisions);
    assert.deepEqual(checkedDecision(imported,pendingDecision),pendingDecision);
    assert.deepEqual(restore(serialize(imported)),imported);
    const first=advance(imported,pendingDecision,q04);
    const second=advance(first,defaultDecision(first),q04+1);
    assert.deepEqual(restore(serialize(second)),second);
    assert.deepEqual(second.history.slice(0,q04),ledger.history);
    const tampered=structuredClone(second);
    tampered.history[1].accounts.sasung.revenue+=1;
    assert.throws(()=>restore(JSON.stringify(tampered)),/원장/);
    for(const invalid of [-1,q04+3,0.5,null]){
      assert.throws(()=>restore(JSON.stringify({...second,v04Quarters:invalid})),/전환 분기/);
    }
    if(q03!==undefined)assert.throws(()=>restore(JSON.stringify({...second,v04Quarters:q03-1})),/전환 분기/);
  });
}
test('0.4.0 완료 저장은 마지막 결산을 반복하지 않는다',()=>{
  let old=frozen.createGame(42,32);
  while(old.status==='playing')old=frozen.advance(old,frozen.defaultDecision(old),old.quarterIndex);
  assert.equal(old.history.length,32);
  const s=restore(frozen.serialize(old));
  assert.equal(s.status,'complete');
  assert.equal(s.v04Quarters,32);
  assert.deepEqual(s.history,old.history);
  assert.deepEqual(restore(serialize(s)),s);
  assert.throws(()=>advance(s,defaultDecision(s),s.quarterIndex));
});


test('브라우저마다 달랐던 0억 차입 메모도 검증한 옛 원본대로 보존한다',()=>{
  let old=earlier.createGame(42);
  old=earlier.advance(old,earlier.defaultDecision(old),0);
  const notice='약정 신용한도에서 0억 원 차입';
  old.history[0].accounts.sasung.notes.push(notice);
  const original=JSON.stringify(old.history);
  const moved=restore(earlier.serialize(old));
  assert.equal(JSON.stringify(moved.history),original);
  const now=advance(moved,defaultDecision(moved),1);
  assert.equal(JSON.stringify(restore(serialize(now)).history.slice(0,1)),original);
  const tampered=structuredClone(now);
  tampered.history[1].accounts.sasung.notes.push(notice);
  assert.throws(()=>restore(serialize(tampered)),/원장/);
});


for(const [name,q03,q040,q041] of [
  ['v041-native',undefined,undefined,5],
  ['v041-migrated-v03-v040',3,8,13],
]){
  test(name+'의 과거 세 버전 결산과 미확정 선택을 보존하고 새 엔진으로 이어간다',()=>{
    const {ledger,pendingDecision}=fixture(name);
    assert.equal(ledger.engineVersion,'0.4.1');
    // The vintage verifier already checks all fields with its numeric tolerance.
    // Round-tripping the verified result must then be stable on this runtime.
    const verified=previous.restore(JSON.stringify(ledger));
    assert.deepEqual(previous.restore(previous.serialize(verified)),verified);
    const initial=restore(JSON.stringify(ledger));
    assert.equal(initial.engineVersion,'0.9.0');
    assert.equal(initial.legacyQuarters,q03);
    assert.equal(initial.v04Quarters,q040);
    assert.equal(initial.v041Quarters,q041);
    assert.deepEqual(initial.history,ledger.history);
    assert.deepEqual(initial.decisions,ledger.decisions);
    assert.deepEqual(checkedDecision(initial,pendingDecision),pendingDecision);
    const next=advance(initial,pendingDecision,q041);
    const continued=advance(next,defaultDecision(next),q041+1);
    const loaded=restore(serialize(continued));
    assert.deepEqual(loaded,continued);
    assert.deepEqual(loaded.history.slice(0,q041),ledger.history);
    for(const q of [0,...(q040===undefined?[]:[q040-1]),q041-1,q041]){
      const changed=structuredClone(continued);
      changed.history[q].accounts.sasung.cash+=10;
      assert.throws(()=>restore(serialize(changed)),/원장/);
    }
    for(const boundary of [-1,0.5,null,continued.history.length+1]){
      assert.throws(()=>restore(serialize({...continued,v041Quarters:boundary})),/전환 분기/);
    }
    if(q040!==undefined){
      assert.throws(()=>restore(serialize({...continued,v041Quarters:q040-1})),/전환 분기/);
      assert.throws(()=>restore(serialize({...continued,v041Quarters:undefined})),/전환 분기/);
    }
  });
}
test('0.4.1의 완주 저장을 복원한 뒤에도 마지막 분기를 다시 결산할 수 없다',()=>{
  let old=previous.createGame(42,32);
  while(old.status==='playing')old=previous.advance(old,previous.defaultDecision(old),old.quarterIndex);
  assert.equal(old.status,'complete');
  const moved=restore(previous.serialize(old));
  assert.equal(moved.v041Quarters,32);
  assert.equal(moved.status,'complete');
  assert.equal(JSON.stringify(moved.history),JSON.stringify(old.history));
  assert.equal(serialize(restore(serialize(moved))),serialize(moved));
  assert.throws(()=>advance(moved,defaultDecision(moved),moved.quarterIndex));
});

test('0.4.1 미세 이자에 대한 배율은 원 영업현금으로 검산하며 원금·거짓 배율은 거부한다',()=>{
  let old=previous.createGame(27);
  do { old=previous.advance(old,previous.defaultDecision(old),old.quarterIndex) }
  while(old.status==='playing' && old.history.at(-1).accounts.sasung.interest!==0);
  const sample=JSON.parse(previous.serialize(old));
  const account=sample.history.at(-1).accounts.sasung;
  assert.equal(account.interest,0);
  // Different engines can retain a positive rounding remainder when servicing debt.
  account.interest=3e-15;
  account.liquidity.interestCoverage=account.opCash/account.interest;
  sample.companies[0].org.liquidity.interestCoverage=account.liquidity.interestCoverage;
  const imported=restore(JSON.stringify(sample));
  const next=advance(imported,defaultDecision(imported),imported.quarterIndex);
  assert.deepEqual(restore(serialize(next)),next);
  assert.deepEqual(next.history.slice(0,sample.history.length),sample.history);
  for(const field of ['interest','opCash','coverage','companyCoverage']){
    const changed=structuredClone(sample), row=changed.history.at(-1).accounts.sasung;
    if(field==='coverage')row.liquidity.interestCoverage*=2;
    else if(field==='companyCoverage')changed.companies[0].org.liquidity.interestCoverage*=2;
    else row[field]+=1;
    assert.throws(()=>restore(JSON.stringify(changed)),/원장/);
  }
});
