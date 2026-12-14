import { draw, goods, PRODUCTS } from './types.js?v=0.9.1';
import { PRODUCT_MARKETS } from './market-config.js?v=0.9.1';
import { FAB_INSTALLMENTS, FAB_RAMP, PACKAGE_INSTALLMENTS, FACTORY } from './ops-config.js?v=0.9.1';
import { pricePressure } from './marketRules.js?v=0.9.1';
export function publicBuilds(companies, q) {
    const projects = [];
    for (const c of companies){
        if (!c.active) continue;
        for (const p of c.ops.projects){
            if (p.started >= q || p.paidStages === 0) continue;
            const length = p.kind === 'fab' ? FAB_INSTALLMENTS.length : PACKAGE_INSTALLMENTS.length;
            const ready = p.ready ?? q + length - p.paidStages;
            const rampEnd = p.kind === 'fab' ? FACTORY.frontEndLead + FAB_RAMP.length - 1 : FACTORY.packageLead;
            if (ready + rampEnd < q) continue;
            projects.push({
                owner: c.id,
                line: p.line,
                ready,
                units: p.units
            });
        }
    }
    return projects;
}
export const RIVAL_PROFILES = {
    kynix: {
        horizon: 8,
        error: .035,
        payback: 20,
        reserve: 3.1,
        margin: .70,
        utilization: 83,
        shareTarget: .35,
        hbmMix: 32,
        research: [
            'stack',
            'yield',
            'nand'
        ]
    },
    nanocron: {
        horizon: 6,
        error: .045,
        payback: 16,
        reserve: 5.0,
        margin: .90,
        utilization: 77,
        shareTarget: .22,
        hbmMix: 24,
        research: [
            'yield',
            'stack',
            'nand'
        ]
    },
    hioxia: {
        horizon: 6,
        error: .055,
        payback: 19,
        reserve: 3.7,
        margin: .56,
        utilization: 91,
        shareTarget: .32,
        hbmMix: 0,
        research: [
            'nand'
        ]
    },
    hmtc: {
        horizon: 4,
        error: .10,
        payback: 24,
        reserve: 2.3,
        margin: .28,
        utilization: 92,
        shareTarget: .19,
        hbmMix: 0,
        research: [
            'nand'
        ]
    },
    gxmt: {
        horizon: 5,
        error: .085,
        payback: 21,
        reserve: 2.8,
        margin: .62,
        utilization: 87,
        shareTarget: .16,
        hbmMix: 36,
        research: [
            'yield',
            'stack'
        ]
    }
};
function visibleSupply(build, p, t) {
    if (build.line === 'packaging') return p === 'HBM' && t >= build.ready + FACTORY.packageLead ? build.units * .78 : 0;
    if (build.line === 'dram' && p !== 'DRAM' || build.line === 'nand' && p !== 'NAND') return 0;
    const age = t - build.ready - FACTORY.frontEndLead;
    if (age < 0) return 0;
    const ramp = FAB_RAMP[Math.min(age, FAB_RAMP.length - 1)];
    return build.units * ramp * (p === 'DRAM' ? .55 : .70);
}
function announcedDemand(w, p, t, q) {
    let multiplier = 1;
    for (const e of w.events){
        if (e.announced <= q && e.start <= t && t <= e.end) multiplier *= e.effects[p];
    }
    return multiplier;
}
export function rivalOutlook(c, w, q, seed, builds) {
    const profile = RIVAL_PROFILES[c.id];
    const prices = goods(), pressure = goods(), additions = goods();
    const path = Array.from({
        length: profile.horizon
    }, ()=>({
            prices: goods(),
            demand: goods()
        }));
    for (const p of PRODUCTS){
        const config = PRODUCT_MARKETS[p];
        const demandNow = w.demand[p] / announcedDemand(w, p, q, q);
        const supply = w.last?.effectiveProduction?.[p] ?? w.last?.supply[p] ?? w.initialSupply[p];
        const priorStock = w.last?.effectiveInventory?.[p] ?? w.last?.inventory[p] ?? w.initialStock[p];
        const estimateError = profile.error * (2 * draw(seed, q, 'rival-outlook', c.id + '/' + p) - 1) + c.bias * .5;
        let quote = w.prices[p], stock = priorStock;
        for(let h = 1; h <= profile.horizon; h++){
            const demand = demandNow * (1 + (w.trend?.[p] ?? config.quarterlyGrowth)) ** h * announcedDemand(w, p, q + h, q) * (quote / w.prices[p]) ** -config.elasticity * (1 + estimateError * h / profile.horizon);
            const extra = builds.reduce((sum, b)=>sum + visibleSupply(b, p, q + h) - visibleSupply(b, p, q - 1), 0);
            const projected = supply + extra;
            stock = Math.max(0, stock + projected - demand);
            const next = pricePressure(quote, config.price, demand, projected, stock);
            quote = next.price;
            path[h - 1].prices[p] = quote;
            path[h - 1].demand[p] = demand;
            pressure[p] += next.pressure / profile.horizon;
            prices[p] += quote / profile.horizon;
            additions[p] += extra / profile.horizon;
        }
    }
    return {
        prices,
        pressure,
        additions,
        path
    };
}
