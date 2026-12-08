export const MARKET_RULES = {
    targetCoverage: 0.32,
    stockWeight: 0.31,
    pressureLimit: 0.85,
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
export function pricePressure(previousPrice, basePrice, demand, completedSupply, inventory, overhangPressure = 0) {
    const scale = Math.max(demand, 1e-6);
    const coverage = inventory / scale;
    const rawPressure = (demand - completedSupply) / scale - MARKET_RULES.stockWeight * Math.asinh(coverage / MARKET_RULES.targetCoverage - 1) - overhangPressure;
    const pressure = MARKET_RULES.pressureLimit * Math.tanh(rawPressure / MARKET_RULES.pressureLimit);
    const target = basePrice * Math.exp(pressure);
    const proposed = MARKET_RULES.priceInertia * previousPrice + (1 - MARKET_RULES.priceInertia) * target;
    const nextPrice = bound(proposed, previousPrice * (1 - MARKET_RULES.maxQuarterMove), previousPrice * (1 + MARKET_RULES.maxQuarterMove));
    return {
        price: nextPrice,
        pressure,
        pressureClamped: Math.abs(rawPressure) > MARKET_RULES.pressureLimit,
        priceClamped: nextPrice !== proposed
    };
}
function distribute(buyers, sellers, rooms, allocated) {
    let remaining = buyers;
    for(let round = 0; round <= sellers.length && remaining > 1e-10; round++){
        const available = sellers.filter((o)=>(rooms.get(o.id) ?? 0) > 1e-10);
        const weight = available.reduce((sum, o)=>sum + o.weight, 0);
        if (weight <= 0) break;
        let moved = 0;
        for (const o of available){
            const room = rooms.get(o.id);
            const take = Math.min(room, remaining * o.weight / weight);
            allocated[o.id] += take;
            rooms.set(o.id, room - take);
            moved += take;
        }
        remaining -= moved;
        if (moved < 1e-10) break;
    }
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
        const eligible = ordered.filter((o)=>o.tier >= tier && o.quantity > 1e-10 && o.weight > 0);
        if (!eligible.length) continue;
        const segment = Math.max(0, demand) * segments[tier];
        const ceiling = segment * (eligible.length > 1 ? MARKET_RULES.groupOrderLimit : 1);
        const rooms = new Map(eligible.map((o)=>[
                o.id,
                Math.min(ceiling, o.quantity - allocations[o.id])
            ]));
        const acceptance = (o)=>bound(o.willing ?? 1, 0, 1);
        const cuts = [
            ...new Set([
                0,
                1,
                ...eligible.map(acceptance)
            ])
        ].sort((a, b)=>b - a);
        for(let i = 0; i < cuts.length - 1; i++){
            const band = (cuts[i] - cuts[i + 1]) * segment;
            const sellers = eligible.filter((o)=>acceptance(o) >= cuts[i]);
            distribute(band, sellers, rooms, allocations);
        }
    }
    return allocations;
}
