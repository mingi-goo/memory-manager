import { PRODUCTS, goods, total, draw, quarterLabel, baseDecision } from './types.js?v=0.9.1';
import { COMPANIES, ENGINE_VERSION, SCHEMA_VERSION } from './scenario.js?v=0.9.1';
import { initOps, openOps, runOps, sellGoods, markFinishedInventory, planProduction, projection } from './operations.js?v=0.9.1';
import { initOrg, openOrg, payroll, resolveGroup, recordWork, closeOrg, activeDirectives, peerOffers, workforceFactors } from './organization.js?v=0.9.1';
import { initWorld, openWorld, clearMarket, rivalDecision, projectSales } from './market.js?v=0.9.1';
import { verifyReplay } from './replay.js?v=0.9.1';
import { restoreArchive, replayArchivePrefix, validateBoundaries } from './migrate.js?v=0.9.1';
import { investmentsOf, researchesOf } from './types.js?v=0.9.1';
import { PEOPLE } from './org-config.js?v=0.9.1';
import { PRICE_ADJUSTMENT_LIMIT } from './market-config.js?v=0.9.1';
export { quarterLabel };
function openQuarter(s) {
    const q = s.quarterIndex;
    s.grants = openWorld(s.world, s.companies, s.seed, q);
    for (const c of s.companies.filter((c)=>c.active)){
        openOrg(c, q, s.seed, s.campaignLength);
        openOps(c, q, workforceFactors(c).capacityFactor);
    }
}
export function createGame(seed, campaignLength = 32) {
    if (campaignLength !== 32 && campaignLength !== 60) throw Error('캠페인 길이는 32분기 또는 60분기입니다.');
    if (!Number.isSafeInteger(seed) || seed < 0 || seed > 4294967295) throw Error('시드는 0부터 4294967295 사이의 정수여야 합니다.');
    const companies = COMPANIES.map((r, i)=>({
            ...r,
            active: i < 4,
            ops: initOps(r.id),
            org: initOrg(r.id),
            policy: {
                dramUtil: 88,
                nandUtil: 94,
                hbmMix: r.mix,
                sales: goods()
            },
            entryStage: i < 4 ? 3 : 0,
            subsidy: i < 4 ? 0 : 6500,
            bias: (draw(seed, -1, 'outlook', r.id) - 0.5) * 0.12
        }));
    const s = {
        schemaVersion: SCHEMA_VERSION,
        engineVersion: ENGINE_VERSION,
        seed,
        campaignLength,
        quarterIndex: 0,
        status: 'playing',
        reason: '',
        companies,
        world: initWorld(companies, seed),
        history: [],
        decisions: [],
        grants: []
    };
    openQuarter(s);
    return s;
}
export const defaultDecision = (s)=>baseDecision(s.companies[0]);
function checkRange(x, min, max) {
    if (!Number.isFinite(x) || x < min || x > max) throw Error('정책 값이 허용 범위를 벗어났습니다.');
    return x;
}
export function checkedDecision(s, raw) {
    const p = raw?.policy;
    if (!p || !raw.responses || typeof raw.responses !== 'object' || Array.isArray(raw.responses)) throw Error('의사결정 기록이 올바르지 않습니다.');
    if (![
        null,
        'fab',
        'packaging'
    ].includes(raw.investment) || ![
        null,
        'yield',
        'stack',
        'nand'
    ].includes(raw.research)) throw Error('알 수 없는 투자 또는 연구 항목입니다.');
    const lists = [
        [
            raw.investments,
            [
                'fab',
                'packaging'
            ]
        ],
        [
            raw.researches,
            [
                'yield',
                'stack',
                'nand'
            ]
        ]
    ];
    for (const [list, kinds] of lists){
        if (list !== undefined && (!Array.isArray(list) || new Set(list).size !== list.length || list.some((k)=>!kinds.includes(k)))) throw Error('중복되거나 유효하지 않은 프로젝트 선택입니다.');
    }
    const responses = {};
    for (const [id, value] of Object.entries(raw.responses)){
        if (!activeDirectives(s.companies[0].org).some((d)=>d.id === id) || ![
            'accept',
            'amend',
            'reject'
        ].includes(value)) throw Error('유효하지 않은 그룹 지시 응답입니다.');
        responses[id] = value;
    }
    return {
        policy: {
            dramUtil: checkRange(p.dramUtil, 0, 100),
            nandUtil: checkRange(p.nandUtil, 0, 100),
            hbmMix: checkRange(p.hbmMix, 0, 100),
            sales: goods(...PRODUCTS.map((product)=>checkRange(p.sales[product], -PRICE_ADJUSTMENT_LIMIT, PRICE_ADJUSTMENT_LIMIT)))
        },
        investment: investmentsOf(raw)[0] ?? null,
        research: researchesOf(raw)[0] ?? null,
        responses,
        ...raw.investments ? {
            investments: [
                ...raw.investments
            ]
        } : {},
        ...raw.researches ? {
            researches: [
                ...raw.researches
            ]
        } : {},
        wageRaise: checkRange(raw.wageRaise, 0, PEOPLE.maxRaisePercent),
        bonusRate: checkRange(raw.bonusRate, 0, PEOPLE.maxBonusPercent)
    };
}
export function preview(s, d) {
    const c = s.companies[0];
    const choice = checkedDecision(s, d);
    return {
        production: planProduction(c, choice.policy, c.org.retention),
        supply: projection(c, s.quarterIndex, choice.policy)
    };
}
function officeRequests(opening, closing) {
    const visible = new Set([
        ...activeDirectives(opening.org),
        ...activeDirectives(closing.org)
    ].map((d)=>d.id));
    return closing.org.directives.flatMap((d)=>{
        if (!d.office || !visible.has(d.id)) return [];
        const { actual, product, track } = d.office;
        return [
            {
                kind: d.kind,
                title: d.title,
                deadline: d.deadline,
                status: d.status,
                target: d.amount,
                ...actual !== undefined ? {
                    actual
                } : {},
                ...product ? {
                    product
                } : {},
                ...track ? {
                    track
                } : {}
            }
        ];
    });
}
export function advance(previous, raw, expectedQuarter) {
    if (previous.status !== 'playing' || expectedQuarter !== previous.quarterIndex) throw Error('이미 처리된 분기입니다.');
    const d = checkedDecision(previous, raw);
    const s = {
        ...previous,
        companies: structuredClone(previous.companies),
        world: structuredClone(previous.world),
        decisions: [
            ...previous.decisions,
            d
        ],
        history: [
            ...previous.history
        ]
    };
    const q = s.quarterIndex;
    const firms = s.companies.filter((c)=>c.active);
    const estimate = projectSales(previous, d.policy.sales);
    const forecastRevenue = goods(...PRODUCTS.map((p)=>estimate[p].revenue));
    const orders = firms.map((c)=>{
        if (c.id === 'sasung') return d;
        const order = rivalDecision(c, s.world, q, s.seed);
        for (const msg of activeDirectives(c.org).filter((i)=>i.status === 'open')){
            order.responses[msg.id] = msg.kind === 'budget' && order.investment === 'fab' ? 'amend' : msg.kind === 'transfer' && c.cash < payroll(c) * 8 ? 'reject' : 'accept';
        }
        return order;
    });
    const peerPay = peerOffers(firms);
    const completions = goods();
    for(let i = 0; i < firms.length; i++){
        firms[i].policy = structuredClone(orders[i].policy);
        for (const p of PRODUCTS)completions[p] += firms[i].ops.opening.completed[p];
    }
    const market = clearMarket(s.world, s.companies, q, completions);
    const accounts = {};
    for(let i = 0; i < firms.length; i++){
        const c = firms[i], order = orders[i];
        const subsidy = s.grants.filter((g)=>g.id === c.id).reduce((v, g)=>v + g.cash, 0);
        const openingCash = c.cash - subsidy;
        const group = resolveGroup(c, order, q, s.seed, s.campaignLength);
        const accepted = {
            ...order,
            investments: group.allowedInvestments,
            investment: group.allowedInvestments[0] ?? null
        };
        const salary = payroll(c);
        const revenue = market.revenues[c.id] ?? 0;
        const sale = market.sales[c.id] ?? goods();
        const ops = runOps(c, q, accepted, {
            seed: s.seed,
            ...workforceFactors(c),
            cashAvailable: Math.max(0, c.cash + revenue - salary)
        });
        for (const project of c.ops.projects.filter((p)=>p.started === q && p.paidStages > 0))recordWork(c, q, project.kind, null);
        const cogs = sellGoods(c, sale);
        ops.inventoryWriteDown = markFinishedInventory(c.ops, market.prices, market.sold);
        ops.periodExpense += total(ops.inventoryWriteDown);
        const operatingBeforeBonus = revenue - cogs - ops.periodExpense - salary;
        const operatingCash = revenue - ops.fixedCash - ops.variableCash - ops.researchCash - salary;
        c.cash += operatingCash - ops.capex;
        const org = closeOrg(c, order, q, operatingBeforeBonus, {
            peerOffer: peerPay[c.id],
            operatingCash,
            seed: s.seed
        });
        const notes = [
            ...group.notes,
            ...ops.notes,
            ...org.notes
        ];
        const groupClose = c.org.groupName ? {
            trust: c.org.trust,
            posture: c.org.posture,
            budget: c.org.budget,
            committed: c.org.committed,
            ...c.id === 'sasung' ? {
                officeRequests: officeRequests(previous.companies[0], c)
            } : {}
        } : undefined;
        accounts[c.id] = {
            ...groupClose ? {
                groupClose
            } : {},
            people: org.people,
            liquidity: org.liquidity,
            revenue,
            cogs,
            payroll: salary,
            operatingProfit: operatingBeforeBonus - org.bonusExpense,
            preBonusProfit: operatingBeforeBonus,
            bonusExpense: org.bonusExpense,
            opCash: operatingCash - org.bonusPaid,
            cash: c.cash,
            debt: c.debt,
            openingCash,
            transfer: group.transfer,
            subsidy,
            interest: org.interest,
            bonusPaid: org.bonusPaid,
            borrowed: org.borrowed,
            repaid: org.repaid,
            inventory: {
                ...c.ops.inventory
            },
            inventoryValue: total(c.ops.inventoryValue),
            ops,
            notes
        };
        if (org.insolvent) {
            if (c.id === 'sasung') {
                s.status = 'insolvent';
                s.reason = org.insolvencyReason;
            } else c.active = false;
        }
    }
    const a = accounts.sasung;
    const prior = s.history.at(-2)?.accounts.sasung.ops.starts;
    const source = prior ? `${quarterLabel(q - 2)} 투입분에서 DRAM ${a.ops.completed.DRAM.toFixed(1)}천 단위와 NAND ${a.ops.completed.NAND.toFixed(1)}천 단위가 입고됐습니다.` : '전임 경영진이 투입한 DRAM·NAND 로트가 입고됐습니다.';
    const notes = [
        source,
        ...a.notes,
        ...s.world.notes
    ];
    const record = {
        q,
        forecastRevenue,
        market,
        accounts,
        notes,
        events: s.world.events.filter((e)=>e.start <= q && q <= e.end).map((e)=>e.id)
    };
    s.history.push(record);
    if (s.status === 'playing') {
        if (q === s.campaignLength - 1) {
            s.status = 'complete';
            s.reason = `${s.campaignLength / 4}년, ${s.campaignLength}분기의 경영을 마쳤습니다.`;
        } else {
            s.quarterIndex = q + 1;
            openQuarter(s);
        }
    }
    return s;
}
export function validateState(s) {
    if (!s || typeof s !== 'object' || s.schemaVersion !== SCHEMA_VERSION || s.engineVersion !== ENGINE_VERSION) throw Error('호환되지 않는 저장 버전입니다.');
    if (!Array.isArray(s.history) || !Array.isArray(s.companies) || !Array.isArray(s.decisions) || ![
        32,
        60
    ].includes(s.campaignLength) || s.decisions.length > s.campaignLength || s.history.length !== s.decisions.length || s.quarterIndex !== (s.status === 'playing' ? s.history.length : s.history.length - 1)) throw Error('분기와 결정 기록이 일치하지 않습니다.');
    for (const c of s.companies){
        if (![
            c.cash,
            c.debt,
            c.subsidy,
            c.org.trust,
            c.org.treasury,
            c.ops.dieBank,
            ...Object.values(c.ops.inventory),
            ...Object.values(c.ops.inventoryValue)
        ].every(Number.isFinite)) throw Error('재무·재고에 유효하지 않은 값이 있습니다.');
        if (c.debt > c.org.creditLimit + 1e-6 || c.subsidy < 0 || c.ops.dieBank < 0 || Object.values(c.ops.inventory).some((x)=>x < 0)) throw Error('재고 또는 자금 제약을 위반했습니다.');
    }
    return true;
}
export const serialize = (s)=>JSON.stringify(s);
export function replayDecision(s, order, record) {
    const next = advance(s, order, s.quarterIndex);
    for (const c of next.companies){
        const account = record?.accounts?.[c.id];
        const closed = next.history.at(-1).accounts[c.id];
        if (!account || !closed || closed.debt === account.debt && closed.cash === account.cash) continue;
        verifyReplay(closed, account, false);
        c.debt = account.debt;
        if (c.cash === closed.cash) c.cash = account.cash;
    }
    return next;
}
export function restore(json) {
    let saved;
    try {
        saved = JSON.parse(json);
    } catch  {
        throw Error('JSON 형식의 저장 파일을 읽을 수 없습니다.');
    }
    if ([
        '0.3.0',
        '0.4.0',
        '0.4.1'
    ].includes(saved?.engineVersion)) return restoreArchive(json);
    validateState(saved);
    validateBoundaries(saved);
    const q041 = saved.v041Quarters;
    let replay = q041 === undefined ? createGame(saved.seed, saved.campaignLength) : replayArchivePrefix(saved, q041);
    for (const order of saved.decisions.slice(q041 ?? 0))replay = replayDecision(replay, order, saved.history[replay.quarterIndex]);
    verifyReplay(replay, saved, false);
    return replay;
}
