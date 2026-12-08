import test from 'node:test'
import assert from 'node:assert/strict'
import * as old from '../src/legacy-v03/index.ts'
import { restore, advance, defaultDecision, createGame } from '../src/engine/index.ts'

function previousCampaign(turns) {
  let s=old.createGame(42)
  for(let q=0;q<turns;q++){
    const d=old.defaultDecision(s)
    d.policy.sales.HBM=q%2 ? 18 : -3
    s=old.advance(s,d,q)
  }
  return s
}

test('이전 엔진 중간 저장은 확정 실적을 보존하고 다음 결산부터 새 규칙을 적용한다',()=>{
  const before=previousCampaign(7)
  const migrated=restore(old.serialize(before))
  assert.equal(migrated.campaignLength,60)
  assert.equal(migrated.legacyQuarters,7)
  assert.deepEqual(migrated.history,before.history)
  assert.equal(migrated.companies[0].org.workforce.lastFlow,null)
  const next=advance(migrated,defaultDecision(migrated),7)
  const {people,liquidity}=next.history[7].accounts.sasung
  assert.equal(people.closing,people.opening+people.hires-people.exits)
  assert.ok(liquidity && next.history[7].forecastRevenue)
  assert.deepEqual(restore(JSON.stringify(next)),next)
  const corrupt=structuredClone(next)
  corrupt.history[0].accounts.sasung.cash+=1
  assert.throws(()=>restore(JSON.stringify(corrupt)))
})

test('기존 60분기 완주는 보존되며 새 캠페인의 기본 길이는 32분기이다',()=>{
  const archive=restore(old.serialize(previousCampaign(60)))
  assert.equal(archive.status,'complete')
  assert.equal(archive.history.length,60)
  assert.equal(archive.campaignLength,60)
  assert.deepEqual(restore(JSON.stringify(archive)),archive)
  assert.equal(createGame(42).campaignLength,32)
  assert.throws(()=>createGame(42,33))
})
