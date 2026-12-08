// A product's reference quote for quarter t uses completed goods and demand from t-1.
// Opening stock is not counted as new supply. The central price is a game calibration.
export const MARKET_RULES = {
  targetCoverage: 0.32,    // quarters of end-demand held as finished goods
  stockWeight: 0.31,
  pressureLimit: 0.85,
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
                              completedSupply: number, inventory: number, overhangPressure = 0) {
  const scale = Math.max(demand, 1e-6);
  const coverage = inventory / scale;
  const rawPressure = (demand - completedSupply) / scale -
    MARKET_RULES.stockWeight * Math.asinh(coverage / MARKET_RULES.targetCoverage - 1) - overhangPressure;
  const pressure = MARKET_RULES.pressureLimit * Math.tanh(rawPressure / MARKET_RULES.pressureLimit);
  const target = basePrice * Math.exp(pressure);
  const proposed = MARKET_RULES.priceInertia * previousPrice + (1 - MARKET_RULES.priceInertia) * target;
  const nextPrice = bound(proposed, previousPrice * (1 - MARKET_RULES.maxQuarterMove),
    previousPrice * (1 + MARKET_RULES.maxQuarterMove));
  return { price: nextPrice, pressure, pressureClamped: Math.abs(rawPressure)>MARKET_RULES.pressureLimit, priceClamped: nextPrice !== proposed };
}

export type Offer = { id:string; quantity:number; weight:number; tier:number; willing?:number };

// Distribute a group of buyers only among sellers meeting its qualification and budget.
// Reallocate leftovers within that group until a supply or order limit binds.
function distribute(buyers:number, sellers:Offer[], rooms:Map<string,number>, allocated:Record<string,number>) {
  let remaining = buyers;
  for (let round=0; round<=sellers.length && remaining>1e-10; round++) {
    const available = sellers.filter(o => (rooms.get(o.id) ?? 0)>1e-10);
    const weight = available.reduce((sum,o) => sum+o.weight, 0);
    if (weight<=0) break;
    let moved = 0;
    for (const o of available) {
      const room = rooms.get(o.id)!;
      const take = Math.min(room, remaining*o.weight/weight);
      allocated[o.id] += take;
      rooms.set(o.id, room-take);
      moved += take;
    }
    remaining -= moved;
    if (moved<1e-10) break;
  }
}

export function allocateByQualification(demand:number, offers:Offer[], segments:readonly number[]) {
  const ordered = [...offers].sort((a,b) => a.id.localeCompare(b.id));
  const allocations:Record<string,number> = Object.fromEntries(ordered.map(o => [o.id,0]));
  for (let tier=segments.length-1; tier>=0; tier--) {
    // Concentration depends on committed opening offers. Exhausting a competitor
    // in a previous segment cannot suddenly lift another seller's ceiling.
    const eligible = ordered.filter(o => o.tier>=tier && o.quantity>1e-10 && o.weight>0);
    if (!eligible.length) continue;
    const segment = Math.max(0,demand)*segments[tier];
    const ceiling = segment*(eligible.length>1 ? MARKET_RULES.groupOrderLimit : 1);
    const rooms = new Map(eligible.map(o => [o.id,Math.min(ceiling,o.quantity-allocations[o.id])]));
    // For a common pool of buyer budgets, an offer accepted by 30% reaches a subset
    // of the buyers willing to take an offer accepted by 80%. These bands partition
    // demand exactly. Low-budget orders can defer; they never spill into overpriced bids.
    const acceptance = (o:Offer) => bound(o.willing ?? 1,0,1);
    const cuts = [...new Set([0,1,...eligible.map(acceptance)])].sort((a,b) => b-a);
    for (let i=0; i<cuts.length-1; i++) {
      const band = (cuts[i]-cuts[i+1])*segment;
      const sellers = eligible.filter(o => acceptance(o)>=cuts[i]);
      distribute(band,sellers,rooms,allocations);
    }
  }
  return allocations;
}
