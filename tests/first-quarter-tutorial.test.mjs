import assert from 'node:assert/strict';
import test from 'node:test';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { savedTutorial, tutorialSteps } from '../src/ui/tutorial-steps.ts';
import { num, productionEstimate } from '../src/ui/dashboard-controls.ts';
import { factoryOutlook } from '../src/ui/operations-forecast.ts';

test('첫 분기 안내는 기존 저장과 건너뛰기를 존중하고 두 번째 분기부터 재개하지 않는다', () => {
  for (const length of [32, 60]) {
    const state = createGame(42, length);
    const draft = defaultDecision(state);
    const before = serialize(state);
    const original = structuredClone(draft);
    const steps = tutorialSteps(state, draft);
    const ids = steps.map(step => step.id);
    assert.equal(new Set(ids).size, steps.length);
    assert.equal(steps.at(-1).target, '[data-action="advance"]');
    for (const value of [undefined, null, 0, 'removed-step', {}]) {
      assert.equal(savedTutorial(state, draft, value), null);
    }
    for (const id of ['welcome', ...ids]) assert.equal(savedTutorial(state, draft, id), id);
    assert.equal(serialize(state), before);
    assert.deepEqual(draft, original);
    const next = advance(state, draft, 0);
    assert.equal(savedTutorial(next, defaultDecision(next), 'welcome'), null);
    assert.equal(savedTutorial(next, defaultDecision(next), 'price'), null);
  }
});

test('실습에서 바꾼 가격·가동률·HBM 비중을 실제 판매와 생산 전망으로 설명한다', () => {
  const s = createGame(123, 60);
  const d = defaultDecision(s);
  for (const [price, utilization, mix] of [[-50, 0, 0], [11, 57, 39], [50, 100, 100]]) {
    d.policy.sales.NAND = price;
    d.policy.nandUtil = utilization;
    d.policy.hbmMix = mix;
    const steps = tutorialSteps(s, d);
    const hint = id => steps.find(step => step.id === id).hint;
    const { funded, offers } = productionEstimate(s, d);
    const forecast = factoryOutlook(s, d, 'NAND', funded.starts, offers);
    assert.ok(hint('price').includes(num(offers.NAND.quantity, 1) + '천 단위'));
    assert.ok(hint('price').includes(num(offers.NAND.grossProfit, 1) + '억 원'));
    assert.ok(hint('nand').includes(num(forecast.proposalTotal, 1) + '천 단위'));
    for (const product of ['DRAM', 'HBM']) {
      assert.ok(hint('mix').includes(product + ' ' + num(funded.starts[product], 1) + '천 장'));
    }
    assert.ok(hint('advance').includes('HBM 비중 ' + mix + '%'));
    assert.doesNotMatch(JSON.stringify(steps), /NaN|undefined|Infinity/);
  }
});
