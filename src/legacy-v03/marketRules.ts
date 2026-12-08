// A product's reference quote for quarter t uses completed goods and demand from t-1.
// Opening stock is not counted as new supply. The central price is a game calibration.
export const MARKET_RULES = {
  targetCoverage: 0.32,    // quarters of end-demand held as finished goods
  stockWeight: 0.24,
  pressureLimit: 0.72,
  priceInertia: 0.65,
  maxQuarterMove: 0.20,
  groupOrderLimit: 0.70,
  exposure: [0.38, 0.34, 0.28], // basic, mobile, server / enterprise SSD
  macroInertia: 0.81,
  macroInnovation: 0.045,
  priceElasticity: 0.22,
} as const;

const bound = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function pricePressure(previousPrice: number, basePrice: number, demand: number,
                              completedSupply: number, inventory: number) {
  const scale = Math.max(demand, 1e-6);
  const coverage = inventory / scale;
  const rawPressure = (demand - completedSupply) / scale -
    MARKET_RULES.stockWeight * (coverage / MARKET_RULES.targetCoverage - 1);
  const pressure = bound(rawPressure, -MARKET_RULES.pressureLimit, MARKET_RULES.pressureLimit);
  const target = basePrice * Math.exp(pressure);
  const proposed = MARKET_RULES.priceInertia * previousPrice + (1 - MARKET_RULES.priceInertia) * target;
  const nextPrice = bound(proposed, previousPrice * (1 - MARKET_RULES.maxQuarterMove),
    previousPrice * (1 + MARKET_RULES.maxQuarterMove));
  return { price: nextPrice, pressure, pressureClamped: pressure !== rawPressure, priceClamped: nextPrice !== proposed };
}

export type Offer = { id: string; quantity: number; weight: number; tier: number };

// Work from the most selective customers down. Scarce qualified stock can reach those
// customers; remaining common inventory still competes in the open product market.
export function allocateByQualification(demand: number, offers: Offer[], segments: readonly number[]) {
  const ordered = [...offers].sort((a, b) => a.id.localeCompare(b.id));
  const allocations = Object.fromEntries(ordered.map(o => [o.id, 0])) as Record<string, number>;
  for (let tier = segments.length - 1; tier >= 0; tier--) {
    const eligible = ordered.filter(o => o.tier >= tier && o.quantity - allocations[o.id] > 1e-10 && o.weight > 0);
    const segment = Math.max(0, demand) * segments[tier];
    // Apply the diversification ceiling to each segment's orders at group level.
    const ceiling = segment * (eligible.length > 1 ? MARKET_RULES.groupOrderLimit : 1);
    const rooms = eligible.map(o => Math.min(ceiling, Math.max(0, o.quantity - allocations[o.id])));
    let remaining = segment;
    // Every non-final round exhausts at least one offer or diversification limit.
    for (let round = 0; round <= eligible.length && remaining > 1e-10; round++) {
      const weight = eligible.reduce((n, o, i) => n + (rooms[i] > 1e-10 ? o.weight : 0), 0);
      if (weight <= 0) break;
      const demandAtStart = remaining;
      let moved = 0;
      for (let i = 0; i < eligible.length; i++) {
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
