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
    hbmExposure: [
        0.70,
        0.30
    ],
    mobileMaxLag: 3,
    enterpriseMaxLag: 1,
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
const acceptance = (o)=>bound(o.willing ?? 1, 0, 1);
export function allocateCustomerOrders(demand, offers, segments, history) {
    const ordered = [
        ...offers
    ].sort((a, b)=>a.id.localeCompare(b.id));
    const zero = ()=>Object.fromEntries(ordered.map((o)=>[
                o.id,
                0
            ]));
    const sales = zero(), retained = zero(), salesByTier = segments.map(zero);
    const size = Math.max(0, demand), prior = Math.max(0, history?.demand ?? 0);
    const continuing = Math.min(size, prior) * (1 - (history?.newBuyerRate ?? 0));
    const customerDemand = {
        repeat: 0,
        rebid: 0,
        newDemand: size - continuing,
        released: 0,
        unfilled: 0
    };
    const reserved = zero();
    const renewalScale = prior > 0 && history ? continuing / prior * history.repeatRate : 0;
    for(let tier = segments.length - 1; tier >= 0; tier--){
        const segment = size * segments[tier];
        const eligible = ordered.filter((o)=>o.tier >= tier && o.quantity > 1e-10 && o.weight > 0);
        const ceiling = segment * (eligible.length > 1 ? MARKET_RULES.groupOrderLimit : 1);
        const rooms = new Map(eligible.map((o)=>[
                o.id,
                Math.max(0, Math.min(ceiling, o.quantity - sales[o.id]))
            ]));
        const priorSales = history?.salesByTier[tier] ?? {};
        customerDemand.repeat += Object.values(priorSales).reduce((sum, n)=>sum + n, 0) * renewalScale;
        const renewals = zero(), tierSales = salesByTier[tier];
        for (const o of eligible){
            const room = Math.min(o.quantity, ceiling);
            const wanted = Math.min(room, (priorSales[o.id] ?? 0) * renewalScale);
            if (!history || wanted <= 0) continue;
            let strongestSwitch = 0;
            const alternatives = eligible.reduce((sum, alt)=>{
                if (alt.id === o.id) return sum;
                const gap = (o.valuePrice ?? 0) - (alt.standing?.valuePrice ?? alt.valuePrice ?? 0) - history.toleratedGap;
                const booked = alt.standing ? reserved[alt.id] : sales[alt.id];
                const available = Math.min(alt.quantity - booked, ceiling, wanted);
                if (available <= 1e-10) return sum;
                const switchFraction = bound(gap / history.switchSpan, 0, 1) * (alt.standing?.willing ?? acceptance(alt));
                strongestSwitch = Math.max(strongestSwitch, switchFraction);
                return sum + available * switchFraction;
            }, 0);
            const spareFraction = Math.max(0, 1 - wanted / room);
            const keep = wanted - Math.min(alternatives, wanted * strongestSwitch) * spareFraction;
            renewals[o.id] = keep;
        }
        const cuts = [
            ...new Set([
                0,
                1,
                ...eligible.map(acceptance)
            ])
        ].sort((a, b)=>b - a);
        for(let i = 0; i < cuts.length - 1; i++){
            const sellers = eligible.filter((o)=>acceptance(o) >= cuts[i]);
            const fraction = cuts[i] - cuts[i + 1];
            let open = fraction * segment;
            for (const o of sellers){
                const room = rooms.get(o.id) ?? 0;
                const amount = Math.min(room, renewals[o.id] * fraction);
                retained[o.id] += amount;
                tierSales[o.id] += amount;
                rooms.set(o.id, room - amount);
                open -= amount;
            }
            distribute(Math.max(0, open), sellers, rooms, tierSales);
        }
        for (const o of eligible){
            sales[o.id] += tierSales[o.id];
            if (prior > 0) reserved[o.id] += Math.min(ceiling, (priorSales[o.id] ?? 0) * size / prior);
        }
    }
    const sum = (volumes)=>Object.values(volumes).reduce((a, b)=>a + b, 0);
    customerDemand.rebid = Math.max(0, continuing - customerDemand.repeat);
    customerDemand.released = Math.max(0, customerDemand.repeat - sum(retained));
    customerDemand.unfilled = Math.max(0, size - sum(sales));
    return {
        sales,
        retained,
        salesByTier,
        customerDemand
    };
}
export function allocateByQualification(demand, offers, segments) {
    return allocateCustomerOrders(demand, offers, segments).sales;
}
