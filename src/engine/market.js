import { PRODUCTS, baseDecision, draw, goods } from './types.js?v=0.6.1';
import { allocateCustomerOrders, MARKET_RULES, pricePressure } from './marketRules.js?v=0.6.1';
import { BUYER_BUDGETS, CUSTOMER_RETENTION, CUSTOMER_SWITCHING, ENTRANT_PROGRAM, EVENT_TEMPLATES, PRICE_ADJUSTMENT_LIMIT, PRODUCT_MARKETS, STOCK_OVERHANG_WEIGHT } from './market-config.js?v=0.6.1';
import { FACTORY, FRONT_COST, FAB_COST, PACKAGE_COST, MAX_TECH } from './ops-config.js?v=0.6.1';
export { pricePressure, MARKET_RULES };
const clamp = (n, a, b)=>Math.min(b, Math.max(a, n));
const byProduct = (f)=>goods(f('DRAM'), f('HBM'), f('NAND'));
const programOf = (c)=>ENTRANT_PROGRAM[c.id];
const entrant = (c)=>Boolean(programOf(c));
const currentOpsSupply = (c)=>{
    const k = c.ops.capacity, y = c.ops.yields, p = c.policy;
    return goods(k.dram * p.dramUtil / 100 * (1 - p.hbmMix / 100) * y.DRAM, Math.min(k.packaging, k.dram * p.dramUtil / 100 * p.hbmMix / 100 * y.HBM) * FACTORY.packageYield, k.nand * p.nandUtil / 100 * y.NAND);
};
export function initWorld(companies, seed) {
    const incumbents = companies.filter((c)=>c.active && !entrant(c));
    const installed = incumbents.map(currentOpsSupply);
    const initialStock = byProduct((p)=>incumbents.reduce((sum, c)=>sum + c.ops.inventory[p], 0));
    const initialSupply = byProduct((p)=>installed.reduce((sum, s)=>sum + s[p], 0));
    const baseDemand = byProduct((p)=>Math.max(1, initialSupply[p]) * PRODUCT_MARKETS[p].openingLoad);
    return {
        q: -1,
        prices: byProduct((p)=>PRODUCT_MARKETS[p].openingQuote),
        demand: {
            ...baseDemand
        },
        baseDemand,
        initialSupply,
        initialStock,
        macro: (draw(seed, -1, 'macro') - 0.5) * 0.05,
        sector: goods(),
        events: [],
        last: null,
        grantsPaid: [],
        notes: [],
        clampCount: 0,
        quarterClamps: 0
    };
}
export function eventFactors(events, q) {
    return byProduct((p)=>events.reduce((factor, e)=>e.start <= q && q <= e.end ? factor * e.effects[p] : factor, 1));
}
function scheduleEvents(w, seed, q) {
    const eligible = EVENT_TEMPLATES.filter((t)=>q >= t.minQuarter && w.macro >= t.macroMin && w.macro <= t.macroMax && !w.events.some((e)=>e.template === t.id && q <= e.end + t.cooldown) && draw(seed, q, 'event-occurrence', t.id) < t.probability);
    eligible.sort((a, b)=>draw(seed, q, 'event-priority', a.id) - draw(seed, q, 'event-priority', b.id));
    const e = eligible[0];
    if (e) w.events.push({
        id: e.id + '-' + q,
        template: e.id,
        title: e.title,
        description: e.description,
        announced: q,
        start: q + e.notice,
        end: q + e.notice + e.duration - 1,
        effects: {
            ...e.effects
        }
    });
    for (const item of w.events){
        if (item.announced === q) w.notes.push(item.title + (item.start > q ? ' 예고' : ' 시행'));
        else if (item.start === q) w.notes.push(item.title + ' 시행');
        if (item.end + 1 === q) w.notes.push(item.title + ' 종료');
    }
}
function entrantOpening(w, company, q, grants) {
    const plan = programOf(company);
    if (!plan || q < plan.entry - 2 || company.org.liquidity?.defaultQ != null) return;
    const ops = company.ops;
    const install = (key, maximum, reason)=>{
        const id = company.id + '-' + key;
        if (w.grantsPaid.includes(id) || company.subsidy <= 0) return;
        const amount = Math.min(maximum, company.subsidy);
        company.subsidy -= amount;
        company.cash += amount;
        w.grantsPaid.push(id);
        grants.push({
            id: company.id,
            cash: amount,
            reason
        });
        w.notes.push(company.name + ' · ' + reason + ' ' + Math.round(amount) + '억 원');
    };
    if (!company.active && !w.grantsPaid.includes(company.id + '-pilot') && company.subsidy > 0) {
        company.active = true;
        install('pilot', 1450, '파일럿 라인 가동 지원');
    }
    if (!company.active) return;
    const p = plan.product;
    const due = ops.wip.filter((l)=>l.product === p && l.stage === 'frontEnd' && l.due <= q);
    const completed = ops.processed[p] + due.reduce((n, l)=>n + l.wafers, 0);
    const hasSample = ops.inventory[p] > 0 || due.some((l)=>l.quantity > 0);
    const oldStage = company.entryStage;
    if (q >= plan.entry && ops.yields[p] >= 0.50 && completed >= 2 && hasSample && company.entryStage === 0) company.entryStage = 1;
    if (company.entryStage === 1 && q >= plan.entry + 2 && ops.tech[plan.research] >= 1 && completed >= 24 && ops.yields[p] >= 0.55) company.entryStage = 2;
    if (company.entryStage === 2 && q >= plan.entry + 6 && ops.tech[plan.research] >= 2 && completed >= 80 && ops.yields[p] >= 0.60) company.entryStage = 3;
    if (company.entryStage > oldStage) {
        w.notes.push(company.name + ' · ' + (company.entryStage === 1 ? '범용' : company.entryStage === 2 ? '모바일' : p === 'NAND' ? '기업용 SSD' : '서버 DRAM') + ' 판매 자격 취득');
    }
    if (oldStage >= 1) install('commercial', 1000, '초도 양산 검증 지원');
    if (ops.projects.some((i)=>i.kind === 'fab' && i.paidStages >= 2)) install('foundation', 1950, '팹 건설 진척 지원');
    if (oldStage >= 2) install('mobile', 1100, '모바일 적격성 지원');
    if (oldStage >= 3 && ops.projects.some((i)=>i.kind === 'fab' && i.ready !== null && i.ready <= q)) install('advanced', 1000, '고도화 투자 지원');
}
export function baselineDemand(world, q) {
    return byProduct((p)=>world.baseDemand[p] * (1 + PRODUCT_MARKETS[p].quarterlyGrowth) ** q);
}
function marketableStock(row, p) {
    return row.effectiveInventory?.[p] ?? Math.max(0, row.offered[p] - row.sold[p]);
}
function nextQuote(row, p) {
    const overhang = row.overhang?.[p] ?? 0;
    const overhangPressure = STOCK_OVERHANG_WEIGHT * Math.tanh(overhang / Math.max(1, row.demand[p]));
    return pricePressure(row.quotes[p], PRODUCT_MARKETS[p].price, row.demand[p], row.effectiveProduction?.[p] ?? row.supply[p], marketableStock(row, p), overhangPressure);
}
export function openWorld(world, companies, seed, q) {
    if (world.q === q) return [];
    world.q = q;
    world.notes = [];
    world.quarterClamps = 0;
    for (const p of PRODUCTS){
        const prev = world.last;
        if (prev) {
            const pressure = nextQuote(prev, p);
            world.prices[p] = pressure.price;
            world.quarterClamps += Number(pressure.pressureClamped) + Number(pressure.priceClamped);
        }
        world.sector[p] = 0.80 * world.sector[p] + (draw(seed, q, 'demand-sector', p) - 0.5) * 0.055;
    }
    world.clampCount += world.quarterClamps;
    world.macro = MARKET_RULES.macroInertia * world.macro + (draw(seed, q, 'demand-macro') * 2 - 1) * MARKET_RULES.macroInnovation;
    scheduleEvents(world, seed, q);
    const effects = eventFactors(world.events, q);
    const baseline = baselineDemand(world, q);
    world.demand = byProduct((p)=>baseline[p] * (1 + world.macro + world.sector[p]) * effects[p] * (world.prices[p] / PRODUCT_MARKETS[p].price) ** -PRODUCT_MARKETS[p].elasticity);
    const grants = [];
    for (const c of companies)entrantOpening(world, c, q, grants);
    return grants;
}
function salesTier(c, p) {
    if (!c.active) return -1;
    if (!entrant(c)) {
        if (p === 'DRAM' && c.ops.capacity.dram <= 0 || p === 'HBM' && c.ops.capacity.packaging <= 0 || p === 'NAND' && c.ops.capacity.nand <= 0) return -1;
        return p === 'HBM' ? 0 : 2;
    }
    const plan = programOf(c);
    if (p === 'HBM') return plan.product === 'DRAM' && c.entryStage === 3 && c.ops.tech.stack >= 1 && c.ops.capacity.packaging > 0 ? 0 : -1;
    return p === plan.product ? c.entryStage - 1 : -1;
}
function productSegments(p) {
    return p === 'HBM' ? [
        1
    ] : MARKET_RULES.exposure;
}
function customerHistory(world, p) {
    const last = world.last;
    if (!last) return undefined;
    const segments = productSegments(p);
    let sold = last.salesByTier?.[p];
    if (!sold) {
        const previous = world.previousOffers?.[p] ?? [];
        const known = Object.entries(last.sales).map(([id, values])=>({
                id,
                remaining: values[p],
                tier: previous.find((o)=>o.id === id)?.tier ?? segments.length - 1
            })).sort((a, b)=>a.tier - b.tier || a.id.localeCompare(b.id));
        sold = segments.map(()=>({}));
        const room = segments.map((weight)=>last.demand[p] * weight);
        for (const firm of known){
            const tiers = room.map((capacity, i)=>i <= firm.tier ? capacity : 0);
            const total = tiers.reduce((sum, n)=>sum + n, 0);
            for(let i = 0; i < tiers.length; i++){
                const amount = total > 0 ? Math.min(1, firm.remaining / total) * tiers[i] : 0;
                sold[i][firm.id] = amount;
                room[i] -= amount;
            }
        }
    }
    return {
        demand: last.demand[p],
        salesByTier: sold,
        ...CUSTOMER_SWITCHING[p]
    };
}
function knownCustomerShare(w, id, p) {
    const traded = w.last?.sold[p] ?? 0;
    return w.customerShare?.[id]?.[p] ?? (traded > 1e-10 ? (w.last?.sales[id]?.[p] ?? 0) / traded : 0);
}
function previousPremium(world, id, p) {
    const row = world.last;
    if (!row) return 0;
    if (row.premiums?.[id]) return row.premiums[id][p];
    const volume = row.sales[id]?.[p] ?? 0;
    return volume > 1e-8 ? 100 * (row.byProductRevenue[id][p] / (row.quotes[p] * volume) - 1) : 0;
}
function commercialUnits(quantity, premium, p, demand) {
    if (quantity <= 0 || premium <= 0) return Math.max(0, quantity);
    const b = BUYER_BUDGETS[p];
    const relativeAcceptance = (1 + Math.exp(-b.medianPremium / b.dispersion)) / (1 + Math.exp((premium - b.medianPremium) / b.dispersion));
    return quantity * relativeAcceptance / (1 + (1 - relativeAcceptance) * quantity / Math.max(1e-6, demand));
}
function budgetMedian(world, p, scarcity) {
    const budgets = BUYER_BUDGETS[p];
    const affordability = clamp(34 * Math.log(world.prices[p] / PRODUCT_MARKETS[p].price), -26, 24);
    return budgets.medianPremium + budgets.scarcityLift * scarcity - affordability;
}
function productBook(world, companies, p) {
    const eligible = companies.filter((c)=>salesTier(c, p) >= 0);
    const neutralShare = 1 / Math.max(1, eligible.length);
    const offers = companies.map((c)=>{
        const tier = salesTier(c, p);
        const capacity = p === 'NAND' ? c.ops.capacity.nand : p === 'HBM' ? c.ops.capacity.packaging : c.ops.capacity.dram;
        const quality = entrant(c) ? 0.77 + Math.max(0, c.entryStage - 1) * 0.09 : 1;
        const tech = p === 'HBM' ? c.ops.tech.stack : p === 'NAND' ? c.ops.tech.nand : c.ops.tech.yield;
        const share = world.last ? knownCustomerShare(world, c.id, p) : neutralShare;
        const preference = clamp(1 + CUSTOMER_RETENTION.preferenceStrength * (share - neutralShare), CUSTOMER_RETENTION.minWeight, CUSTOMER_RETENTION.maxWeight);
        return {
            id: c.id,
            tier,
            quantity: tier < 0 ? 0 : c.ops.inventory[p],
            qualityValue: (quality - 1) * 32 + CUSTOMER_SWITCHING[p].technologyValue * tech,
            baseWeight: Math.sqrt(Math.max(0.1, capacity)) * quality * (1 + 0.05 * tech) * preference,
            premium: clamp(c.policy.sales[p], -PRICE_ADJUSTMENT_LIMIT, PRICE_ADJUSTMENT_LIMIT)
        };
    });
    const available = offers.reduce((n, o)=>n + o.quantity, 0);
    const demand = world.demand[p];
    const supply = world.last?.effectiveProduction?.[p] ?? world.last?.supply[p] ?? world.initialSupply[p];
    const standingAvailable = offers.reduce((n, o)=>n + commercialUnits(o.quantity, previousPremium(world, o.id, p), p, demand), 0);
    const scale = Math.max(1e-6, demand);
    const scarcity = clamp(0.56 * (1 - supply / scale) + 0.44 * (1 - standingAvailable / (1.2 * scale)), -0.70, 0.82);
    const median = budgetMedian(world, p, scarcity);
    return {
        p,
        offers,
        available,
        demand,
        median,
        history: customerHistory(world, p)
    };
}
export function availableOffers(state) {
    return byProduct((p)=>productBook(state.world, state.companies, p).available);
}
export function effectiveOffers(state, playerSales) {
    return byProduct((p)=>{
        const book = productBook(state.world, state.companies, p);
        return book.offers.reduce((sum, o)=>sum + commercialUnits(o.quantity, o.id === 'sasung' && playerSales ? playerSales[p] : o.premium, p, book.demand), 0);
    });
}
function ordersAt(book, playerPremium, sellerId = 'sasung') {
    const budgets = BUYER_BUDGETS[book.p];
    const offers = book.offers.map((o)=>{
        const premium = o.id === sellerId && playerPremium !== undefined ? playerPremium : o.premium;
        return {
            id: o.id,
            tier: o.tier,
            quantity: o.quantity,
            valuePrice: premium - (o.qualityValue ?? 0),
            weight: o.baseWeight * Math.exp(-premium * budgets.relativeSensitivity),
            willing: 1 / (1 + Math.exp((premium - book.median) / budgets.dispersion))
        };
    });
    return allocateCustomerOrders(book.demand, offers, productSegments(book.p), book.history);
}
function calculateMarket(world, companies, q, completed) {
    const sales = {}, byProductRevenue = {}, revenues = {};
    const retainedSales = {}, contestedSales = {};
    const customerDemand = {}, salesByTier = {};
    const sold = goods(), inventory = goods(), offered = goods(), prices = {
        ...world.prices
    };
    const noTrades = [];
    const effectiveOffered = goods(), effectiveProduction = goods(), effectiveInventory = goods(), overhang = goods();
    const premiums = Object.fromEntries(companies.map((c)=>[
            c.id,
            {
                ...c.policy.sales
            }
        ]));
    for (const c of companies){
        sales[c.id] = goods();
        retainedSales[c.id] = goods();
        contestedSales[c.id] = goods();
        byProductRevenue[c.id] = goods();
        revenues[c.id] = 0;
    }
    for (const p of PRODUCTS){
        const book = productBook(world, companies, p);
        offered[p] = book.available;
        const orders = ordersAt(book);
        salesByTier[p] = orders.salesByTier;
        customerDemand[p] = orders.customerDemand;
        let cash = 0;
        for (const c of companies){
            const n = Math.min(c.ops.inventory[p], orders.sales[c.id] ?? 0);
            retainedSales[c.id][p] = Math.min(n, orders.retained[c.id] ?? 0);
            contestedSales[c.id][p] = n - retainedSales[c.id][p];
            if (salesTier(c, p) >= 0) {
                const start = c.ops.inventory[p], end = Math.max(0, start - n), premium = c.policy.sales[p];
                const near = commercialUnits(start, premium, p, book.demand);
                const leftover = commercialUnits(end, premium, p, book.demand);
                const arrival = c.ops.opening.q === q ? Math.min(start, c.ops.opening.completed[p]) : 0;
                effectiveOffered[p] += near;
                effectiveProduction[p] += near - commercialUnits(Math.max(0, start - arrival), premium, p, book.demand);
                effectiveInventory[p] += leftover;
                overhang[p] += end - leftover;
            }
            const value = n * world.prices[p] * (1 + clamp(c.policy.sales[p], -PRICE_ADJUSTMENT_LIMIT, PRICE_ADJUSTMENT_LIMIT) / 100);
            sales[c.id][p] = n;
            byProductRevenue[c.id][p] = value;
            revenues[c.id] += value;
            sold[p] += n;
            inventory[p] += Math.max(0, c.ops.inventory[p] - n);
            cash += value;
        }
        effectiveProduction[p] = Math.min(completed[p], effectiveProduction[p]);
        if (sold[p] > 1e-10) prices[p] = cash / sold[p];
        else noTrades.push(p);
    }
    const brandSales = Object.fromEntries(Object.entries(sales).map(([id, quantities])=>[
            id,
            {
                ...quantities
            }
        ]));
    brandSales.liquidigm = goods();
    if (brandSales.kynix) {
        brandSales.liquidigm.NAND = sales.kynix.NAND * 0.31;
        brandSales.kynix.NAND -= brandSales.liquidigm.NAND;
    }
    return {
        q,
        prices,
        quotes: {
            ...world.prices
        },
        demand: {
            ...world.demand
        },
        supply: {
            ...completed
        },
        inventory,
        offered,
        sold,
        effectiveOffered,
        effectiveProduction,
        effectiveInventory,
        overhang,
        premiums,
        retainedSales,
        contestedSales,
        customerDemand,
        salesByTier,
        sales,
        brandSales,
        revenues,
        byProductRevenue,
        clampCount: world.quarterClamps,
        noTrades
    };
}
export function clearMarket(world, companies, q, completed) {
    const row = calculateMarket(world, companies, q, completed);
    const shares = {};
    for (const c of companies){
        shares[c.id] = byProduct((p)=>{
            const previous = knownCustomerShare(world, c.id, p);
            if (row.sold[p] <= 1e-10) return previous;
            const actual = row.sales[c.id][p] / row.sold[p];
            return world.last ? CUSTOMER_RETENTION.history * previous + (1 - CUSTOMER_RETENTION.history) * actual : actual;
        });
    }
    world.previousOffers = {
        DRAM: productBook(world, companies, 'DRAM').offers,
        HBM: productBook(world, companies, 'HBM').offers,
        NAND: productBook(world, companies, 'NAND').offers
    };
    world.customerShare = shares;
    world.last = row;
    return row;
}
function projectedCostOfSales(player, product, quantity) {
    const available = player.ops.inventory[product];
    return available > 0 ? player.ops.inventoryValue[product] * (quantity / available) : 0;
}
export function projectSales(state, premiums) {
    const player = state.companies.find((c)=>c.id === 'sasung');
    if (!player) throw Error('판매 전망의 플레이어 회사를 찾을 수 없습니다.');
    for (const p of PRODUCTS)if (!Number.isFinite(premiums[p]) || Math.abs(premiums[p]) > PRICE_ADJUSTMENT_LIMIT) throw Error('판매 가격이 허용 범위를 벗어났습니다.');
    const offers = state.companies.map((c)=>c === player ? {
            ...c,
            policy: {
                ...c.policy,
                sales: premiums
            }
        } : c);
    const market = calculateMarket(state.world, offers, state.quarterIndex, goods());
    const result = {};
    for (const p of PRODUCTS){
        const quote = state.world.prices[p];
        const available = player.ops.inventory[p];
        const quantity = market.sales[player.id][p];
        const revenue = market.byProductRevenue[player.id][p];
        const cogs = projectedCostOfSales(player, p, quantity);
        result[p] = {
            quote,
            unitPrice: quote * (1 + premiums[p] / 100),
            available,
            quantity,
            revenue,
            cogs,
            grossProfit: revenue - cogs,
            remaining: available - quantity,
            retained: market.retainedSales[player.id][p],
            contested: market.contestedSales[player.id][p]
        };
    }
    return result;
}
function closestMaximum(candidates, objective, current) {
    const maximum = Math.max(...candidates.map((c)=>c[objective]));
    let best;
    for (const candidate of candidates){
        if (maximum - candidate[objective] > 1e-7) continue;
        if (!best || Math.abs(candidate.premium - current) < Math.abs(best.premium - current)) best = candidate;
    }
    return best.premium;
}
export function recommendSalesPrices(state) {
    const player = state.companies.find((c)=>c.id === 'sasung');
    if (!player) throw Error('판매 제안을 위한 회사를 찾을 수 없습니다.');
    const result = {
        revenue: goods(),
        grossProfit: goods()
    };
    for (const p of PRODUCTS){
        const current = Math.round(player.policy.sales[p]);
        result.revenue[p] = result.grossProfit[p] = current;
        const available = player.ops.inventory[p];
        if (available <= 1e-10) continue;
        const book = productBook(state.world, state.companies, p);
        const candidates = [];
        for(let premium = -PRICE_ADJUSTMENT_LIMIT; premium <= PRICE_ADJUSTMENT_LIMIT; premium++){
            const quantity = Math.min(available, ordersAt(book, premium).sales[player.id]);
            const revenue = quantity * state.world.prices[p] * (1 + premium / 100);
            candidates.push({
                premium,
                revenue,
                grossProfit: revenue - projectedCostOfSales(player, p, quantity)
            });
        }
        result.revenue[p] = closestMaximum(candidates, 'revenue', current);
        result.grossProfit[p] = closestMaximum(candidates, 'grossProfit', current);
    }
    return result;
}
export function suggestSalesPrices(state) {
    return recommendSalesPrices(state).revenue;
}
export function rivalDecision(c, world, q, _seed) {
    const d = baseDecision(c);
    if (!c.active) return d;
    const k = c.ops.capacity;
    const previous = world.last;
    const scale = k.dram + k.nand;
    const reserve = Math.max(85, scale * 4);
    const tight = byProduct((p)=>{
        const supply = previous?.effectiveProduction?.[p] ?? previous?.supply[p] ?? world.initialSupply[p];
        const inventory = previous ? marketableStock(previous, p) : world.initialStock[p];
        const demand = Math.max(1, world.demand[p]);
        return clamp(0.85 * (1 - supply / demand) - 0.24 * Math.asinh(inventory / demand / MARKET_RULES.targetCoverage - 1), -1, 1);
    });
    const ownRun = currentOpsSupply(c);
    const coverage = byProduct((p)=>c.ops.inventory[p] / Math.max(1, 0.50 * ownRun[p], previous?.sales[c.id]?.[p] ?? ownRun[p]));
    const distress = clamp((reserve - c.cash) / reserve, 0, 1);
    const variable = byProduct((p)=>p === 'HBM' ? (FRONT_COST.HBM / c.ops.yields.HBM + FACTORY.packageVariable) / FACTORY.packageYield : FRONT_COST[p] / Math.max(0.20, c.ops.yields[p]));
    const margin = byProduct((p)=>world.prices[p] * (1 + c.policy.sales[p] / 100) / variable[p] - 1);
    const target = (p)=>clamp(85 + 48 * tight[p] - Math.min(37, 9 * Math.max(0, coverage[p] - 1.1)) + 22 * Math.min(0, margin[p]) + clamp(c.bias * 100, -7, 7) - 30 * distress, 22, 100);
    const hbmEligible = k.dram > 0 && (!entrant(c) || c.entryStage >= 3 && c.ops.tech.stack > 0);
    const hbmAllowed = hbmEligible && k.packaging > 0;
    const desiredMix = hbmEligible ? clamp(16 + (c.id === 'kynix' ? 13 : 0) + 32 * (tight.HBM - tight.DRAM) + 4 * (Math.min(3, coverage.DRAM) - Math.min(3, coverage.HBM)), 4, 65) : 0;
    const dieOutput = k.dram * Math.max(0.22, c.policy.dramUtil / 100) * c.ops.yields.HBM;
    const mixCeiling = hbmAllowed ? Math.min(100, 100 * k.packaging / Math.max(1e-6, dieOutput)) : 0;
    const hbmTarget = Math.min(desiredMix, mixCeiling);
    const dramTarget = clamp((1 - hbmTarget / 100) * target('DRAM') + hbmTarget / 100 * target('HBM'), 22, 100);
    const nandTarget = target('NAND');
    const hasBuild = c.ops.projects.some((i)=>i.ready === null || i.ready > q);
    const recentlyExpanded = c.ops.projects.some((i)=>i.ready !== null && i.ready > q - 4);
    const cashHistory = c.org.liquidity?.recentServiceCash ?? [];
    const operatingCover = cashHistory.length ? cashHistory.reduce((x, y)=>x + y, 0) / cashHistory.length : 0;
    const mainProduct = c.id === 'hioxia' || c.id === 'hmtc' ? 'NAND' : 'DRAM';
    const qualifiedPilot = entrant(c) && c.entryStage >= 2 && scale < 24;
    const sparePackaging = hbmAllowed && k.packaging > dieOutput * desiredMix / 100 * 1.1;
    const fabPressure = mainProduct === 'DRAM' ? Math.max(tight.DRAM, sparePackaging ? tight.HBM * 0.40 : -1) : tight.NAND;
    const commercialCase = fabPressure > 0.17 && coverage[mainProduct] < 1.8 && margin[mainProduct] > 0.22;
    const fabNeed = !hasBuild && !recentlyExpanded && (entrant(c) && scale < 24 ? qualifiedPilot : commercialCase);
    const fabFunding = FAB_COST * (qualifiedPilot ? 0.52 : 0.45) + reserve + Math.max(0, -operatingCover) * 3;
    const pkgNeed = hbmEligible && tight.HBM > 0.10 && coverage.HBM < 1.8 && margin.HBM > 0.22 && dieOutput * desiredMix / 100 > k.packaging * 1.12;
    const targetPrice = byProduct((p)=>{
        const lastPremium = previous && previous.sold[p] > 0 ? (previous.prices[p] / previous.quotes[p] - 1) * 100 : 0;
        const missed = previous ? clamp((previous.demand[p] - previous.sold[p]) / Math.max(1, previous.demand[p]), 0, 1) : 0;
        const normalizedStock = Math.tanh((coverage[p] - 1.15) / 1.3);
        const target = clamp(22 * tight[p] + 7 * missed + 0.23 * lastPremium - 9 * normalizedStock + (p === 'HBM' ? 2 : 0), -28, 32);
        const sold = previous?.sales[c.id]?.[p] ?? 0;
        const priorEnd = Math.max(0, c.ops.inventory[p] - c.ops.opening.completed[p]);
        const posted = world.previousOffers?.[p];
        if (!posted || sold <= 0 || sold / (sold + priorEnd) < 0.90 || c.ops.inventory[p] <= 0) return target;
        const offers = posted.map((o)=>o.id === c.id ? {
                ...o,
                tier: salesTier(c, p),
                quantity: c.ops.inventory[p]
            } : o);
        const median = budgetMedian(world, p, tight[p]);
        const book = {
            p,
            offers,
            available: offers.reduce((v, o)=>v + o.quantity, 0),
            demand: world.demand[p],
            median,
            history: customerHistory(world, p)
        };
        let best = target, revenue = 0;
        for (const premium of [
            target,
            -20,
            -10,
            0,
            6,
            12,
            20,
            28,
            32
        ]){
            const candidate = ordersAt(book, premium, c.id).sales[c.id] * (1 + premium / 100);
            if (candidate > revenue + 1e-6) {
                best = premium;
                revenue = candidate;
            }
        }
        return 0.25 * target + 0.75 * best;
    });
    const options = [
        {
            dram: c.policy.dramUtil,
            nand: c.policy.nandUtil,
            hbm: c.policy.hbmMix,
            price: 0,
            investment: null
        },
        {
            dram: dramTarget,
            nand: nandTarget,
            hbm: hbmTarget,
            price: 0,
            investment: null
        },
        {
            dram: dramTarget - 9,
            nand: nandTarget - 9,
            hbm: hbmTarget,
            price: -3,
            investment: null
        },
        {
            dram: dramTarget + 5,
            nand: nandTarget - 7,
            hbm: hbmTarget - 3,
            price: 1,
            investment: null
        },
        {
            dram: dramTarget - 7,
            nand: nandTarget + 5,
            hbm: hbmTarget,
            price: -2,
            investment: null
        },
        {
            dram: dramTarget,
            nand: nandTarget,
            hbm: hbmTarget,
            price: 1,
            investment: 'packaging'
        },
        {
            dram: dramTarget,
            nand: nandTarget,
            hbm: hbmTarget,
            price: 1,
            investment: 'fab'
        },
        {
            dram: dramTarget,
            nand: nandTarget,
            hbm: hbmTarget + 5,
            price: 2,
            investment: null
        }
    ];
    let best = options[0], bestScore = -Infinity;
    for (const o of options){
        if (o.investment && (hasBuild || (o.investment === 'packaging' ? !pkgNeed || c.cash < PACKAGE_COST * 0.65 + reserve : !fabNeed || c.cash < fabFunding))) continue;
        const gapD = k.dram ? ((o.dram - dramTarget) / 30) ** 2 : 0;
        const gapN = k.nand ? ((o.nand - nandTarget) / 30) ** 2 : 0;
        const mixGap = hbmAllowed ? ((o.hbm - hbmTarget) / 32) ** 2 : 0;
        const changeCost = 0.0015 * (Math.abs(o.dram - c.policy.dramUtil) + Math.abs(o.nand - c.policy.nandUtil));
        const investmentValue = o.investment === 'packaging' ? pkgNeed ? 1.55 : -1.0 : o.investment === 'fab' ? qualifiedPilot ? 2.3 : 1.4 : 0;
        const score = -gapD - gapN - mixGap - changeCost + investmentValue - (k.nand * Math.abs(o.price - targetPrice.NAND) + k.dram * Math.abs(o.price - targetPrice.DRAM)) / Math.max(1, scale) * 0.008;
        if (score > bestScore) {
            bestScore = score;
            best = o;
        }
    }
    d.policy = {
        dramUtil: k.dram ? Math.round(clamp(best.dram, 0, 100)) : 0,
        nandUtil: k.nand ? Math.round(clamp(best.nand, 0, 100)) : 0,
        hbmMix: hbmAllowed ? Math.round(clamp(best.hbm, 0, mixCeiling)) : 0,
        sales: byProduct((p)=>Math.round(clamp(0.33 * c.policy.sales[p] + 0.67 * targetPrice[p] + (c.id === 'nanocron' ? 0.8 : 0), -28, 32)))
    };
    d.investment = best.investment;
    if (!c.ops.research && c.cash > reserve + 300) {
        const canDiversify = c.entryStage === 3 && scale >= 24 && c.cash > reserve + PACKAGE_COST + 360 && !hasBuild;
        const priority = c.id === 'gxmt' ? canDiversify ? [
            'yield',
            'stack'
        ] : [
            'yield'
        ] : c.id === 'hmtc' || c.id === 'hioxia' ? [
            'nand'
        ] : c.id === 'kynix' ? [
            'stack',
            'yield',
            'nand'
        ] : [
            'yield',
            'nand',
            'stack'
        ];
        const eligible = priority.filter((r)=>c.ops.tech[r] < MAX_TECH);
        eligible.sort((a, b)=>c.ops.tech[a] - c.ops.tech[b]);
        d.research = eligible[0] ?? null;
    }
    if (q % 4 === 3) {
        d.wageRaise = c.cash < reserve ? 1 : c.org.morale < 58 ? 5 : 3;
        d.bonusRate = c.cash < reserve ? 2 : 6;
    }
    return d;
}
export function forecastMarket(world, companies, q, playerSales) {
    const output = [
        {
            q,
            prices: {
                ...world.prices
            },
            low: {
                ...world.prices
            },
            high: {
                ...world.prices
            }
        }
    ];
    const player = companies.find((c)=>c.id === 'sasung');
    const firms = playerSales && player ? companies.map((c)=>c === player ? {
            ...c,
            policy: {
                ...c.policy,
                sales: playerSales
            }
        } : c) : companies;
    const actualReceipts = byProduct((p)=>firms.reduce((a, c)=>a + (c.active && c.ops.opening.q === q ? c.ops.opening.completed[p] : 0), 0));
    const expected = firms.length ? calculateMarket(world, firms, q, actualReceipts) : world.last;
    if (!expected) return output;
    let quotes = byProduct((p)=>nextQuote(expected, p).price);
    const acceptance = byProduct((p)=>clamp(expected.sold[p] / Math.max(1e-6, Math.min(expected.demand[p], expected.offered[p])), 0, 1));
    let physicalStock = byProduct((p)=>Math.max(0, expected.offered[p] - expected.sold[p]));
    let effectiveStock = byProduct((p)=>marketableStock(expected, p));
    const incoming = expected.effectiveProduction ?? expected.supply;
    const liquidity = byProduct((p)=>expected.supply[p] > 1e-6 ? clamp(incoming[p] / expected.supply[p], 0, 1) : 1);
    const currentEvents = eventFactors(world.events, q);
    const playerRate = player ? currentOpsSupply(player) : goods();
    const playerStock = player?.ops.opening.completed ?? goods();
    const reference = expected.quotes;
    for(let h = 1; h <= 4; h++){
        if (h > 1) {
            const offset = h - 1, known = eventFactors(world.events, q + offset);
            const demand = byProduct((p)=>world.demand[p] * (1 + PRODUCT_MARKETS[p].quarterlyGrowth) ** offset * known[p] / currentEvents[p] * (quotes[p] / reference[p]) ** -PRODUCT_MARKETS[p].elasticity);
            const receipts = byProduct((p)=>{
                let ours = playerRate[p];
                if (player && offset <= (p === 'HBM' ? 1 : 2)) {
                    const due = player.ops.wip.filter((l)=>l.product === p && l.due === q + offset && (p === 'HBM' ? l.stage === 'packaging' : l.stage === 'frontEnd'));
                    if (due.length || offset === 1) ours = due.reduce((a, l)=>a + l.quantity, 0);
                }
                return Math.max(0, expected.supply[p] - playerStock[p] + ours);
            });
            quotes = byProduct((p)=>{
                const available = physicalStock[p] + receipts[p];
                const accessible = effectiveStock[p] + receipts[p] * liquidity[p];
                const forecastSales = Math.min(available, demand[p]) * acceptance[p];
                physicalStock[p] = Math.max(0, available - forecastSales);
                effectiveStock[p] = Math.min(physicalStock[p], Math.max(0, accessible - forecastSales));
                const overhang = physicalStock[p] - effectiveStock[p];
                return pricePressure(quotes[p], PRODUCT_MARKETS[p].price, demand[p], receipts[p] * liquidity[p], effectiveStock[p], STOCK_OVERHANG_WEIGHT * Math.tanh(overhang / Math.max(1, demand[p]))).price;
            });
        }
        const band = 0.045 + 0.035 * h;
        output.push({
            q: q + h,
            prices: {
                ...quotes
            },
            low: byProduct((p)=>quotes[p] * (1 - band)),
            high: byProduct((p)=>quotes[p] * (1 + band))
        });
    }
    return output;
}
export function marketForecast(world, product) {
    const outlook = forecastMarket(world, [], world.q);
    const next = outlook[1] ?? outlook[0];
    return {
        low: next.low[product],
        base: next.prices[product],
        high: next.high[product]
    };
}
