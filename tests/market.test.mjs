import test from 'node:test'
import assert from 'node:assert/strict'
import { allocateByQualification, pricePressure } from '../src/engine/marketRules.ts'
import { near } from './checks.mjs'

test('고정 시장 조건에서 생산 부족, 과잉 생산과 완제품 재고가 다음 기준가에 각각 반영된다', () => {
  const quote = (demand, supply, stock) => pricePressure(100, 100, demand, supply, stock).price
  const neutral = quote(100, 100, 32)
  near(neutral, 100)
  assert.ok(quote(120, 100, 32) > neutral)
  assert.ok(quote(100, 120, 32) < neutral)
  assert.ok(quote(100, 100, 60) < neutral)
  assert.ok(quote(100, 120, 60) < quote(100, 120, 32))
})

test('공급부족·다변화 상한·판매 자격에 따른 미충족 수요를 보존한다', () => {
  const segments = [.4, .3, .3]
  const standardOnly = { id: 'entrant', tier: 0, weight: 10, quantity: 100 }
  const enterprise = { id: 'leader', tier: 2, weight: 1, quantity: 4 }
  const a = allocateByQualification(100, [standardOnly, enterprise], segments)
  assert.ok(a.entrant <= 40 && a.entrant > 0)
  near(a.leader, 4)
  assert.ok(a.entrant + a.leader < 100)
  assert.deepEqual(a, allocateByQualification(100, [enterprise, standardOnly], segments))
  const limited = allocateByQualification(100, [
    { ...standardOnly, tier: 2, weight: 1000 }, { ...enterprise, quantity: 100 }
  ], segments)
  assert.ok(limited.entrant <= 70 + 1e-6)
  near(limited.leader + limited.entrant, 100)
})

import { eventFactors } from '../src/engine/market.ts'
import { EVENT_TEMPLATES } from '../src/engine/market-config.ts'

test('사건은 예고·종료 경계에서 한 번만 적용되고 지속 중 조회를 반복해도 같다', () => {
  const spec = EVENT_TEMPLATES.find(e => e.notice > 0 && e.effects.HBM > 1)
  const announced = 10
  const start = announced + spec.notice, end = start + spec.duration - 1
  const events = [{ id: 'fixed', template: spec.id, announced, start, end, effects: { ...spec.effects } }]
  for (let q = announced; q <= end + 1; q++) {
    const expected = q >= start && q <= end ? spec.effects : { DRAM: 1, HBM: 1, NAND: 1 }
    assert.deepEqual(eventFactors(events, q), expected)
    assert.deepEqual(eventFactors(events, q), expected)
  }
})
