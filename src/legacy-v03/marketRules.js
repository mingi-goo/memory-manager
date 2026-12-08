export const MARKET_RULES = {
    targetCoverage: 0.32,
    stockWeight: 0.24,
    pressureLimit: 0.72,
    priceInertia: 0.65,
    maxQuarterMove: 0.20,
    groupOrderLimit: 0.70,
    exposure: [
        0.38,
        0.34,
        0.28
    ],
    macroInertia: 0.81,
    macroInnovation: 0.045,
    priceElasticity: 0.22
};
const bound = (x, lo, hi)=>Math.max(lo, Math.min(hi, x));
export function pricePressure(previousPrice, basePrice, demand, completedSupply, inventory) {
    const scale = Math.max(demand, 1e-6);
    const coverage = inventory / scale;
    const rawPressure = (demand - completedSupply) / scale - MARKET_RULES.stockWeight * (coverage / MARKET_RULES.targetCoverage - 1);
    const pressure = bound(rawPressure, -MARKET_RULES.pressureLimit, MARKET_RULES.pressureLimit);
    const target = basePrice * Math.exp(pressure);
    const proposed = MARKET_RULES.priceInertia * previousPrice + (1 - MARKET_RULES.priceInertia) * target;
    const nextPrice = bound(proposed, previousPrice * (1 - MARKET_RULES.maxQuarterMove), previousPrice * (1 + MARKET_RULES.maxQuarterMove));
    return {
        price: nextPrice,
        pressure,
        pressureClamped: pressure !== rawPressure,
        priceClamped: nextPrice !== proposed
    };
}
export function allocateByQualification(demand, offers, segments) {
    const ordered = [
        ...offers
    ].sort((a, b)=>a.id.localeCompare(b.id));
    const allocations = Object.fromEntries(ordered.map((o)=>[
            o.id,
            0
        ]));
    for(let tier = segments.length - 1; tier >= 0; tier--){
        const eligible = ordered.filter((o)=>o.tier >= tier && o.quantity - allocations[o.id] > 1e-10 && o.weight > 0);
        const segment = Math.max(0, demand) * segments[tier];
        const ceiling = segment * (eligible.length > 1 ? MARKET_RULES.groupOrderLimit : 1);
        const rooms = eligible.map((o)=>Math.min(ceiling, Math.max(0, o.quantity - allocations[o.id])));
        let remaining = segment;
        for(let round = 0; round <= eligible.length && remaining > 1e-10; round++){
            const weight = eligible.reduce((n, o, i)=>n + (rooms[i] > 1e-10 ? o.weight : 0), 0);
            if (weight <= 0) break;
            const demandAtStart = remaining;
            let moved = 0;
            for(let i = 0; i < eligible.length; i++){
                if (rooms[i] <= 1e-10) continue;
                const take = Math.min(rooms[i], demandAtStart * eligible[i].weight / weight);
                allocations[eligible[i].id] += take;
                rooms[i] -= take;
                moved += take;
            }
            remaining -= moved;
            if (moved < 1e-10) break;
        }
    }
    return allocations;
}
