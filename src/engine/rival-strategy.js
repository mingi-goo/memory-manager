import { goods, PRODUCTS, researchesOf } from './types.js?v=0.9.1';
import { RIVAL_PROFILES } from './rival-planning.js?v=0.9.1';
import { FACTORY, FAB_INSTALLMENTS, PACKAGE_INSTALLMENTS, FAB_COST, PACKAGE_COST, PACKAGE_UNITS, DIES_PER_STACK, FRONT_COST, FAB_RAMP } from './ops-config.js?v=0.9.1';
import { activeResearch, assetDepreciation, researchTerms } from './operations.js?v=0.9.1';
import { payroll, debtInterest, workforceFactors } from './organization.js?v=0.9.1';
const clamp = (v, low = 0, high = 1)=>Math.max(low, Math.min(high, v));
const serves = (c, p)=>p === 'NAND' ? c.ops.capacity.nand > 0 : p === 'DRAM' ? c.ops.capacity.dram > 0 : c.ops.capacity.packaging > 0;
const reasons = {
    balance: '수급과 재고 추이를 보며 생산 속도를 조절합니다.',
    expansion: '수요 증가에 대비해 공급 능력을 늘리는 데 무게를 둡니다.',
    margin: '판매 가격과 수익성을 우선해 생산 계획을 조정합니다.',
    defense: '경쟁사의 가격 공세와 고객 이탈에 대응해 점유율을 방어합니다.',
    technology: '주력 제품의 경쟁력을 높이기 위해 기술 개발을 우선합니다.',
    survival: '현금 확보를 위해 신규 지출을 줄이고 재고 판매를 우선합니다.'
};
function signals(c, w, prior, builds, q) {
    const last = w.last;
    let priceWar = 0, cuts = 0, building = 0, lag = 0;
    for (const p of PRODUCTS.filter((p)=>serves(c, p))){
        const line = p === 'DRAM' ? 'dram' : p === 'HBM' ? 'packaging' : 'nand';
        const incoming = builds.filter((b)=>b.owner !== c.id && b.line === line && b.ready >= q).reduce((n, b)=>n + b.units, 0);
        building = Math.max(building, incoming / Math.max(1, w.demand[p]));
        const own = w.previousOffers?.[p]?.find((o)=>o.id === c.id);
        lag = Math.max(lag, own?.lag ?? 0);
        if (!last || !prior.length) continue;
        const previous = prior.reduce((sum, row)=>sum + row.supply[p], 0) / prior.length;
        if (previous > 0) cuts = Math.max(cuts, 1 - last.supply[p] / previous);
        for (const [id, volume] of Object.entries(last.sales)){
            if (id === c.id || volume[p] < .04 * last.sold[p] || volume[p] <= 0) continue;
            const prices = prior.filter((row)=>row.sales[id]?.[p] > 0 && row.premiums?.[id]);
            if (!prices.length) continue;
            const standing = prices.reduce((sum, row)=>sum + row.premiums[id][p], 0) / prices.length;
            const posted = last.premiums?.[id]?.[p] ?? 0;
            priceWar = Math.max(priceWar, Math.min(standing - posted, 5 - posted));
        }
    }
    return {
        priceWar: clamp(priceWar / 15),
        cuts: clamp(cuts / .30),
        building: clamp(building / .35),
        lag
    };
}
export function planStrategy(c, w, q, prior, builds, tight, distress) {
    const signal = signals(c, w, prior, builds, q);
    const ceo = c.leadership;
    const recent = (ceo?.recent ?? []).filter((r)=>r.q < q).slice(-4);
    const revenue = recent.reduce((sum, r)=>sum + r.revenue, 0);
    const margin = recent.reduce((sum, r)=>sum + r.profit, 0) / Math.max(1, revenue);
    const shareLoss = recent.length >= 2 ? recent[0].share - recent.at(-1).share : 0;
    const error = recent.reduce((sum, r)=>sum + ((r.forecast ?? r.profit) - r.profit), 0) / Math.max(1, revenue);
    const disappointment = clamp(error * 3);
    const highDemand = Math.max(...PRODUCTS.filter((p)=>serves(c, p)).map((p)=>tight[p]));
    const style = ceo?.style;
    const score = {
        balance: .42,
        expansion: highDemand + .42 * signal.cuts - .45 * signal.building - .4 * disappointment + (style === 'growth' ? .32 : 0),
        margin: clamp(-margin * 3) + .48 * signal.building + .38 * disappointment + (style === 'finance' ? .3 : 0),
        defense: .64 * signal.priceWar + clamp(shareLoss * 8) + (style === 'share' ? .28 : 0),
        technology: .36 * signal.lag + (style === 'technology' ? .3 : 0),
        survival: distress * 1.15 + .3 * clamp(-margin * 3)
    };
    const incumbent = ceo?.strategy ?? 'balance';
    const emergency = distress > .75 || c.org.liquidity.stressQuarters >= 3;
    let strategy = incumbent;
    if (emergency) strategy = 'survival';
    else if (!ceo || q === ceo.since || q - ceo.strategySince >= 4 || incumbent === 'survival' && distress < .2) {
        if (q !== ceo?.since) score[incumbent] += .10;
        for (const name of Object.keys(score)){
            if (score[name] > score[strategy]) strategy = name;
        }
    }
    let reason = reasons[strategy];
    if (strategy === 'expansion' && signal.cuts > .55) reason = '업계 공급이 최근 평균보다 줄어 증산을 검토합니다.';
    if (strategy === 'margin' && signal.building > .5) reason = '경쟁사의 증설 계획에 대응해 수익성 위주로 생산을 조절합니다.';
    else if (strategy === 'margin' && disappointment > .25) reason = '영업이익이 예상보다 낮아 수익성 위주로 생산을 조절합니다.';
    if (strategy === 'defense' && shareLoss > .01) reason = `최근 ${recent.length}분기 동안 매출 점유율이 ${(shareLoss * 100).toFixed(1)}%p 하락해 고객 유지에 집중합니다.`;
    if (strategy === 'technology' && signal.lag > 0) reason = `인증 세대가 선두보다 최대 ${signal.lag}세대 뒤처져 기술 개발을 우선합니다.`;
    return {
        strategy,
        reason,
        signal,
        disappointment
    };
}
function alternatives(ctx) {
    const { c, order, direction } = ctx;
    const { strategy, signal } = direction;
    const k = c.ops.capacity;
    const candidates = [];
    const add = (label, dram, nand, mix, investment = null, benefit = 0)=>{
        const dramUtil = k.dram ? Math.round(clamp(dram, 0, 100)) : 0;
        const ceiling = 100 * k.packaging / Math.max(.1, k.dram * dramUtil / 100 * ctx.bits.HBM);
        const policy = {
            dramUtil,
            nandUtil: k.nand ? Math.round(clamp(nand, 0, 100)) : 0,
            hbmMix: Math.min(Math.round(clamp(mix, 0, 100)), Math.floor(ceiling)),
            sales: order.policy.sales
        };
        if (!candidates.some((o)=>o.policy.dramUtil === dramUtil && o.policy.nandUtil === policy.nandUtil && o.policy.hbmMix === policy.hbmMix && o.investment === investment)) candidates.push({
            label,
            policy,
            investment,
            benefit
        });
    };
    const { dramUtil, nandUtil, hbmMix } = order.policy;
    const style = c.leadership?.style;
    const stance = style === 'growth' ? 3 : style === 'finance' ? -3 : style === 'share' ? 2 : 0;
    const shift = (strategy === 'expansion' ? 4 : strategy === 'survival' ? -8 : 0) + stance + 4 * signal.cuts - 4 * signal.building;
    const dram = dramUtil + shift, nand = nandUtil + shift;
    add('현 가동률 유지', c.policy.dramUtil, c.policy.nandUtil, c.policy.hbmMix);
    add('수급 대응', dram, nand, hbmMix);
    add('감산·현금 보존', dram - 16, nand - 16, hbmMix);
    add('증산·점유율 방어', dram + 9, nand + 9, hbmMix);
    if (k.packaging > 0) {
        add('범용 DRAM 확대', dram, nand, hbmMix - 10);
        add('HBM 비중 확대', dram, nand, hbmMix + 10);
    }
    return candidates;
}
function commitments(ctx) {
    const { c, q, order, outlook } = ctx;
    const labs = activeResearch(c.ops).map((r)=>({
            kind: r.kind,
            left: r.total - r.paid,
            rate: r.total / r.minQuarters
        }));
    for (const kind of researchesOf(order)){
        if (labs.some((l)=>l.kind === kind)) continue;
        const spec = researchTerms(c.ops, kind);
        labs.push({
            kind,
            left: spec.cost,
            rate: spec.cost / spec.minQuarters
        });
    }
    const staff = workforceFactors(c);
    const wages = payroll(c), interest = debtInterest(c);
    return Array.from({
        length: outlook.path.length + 1
    }, (_, t)=>{
        const capacity = {
            ...c.ops.baseCapacity
        };
        const assets = assetDepreciation(c.ops, q + t);
        let depreciation = assets.front + assets.packaging, due = 0;
        for (const project of c.ops.projects){
            const schedule = project.kind === 'fab' ? FAB_INSTALLMENTS : PACKAGE_INSTALLMENTS;
            const age = q + t - (project.ready ?? q + schedule.length - project.paidStages);
            if (age < 0) {
                due += project.total * (schedule[project.paidStages + t] ?? 0);
                continue;
            }
            capacity[project.line] += project.units * (project.kind === 'fab' ? FAB_RAMP[Math.min(age, FAB_RAMP.length - 1)] : 1);
            if (project.ready === null) depreciation += project.total / FACTORY.assetLifeQuarters;
        }
        const busy = labs.filter((l)=>l.left > 1e-7);
        let research = 0;
        for (const lab of busy){
            const cost = Math.min(lab.left, lab.rate * Math.min(1, staff.researchFactor / busy.length));
            lab.left -= cost;
            research += cost;
        }
        return {
            capacity,
            interest,
            wages,
            research,
            depreciation,
            due
        };
    });
}
function project(ctx, option, schedule) {
    const { c, world, q, outlook, variable, bits, stackYield, reserve } = ctx;
    const { policy, investment } = option;
    const horizon = outlook.path.length;
    const receipts = Array.from({
        length: horizon + 4
    }, ()=>goods());
    const dieLots = Array(horizon + 4).fill(0);
    let dies = c.ops.dieBank / DIES_PER_STACK;
    for (const lot of c.ops.wip){
        const t = lot.due - q;
        if (t < 1 || t > horizon) continue;
        if (lot.product === 'HBM' && lot.stage === 'frontEnd') dieLots[t] += lot.quantity / DIES_PER_STACK;
        else receipts[t][lot.product] += lot.quantity;
    }
    const inventory = {
        ...c.ops.inventory
    };
    const capacity = c.org.retention;
    let cash = c.cash, worst = cash, profit = 0, forecast = 0, sales = 0, industry = 0;
    const products = PRODUCTS.filter((p)=>serves(c, p) || p === 'HBM' && (ctx.packageValue > 0 || schedule[horizon].capacity.packaging > 0));
    for(let t = 0; t <= horizon; t++){
        const { capacity: k, wages, interest, research, depreciation, due } = schedule[t];
        const mark = t === 0 ? world : outlook.path[t - 1];
        const expanded = investment === 'packaging' && t >= PACKAGE_INSTALLMENTS.length;
        const slots = k.packaging + (expanded ? PACKAGE_UNITS : 0);
        let packaged = c.ops.opening.packageAttempts;
        if (t > 0) {
            dies += dieLots[t];
            packaged = Math.min(dies, slots * capacity);
            dies -= packaged;
            receipts[t + 1].HBM += packaged * stackYield;
        }
        let revenue = 0, material = 0;
        for (const p of products){
            inventory[p] += receipts[t][p];
            const prior = world.last?.sales[c.id]?.[p] ?? 0;
            const oldDemand = world.last?.demand[p] ?? world.demand[p];
            const natural = p === 'NAND' ? k.nand * bits.NAND : p === 'HBM' ? slots * stackYield : k.dram * bits.DRAM * (1 - policy.hbmMix / 100);
            const fallback = Math.min(natural * .9, mark.demand[p] * RIVAL_PROFILES[c.id].shareTarget);
            const base = prior > 0 ? .65 * prior * mark.demand[p] / Math.max(1, oldDemand) + .35 * fallback : fallback;
            const move = policy.sales[p] - c.policy.sales[p];
            const orders = base * clamp(Math.exp(-move * .02), .6, 1.4);
            const sold = Math.min(inventory[p], mark.demand[p], orders);
            inventory[p] -= sold;
            revenue += sold * mark.prices[p] * (1 + policy.sales[p] / 100);
            material += sold * variable[p];
            if (t > 0) industry += mark.demand[p] * mark.prices[p];
        }
        const wafer = k.dram * capacity * policy.dramUtil / 100;
        const hbm = wafer * policy.hbmMix / 100, nand = k.nand * capacity * policy.nandUtil / 100;
        receipts[t + 2].DRAM += (wafer - hbm) * bits.DRAM;
        receipts[t + 2].NAND += nand * bits.NAND;
        dieLots[t + 2] += hbm * bits.HBM;
        const starts = (wafer - hbm) * FRONT_COST.DRAM + hbm * FRONT_COST.HBM + nand * FRONT_COST.NAND;
        const fixed = (k.dram + k.nand) * FACTORY.facilitiesCash + slots * FACTORY.packageFixedCash + wages + research;
        const op = revenue - material - fixed - depreciation - (expanded ? PACKAGE_COST / FACTORY.assetLifeQuarters : 0);
        const installment = investment === 'fab' ? FAB_COST * (FAB_INSTALLMENTS[t] ?? 0) : investment === 'packaging' ? PACKAGE_COST * (PACKAGE_INSTALLMENTS[t] ?? 0) : 0;
        if (investment === 'fab' && t === 2) cash += ctx.matchingGrant;
        cash += revenue - fixed - interest - starts - packaged * FACTORY.packageVariable - installment - due;
        worst = Math.min(worst, cash);
        if (t === 1) forecast = op;
        if (t > 0) {
            profit += op;
            sales += revenue;
        }
    }
    const inventoryCost = products.reduce((n, p)=>n + inventory[p] * variable[p], 0);
    const risk = clamp(.72 * clamp((reserve - worst) / reserve) + .28 * clamp(inventoryCost / Math.max(1, sales)));
    return {
        label: option.label,
        profit,
        share: clamp(sales / Math.max(1, industry)),
        risk,
        forecast
    };
}
export function evaluateOptions(ctx) {
    const { direction, c, outlook, order } = ctx;
    const { strategy, reason } = direction;
    const horizon = outlook.path.length;
    const choices = alternatives(ctx);
    const schedule = commitments(ctx);
    const scale = Math.max(1, c.ops.capacity.dram + c.ops.capacity.nand) * horizon;
    const score = (o, r)=>{
        const p = o.policy, base = order.policy;
        const deviation = ((p.dramUtil - base.dramUtil) ** 2 + (p.nandUtil - base.nandUtil) ** 2 + (p.hbmMix - base.hbmMix) ** 2) / 400;
        const appetite = strategy === 'expansion' ? 1.45 : strategy === 'margin' ? .65 : 1;
        const caution = strategy === 'survival' ? 4 : 1 + direction.disappointment;
        const weight = strategy === 'defense' ? 5 : 1;
        return r.profit / scale + o.benefit * appetite + weight * r.share - caution * r.risk - .6 * deviation;
    };
    const results = choices.map((o)=>project(ctx, o, schedule));
    const scores = choices.map((o, i)=>score(o, results[i]));
    const policy = choices[scores.indexOf(Math.max(...scores))].policy;
    function invest(label, investment, benefit) {
        if (benefit <= 0 || strategy === 'survival') return;
        const o = {
            label,
            policy,
            investment,
            benefit
        };
        const result = project(ctx, o, schedule);
        choices.push(o);
        results.push(result);
        scores.push(score(o, result));
    }
    invest('신규 팹 착공', 'fab', ctx.fabValue);
    invest('패키징 증설', 'packaging', ctx.packageValue);
    const best = scores.indexOf(Math.max(...scores));
    const plan = {
        strategy,
        reason,
        horizon,
        forecast: results[best].forecast,
        alternatives: results.map(({ label, profit, share, risk })=>({
                label,
                profit,
                share,
                risk
            }))
    };
    return {
        policy: choices[best].policy,
        investment: choices[best].investment,
        plan
    };
}
