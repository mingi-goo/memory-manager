import { defaultDecision } from '../src/engine/index.ts'

export const strategies = {
  balanced: '균형 운영',
  conserve: '감산·현금 보존',
  expand: '공격적 증산·투자'
}
export const sampleSeeds = [11, 23, 37, 41, 53, 67, 79, 83, 97, 101]
export const referenceSeed = 2027

// Each policy observes only its own books and the current public quarter. Schedule
// investment proposals independently of whether the group approves them.
export function choose(state, strategy) {
  const d = defaultDecision(state)
  const p = state.companies.find(c => c.id === 'sasung')
  const q = state.quarterIndex
  if (strategy === 'conserve') {
    d.policy.dramUtil = 67
    d.policy.nandUtil = 56
    d.policy.hbmMix = 20
    d.investment = null
    d.research = (q % 12 === 2 && p.cash >= 4000) ? 'yield' : null
  } else if (strategy === 'expand') {
    d.policy.dramUtil = 100
    d.policy.nandUtil = 100
    d.policy.hbmMix = 40
    d.investment = q % 10 === 0 ? 'fab' : q % 10 === 5 ? 'packaging' : null
    d.research = q % 6 === 1 ? ['yield', 'stack', 'nand'][Math.floor(q / 6) % 3] : null
  } else if (strategy === 'balanced') {
    d.policy.dramUtil = 85
    d.policy.nandUtil = q < 3 ? 72 : 84
    d.policy.hbmMix = 24
    d.investment = q % 16 === 3 && p.cash >= 4000 ? 'packaging' : null
    d.research = q % 8 === 1 && p.cash >= 2000 ? ['yield', 'stack', 'nand'][Math.floor(q / 8) % 3] : null
  } else throw Error('Unknown policy: ' + strategy)
  const concession = strategy === 'conserve' ? -4 : strategy === 'expand' ? -2 : 0
  d.policy.sales = { DRAM: concession, HBM: strategy === 'expand' ? 2 : 0, NAND: concession }
  for (const directive of p.org.directives.filter(x => x.status === 'open')) {
    d.responses[directive.id] = strategy === 'expand' && directive.kind === 'budget' ? 'amend' : 'accept'
  }
  d.wageRaise = strategy === 'expand' ? 5 : strategy === 'conserve' ? 2 : 3
  d.bonusRate = strategy === 'expand' ? 8 : strategy === 'conserve' ? 3 : 5
  return d
}
