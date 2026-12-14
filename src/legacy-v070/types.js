export const PRODUCTS = [
    'DRAM',
    'HBM',
    'NAND'
];
export const goods = (d = 0, h = 0, n = 0)=>({
        DRAM: d,
        HBM: h,
        NAND: n
    });
export const total = (v)=>v.DRAM + v.HBM + v.NAND;
export const quarterLabel = (q)=>`+${Math.floor(q / 4)}년 ${q % 4 + 1}분기`;
export function draw(seed, q, system, id = '') {
    let h = 2166136261;
    for (const c of [
        seed,
        q,
        system,
        id
    ].join('|'))h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    h = Math.imul(h ^ h >>> 16, 0x21f0aaad);
    h = Math.imul(h ^ h >>> 15, 0x735a2d97);
    return ((h ^ h >>> 15) >>> 0) / 4294967296;
}
export const investmentsOf = (d)=>d.investments ?? (d.investment ? [
        d.investment
    ] : []);
export const researchesOf = (d)=>d.researches ?? (d.research ? [
        d.research
    ] : []);
function toggle(items, key) {
    return items.includes(key) ? items.filter((x)=>x !== key) : [
        ...items,
        key
    ];
}
export function toggleProject(d, field, kind) {
    if (field === 'investment' && (kind === 'fab' || kind === 'packaging')) {
        d.investments = toggle(investmentsOf(d), kind);
        d.investment = d.investments[0] ?? null;
    } else if (field === 'research' && (kind === 'yield' || kind === 'stack' || kind === 'nand')) {
        d.researches = toggle(researchesOf(d), kind);
        d.research = d.researches[0] ?? null;
    }
}
export const baseDecision = (c)=>({
        policy: structuredClone(c.policy),
        investment: null,
        research: null,
        responses: {},
        wageRaise: 3,
        bonusRate: 5
    });
