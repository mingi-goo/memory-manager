export const DEFAULT_DIFFICULTY = 'normal';
export const DIFFICULTIES = {
    easy: {
        label: '쉬움',
        description: '기존 경쟁 3사에 추가 혜택이 없습니다.',
        technologyBonus: 0,
        cashBonus: 0,
        researchBoost: 0
    },
    normal: {
        label: '보통',
        description: '기존 경쟁 3사의 주력 기술이 한 세대 앞섭니다.',
        technologyBonus: 1,
        cashBonus: 0,
        researchBoost: 0
    },
    hard: {
        label: '어려움',
        description: '기존 경쟁 3사의 주력 기술 +1세대, 시작 현금 +20%, 연구 효율 +5%',
        technologyBonus: 1,
        cashBonus: .2,
        researchBoost: .05
    },
    hell: {
        label: '지옥',
        description: '기존 경쟁 3사의 주력 기술 +1세대, 시작 현금 +40%, 연구 효율 +15%',
        technologyBonus: 1,
        cashBonus: .4,
        researchBoost: .15
    }
};
export function isDifficulty(value) {
    return typeof value === 'string' && Object.hasOwn(DIFFICULTIES, value);
}
const SPECIALTIES = {
    kynix: 'stack',
    nanocron: 'yield',
    hioxia: 'nand'
};
export function rivalResearchBoost({ difficulty, engineVersion }) {
    if (engineVersion === '0.9.0') return difficulty === 'hell' ? 0.10 : 0;
    return DIFFICULTIES[difficulty].researchBoost;
}
export function applyDifficulty(s) {
    const { technologyBonus, cashBonus } = DIFFICULTIES[s.difficulty];
    const researchBoost = rivalResearchBoost(s);
    for (const c of s.companies){
        const track = SPECIALTIES[c.id];
        if (!c.active || !track) continue;
        c.ops.tech[track] += technologyBonus;
        c.cash += c.cash * cashBonus;
        if (researchBoost) c.researchBoost = researchBoost;
    }
}
