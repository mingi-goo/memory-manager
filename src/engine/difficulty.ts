import type { GameState, Research } from './types.ts';

export type Difficulty = 'easy' | 'normal' | 'hard' | 'hell';
export const DEFAULT_DIFFICULTY: Difficulty = 'normal';

export const DIFFICULTIES = {
  easy:   {label:'쉬움', description:'기존 경쟁 3사에 추가 혜택이 없습니다.', technologyBonus:0, cashBonus:0, researchBoost:0},
  normal: {label:'보통', description:'기존 경쟁 3사의 주력 기술이 한 세대 앞섭니다.', technologyBonus:1, cashBonus:0, researchBoost:0},
  hard:   {label:'어려움', description:'기존 경쟁 3사의 주력 기술 +1세대, 시작 현금 +20%, 연구 효율 +5%', technologyBonus:1, cashBonus:.2, researchBoost:.05},
  hell:   {label:'지옥', description:'기존 경쟁 3사의 주력 기술 +1세대, 시작 현금 +40%, 연구 효율 +15%', technologyBonus:1, cashBonus:.4, researchBoost:.15},
} as const satisfies Record<Difficulty, {
  label:string; description:string; technologyBonus:number; cashBonus:number; researchBoost:number;
}>;

export function isDifficulty(value:unknown): value is Difficulty {
  return typeof value==='string' && Object.hasOwn(DIFFICULTIES,value);
}

const SPECIALTIES: Partial<Record<string,Research>> = {kynix:'stack',nanocron:'yield',hioxia:'nand'};

// Keep a campaign's original research rate for both replay and future quarters.
export function rivalResearchBoost({difficulty,engineVersion}:GameState) {
  if(engineVersion==='0.9.0')return difficulty==='hell' ? 0.10 : 0;
  return DIFFICULTIES[difficulty].researchBoost;
}

// New campaigns only. These are already qualified processes. No opening
// rollout or retroactive change to the cost and yield of inherited WIP.
export function applyDifficulty(s:GameState) {
  const {technologyBonus,cashBonus}=DIFFICULTIES[s.difficulty];
  const researchBoost=rivalResearchBoost(s);
  for(const c of s.companies) {
    const track=SPECIALTIES[c.id];
    if(!c.active || !track)continue;
    c.ops.tech[track]+=technologyBonus;
    c.cash+=c.cash*cashBonus;
    if(researchBoost)c.researchBoost=researchBoost;
  }
}
