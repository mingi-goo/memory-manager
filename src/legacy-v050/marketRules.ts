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

export type Offer = { id:string; quantity:number; weight:number; tier:number; willing?:number; valuePrice?:number };
export interface CustomerDemand {
  repeat:number; rebid:number; newDemand:number; released:number; unfilled:number;
}
export interface CustomerHistory {
  demand:number;
  salesByTier:Record<string,number>[];
  newBuyerRate:number; repeatRate:number; toleratedGap:number; switchSpan:number;
}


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

const acceptance = (o:Offer) => bound(o.willing ?? 1,0,1);

export function allocateCustomerOrders(demand:number, offers:Offer[], segments:readonly number[], history?:CustomerHistory) {
  const ordered=[...offers].sort((a,b)=>a.id.localeCompare(b.id));
  const zero=()=>Object.fromEntries(ordered.map(o=>[o.id,0])) as Record<string,number>;
  const sales=zero(), retained=zero(), salesByTier=segments.map(zero);
  const size=Math.max(0,demand), prior=Math.max(0,history?.demand ?? 0);
  const continuing=Math.min(size,prior)*(1-(history?.newBuyerRate ?? 0));
  const customerDemand:CustomerDemand={repeat:0,rebid:0,newDemand:size-continuing,released:0,unfilled:0};
  const renewalScale=prior>0 && history ? (continuing/prior)*history.repeatRate : 0;
  for (let tier=segments.length-1;tier>=0;tier--) {
    const segment=size*segments[tier];
    const eligible=ordered.filter(o=>o.tier>=tier && o.quantity>1e-10 && o.weight>0);
    const ceiling=segment*(eligible.length>1 ? MARKET_RULES.groupOrderLimit : 1);
    const rooms=new Map(eligible.map(o=>[o.id,Math.max(0,Math.min(ceiling,o.quantity-sales[o.id]))]));
    const priorSales=history?.salesByTier[tier] ?? {};
    customerDemand.repeat+=Object.values(priorSales).reduce((sum,n)=>sum+n,0)*renewalScale;
    // Only deliveries actually made to this customer tier can generate a renewal.
    // A credible cheaper or better-qualified alternative can trigger early rebidding.
    const renewals=zero(), tierSales=salesByTier[tier];
    for (const o of eligible) {
      const wanted=(priorSales[o.id] ?? 0)*renewalScale;
      if (!history || wanted<=0) continue;
      let strongestSwitch=0;
      const alternatives=eligible.reduce((sum,alt)=>{
        if (alt.id===o.id) return sum;
        const gap=(o.valuePrice ?? 0)-(alt.valuePrice ?? 0)-history.toleratedGap;
        // A tiny cheap lot cannot displace the whole relationship. Opening offers
        // determine contestability before this tier clears, as for its group cap.
        const switchFraction=bound(gap/history.switchSpan,0,1)*acceptance(alt);
        strongestSwitch=Math.max(strongestSwitch,switchFraction);
        return sum+Math.min(alt.quantity,ceiling,wanted)*switchFraction;
      },0);
      const keep=wanted-Math.min(alternatives,wanted*strongestSwitch);
      const amount=Math.min(rooms.get(o.id) ?? 0,keep*acceptance(o));
      renewals[o.id]=amount;
      retained[o.id]+=amount;
      rooms.set(o.id,(rooms.get(o.id) ?? 0)-amount);
    }
    // Each budget band retains its own unsuccessful renewals for competitive bids.
    // Higher-priced sellers cannot absorb orders from buyers below their budget.
    const cuts=[...new Set([0,1,...eligible.map(acceptance)])].sort((a,b)=>b-a);
    for (let i=0;i<cuts.length-1;i++) {
      const sellers=eligible.filter(o=>acceptance(o)>=cuts[i]);
      const renewed=sellers.reduce((sum,o)=>sum+renewals[o.id]/acceptance(o),0);
      const open=(cuts[i]-cuts[i+1])*Math.max(0,segment-renewed);
      distribute(open,sellers,rooms,tierSales);
    }
    for (const o of eligible) {
      tierSales[o.id]+=renewals[o.id];
      sales[o.id]+=tierSales[o.id];
    }
  }
  const sum=(volumes:Record<string,number>)=>Object.values(volumes).reduce((a,b)=>a+b,0);
  customerDemand.rebid=Math.max(0,continuing-customerDemand.repeat);
  customerDemand.released=Math.max(0,customerDemand.repeat-sum(retained));
  customerDemand.unfilled=Math.max(0,size-sum(sales));
  return {sales,retained,salesByTier,customerDemand};
}

export function allocateByQualification(demand:number,offers:Offer[],segments:readonly number[]) {
  return allocateCustomerOrders(demand,offers,segments).sales;
}
