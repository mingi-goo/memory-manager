import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, createGame, defaultDecision, restore, serialize } from '../src/engine/index.ts';
import { productQualification } from '../src/engine/market.ts';
import * as old from '../src/legacy-v070/index.ts';
import { dashboard } from '../src/ui/dashboard.ts';
import { tutorialSteps } from '../src/ui/tutorial-steps.ts';

function report(s) {
  const html=dashboard(s,defaultDecision(s),'supply');
  const brief=html.match(/<details class="camp-opening">[\s\S]*?<\/details>/)?.[0];
  assert.ok(brief && html.indexOf(brief)<html.indexOf('class="camp-map-frame"'));
  const text=html=>html.replace(/<[^>]*>/g,'').replace(/\s+/g,' ');
  return {summary:text(brief.split('</summary>')[0]),detail:text(brief.split('</summary>')[1])};
}

test('취임 보고는 펼치기 전에도 세 경쟁사의 인증 격차와 실제 HBM 입찰 가능 수요를 표시한다',()=>{
  for (const mode of ['normal','hard','hell']) {
    const s=createGame(42,32,mode), before=serialize(s);
    const {summary,detail}=report(s);
    for(const specialty of ['Kynix HBM 적층','Nanocron DRAM','Hioxia NAND'])
      assert.ok(summary.includes(specialty+' +1세대'));
    const access=100*productQualification(s.companies,s.companies[0],'HBM').eligibleDemand;
    assert.ok(summary.includes('HBM 입찰 가능 수요 '+access+'%'));
    assert.match(detail,/HBM 적층 수율.*2세대 고객 인증/);
    assert.ok(tutorialSteps(s,defaultDecision(s))[0].body.includes(access+'%'));
    assert.equal(detail.includes('시작 현금'),mode!=='normal');
    if(mode==='normal')assert.doesNotMatch(detail,/연구 효율/);
    else assert.ok(detail.includes('연구 효율도 '+(mode==='hard'?5:15)+'% 높습니다.'));
    assert.equal(serialize(s),before);
  }
});

test('쉬움과 이전 버전에서 복원한 취임 분기는 경쟁사에 가상의 세대 우위를 부여하지 않는다',()=>{
  const easy=createGame(7,60,'easy');
  const {difficulty,...v08}=easy;
  for (const s of [easy,restore(serialize({...v08,engineVersion:'0.8.0'})),restore(old.serialize(old.createGame(7,60)))]) {
    const {summary,detail}=report(s);
    assert.equal(summary.match(/동일 세대/g)?.length,3);
    assert.match(summary,/HBM 입찰 가능 수요 100%/);
    assert.match(tutorialSteps(s,defaultDecision(s))[0].body,/모든 HBM 주문/);
    assert.doesNotMatch(detail,/2세대 고객 인증|시작 현금|연구 효율/);
  }
});

test('0.9.0의 어려움과 지옥은 당시 연구 효율로 취임 보고, 재생, 다음 결산을 이어간다',()=>{
  for(const mode of ['hard','hell']){
    let s=createGame(42,60,mode);
    s.engineVersion='0.9.0';
    for(const c of s.companies.filter(c=>c.researchBoost)){
      if(mode==='hard')delete c.researchBoost;
      else c.researchBoost=.1;
    }
    const detail=report(restore(serialize(s))).detail;
    if(mode==='hard')assert.doesNotMatch(detail,/연구 효율/);
    else assert.match(detail,/연구 효율도 10% 높습니다/);
    for(let q=0;q<6;q++)s=advance(s,defaultDecision(s),q);
    const loaded=restore(serialize(s));
    assert.deepEqual(loaded,s);
    const next=advance(loaded,defaultDecision(loaded),6);
    assert.deepEqual(restore(serialize(next)),next);
    next.companies[1].researchBoost=.2;
    assert.throws(()=>restore(serialize(next)),/원장/);
  }
});

test('시작 설비와 승계한 팹의 실제 분납액을 안내하고 첫 결산 뒤 보고를 닫는다',()=>{
  const s=createGame(99), d=defaultDecision(s);
  const {summary,detail}=report(s);
  assert.match(summary,/전공정 규모 1위/);
  assert.match(detail,/Sasung 170 · Kynix 124 · Nanocron 96 · Hioxia 67/);
  assert.match(detail,/1,120억 원.*480억 원.*\+0년 4분기.*9\.5천 장/);
  const intro=tutorialSteps(s,d)[0];
  assert.equal(intro.target,'.camp-intro');
  assert.match(intro.hint,/공사비 480억 원/);
  const next=advance(s,d,0);
  assert.doesNotMatch(dashboard(next,defaultDecision(next),'supply'),/class="camp-opening"/);
  // A changed opening ledger must override assumptions about the selected difficulty.
  s.companies[1].ops.capacity.dram=160;
  s.companies[1].ops.tech.stack=0;
  const changed=report(s).summary;
  assert.match(changed,/전공정 규모 2위/);
  assert.match(changed,/Kynix HBM 적층 동일 세대/);
  assert.match(changed,/HBM 입찰 가능 수요 100%/);
});
