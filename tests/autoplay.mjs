import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { createGame, advance } from '../src/engine/index.ts'
import { choose, referenceSeed, sampleSeeds, strategies } from './policies.mjs'
import { auditQuarter } from './invariants.mjs'
import { PRODUCTS, minMaxTracker, reportNumber } from './checks.mjs'

function play(seed, strategy, length, comparingWorld) {
  let state = createGame(seed,length)
  const asp = minMaxTracker(), industryInventory = minMaxTracker(), playerInventory = minMaxTracker()
  const errors = []
  let quarters = 0, conservationChecks = 0, numericalChecks = 0
  const quarterlyShares = []
  while (state.status === 'playing' && quarters < length) {
    const before = state
    const q = before.quarterIndex
    state = advance(before, choose(state, strategy), q)
    const row = state.history.at(-1)
    const m = row.market
    const ownRevenue = row.accounts.sasung.revenue
    const totalRevenue = Object.values(row.accounts).reduce((sum, account) => sum + account.revenue, 0)
    quarterlyShares.push(100 * ownRevenue / (totalRevenue || 1))
    for (const product of PRODUCTS) {
      asp.observe(product, m.prices[product])
      industryInventory.observe(product, m.inventory[product])
      playerInventory.observe(product, row.accounts.sasung.inventory[product])
    }
    try {
      const { material, numeric } = auditQuarter(before, state, q)
      conservationChecks += material
      numericalChecks += numeric
      if (comparingWorld) comparingWorld(q, state)
    } catch (error) {
      errors.push({ turn: q + 1, message: error.message })
    }
    quarters++
  }
  const company = state.companies.find(c => c.id === 'sasung')
  assert.notEqual(state.status, 'playing', 'campaign exceeded turn limit')
  return {
    seed, length, strategy, policy: strategies[strategy], status: state.status, reason: state.reason,
    turns: quarters, asp: asp.result(), industryInventory: industryInventory.result(),
    playerInventory: playerInventory.result(), finalRevenueSharePct: reportNumber(quarterlyShares.at(-1)),
    cash: reportNumber(company.cash), debt: reportNumber(company.debt),
    unpaidBonus: reportNumber(company.org.awards.reduce((sum, award) => sum + award.awarded - award.paid, 0)),
    annualDecisions: company.org.awards.length,
    priceStabilityClamps: state.history.reduce((acc, row) => acc + row.market.clampCount, 0),
    conservationChecks, numericalChecks,
    violations: errors,
  }
}

const games = []
for(const length of [32,60]){

for (const seed of sampleSeeds) {
  // Source shocks should be shared across policies. State-dependent events may
  // differ; compare only the exogenous macro series.
  const commonMacro = {}
  for (const strategy of Object.keys(strategies)) {
    const row = play(seed, strategy, length, (q, state) => {
      const world = state.world
      assert.ok(Number.isFinite(world.macro), 'missing macro shock')
      // A terminal state does not open another quarter. Compare the closed
      // quarter's events in both cases, and shocks by actual planning index.
      const snapshot = {
        events: state.history.at(-1).events,
        macro: world.macro, sector: world.sector, trend: world.trend,
      }
      const key = q + '/' + world.q
      if (commonMacro[key] === undefined) commonMacro[key] = structuredClone(snapshot)
      else assert.deepEqual(snapshot, commonMacro[key], 'external shocks differ across policies')
    })
    games.push(row)
    console.log(`${row.seed} ${row.strategy} ${row.status} ${row.turns}Q · 매출 점유율 ${row.finalRevenueSharePct}% · 위반 ${row.violations.length}`)
  }
}

}
const baseline = play(referenceSeed, 'balanced', 60)
const report = {
  engineVersion: createGame(referenceSeed).engineVersion,
  sample: '32분기·60분기 각각 10개 공통 시드 × 3개 정책. 별도 기준 시드는 표본 집계에서 제외.',
  units: { cash: '억원', asp: '억원/천 단위', inventory: '천 제품환산단위', finalRevenueSharePct: '%' },
  games, baseline
}
writeFileSync(new URL('./autoplay-results.json', import.meta.url), JSON.stringify(report, null, 2) + '\n')
const invalidGames = [...games, baseline].filter(g => g.violations.length)
if (invalidGames.length) {
  const bad = invalidGames[0]
  console.error('First failure', bad.seed, bad.strategy, bad.violations[0])
}
assert.equal(invalidGames.length, 0, 'invariants failed; see tests/autoplay-results.json')
assert.equal(baseline.status, 'complete', 'reference seed balanced policy failed')
assert.equal(baseline.turns, 60)
console.log('별도 기준 시드', baseline.seed, baseline.status, baseline.turns + 'Q')
