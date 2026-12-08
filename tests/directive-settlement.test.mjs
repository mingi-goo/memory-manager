import assert from 'node:assert/strict'
import test from 'node:test'
import { advance, createGame, defaultDecision, restore, serialize } from '../src/engine/index.ts'
import { activeResearch, openOps, runOps } from '../src/engine/operations.ts'
import { activeDirectives, closeOrg, initOrg, initializeMandates, openOrg, resolveGroup, silenceCost } from '../src/engine/organization.ts'
import { draw } from '../src/engine/types.ts'
import { directiveDialog, directivePreview } from '../src/ui/directives.ts'
import { choose } from './policies.mjs'

const reject = s => {
  const d = choose(s, 'balanced')
  d.investment = null
  d.research = null
  for (const m of activeDirectives(s.companies[0].org).filter(m => m.status === 'open')) d.responses[m.id] = 'reject'
  return d
}
const signedMandate = (s, id) => s.companies[0].org.directives.find(x => x.id === id)

test('시드 41에서 한도 밖 후순위 패키징을 덧붙여 팹 투자를 승인받을 수 없다', () => {
  let s = createGame(41, 32)
  for (let q = 0; q < 12; q++) s = advance(s, reject(s), q)
  const c = s.companies[0], m = c.org.directives.find(x => x.kind === 'budget' && x.status === 'open')
  assert.equal(c.org.trust, 48)
  assert.equal(c.org.budget, 2740)
  const unchanged = serialize(s)
  for (const [projects, score, status, started] of [
    [['fab'], 51, 'open', []],
    [['fab', 'packaging'], 51, 'open', ['packaging']],
    [['packaging', 'fab'], 70, 'revised', ['packaging']]
  ]) {
    const d = reject(s)
    d.investments = projects
    d.investment = projects[0]
    d.responses[m.id] = 'amend'
    const prediction = directivePreview(s, d)
    const dialog = directiveDialog(s, d, m.id).body
    assert.match(dialog, /수정 한도·기초 현금 기준/)
    assert.equal(unchanged, serialize(s))
    const next = advance(s, d, 12), actual = signedMandate(next, m.id)
    assert.equal(actual.score, score)
    assert.equal(actual.status, status)
    assert.equal(prediction.company.org.directives.find(x => x.id === m.id).score, score)
    assert.deepEqual(prediction.allowedInvestments, started)
    assert.deepEqual(next.companies[0].ops.projects.filter(p => p.started === 12).map(p => p.kind), started)
    assert.deepEqual(restore(serialize(next)), next)
  }
})

test('선택했지만 생산비·기존 공사비 뒤 첫 납부 재원이 없는 패키징은 전략 가점을 주지 않는다', () => {
  const s = createGame(42), c = s.companies[0]
  c.cash = 1200
  c.org.trust = 100
  const mandate = c.org.directives.find(x => x.kind === 'budget'), d = defaultDecision(s)
  d.responses[mandate.id] = 'amend'
  const noInvestment = directivePreview(s, d).company.org.directives.find(x => x.id === mandate.id)
  d.investment = 'packaging'
  const proposed = directivePreview(s, d).company.org.directives.find(x => x.id === mandate.id)
  assert(proposed.score >= 52)
  assert.equal(proposed.status, 'open')
  assert.match(proposed.responseNote, /착공할 수 있는 신규 설비 계획/)
  assert.equal(proposed.score, noInvestment.score)
  assert.equal(proposed.lastReview, noInvestment.lastReview)
  assert.match(proposed.reviewFunding, /착공 가능 사업 없음/)
})

function continuingWork(kind) {
  const s = createGame(42), c = s.companies[0]
  const d = defaultDecision(s), first = {...d, investment:'packaging', research:'stack'}
  runOps(c, 0, first, {cashAvailable:10000})
  for (let q = 1; q < 4; q++) {
    openOps(c, q)
    runOps(c, q, d, {cashAvailable:0})
  }
  // Issue a fresh mandate against projects already underway. Initial progress
  // alone is not evidence that work has continued since its issue.
  c.org = initOrg(c.id)
  let seed = 0
  while ((draw(seed, 4, 'group-request', c.id) > 0.5 ? 'research' : 'package') !== kind) seed++
  openOrg(c, 4, seed, 32)
  openOps(c, 4)
  const m = c.org.directives.find(m => m.kind === kind)
  assert(m)
  assert(activeResearch(c.ops)[0].progress > 0)
  assert(c.ops.projects.find(p => p.kind === 'packaging').paid > 0)
  return {c, m, d, seed}
}
for (const kind of ['package', 'research']) {
  test('진행 중인 과제의 지시 발행 후 추가 집행만 이행으로 인정한다 · ' + kind, () => {
    const {c, m, d} = continuingWork(kind)
    d.responses[m.id] = 'accept'
    resolveGroup(c, d, 4)
    runOps(c, 4, d, {cashAvailable:0})
    closeOrg(c, d, 4, 100)
    assert.equal(m.status, 'accepted')
    openOps(c, 5)
    runOps(c, 5, d, {cashAvailable:10000})
    closeOrg(c, d, 5, 100)
    assert.equal(m.status, 'met')
  })
  test('이전 규칙 저장의 미결 지시를 복구해 발행 후 이미 집행한 사업을 인정한다 · ' + kind, () => {
    const {c, d, m, seed} = continuingWork(kind)
    const opening = structuredClone(c)
    // Simulate the old format, then fund existing projects during the issue quarter.
    delete m.workBaseline
    runOps(c, 4, d, {cashAvailable:10000})
    closeOrg(c, d, 4, 100)
    openOrg(c, 5, seed, 32)
    openOps(c, 5)
    initializeMandates(c, 32, q => {
      assert.equal(q, 4)
      return opening
    })
    d.responses[m.id] = 'accept'
    resolveGroup(c, d, 5)
    runOps(c, 5, d, {cashAvailable:0})
    closeOrg(c, d, 5, 100)
    assert.equal(m.status, 'met')
  })
}

test('한도만 수용하고 투자하지 않아도 신뢰가 늘지 않으며 무회신의 신뢰 비용이 명시적 거절 이상이다', () => {
  const start = createGame(42), m = start.companies[0].org.directives.find(x => x.kind === 'budget')
  const run = response => {
    let s = start
    for (let q = 0; q <= m.deadline; q++) {
      const d = defaultDecision(s)
      if (q === 0 && response) d.responses[m.id] = response
      s = advance(s, d, q)
    }
    return s
  }
  const accepted = run('accept'), rejected = run('reject'), ignored = run(null)
  assert.equal(signedMandate(accepted, m.id).status, 'met')
  assert.match(signedMandate(accepted, m.id).responseNote, /신뢰 변동 없음/)
  assert.equal(accepted.companies[0].org.trust, start.companies[0].org.trust)
  assert.equal(ignored.companies[0].org.trust, start.companies[0].org.trust - silenceCost(m))
  assert(ignored.companies[0].org.trust < rejected.companies[0].org.trust)
  assert.match(directiveDialog(start, defaultDecision(start), m.id).body, /무회신 시 신뢰 −5/)
})

test('32·60분기 캠페인 끝의 동일 응답을 반복해도 기한 연장으로 약정 평가를 회피할 수 없다', () => {
  for (const duration of [32, 60]) {
    const {c, d} = continuingWork('research')
    c.org = initOrg(c.id)
    let seed = 0
    while (draw(seed, duration-4, 'group-request', c.id) < 0.5) seed++
    const issued = duration - 4
    openOrg(c, issued, seed, duration)
    openOps(c, issued)
    const m = c.org.directives.find(m => m.kind === 'research')
    assert.equal(m.deadline, duration - 1)
    d.responses[m.id] = 'amend'
    resolveGroup(c, d, issued, seed, duration)
    const reviewed = structuredClone(m)
    assert.equal(m.status, 'open')
    assert.match(m.responseNote, /마지막 분기/)
    resolveGroup(c, d, issued, seed, duration)
    assert.deepEqual(m, reviewed)
    d.responses[m.id] = 'accept'
    resolveGroup(c, d, issued, seed, duration)
    closeOrg(c, d, duration-1, 0)
    assert.equal(m.status, 'missed')
  }
})

test('시드 42에서 이미 준공한 패키징에 회신하면 기존 이행 증거를 안내하고 새 착공을 요구하지 않는다', () => {
  let s = createGame(42, 32), d = defaultDecision(s)
  d.investment = 'packaging'
  d.research = 'yield'
  d.researches = ['yield', 'stack']
  for (let q = 0; q < 4; q++) {
    s = advance(s, d, q)
    d = defaultDecision(s)
  }
  const m = s.companies[0].org.directives.find(x => x.kind === 'package' && x.status === 'open')
  assert(s.companies[0].ops.projects.some(p => p.kind === 'packaging' && p.ready === 4))
  d.responses[m.id] = 'accept'
  const dialog = directiveDialog(s, d, m.id)
  assert.match(dialog.body, /패키징 납부·가동 기록이 목표를 충족/)
  assert.doesNotMatch(dialog.body, /패키징 증설을 직접 선택/)
  assert.doesNotMatch(dialog.foot, /data-action="invest-plan"/)
  const closed = advance(s, d, 4)
  assert.equal(signedMandate(closed, m.id).status, 'met')
  assert.equal(closed.companies[0].ops.projects.filter(p => p.kind === 'packaging').length, 1)
})
