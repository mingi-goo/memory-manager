import fs from 'node:fs';
import { createGame, advance } from '../src/legacy-v050/index.ts';
import { choose, strategies } from '../tests/policies.mjs';

const results = [];
for (const length of [32, 60]) for (const seed of [11, 67, 79, 101]) {
  for (const policy of ['balanced', 'conserve', 'expand']) {
    let state = createGame(seed, length);
    while (state.status === 'playing') state = advance(state, choose(state, policy), state.quarterIndex);
    const player = state.companies[0];
    const firms = Object.fromEntries(state.companies.map(company => {
      const accounts = state.history.flatMap(row => row.accounts[company.id] ? [row.accounts[company.id]] : []);
      const sum = fn => accounts.reduce((n, account) => n + fn(account), 0);
      return [company.id, { operatingProfit: sum(a => a.operatingProfit), revenue: sum(a => a.revenue),
        operatingCash: sum(a => a.opCash), capex: sum(a => a.ops.capex), research: sum(a => a.ops.researchCash),
        cash: company.cash, debt: company.debt, active: company.active,
        unpaidBonus: company.org.awards.reduce((n, a) => n + a.awarded - a.paid, 0) }];
    }));
    const p = firms[player.id];
    const rivalProfit = Math.max(firms.kynix.operatingProfit, firms.nanocron.operatingProfit);
    results.push({ length, seed, policy, name: strategies[policy], engineVersion: state.engineVersion,
      status: state.status, turns: state.history.length, profitLeadVsStrongestPeer: p.operatingProfit - rivalProfit, firms });
  }
}
const report = {
  description: 'Existing public-information policies, same seeds for paired comparisons. No source edits. Four seeds by three policies by 32/60 quarters. All policies retain HBM exposure; this does not establish viable HBM-free strategies.',
  sourceVersion: '0.5.1', units: '억원', results,
};
const destination = new URL('./randomness-balance-policy-results.json', import.meta.url);
fs.writeFileSync(destination, JSON.stringify(report, null, 2));
console.log(destination, results.length, 'games');
