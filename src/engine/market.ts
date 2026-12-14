import { PRODUCTS, baseDecision, draw, goods } from './types.ts';
import type { Strategy } from './leadership.ts';
import { payroll, debtInterest, workforceFactors } from './organization.ts';
import type { Research, Company, Decision, GameState, Goods, Product, Policy } from './types.ts';
import { allocateCustomerOrders, MARKET_RULES, pricePressure } from './marketRules.ts';
import type { CustomerDemand, CustomerHistory } from './marketRules.ts';
import { BUYER_BUDGETS, CUSTOMER_RETENTION, CUSTOMER_SWITCHING, ENTRANT_PROGRAM, EVENT_TEMPLATES, GROWTH_RANGE, PRICE_ADJUSTMENT_LIMIT, PRODUCT_MARKETS, STOCK_OVERHANG_WEIGHT } from './market-config.ts';
import { FACTORY, FRONT_COST, FAB_COST, FAB_INSTALLMENTS, FAB_UNITS, PACKAGE_COST, PACKAGE_INSTALLMENTS, PACKAGE_UNITS, MAX_TECH } from './ops-config.ts';
import { activeResearch, researchTerms, bitFactor, projection, certifiedLevel, packagingYield } from './operations.ts';
import { RIVAL_PROFILES, rivalOutlook } from './rival-planning.ts';
import type { PublicBuild } from './rival-planning.ts';

export { pricePressure, MARKET_RULES };
export interface MarketEvent {
  id: string; template: string; title: string; description: string; announced: number; start: number; end: number;
  effects: Goods;
}
export interface MarketRow {
  q: number; prices: Goods; quotes: Goods; demand: Goods; supply: Goods; inventory: Goods; offered: Goods; sold: Goods;
  effectiveOffered?:Goods; effectiveProduction?:Goods; effectiveInventory?:Goods; overhang?:Goods;
  premiums?:Record<string,Goods>;
  retainedSales?:Record<string,Goods>; contestedSales?:Record<string,Goods>;
  customerDemand?:Record<Product,CustomerDemand>;
  salesByTier?:Record<Product,Record<string,number>[]>;
  sales: Record<string, Goods>; brandSales: Record<string, Goods>; revenues: Record<string, number>;
  byProductRevenue: Record<string, Goods>; clampCount: number; noTrades: Product[];
}
export interface World {
  q: number; prices: Goods; demand: Goods; baseDemand: Goods; initialSupply: Goods; initialStock: Goods; macro: number;
  customerShare?: Record<string,Goods>;
  trend?: Goods;
  previousOffers?:Partial<Record<Product,MarketOffer[]>>;
  sector: Goods; events: MarketEvent[]; last: MarketRow | null; grantsPaid: string[];
  notes: string[]; clampCount: number; quarterClamps: number;
}
type Grant = {id: string; cash: number; reason: string};
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const byProduct = (f: (p: Product) => number) => goods(f('DRAM'), f('HBM'), f('NAND'));
const programOf = (c: Company) => ENTRANT_PROGRAM[c.id as keyof typeof ENTRANT_PROGRAM];
const entrant = (c: Company) => Boolean(programOf(c));
function stackYield(c:Company) {
  return packagingYield(c.ops);
}
function currentOpsSupply(c:Company) {
  const k=c.ops.capacity, y=c.ops.yields, p=c.policy;
  const staff=c.org.retention;
  const front=k.dram*p.dramUtil/100;
  return goods(front*(1-p.hbmMix/100)*y.DRAM*bitFactor(c.ops,'DRAM')*staff,
    Math.min(k.packaging,front*p.hbmMix/100*y.HBM*bitFactor(c.ops,'HBM'))*stackYield(c)*staff,
    k.nand*p.nandUtil/100*y.NAND*bitFactor(c.ops,'NAND')*staff);
}

export function initWorld(companies: Company[], seed: number): World {
  const incumbents = companies.filter(c => c.active && !entrant(c));
  const installed = incumbents.map(currentOpsSupply);
  const initialStock = byProduct(p => incumbents.reduce((sum, c) => sum + c.ops.inventory[p], 0));
  const initialSupply = byProduct(p => installed.reduce((sum, s) => sum + s[p], 0));
  const baseDemand = byProduct(p => Math.max(1, initialSupply[p]) * PRODUCT_MARKETS[p].openingLoad);
  const trend=byProduct(p=>{
    const [low,high]=GROWTH_RANGE[p];
    return low+(high-low)*draw(seed,-1,'structural',p);
  });
  return {q: -1, prices: byProduct(p => PRODUCT_MARKETS[p].openingQuote), demand: {...baseDemand}, baseDemand, trend,
    initialSupply, initialStock, macro: (draw(seed, -1, 'macro') - 0.5) * 0.05, sector: goods(), events: [], last: null,
    grantsPaid: [], notes: [], clampCount: 0, quarterClamps: 0};
}

export function eventFactors(events: MarketEvent[], q: number): Goods {
  return byProduct(p => events.reduce((factor, e) => (e.start <= q && q <= e.end ? factor * e.effects[p] : factor), 1));
}

function scheduleEvents(w: World, seed: number, q: number) {
  // All eligibility inputs here describe the external economy. Policy comparisons
  // therefore receive the same dated announcements, even as prices diverge.
  const eligible = EVENT_TEMPLATES.filter(t => q >= t.minQuarter && w.macro >= t.macroMin && w.macro <= t.macroMax
    && !w.events.some(e => e.template === t.id && q <= e.end + t.cooldown)
    && draw(seed, q, 'event-occurrence', t.id) < t.probability);
  eligible.sort((a, b) => draw(seed, q, 'event-priority', a.id) - draw(seed, q, 'event-priority', b.id));
  const e = eligible[0];
  if (e) w.events.push({id: e.id + '-' + q, template: e.id, title: e.title, description: e.description, announced:q,
    start:q + e.notice, end:q + e.notice + e.duration - 1, effects:{...e.effects}});
  for (const item of w.events) {
    if (item.announced === q) w.notes.push(item.title + (item.start > q ? ' 예고' : ' 시행'));
    else if (item.start === q) w.notes.push(item.title + ' 시행');
    if (item.end + 1 === q) w.notes.push(item.title + ' 종료');
  }
}

function entrantOpening(w: World, company: Company, q: number, grants: Grant[]) {
  const plan = programOf(company);
  if (!plan || q < plan.entry - 2 || company.org.liquidity?.defaultQ != null) return;
  const ops = company.ops;
  const install = (key: string, maximum: number, reason: string) => {
    const id = company.id + '-' + key;
    if (w.grantsPaid.includes(id) || company.subsidy <= 0) return;
    const amount = Math.min(maximum, company.subsidy);
    company.subsidy -= amount;
    company.cash += amount;
    w.grantsPaid.push(id);
    grants.push({id:company.id, cash:amount, reason});
    w.notes.push(company.name + ' · ' + reason + ' ' + Math.round(amount) + '억 원');
  };
  // Each pilot inherits a small legacy line, no saleable opening stock and no
  // pre-funded project. It actually runs lots for at least two quarters before sale.
  if (!company.active && !w.grantsPaid.includes(company.id + '-pilot') && company.subsidy > 0) {
    company.active = true;
    install('pilot', 1450, '파일럿 라인 가동 지원');
  }
  if (!company.active) return;
  const p = plan.product;
  const due = ops.wip.filter(l => l.product === p && l.stage === 'frontEnd' && l.due <= q);
  const completed = ops.processed[p] + due.reduce((n, l) => n + l.wafers, 0);
  const hasSample = ops.inventory[p] > 0 || due.some(l => l.quantity > 0);
  const oldStage = company.entryStage;
  if (q >= plan.entry && ops.yields[p] >= 0.50 && completed >= 2 && hasSample && company.entryStage === 0)
    company.entryStage = 1;
  if (company.entryStage === 1 && q >= plan.entry + 2 && certifiedLevel(ops,plan.research,q) >= 1 && completed >= 24 && ops.yields[p] >= 0.55)
    company.entryStage = 2;
  if (company.entryStage === 2 && q >= plan.entry + 6 && certifiedLevel(ops,plan.research,q) >= 2 && completed >= 80 && ops.yields[p] >= 0.60)
    company.entryStage = 3;
  if (company.entryStage > oldStage) {
    w.notes.push(company.name + ' · ' + (company.entryStage === 1 ? '범용' : company.entryStage === 2 ? '모바일' :
      p === 'NAND' ? '기업용 SSD' : '서버 DRAM') + ' 판매 자격 취득');
  }
  if (oldStage >= 1) install('commercial', 1000, '초도 양산 검증 지원');
  if (ops.projects.some(i => i.kind === 'fab' && i.paidStages >= 2)) install('foundation', 1950, '팹 건설 진척 지원');
  if (oldStage >= 2) install('mobile', 1100, '모바일 적격성 지원');
  if (oldStage >= 3 && ops.projects.some(i => i.kind === 'fab' && i.ready !== null && i.ready <= q))
    install('advanced', plan.advancedGrant, '고도화 투자 지원');
  if (company.id==='gxmt' && oldStage>=3 && certifiedLevel(ops,'stack',q)>=2 && (w.last?.sales.gxmt?.HBM ?? 0)>0)
    install('stack',400,'HBM 양산 검증 지원');
}

export function demandGrowth(world: World,p:Product) {
  return world.trend?.[p] ?? PRODUCT_MARKETS[p].quarterlyGrowth;
}
export function baselineDemand(world: World, q: number): Goods {
  return byProduct(p => world.baseDemand[p] * (1 + demandGrowth(world,p)) ** q);
}

function marketableStock(row:MarketRow, p:Product) {
  // Liquidated estates and unqualified pilot inventories cannot depress the live quote.
  return row.effectiveInventory?.[p] ?? Math.max(0,row.offered[p]-row.sold[p]);
}

function nextQuote(row:MarketRow,p:Product) {
  const overhang = row.overhang?.[p] ?? 0;
  const overhangPressure = STOCK_OVERHANG_WEIGHT*Math.tanh(overhang/Math.max(1,row.demand[p]));
  return pricePressure(row.quotes[p],PRODUCT_MARKETS[p].price,row.demand[p],
    row.effectiveProduction?.[p] ?? row.supply[p],marketableStock(row,p),overhangPressure);
}

export function openWorld(world: World, companies: Company[], seed: number, q: number): Grant[] {
  if (world.q === q) return [];
  world.q = q;
  world.notes = [];
  world.quarterClamps = 0;
  for (const p of PRODUCTS) {
    const prev = world.last;
    if (prev) {
      const pressure = nextQuote(prev,p);
      world.prices[p] = pressure.price;
      world.quarterClamps += Number(pressure.pressureClamped) + Number(pressure.priceClamped);
    }
    world.sector[p] = 0.80 * world.sector[p] + (draw(seed, q, 'demand-sector', p) - 0.5) * 0.055;
  }
  world.clampCount += world.quarterClamps;
  world.macro = MARKET_RULES.macroInertia * world.macro + (draw(seed, q, 'demand-macro') * 2 - 1) * MARKET_RULES.macroInnovation;
  scheduleEvents(world, seed, q);
  const effects = eventFactors(world.events, q);
  const baseline = baselineDemand(world,q);
  world.demand = byProduct(p => baseline[p] *
    (1 + world.macro + world.sector[p]) * effects[p] * (world.prices[p] / PRODUCT_MARKETS[p].price) ** -PRODUCT_MARKETS[p].elasticity);
  const grants: Grant[] = [];
  for (const c of companies) entrantOpening(world, c, q, grants);
  return grants;
}

function generation(c:Company,p:Product) {
  return 1+certifiedLevel(c.ops,p==='HBM'?'stack':p==='NAND'?'nand':'yield');
}

function salesTier(c: Company, p: Product, frontier=generation(c,p)): number {
  if (!c.active) return -1;
  const lag=frontier-generation(c,p);
  if (p==='HBM') {
    if (c.ops.capacity.packaging<=0 || (entrant(c) && (programOf(c).product!=='DRAM' ||
        c.entryStage!==3 || certifiedLevel(c.ops,'stack')<1))) return -1;
    // Accelerator designs require the latest qualified stack generation. Older
    // designs can continue to use compatible stacks from any qualified supplier.
    return lag>0 ? 0 : 1;
  }
  if ((p==='DRAM' ? c.ops.capacity.dram : c.ops.capacity.nand)<=0) return -1;
  const certified=entrant(c) ? (p===programOf(c).product ? c.entryStage-1 : -1) : 2;
  return Math.min(certified,lag>MARKET_RULES.mobileMaxLag ? 0 : lag>MARKET_RULES.enterpriseMaxLag ? 1 : 2);
}

function qualifiedSuppliers(companies:Company[],p:Product) {
  const firms=companies.filter(c=>salesTier(c,p)>=0);
  return {count:firms.length,frontier:Math.max(1,...firms.map(c=>generation(c,p)))};
}

export function productQualification(companies:Company[],company:Company,p:Product) {
  const {frontier}=qualifiedSuppliers(companies,p);
  const tier=salesTier(company,p,frontier);
  return {generation:generation(company,p),frontier,tier,
    eligibleDemand:productSegments(p).slice(0,tier+1).reduce((sum,share)=>sum+share,0)};
}

interface MarketOffer {
  id:string; tier:number; quantity:number; baseWeight:number; premium:number; qualityValue?:number; lag?:number; generation?:number;
}

function productSegments(p:Product) { return p==='HBM' ? MARKET_RULES.hbmExposure : MARKET_RULES.exposure; }
function customerHistory(world:World,p:Product):CustomerHistory|undefined {
  const last=world.last;
  if (!last) return undefined;
  const segments=productSegments(p);
  let sold=last.salesByTier?.[p];
  if (sold && sold.length===1 && p==='HBM') {
    // All HBM sales in earlier engines shared a single customer ledger.
    const prior=sold[0];
    sold=segments.map(share=>Object.fromEntries(Object.entries(prior).map(([id,n])=>[id,n*share])));
  } else if (!sold) {
    // Imported games recorded group shipments but no buyer-tier split. Reconstruct
    // a feasible split once from actual shipped units and past public qualifications.
    const previous=world.previousOffers?.[p] ?? [];
    const known=Object.entries(last.sales).map(([id,values])=>({
      id, remaining:values[p], tier:p==='HBM' ? segments.length-1 : previous.find(o=>o.id===id)?.tier ?? segments.length-1
    })).sort((a,b)=>a.tier-b.tier || a.id.localeCompare(b.id));
    sold=segments.map(()=>({}));
    const room=segments.map(weight=>last.demand[p]*weight);
    for (const firm of known) {
      const tiers=room.map((capacity,i)=>i<=firm.tier?capacity:0);
      const total=tiers.reduce((sum,n)=>sum+n,0);
      for (let i=0;i<tiers.length;i++) {
        const amount=total>0 ? Math.min(1,firm.remaining/total)*tiers[i] : 0;
        sold[i][firm.id]=amount;
        room[i]-=amount;
      }
    }
  }
  const premiums=Object.fromEntries(Object.keys(last.sales).map(id=>[id,previousPremium(world,id,p)]));
  return {demand:last.demand[p],premiums,salesByTier:sold,...CUSTOMER_SWITCHING[p]};
}
function knownCustomerShare(w:World, id:string, p:Product) {
  const traded = w.last?.sold[p] ?? 0;
  return w.customerShare?.[id]?.[p] ?? (traded>1e-10 ? (w.last?.sales[id]?.[p] ?? 0)/traded : 0);
}
function previousPremium(world:World,id:string,p:Product) {
  const row=world.last;
  if (!row) return 0;
  if (row.premiums?.[id]) return row.premiums[id][p];
  const volume=row.sales[id]?.[p] ?? 0;
  return volume>1e-8 ? 100*(row.byProductRevenue[id][p]/(row.quotes[p]*volume)-1) : 0;
}

// Older generations compete at a discount to the reference. Above that level
// fewer buyers can afford the offer. This changes liquidity, not physical stock.
function commercialUnits(quantity:number,premium:number,p:Product,demand:number,lag=0) {
  premium+=lag*CUSTOMER_SWITCHING[p].technologyValue;
  if (quantity<=0 || premium<=0) return Math.max(0,quantity);
  const b=BUYER_BUDGETS[p];
  const relativeAcceptance=(1+Math.exp(-b.medianPremium/b.dispersion))/
    (1+Math.exp((premium-b.medianPremium)/b.dispersion));
  return quantity*relativeAcceptance/(1+(1-relativeAcceptance)*quantity/Math.max(1e-6,demand));
}
function budgetMedian(world:World,p:Product,scarcity:number) {
  const budgets=BUYER_BUDGETS[p];
  // Budgets partly follow input costs. Deep discounts leave room in a customer's
  // absolute budget; a high benchmark makes the same percentage premium harder.
  const affordability=clamp(34*Math.log(world.prices[p]/PRODUCT_MARKETS[p].price),-26,24);
  return budgets.medianPremium+budgets.scarcityLift*scarcity-affordability;
}
function productBook(world:World, companies:Company[], p:Product) {
  const {frontier,count}=qualifiedSuppliers(companies,p);
  const neutralShare=1/Math.max(1,count);
  const offers:MarketOffer[] = companies.map(c => {
    const tier = salesTier(c,p,frontier);
    const capacity = p==='NAND' ? c.ops.capacity.nand : p==='HBM' ? c.ops.capacity.packaging : c.ops.capacity.dram;
    const quality = entrant(c) ? 0.77+Math.max(0,c.entryStage-1)*0.09 : 1;
    const lag = Math.max(0,frontier-generation(c,p));
    const share = world.last ? knownCustomerShare(world,c.id,p) : neutralShare;
    const preference = clamp(1+CUSTOMER_RETENTION.preferenceStrength*(share-neutralShare),
      CUSTOMER_RETENTION.minWeight,CUSTOMER_RETENTION.maxWeight);
    return {id:c.id,tier,generation:generation(c,p),quantity:tier<0 ? 0 : c.ops.inventory[p],lag,
      qualityValue:(quality-1)*32-CUSTOMER_SWITCHING[p].technologyValue*lag,
      baseWeight:Math.sqrt(Math.max(0.1,capacity))*quality*preference,
      premium:clamp(c.policy.sales[p],-PRICE_ADJUSTMENT_LIMIT,PRICE_ADJUSTMENT_LIMIT)};
  });
  const available = offers.reduce((n,o) => n+o.quantity,0);
  const demand = world.demand[p];
  const supply = world.last?.effectiveProduction?.[p] ?? world.last?.supply[p] ?? world.initialSupply[p];
  // Buyer budgets form before simultaneous orders are submitted, using standing
  // quotes. Withdrawing today's cheap offer cannot raise its own buyers' budgets.
  const standingAvailable=offers.reduce((n,o)=>n+commercialUnits(o.quantity,previousPremium(world,o.id,p),p,demand,o.lag),0);
  const scale = Math.max(1e-6,demand);
  const scarcity = clamp(0.56*(1-supply/scale)+0.44*(1-standingAvailable/(1.2*scale)), -0.70,0.82);
  const median=budgetMedian(world,p,scarcity);
  return {p,offers,available,demand,median,history:customerHistory(world,p)};
}
/** Products eligible for sale in the open quarter, including this quarter's completed lots. */
export function availableOffers(state:GameState):Goods {
  return byProduct(p => productBook(state.world,state.companies,p).available);
}
export function effectiveOffers(state:GameState,playerSales?:Goods):Goods {
  return byProduct(p=>{
    const book=productBook(state.world,state.companies,p);
    return book.offers.reduce((sum,o)=>sum+commercialUnits(o.quantity,
      o.id==='sasung' && playerSales ? playerSales[p] : o.premium,p,book.demand,o.lag),0);
  });
}
function ordersAt(book:ReturnType<typeof productBook>, playerPremium?:number, sellerId='sasung') {
  const budgets = BUYER_BUDGETS[book.p];
  const offers = book.offers.map(o => {
    const premium = o.id===sellerId && playerPremium!==undefined ? playerPremium : o.premium;
    const valuePrice=premium-(o.qualityValue ?? 0);
    const lagCost=(o.lag ?? 0)*CUSTOMER_SWITCHING[book.p].technologyValue;
    const willingness=(price:number)=>1/(1+Math.exp((price+lagCost-book.median)/budgets.dispersion));
    const last=book.history?.premiums?.[o.id];
    const standing=last===undefined ? undefined :
      {valuePrice:last-(o.qualityValue ?? 0),willing:willingness(last)};
    return {id:o.id,tier:o.tier,quantity:o.quantity,valuePrice,standing,
      weight:o.baseWeight*Math.exp(-valuePrice*budgets.relativeSensitivity),willing:willingness(premium)};
  });
  return allocateCustomerOrders(book.demand,offers,productSegments(book.p),book.history);
}

function calculateMarket(world: World, companies: Company[], q: number, completed: Goods): MarketRow {
  const sales: Record<string, Goods> = {}, byProductRevenue: Record<string, Goods> = {}, revenues: Record<string, number> = {};
  const retainedSales:Record<string,Goods>={}, contestedSales:Record<string,Goods>={};
  const customerDemand={} as Record<Product,CustomerDemand>, salesByTier={} as Record<Product,Record<string,number>[]>;
  const sold = goods(), inventory = goods(), offered = goods(), prices = {...world.prices};
  const noTrades: Product[] = [];
  const effectiveOffered=goods(), effectiveProduction=goods(), effectiveInventory=goods(), overhang=goods();
  const premiums=Object.fromEntries(companies.map(c=>[c.id,{...c.policy.sales}]));
  for (const c of companies) {
    sales[c.id]=goods(); retainedSales[c.id]=goods(); contestedSales[c.id]=goods();
    byProductRevenue[c.id]=goods(); revenues[c.id]=0;
  }
  for (const p of PRODUCTS) {
    const book = productBook(world,companies,p);
    offered[p] = book.available;
    const orders=ordersAt(book);
    salesByTier[p]=orders.salesByTier;
    customerDemand[p]=orders.customerDemand;
    let cash = 0;
    for (const c of companies) {
      const n = Math.min(c.ops.inventory[p], orders.sales[c.id] ?? 0);
      retainedSales[c.id][p]=Math.min(n,orders.retained[c.id] ?? 0);
      contestedSales[c.id][p]=n-retainedSales[c.id][p];
      // Current sales and end stock are separate. Quote any leftovers at the same
      // offer price to estimate how much still competes for orders next quarter.
      const offer=book.offers.find(o=>o.id===c.id)!;
      if (offer.tier>=0) {
        const start=c.ops.inventory[p], end=Math.max(0,start-n), premium=c.policy.sales[p];
        const near=commercialUnits(start,premium,p,book.demand,offer.lag);
        const leftover=commercialUnits(end,premium,p,book.demand,offer.lag);
        const arrival=c.ops.opening.q===q?Math.min(start,c.ops.opening.completed[p]):0;
        effectiveOffered[p]+=near;
        effectiveProduction[p]+=near-commercialUnits(Math.max(0,start-arrival),premium,p,book.demand,offer.lag);
        effectiveInventory[p]+=leftover;
        overhang[p]+=end-leftover;
      }
      const value = n * world.prices[p] * (1 + clamp(c.policy.sales[p], -PRICE_ADJUSTMENT_LIMIT, PRICE_ADJUSTMENT_LIMIT) / 100);
      sales[c.id][p] = n;
      byProductRevenue[c.id][p] = value;
      revenues[c.id] += value;
      sold[p] += n;
      inventory[p] += Math.max(0, c.ops.inventory[p] - n);
      cash += value;
    }
    effectiveProduction[p]=Math.min(completed[p],effectiveProduction[p]);
    if (sold[p] > 1e-10) prices[p] = cash / sold[p];
    else noTrades.push(p); // quote is the displayed fallback when there was no transaction
  }
  const brandSales = Object.fromEntries(Object.entries(sales).map(([id, quantities]) => [id, {...quantities}]));
  brandSales.liquidigm = goods();
  if (brandSales.kynix) {
    // Enterprise SSD distribution is a brand channel of Kynix. Reattribute an
    // agreed portion of group deliveries, without an internal transfer or extra offer.
    brandSales.liquidigm.NAND = sales.kynix.NAND * 0.31;
    brandSales.kynix.NAND -= brandSales.liquidigm.NAND;
  }
  return {q, prices, quotes:{...world.prices}, demand:{...world.demand}, supply:{...completed}, inventory, offered, sold,
    effectiveOffered,effectiveProduction,effectiveInventory,overhang,premiums,retainedSales,contestedSales,customerDemand,salesByTier,sales, brandSales, revenues, byProductRevenue, clampCount:world.quarterClamps, noTrades};
}

export function clearMarket(world: World, companies: Company[], q: number, completed: Goods): MarketRow {
  const row = calculateMarket(world, companies, q, completed);
  // Fulfilled external deliveries earn future buyer familiarity. This is a bounded
  // order preference, never an independent asset, order guarantee or cash receipt.
  const shares:Record<string,Goods> = {};
  for (const c of companies) {
    shares[c.id] = byProduct(p => {
      const previous = knownCustomerShare(world,c.id,p);
      if (row.sold[p]<=1e-10) return previous;
      const actual = row.sales[c.id][p]/row.sold[p];
      return world.last ? CUSTOMER_RETENTION.history*previous+(1-CUSTOMER_RETENTION.history)*actual : actual;
    });
  }
  world.previousOffers={DRAM:productBook(world,companies,'DRAM').offers,
    HBM:productBook(world,companies,'HBM').offers,NAND:productBook(world,companies,'NAND').offers};
  world.customerShare = shares;
  world.last = row;
  return row;
}

export interface ProductSalesProjection {
  quote:number; unitPrice:number; available:number; quantity:number;
  revenue:number; cogs:number; grossProfit:number; remaining:number; retained:number; contested:number;
  share:number;
}

function projectedCostOfSales(player:Company, product:Product, quantity:number) {
  const available=player.ops.inventory[product];
  return available>0 ? player.ops.inventoryValue[product]*(quantity/available) : 0;
}

// Keep rivals at their last posted prices. Their simultaneous orders for this
// quarter are private until settlement. A projection never settles or advances time.
export function projectSales(state: GameState, premiums: Goods): Record<Product, ProductSalesProjection> {
  const player = state.companies.find(c => c.id === 'sasung');
  if (!player) throw Error('판매 전망의 플레이어 회사를 찾을 수 없습니다.');
  for (const p of PRODUCTS) if (!Number.isFinite(premiums[p]) || Math.abs(premiums[p]) > PRICE_ADJUSTMENT_LIMIT)
    throw Error('판매 가격이 허용 범위를 벗어났습니다.');
  const offers = state.companies.map(c => c === player ? {...c, policy:{...c.policy, sales:premiums}} : c);
  const market = calculateMarket(state.world, offers, state.quarterIndex, goods());
  const result = {} as Record<Product, ProductSalesProjection>;
  for (const p of PRODUCTS) {
    const quote = state.world.prices[p];
    const available = player.ops.inventory[p];
    const quantity = market.sales[player.id][p];
    const revenue = market.byProductRevenue[player.id][p];
    const cogs = projectedCostOfSales(player,p,quantity);
    result[p] = {quote, unitPrice:quote * (1 + premiums[p] / 100), available, quantity, revenue,
      cogs, grossProfit:revenue - cogs, remaining:available - quantity,
      share:market.sold[p]>1e-10 ? quantity/market.sold[p] : 0,
      retained:market.retainedSales![player.id][p], contested:market.contestedSales![player.id][p]};
  }
  return result;
}

export interface SalesPriceRecommendations {
  revenue:Goods; grossProfit:Goods; shareDefense:Goods; clearance:Goods; scarcity:Goods;
}
type PriceCandidate = { premium:number; revenue:number; grossProfit:number; quantity:number; share:number };

function closestMaximum(candidates:PriceCandidate[], objective:'revenue'|'grossProfit', current:number) {
  const maximum=Math.max(...candidates.map(c=>c[objective]));
  let best:PriceCandidate|undefined;
  for (const candidate of candidates) {
    if (maximum-candidate[objective]>1e-7) continue;
    // Candidates run from low to high, so an equal-distance tie picks the lower quote.
    if (!best || Math.abs(candidate.premium-current)<Math.abs(best.premium-current)) best=candidate;
  }
  return best!;
}

// Certified buyers draw first. Extra stock can serve the next tier, while
// unfilled orders cannot switch to a seller without the required certification.
function strategyContext(world:World,book:ReturnType<typeof productBook>) {
  const {p,offers,demand}=book;
  const priorSales=world.last?.sold[p] ?? 0;
  const priorShare=priorSales>1e-10 ? (world.last?.sales.sasung[p] ?? 0)/priorSales : 0;
  const equalShare=1/Math.max(1,offers.filter(o=>o.tier>=0).length);
  const segments=productSegments(p);
  const playerTier=offers.find(o=>o.id==='sasung')!.tier;
  let shortage=false, remaining=0;
  for(let tier=segments.length-1;tier>=0;tier--){
    remaining+=offers.reduce((sum,o)=>sum+(o.tier===tier ? o.quantity : 0),0);
    if(tier<=playerTier && remaining<demand*segments[tier]-1e-10) shortage=true;
    remaining=Math.max(0,remaining-demand*segments[tier]);
  }
  return {targetShare:priorShare || equalShare,hasPriorShare:priorShare>0,shortage};
}
export function salesStrategyContext(state:GameState,p:Product) {
  return strategyContext(state.world,productBook(state.world,state.companies,p));
}

// All objectives share one sweep of the same order book as the sales projection.
export function recommendSalesPrices(state:GameState):SalesPriceRecommendations {
  const player=state.companies.find(c=>c.id==='sasung');
  if (!player) throw Error('판매 제안을 위한 회사를 찾을 수 없습니다.');
  const result={revenue:goods(),grossProfit:goods(),shareDefense:goods(),clearance:goods(),scarcity:goods()};
  for (const p of PRODUCTS) {
    const current=Math.round(player.policy.sales[p]);
    for (const prices of Object.values(result)) prices[p]=current;
    const available=player.ops.inventory[p];
    if (available<=1e-10) continue;
    const book=productBook(state.world,state.companies,p);
    const candidates:PriceCandidate[]=[];
    for (let premium=-PRICE_ADJUSTMENT_LIMIT;premium<=PRICE_ADJUSTMENT_LIMIT;premium++) {
      const sales=ordersAt(book,premium).sales;
      const quantity=Math.min(available,sales[player.id]);
      const sold=Object.values(sales).reduce((sum,n)=>sum+n,0);
      const revenue=quantity*state.world.prices[p]*(1+premium/100);
      candidates.push({premium,revenue,grossProfit:revenue-projectedCostOfSales(player,p,quantity),
        quantity,share:sold>1e-10 ? quantity/sold : 0});
    }
    const maxQuantity=Math.max(...candidates.map(c=>c.quantity));
    if (maxQuantity<=1e-10) continue;
    const revenue=closestMaximum(candidates,'revenue',current);
    result.revenue[p]=revenue.premium;
    result.grossProfit[p]=closestMaximum(candidates,'grossProfit',current).premium;
    const {targetShare,shortage}=strategyContext(state.world,book);
    const attainable=Math.min(targetShare,Math.max(...candidates.map(c=>c.share)));
    const defending=candidates.filter(c=>c.share>=attainable-1e-10);
    result.shareDefense[p]=closestMaximum(defending,'grossProfit',current).premium;
    const clearing=candidates.filter(c=>c.quantity>=maxQuantity-1e-10);
    result.clearance[p]=closestMaximum(clearing,'revenue',current).premium;
    result.scarcity[p]=shortage
      ? candidates.findLast(c=>c.quantity>=.9*revenue.quantity)!.premium
      : result.grossProfit[p];
  }
  return result;
}

export function suggestSalesPrices(state:GameState):Goods {
  return recommendSalesPrices(state).revenue;
}

// The latest posted order book contains last quarter's certified products,
// never this quarter's private decisions. A new own certificate can change
// the demand mix before competitors make their next public disclosure.
function observedFrontier(c:Company,w:World,p:Product) {
  const offers=w.previousOffers?.[p]??[];
  const own=offers.find(o=>o.id===c.id);
  const prior=(own?.generation??generation(c,p))+(own?.lag??0);
  return Math.max(generation(c,p),prior,...offers.filter(o=>o.tier>=0).map(o=>o.generation??1));
}

export function rivalPremium(c:Company,w:World,p:Product,tight:number,coverage:number,distress:number,
    strategy:Strategy='balance',priorMarkets:MarketRow[]=[]):number {
  const frontier=observedFrontier(c,w,p), tier=salesTier(c,p,frontier);
  if (tier<0) return 0;
  const profile=RIVAL_PROFILES[c.id], stock=c.ops.inventory[p], posted=w.previousOffers?.[p];
  const anchor=Math.round(clamp(22*tight-8*Math.tanh((coverage-1.15)/1.3)+6*(profile.margin-.58),-30,36));
  if (!posted?.length || stock<1e-8) return anchor;
  const previous=posted.find(o=>o.id===c.id);
  const sales=w.last?.sales[c.id]?.[p]??0;
  const soldOut=sales>0 && sales+1e-7>=(previous?.quantity??Infinity);
  const prior=priorMarkets.at(-1), priorSales=prior?.sales[c.id]?.[p]??0;
  const share=knownCustomerShare(w,c.id,p);
  const priorShare=priorSales/Math.max(1e-6,prior?.sold[p]??0);
  const demand=w.demand[p],lag=frontier-generation(c,p);
  const quality=entrant(c) ? .77+Math.max(0,c.entryStage-1)*.09 : 1;
  const capacity=p==='HBM'?c.ops.capacity.packaging:p==='DRAM'?c.ops.capacity.dram:c.ops.capacity.nand;
  const peers=posted.filter(o=>o.id!==c.id && o.tier>=0);
  const preference=clamp(1+CUSTOMER_RETENTION.preferenceStrength*(share-1/(1+peers.length)),
    CUSTOMER_RETENTION.minWeight,CUSTOMER_RETENTION.maxWeight);
  const offers:MarketOffer[]=[...peers,{
    id:c.id,quantity:stock,tier,lag,premium:c.policy.sales[p],
    qualityValue:(quality-1)*32-CUSTOMER_SWITCHING[p].technologyValue*lag,
    baseWeight:Math.sqrt(Math.max(.1,capacity))*quality*preference,
  }];
  const available=offers.reduce((sum,o)=>sum+o.quantity,0);
  const effective=offers.reduce((sum,o)=>sum+commercialUnits(o.quantity,o.premium,p,demand,o.lag),0);
  const supply=w.last?.effectiveProduction?.[p]??w.last?.supply[p]??w.initialSupply[p];
  const scarcity=clamp(.56*(1-supply/Math.max(1e-6,demand))+.44*(1-effective/Math.max(1e-6,1.2*demand)),-.70,.82);
  const book={p,offers,available,demand,median:budgetMedian(w,p,scarcity),history:customerHistory(w,p)};

  // The bid values repeat business only on the volume worth defending.
  // Lowering prices cannot improve the score if it sells no extra units.
  const shortage=coverage<1 || soldOut && coverage<1.3;
  const margin=strategy==='margin' || c.leadership?.style==='finance';
  const liquidation=strategy==='survival' ? .8 : 0;
  const recovery=clamp(.20*(coverage-1.5)+distress+liquidation,0,.95);
  const cost=c.ops.inventoryValue[p]/stock;
  const protectedCost=cost*(shortage||margin?1:profile.margin)*(1-recovery);
  const shareLoss=clamp((priorShare-share)*4,0,.35);
  const protect=strategy==='defense'?.22:c.id==='hmtc'?.16:c.id==='kynix'&&p==='HBM'?.10:.03;
  const loyalty=shortage || margin || strategy==='survival' ? 0 :
    protect+shareLoss+(c.leadership?.style==='share'?.07:0);
  const targetUnits=demand*Math.max(share,profile.shareTarget);
  let best=anchor,bestScore=-Infinity;
  function bid(premium:number) {
    if(Math.abs(premium)>PRICE_ADJUSTMENT_LIMIT)return;
    const units=ordersAt(book,premium,c.id).sales[c.id];
    const gain=units*(w.prices[p]*(1+premium/100)-protectedCost);
    const score=gain+Math.min(units,targetUnits)*loyalty*w.prices[p];
    if(score>bestScore+1e-7 || (Math.abs(score-bestScore)<=1e-7 && Math.abs(premium-anchor)<Math.abs(best-anchor))){
      bestScore=score; best=premium;
    }
  }
  // Search the full allowed range coarsely, then refine the profitable area.
  for(let n=-PRICE_ADJUSTMENT_LIMIT;n<=PRICE_ADJUSTMENT_LIMIT;n+=10)bid(n);
  bid(anchor);
  for(const step of [5,2,1]){
    const center=best;
    bid(center-step);bid(center+step);
  }
  return best;
}

export function planRivalResearch(c:Company,w:World,q:number,d:Decision,strategy:Strategy='balance',campaignLength=60) {
  const profile=RIVAL_PROFILES[c.id], o=c.ops, active=activeResearch(o);
  const newcomer=entrant(c), scale=o.capacity.dram+o.capacity.nand;
  const reserve=Math.max(70,scale*profile.reserve);
  const factors=workforceFactors(c);
  if(!c.active || factors.researchFactor<.45 || strategy==='survival'&&!newcomer) return;
  // GXMT can qualify its first stack while the DRAM fab finishes the second
  // half of construction. The plant, lab, and packaging are still paid for
  // separately, and the first HBM sale still requires full certification.
  const pilot=c.id==='gxmt' && o.capacity.packaging===0;
  const fabReady=scale>=24 || o.projects.some(project=>project.kind==='fab' && project.paidStages>=4);
  const diversify=c.entryStage>=2 && o.tech.yield>=2 && fabReady;
  const packageReserve=pilot && diversify ? PACKAGE_COST*.75 : 0;
  const candidates=profile.research.flatMap((kind,i)=>{
    if(o.tech[kind]>=MAX_TECH || active.some(r=>r.kind===kind))return [];
    if(c.id==='gxmt' && kind==='stack' && (!diversify || pilot && o.tech.stack>0))return [];
    if(pilot && kind==='yield' && o.tech.yield>=2 && scale<24)return [];
    const p=kind==='stack'?'HBM':kind==='yield'?'DRAM':'NAND';
    const spec=researchTerms(o,kind), lag=observedFrontier(c,w,p)-generation(c,p);
    const wholesale=w.last?.prices[p]??w.prices[p], units=w.last?.sales[c.id]?.[p]??0;
    const cost=o.inventory[p]>1e-8 ? o.inventoryValue[p]/o.inventory[p] : FRONT_COST[p]/o.yields[p];
    const upside=units*Math.max(0,wholesale-cost)/spec.cost;
    const urgent=lag>(p==='HBM'?0:MARKET_RULES.enterpriseMaxLag);
    const strategic=kind==='stack' && c.id==='gxmt' && o.tech.stack===0;
    // A lucrative existing franchise and lost certification can outrank the
    // normal lab order. Expensive or risky late generations take longer.
    const focus=kind==='stack' && c.id==='kynix' ? .65:0;
    const value=focus+(urgent?1.3:0)+.4*lag+.45*Math.min(1.4,upside)-.70*o.tech[kind]-.27*i+
      (strategic?2:0)-.4*spec.delayRisk;
    return [{kind,spec,urgent,value}];
  }).sort((a,b)=>b.value-a.value);
  const tech=strategy==='technology'||c.leadership?.style==='technology';
  const parallel=!newcomer && factors.researchFactor>=.85 && c.cash>reserve+1300 &&
    (tech || strategy==='expansion' || candidates.filter(t=>t.urgent).length>1);
  const limit=parallel?2:1;
  const construction=o.projects.reduce((sum,project)=>{
    if(project.ready!==null)return sum;
    const schedule=project.kind==='fab'?FAB_INSTALLMENTS:PACKAGE_INSTALLMENTS;
    return sum+project.total*schedule[project.paidStages];
  },d.investment==='fab'?FAB_COST*FAB_INSTALLMENTS[0]:d.investment==='packaging'?PACKAGE_COST*PACKAGE_INSTALLMENTS[0]:0);
  let funds=c.cash-reserve-packageReserve-construction-payroll(c)-debtInterest(c)-
    active.reduce((sum,r)=>sum+Math.min(r.total-r.paid,r.total/r.minQuarters),0);
  const orders:Research[]=[];
  for(const {kind,spec,urgent} of candidates){
    const busy=active.length+orders.length;
    if(busy>=limit)break;
    // During a certification race avoid diverting staff from the critical path.
    if(busy && !tech && !urgent && candidates[0].urgent)continue;
    const time=Math.ceil(spec.minQuarters*Math.max(1,busy+1)/factors.researchFactor)+spec.qualificationQuarters;
    if(q+time>=campaignLength)continue;
    const provision=spec.cost*(newcomer || urgent ? .5 : strategy==='margin' ? 1 : .75);
    if(funds<provision)continue;
    orders.push(kind);
    funds-=provision;
  }
  if(orders.length){
    d.research=orders[0];
    d.researches=orders;
  }
}

import { planStrategy, evaluateOptions } from './rival-strategy.ts';
export function rivalDecision(c:Company, world:World, q:number, seed:number, builds:PublicBuild[]=[],
  priorMarkets:MarketRow[]=[], campaignLength=60):Decision {
  const d=baseDecision(c);
  if (!c.active) return d;
  const profile=RIVAL_PROFILES[c.id];
  const k=c.ops.capacity, previous=world.last;
  const outlook=rivalOutlook(c,world,q,seed,builds);
  const scale=k.dram+k.nand;
  const reserve=Math.max(70,scale*profile.reserve);
  const distress=clamp((reserve-c.cash)/reserve,0,1);
  const tight=byProduct(p=>{
    const supply=previous?.effectiveProduction?.[p] ?? previous?.supply[p] ?? world.initialSupply[p];
    const inventory=previous ? marketableStock(previous,p) : world.initialStock[p];
    const demand=Math.max(1,world.demand[p]);
    const current=.85*(1-supply/demand)-.24*Math.asinh(inventory/demand/MARKET_RULES.targetCoverage-1);
    return clamp(.68*current+.32*outlook.pressure[p],-1,1);
  });
  const ownRun=currentOpsSupply(c);
  const coverage=byProduct(p=>c.ops.inventory[p]/Math.max(1,.50*ownRun[p],previous?.sales[c.id]?.[p] ?? ownRun[p]));
  const bits=byProduct(p=>c.ops.yields[p]*bitFactor(c.ops,p));
  const variable=byProduct(p=>FRONT_COST[p]/bits[p]);
  variable.HBM=(variable.HBM+FACTORY.packageVariable)/stackYield(c);
  const margin=byProduct(p=>outlook.prices[p]/variable[p]-1);
  const share=byProduct(p=>world.last ? knownCustomerShare(world,c.id,p) : profile.shareTarget);
  function target(p:Product) {
    const excess=Math.max(0,coverage[p]-1.1);
    const caution=c.id==='nanocron' ? 1.35 : 1;
    const cut=caution*(Math.min(37,10*excess)+32*Math.max(0,.34-margin[p]));
    const regain=clamp((profile.shareTarget-share[p])*20,-5,5);
    return clamp(profile.utilization+43*tight[p]-cut+regain+c.bias*75-34*distress,18,100);
  }
  const hbmEligible=k.dram>0 && (!entrant(c) || c.entryStage>=3 && c.ops.tech.stack>0);
  const hbmAllowed=hbmEligible && k.packaging>0;
  // Compare contribution on the same wafer, including packaging attempts.
  const contribution=outlook.prices.HBM*bits.HBM*stackYield(c)-FRONT_COST.HBM-FACTORY.packageVariable*bits.HBM;
  const displacedMargin=Math.max(0,outlook.prices.DRAM*bits.DRAM-FRONT_COST.DRAM);
  const advantage=clamp((contribution-displacedMargin)/Math.max(5,displacedMargin),-1,1);
  const premiumMix=advantage*(c.id==='kynix'?6:3);
  const desiredMix=hbmEligible ? clamp(profile.hbmMix+premiumMix+26*(tight.HBM-tight.DRAM)+
    5*(Math.min(3,coverage.DRAM)-Math.min(3,coverage.HBM)),4,70):0;
  const dieOutput=k.dram*target('DRAM')/100*bits.HBM;
  const hbmTarget=hbmAllowed ? Math.min(desiredMix,100*k.packaging/Math.max(.1,dieOutput)) : 0;
  const dramTarget=k.dram ? (1-hbmTarget/100)*target('DRAM')+hbmTarget/100*target('HBM') : 0;
  const nandTarget=k.nand ? target('NAND') : 0;

  const hasBuild=c.ops.projects.some(i=>i.ready===null || i.ready>q);
  const recentlyExpanded=c.ops.projects.some(i=>i.ready!==null && i.ready>q-4);
  const cashHistory=c.org.liquidity?.recentServiceCash ?? [];
  const operatingCover=cashHistory.length ? cashHistory.reduce((x,y)=>x+y,0)/cashHistory.length : 0;
  const main=k.dram ? 'DRAM' : 'NAND';
  const pilot=entrant(c) && scale<24;
  // Estimate incremental contribution after variable, facility and operating
  // staff costs. Milestone matching only matters to a qualified pilot. Its
  // first installments still have to come from the current bank balance.
  const fabCash=FAB_UNITS*(.85*(outlook.prices[main]*bits[main]-FRONT_COST[main])-FACTORY.facilitiesCash-.55);
  const matchingGrant=pilot && !world.grantsPaid.includes(c.id+'-foundation') ? Math.min(c.subsidy,1950) : 0;
  const fabCost=FAB_COST-matchingGrant;
  const fabPressure=main==='DRAM' && k.packaging>dieOutput*desiredMix/100*1.1 ?
    Math.max(tight.DRAM,tight.HBM*.4):tight[main];
  const fabNeed=!hasBuild && !recentlyExpanded && fabCash*profile.payback>fabCost &&
    (pilot ? c.entryStage>=2 : fabPressure>.14 && coverage[main]<1.8);
  const fabFunding=FAB_COST*(pilot ? .48 : .47)+reserve+Math.max(0,-operatingCover)*3;
  const pkgCash=PACKAGE_UNITS*(.85*(outlook.prices.HBM*stackYield(c)-FACTORY.packageVariable-
    (FRONT_COST.HBM+displacedMargin)/bits.HBM)-FACTORY.packageFixedCash-.8);
  const packageThreshold=c.id==='kynix' ? -.08 : c.id==='gxmt' ? -.03 : .02;
  const pkgNeed=hbmEligible && coverage.HBM<1.8 && pkgCash*profile.payback>PACKAGE_COST &&
    dieOutput*desiredMix/100>k.packaging*1.10 && tight.HBM>packageThreshold;
  const canFundFab=fabNeed && c.cash>=fabFunding;
  const canFundPackage=pkgNeed && !hasBuild && c.cash>=PACKAGE_COST*.75+reserve;

  const direction=planStrategy(c,world,q,priorMarkets,builds,tight,distress);
  d.policy={
    dramUtil:Math.round(dramTarget),nandUtil:Math.round(nandTarget),hbmMix:Math.round(hbmTarget),
    sales:byProduct(p=>rivalPremium(c,world,p,tight[p],coverage[p],distress,direction.strategy,priorMarkets)),
  };
  planRivalResearch(c,world,q,d,direction.strategy,campaignLength);
  // The fab's first shipment is beyond the forecast window. Discount its
  // expected post-ramp contribution instead of crediting near-term production.
  const fabValue=canFundFab ? 2*fabCash/fabCost : 0;
  const packageValue=canFundPackage ? 3.5*pkgCash/PACKAGE_COST : 0;
  const selection=evaluateOptions({c,world,q,outlook,direction,bits,variable,
    stackYield:stackYield(c),reserve,order:d,fabValue,packageValue,matchingGrant});
  d.policy=selection.policy;
  d.investment=selection.investment;
  d.plan=selection.plan;
  if (q%4===3) {
    d.wageRaise=c.cash<reserve ? 1 : c.org.morale<58 ? 5 : 3;
    d.bonusRate=c.cash<reserve ? 2 : 6;
  }
  return d;
}

export interface MarketForecast { q:number; prices:Goods; low:Goods; high:Goods }
export function forecastMarket(world:World, companies:Company[], q:number, playerSales?:Goods, plan?:{policy:Policy; starts:Goods}):MarketForecast[] {
  const output:MarketForecast[]=[{q,prices:{...world.prices},low:{...world.prices},high:{...world.prices}}];
  const player=companies.find(c=>c.id==='sasung');
  const firms=playerSales&&player ? companies.map(c=>c===player ? {...c,policy:{...c.policy,sales:playerSales}} : c) : companies;
  const actualReceipts=byProduct(p=>firms.reduce((a,c)=>a+(c.active&&c.ops.opening.q===q?c.ops.opening.completed[p]:0),0));
  // Opening receipts have already arrived. Forecast this quarter's sell-through at
  // publicly standing rival offers, then apply exactly the normal next-quote rule.
  const expected=firms.length ? calculateMarket(world,firms,q,actualReceipts) : world.last;
  if (!expected) return output;
  let quotes=byProduct(p=>nextQuote(expected,p).price);
  const acceptance=byProduct(p=>clamp(expected.sold[p]/Math.max(1e-6,Math.min(expected.demand[p],expected.offered[p])),0,1));
  let physicalStock=byProduct(p=>Math.max(0,expected.offered[p]-expected.sold[p]));
  let effectiveStock=byProduct(p=>marketableStock(expected,p));
  const incoming=expected.effectiveProduction ?? expected.supply;
  const liquidity=byProduct(p=>expected.supply[p]>1e-6?clamp(incoming[p]/expected.supply[p],0,1):1);
  const currentEvents=eventFactors(world.events,q);
  // Use the same dated lots, die backlog and package slots as the factory view.
  const ownSupply=player ? projection(player,q,plan?.policy??player.policy,plan?.starts) : [];
  const playerStock=player?.ops.opening.completed??goods();
  const reference=expected.quotes;
  for (let h=1;h<=4;h++) {
    if (h>1) {
      const offset=h-1,known=eventFactors(world.events,q+offset);
      const demand=byProduct(p=>world.demand[p]*(1+demandGrowth(world,p))**offset*
        known[p]/currentEvents[p]*(quotes[p]/reference[p])**-PRODUCT_MARKETS[p].elasticity);
      const receipts=byProduct(p=>{
        const arrivals=ownSupply[offset-1];
        const ours=arrivals ? arrivals.committed[p]+arrivals.planned[p] : 0;
        return Math.max(0,expected.supply[p]-playerStock[p]+ours);
      });
      quotes=byProduct(p=>{
        const available=physicalStock[p]+receipts[p];
        const accessible=effectiveStock[p]+receipts[p]*liquidity[p];
        const forecastSales=Math.min(available,demand[p])*acceptance[p];
        physicalStock[p]=Math.max(0,available-forecastSales);
        effectiveStock[p]=Math.min(physicalStock[p],Math.max(0,accessible-forecastSales));
        const overhang=physicalStock[p]-effectiveStock[p];
        return pricePressure(quotes[p],PRODUCT_MARKETS[p].price,demand[p],receipts[p]*liquidity[p],effectiveStock[p],
          STOCK_OVERHANG_WEIGHT*Math.tanh(overhang/Math.max(1,demand[p]))).price;
      });
    }
    const band=0.045+0.035*h;
    const previous=output[h-1], limit=MARKET_RULES.maxQuarterMove;
    const low=byProduct(p=>Math.max(previous.low[p]*(1-limit), quotes[p]*(1-band)));
    const high=byProduct(p=>Math.min(previous.high[p]*(1+limit), quotes[p]*(1+band)));
    output.push({q:q+h,prices:{...quotes},low,high});
  }
  return output;
}

export function marketForecast(world: World, product: Product) {
  const outlook = forecastMarket(world, [], world.q);
  const next = outlook[1] ?? outlook[0];
  return {low:next.low[product], base:next.prices[product], high:next.high[product]};
}
