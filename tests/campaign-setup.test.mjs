import assert from 'node:assert/strict';
import test from 'node:test';
import { createGame } from '../src/engine/index.ts';
import { campaignSetup, parseSeed, randomSeed, seedButton } from '../src/ui/campaign-setup.ts';

test('시드는 0과 32비트 최댓값을 포함한 십진 정수만 받는다',()=>{
  for(const [input,seed] of [['0',0],[' 00042 ',42],['1',1],['4294967295',0xffffffff]]) {
    assert.equal(parseSeed(input),seed);
    assert.notEqual(randomSeed(seed),seed);
  }
  for(const value of ['','   ','-1','1.5','1e2','0x10','42abc','4294967296','1 2']){
    assert.equal(parseSeed(value),null);
  }
});

test('오른쪽 위 시드를 열면 현재 시드, 난이도, 길이를 유지하고 시작 전 보관 여부를 알린다',()=>{
  const s=createGame(0,60,'hard');
  assert.match(seedButton(s),/data-action="change-seed".*\s+.*시드 0 · 어려움/);
  const {body,foot}=campaignSetup(s,true,false);
  assert.match(body,/id="seed-input"[^>]*value="0"/);
  assert.match(body,/value="hard" checked/);
  assert.match(body,/시작 현금 \+20%, 연구 효율 \+5%/);
  assert.match(campaignSetup(createGame(0,60,'hell'),true,false).body,/시작 현금 \+40%, 연구 효율 \+15%/);
  assert.match(body,/value="60" selected/);
  assert.match(body,/원본으로 보관/);
  assert.match(body,/data-action="random-seed"/);
  assert.match(foot,/form="campaign-setup".*새 캠페인 시작/);
  assert.match(campaignSetup(s,true,true).body,/자동 보관되지 않습니다/);
});

test('저장 관리의 새 게임은 다른 시드와 보통 32분기를 기본으로 선택한다',()=>{
  const {body}=campaignSetup(createGame(77,60,'easy'),false,false);
  assert.doesNotMatch(body,/id="seed-input"[^>]*value="77"/);
  assert.match(body,/value="normal" checked/);
  assert.match(body,/value="32" selected/);
});
