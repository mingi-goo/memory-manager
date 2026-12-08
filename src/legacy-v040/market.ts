import { PRODUCTS, baseDecision, draw, goods } from './types.ts';
import type { Company, Decision, GameState, Goods, Product } from './types.ts';
import { allocateByQualification, MARKET_RULES, pricePressure } from './marketRules.ts';
import { BUYER_BUDGETS, CUSTOMER_RETENTION, ENTRANT_PROGRAM, EVENT_TEMPLATES, PRICE_ADJUSTMENT_LIMIT, PRODUCT_MARKETS } from './market-config.ts';
import { DIES_PER_STACK, FACTORY, FAB_COST, PACKAGE_COST, MAX_TECH } from './ops-config.ts';

export { pricePressure, MARKET_RULES };
export interface MarketEvent {
  id: string; template: string; title: string; description: string; announced: number; start: number; end: number;
  effects: Goods;
}
export interface MarketRow {
  q: number; prices: Goods; quotes: Goods; demand: Goods; supply: Goods; inventory: Goods; offered: Goods; sold: Goods;
  sales: Record<string, Goods>; brandSales: Record<string, Goods>; revenues: Record<string, number>;
  byProductRevenue: Record<string, Goods>; clampCount: number; noTrades: Product[];
}
export interface World {
  q: number; prices: Goods; demand: Goods; baseDemand: Goods; initialSupply: Goods; initialStock: Goods; macro: number;
  customerShare?: Record<string,Goods>;
  sector: Goods; events: MarketEvent[]; last: MarketRow | null; grantsPaid: string[];
  notes: string[]; clampCount: number; quarterClamps: number;
}
type Grant = {id: string; cash: number; reason: string};
const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const byProduct = (f: (p: Product) => number) => goods(f('DRAM'), f('HBM'), f('NAND'));
const programOf = (c: Company) => ENTRANT_PROGRAM[c.id as keyof typeof ENTRANT_PROGRAM];
const entrant = (c: Company) => Boolean(programOf(c));
const currentOpsSupply = (c: Company) => {
  const k = c.ops.capacity, y = c.ops.yields, p = c.policy;
  return goods(k.dram * p.dramUtil / 100 * (1 - p.hbmMix / 100) * y.DRAM,
    Math.min(k.packaging, k.dram * p.dramUtil / 100 * p.hbmMix / 100 * y.HBM) * FACTORY.packageYield,
    k.nand * p.nandUtil / 100 * y.NAND);
};

export function initWorld(companies: Company[], seed: number): World {
  const incumbents = companies.filter(c => c.active && !entrant(c));
  const installed = incumbents.map(currentOpsSupply);
  const initialStock = byProduct(p => incumbents.reduce((sum, c) => sum + c.ops.inventory[p], 0));
  const initialSupply = byProduct(p => installed.reduce((sum, s) => sum + s[p], 0));
  const baseDemand = byProduct(p => Math.max(1, initialSupply[p]) * PRODUCT_MARKETS[p].openingLoad);
  return {q: -1, prices: byProduct(p => PRODUCT_MARKETS[p].openingQuote), demand: {...baseDemand}, baseDemand,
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
  if (company.entryStage === 1 && q >= plan.entry + 2 && ops.tech[plan.research] >= 1 && completed >= 24 && ops.yields[p] >= 0.55)
    company.entryStage = 2;
  if (company.entryStage === 2 && q >= plan.entry + 6 && ops.tech[plan.research] >= 2 && completed >= 80 && ops.yields[p] >= 0.60)
    company.entryStage = 3;
  if (company.entryStage > oldStage) {
    w.notes.push(company.name + ' · ' + (company.entryStage === 1 ? '범용' : company.entryStage === 2 ? '모바일' :
      p === 'NAND' ? '기업용 SSD' : '서버 DRAM') + ' 판매 자격 취득');
  }
  if (oldStage >= 1) install('commercial', 1000, '초도 양산 검증 지원');
  if (ops.projects.some(i => i.kind === 'fab' && i.paidStages >= 2)) install('foundation', 1950, '팹 건설 진척 지원');
  if (oldStage >= 2) install('mobile', 1100, '모바일 적격성 지원');
  if (oldStage >= 3 && ops.projects.some(i => i.kind === 'fab' && i.ready !== null && i.ready <= q))
    install('advanced', 1000, '고도화 투자 지원');
}

export function baselineDemand(world: World, q: number): Goods {
  return byProduct(p => world.baseDemand[p] * (1 + PRODUCT_MARKETS[p].quarterlyGrowth) ** q);
}

function marketableStock(row:MarketRow, p:Product) {
  // Liquidated estates and unqualified pilot inventories cannot depress the live quote.
  return Math.max(0,row.offered[p]-row.sold[p]);
}

export function openWorld(world: World, companies: Company[], seed: number, q: number): Grant[] {
  if (world.q === q) return [];
  world.q = q;
  world.notes = [];
  world.quarterClamps = 0;
  for (const p of PRODUCTS) {
    const prev = world.last;
    if (prev) {
      const pressure = pricePressure(prev.quotes[p], PRODUCT_MARKETS[p].price, prev.demand[p], prev.supply[p], marketableStock(prev,p));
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

function salesTier(c: Company, p: Product): number {
  if (!c.active) return -1;
  if (!entrant(c)) {
    if ((p === 'DRAM' && c.ops.capacity.dram <= 0) || (p === 'HBM' && c.ops.capacity.packaging <= 0)
        || (p === 'NAND' && c.ops.capacity.nand <= 0)) return -1;
    return p === 'HBM' ? 0 : 2;
  }
  const plan = programOf(c);
  if (p === 'HBM') return plan.product === 'DRAM' && c.entryStage === 3 && c.ops.tech.stack >= 1
    && c.ops.capacity.packaging > 0 ? 0 : -1;
  return p === plan.product ? c.entryStage - 1 : -1;
}

interface MarketOffer { id:string; tier:number; quantity:number; baseWeight:number; premium:number }
function knownCustomerShare(w:World, id:string, p:Product) {
  const traded = w.last?.sold[p] ?? 0;
  return w.customerShare?.[id]?.[p] ?? (traded>1e-10 ? (w.last?.sales[id]?.[p] ?? 0)/traded : 0);
}
function productBook(world:World, companies:Company[], p:Product) {
  const eligible = companies.filter(c => salesTier(c,p)>=0);
  const neutralShare = 1/Math.max(1,eligible.length);
  const offers:MarketOffer[] = companies.map(c => {
    const tier = salesTier(c,p);
    const capacity = p==='NAND' ? c.ops.capacity.nand : p==='HBM' ? c.ops.capacity.packaging : c.ops.capacity.dram;
    const quality = entrant(c) ? 0.77+Math.max(0,c.entryStage-1)*0.09 : 1;
    const tech = p==='HBM' ? c.ops.tech.stack : p==='NAND' ? c.ops.tech.nand : c.ops.tech.yield;
    const share = world.last ? knownCustomerShare(world,c.id,p) : neutralShare;
    const preference = clamp(1+CUSTOMER_RETENTION.preferenceStrength*(share-neutralShare),
      CUSTOMER_RETENTION.minWeight,CUSTOMER_RETENTION.maxWeight);
    return {id:c.id,tier,quantity:tier<0 ? 0 : c.ops.inventory[p],
      baseWeight:Math.sqrt(Math.max(0.1,capacity))*quality*(1+0.05*tech)*preference,
      premium:clamp(c.policy.sales[p],-PRICE_ADJUSTMENT_LIMIT,PRICE_ADJUSTMENT_LIMIT)};
  });
  const available = offers.reduce((n,o) => n+o.quantity,0);
  const demand = world.demand[p];
  const supply = world.last?.supply[p] ?? world.initialSupply[p];
  const scale = Math.max(1e-6,demand);
  const scarcity = clamp(0.56*(1-supply/scale)+0.44*(1-available/(1.2*scale)), -0.70,0.82);
  const budgets = BUYER_BUDGETS[p];
  const priorPriceMove = clamp(12*(world.prices[p]/PRODUCT_MARKETS[p].price-1),-8,12);
  const median = budgets.medianPremium + budgets.scarcityLift*scarcity - priorPriceMove;
  return {p,offers,available,demand,median};
}
/** Products eligible for sale in the open quarter, including this quarter's completed lots. */
export function availableOffers(state:GameState):Goods {
  return byProduct(p => productBook(state.world,state.companies,p).available);
}
function ordersAt(book:ReturnType<typeof productBook>, playerPremium?:number) {
  const budgets = BUYER_BUDGETS[book.p];
  const offers = book.offers.map(o => {
    const premium = o.id==='sasung' && playerPremium!==undefined ? playerPremium : o.premium;
    return {id:o.id,tier:o.tier,quantity:o.quantity,
      weight:o.baseWeight*Math.exp(-premium*budgets.relativeSensitivity),
      willing:1/(1+Math.exp((premium-book.median)/budgets.dispersion))};
  });
  return allocateByQualification(book.demand,offers,book.p==='HBM' ? [1] : MARKET_RULES.exposure);
}

function calculateMarket(world: World, companies: Company[], q: number, completed: Goods): MarketRow {
  const sales: Record<string, Goods> = {}, byProductRevenue: Record<string, Goods> = {}, revenues: Record<string, number> = {};
  const sold = goods(), inventory = goods(), offered = goods(), prices = {...world.prices};
  const noTrades: Product[] = [];
  for (const c of companies) { sales[c.id] = goods(); byProductRevenue[c.id] = goods(); revenues[c.id] = 0; }
  for (const p of PRODUCTS) {
    const book = productBook(world,companies,p);
    offered[p] = book.available;
    const volume = ordersAt(book);
    let cash = 0;
    for (const c of companies) {
      const n = Math.min(c.ops.inventory[p], volume[c.id] ?? 0);
      const value = n * world.prices[p] * (1 + clamp(c.policy.sales[p], -PRICE_ADJUSTMENT_LIMIT, PRICE_ADJUSTMENT_LIMIT) / 100);
      sales[c.id][p] = n;
      byProductRevenue[c.id][p] = value;
      revenues[c.id] += value;
      sold[p] += n;
      inventory[p] += Math.max(0, c.ops.inventory[p] - n);
      cash += value;
    }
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
    sales, brandSales, revenues, byProductRevenue, clampCount:world.quarterClamps, noTrades};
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
  world.customerShare = shares;
  world.last = row;
  return row;
}

export interface ProductSalesProjection {
  quote:number; unitPrice:number; available:number; quantity:number;
  revenue:number; cogs:number; grossProfit:number; remaining:number;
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
    const cogs = available > 0 ? player.ops.inventoryValue[p] * (quantity / available) : 0;
    result[p] = {quote, unitPrice:quote * (1 + premiums[p] / 100), available, quantity, revenue,
      cogs, grossProfit:revenue - cogs, remaining:available - quantity};
  }
  return result;
}

// Products clear independently. Check every allowed whole-percentage quote for
// each one with rivals at their last declared prices. Ties keep the current policy.
export function suggestSalesPrices(state:GameState):Goods {
  const player = state.companies.find(c => c.id==='sasung');
  if (!player) throw Error('판매 제안을 위한 회사를 찾을 수 없습니다.');
  return byProduct(p => {
    const current = Math.round(player.policy.sales[p]);
    if (player.ops.inventory[p]<=1e-10) return current;
    const book = productBook(state.world,state.companies,p);
    const valueAt = (premium:number) => ordersAt(book,premium)[player.id]*state.world.prices[p]*(1+premium/100);
    let best = current, bestRevenue = valueAt(current);
    for (let price=-PRICE_ADJUSTMENT_LIMIT; price<=PRICE_ADJUSTMENT_LIMIT; price++) {
      const revenue = valueAt(price);
      if (revenue>bestRevenue+1e-7 || Math.abs(revenue-bestRevenue)<=1e-7 && Math.abs(price-current)<Math.abs(best-current)) {
        bestRevenue=revenue;
        best=price;
      }
    }
    return best;
  });
}

interface Candidate {
  dram: number; nand: number; hbm: number; price: number; investment: Decision['investment'];
}

// Rival planning sees its own book and public aggregate LAST-quarter observations.
// No rival policy, private lot, future occurrence, or pending player order enters this API.
export function rivalDecision(c: Company, world: World, q: number, _seed: number): Decision {
  const d = baseDecision(c);
  if (!c.active) return d;
  const k = c.ops.capacity;
  const previous = world.last;
  const scale = k.dram + k.nand;
  const reserve = Math.max(85, scale * 4);
  const tight = byProduct(p => {
    const supply = previous?.supply[p] ?? world.initialSupply[p];
    const inventory = previous ? marketableStock(previous,p) : world.initialStock[p];
    return clamp((world.demand[p] - supply) / Math.max(1, world.demand[p])
      - 0.35 * (inventory / Math.max(1, world.demand[p]) - MARKET_RULES.targetCoverage), -1, 1);
  });
  const coverage = byProduct(p => c.ops.inventory[p] / Math.max(1, previous?.sales[c.id]?.[p] ?? currentOpsSupply(c)[p]));
  const distress = clamp((reserve - c.cash) / reserve, 0, 1);
  const target = (p: Product) => clamp(86 + 60 * tight[p] - Math.min(25, 6 * Math.max(0, coverage[p] - 0.65))
      + clamp(c.bias * 100, -7, 7) - 32 * distress, 40, 100);
  const dramTarget = target('DRAM'), nandTarget = target('NAND');
  const hbmAllowed = k.dram > 0 && (!entrant(c) || c.entryStage >= 3 && c.ops.tech.stack > 0);
  const hbmTarget = hbmAllowed ? clamp(13 + (c.id === 'kynix' ? 14 : 3) + 32 * (tight.HBM - tight.DRAM), 5, 65) : 0;
  const hasBuild = c.ops.projects.some(i => i.ready === null || i.ready > q);
  const recentlyExpanded = c.ops.projects.some(i => i.ready !== null && i.ready > q - 4);
  const pkgNeed = hbmAllowed && (tight.HBM > 0.10 && k.dram * hbmTarget / 100 * c.ops.yields.HBM > k.packaging * 1.12);
  const fabPressure = k.dram > 0 ? Math.max(tight.DRAM, hbmAllowed ? tight.HBM * 0.45 : -1) : tight.NAND;
  const fabNeed = !hasBuild && !recentlyExpanded && (fabPressure > 0.14 || entrant(c) && c.entryStage > 0 && k.dram + k.nand < 24);
  const targetPrice = byProduct(p => {
    const lastPremium = previous && previous.sold[p]>0 ? (previous.prices[p]/previous.quotes[p]-1)*100 : 0;
    const wasShort = previous ? clamp((previous.demand[p]-previous.sold[p])/Math.max(1,previous.demand[p]),0,1) : 0;
    const sellDown = Math.max(0,coverage[p]-1);
    return clamp(22*tight[p]+8*wasShort+0.23*lastPremium-4.5*sellDown+(p==='HBM' ? 2 : 0), -28,32);
  });

  const options: Candidate[] = [
    {dram:c.policy.dramUtil, nand:c.policy.nandUtil, hbm:c.policy.hbmMix, price:0, investment:null},
    {dram:82, nand:80, hbm:hbmTarget, price:1, investment:null},
    {dram:58, nand:52, hbm:hbmTarget, price:-5, investment:null},
    {dram:98, nand:75, hbm:hbmTarget * 0.70, price:1, investment:null},
    {dram:80, nand:100, hbm:hbmTarget, price:-2, investment:null},
    {dram:92, nand:76, hbm:Math.min(65, hbmTarget + 7), price:2, investment:'packaging'},
    {dram:98, nand:98, hbm:hbmTarget, price:1, investment:'fab'},
    {dram:74, nand:63, hbm:hbmTarget, price:-7, investment:null},
  ];
  let best = options[0], bestScore = -Infinity;
  for (const o of options) {
    if (o.investment && (hasBuild || (o.investment === 'packaging' ? !hbmAllowed || c.cash < PACKAGE_COST * 0.65 + reserve
      : !fabNeed || c.cash < FAB_COST * 0.35 + reserve))) continue;
    const gapD = k.dram ? ((o.dram - dramTarget) / 30) ** 2 : 0;
    const gapN = k.nand ? ((o.nand - nandTarget) / 30) ** 2 : 0;
    const mixGap = hbmAllowed ? ((o.hbm - hbmTarget) / 32) ** 2 : 0;
    const changeCost = 0.0015 * (Math.abs(o.dram - c.policy.dramUtil) + Math.abs(o.nand - c.policy.nandUtil));
    const investmentValue = o.investment === 'packaging' ? (pkgNeed ? 1.55 : -1.0)
      : o.investment === 'fab' ? (entrant(c) && scale < 24 ? 2.3 : 1.4) : 0;
    const score = -gapD - gapN - mixGap - changeCost + investmentValue - Math.abs(o.price - targetPrice.NAND) * 0.013;
    if (score > bestScore) { bestScore = score; best = o; }
  }
  d.policy = {dramUtil:k.dram ? Math.round(best.dram) : 0, nandUtil:k.nand ? Math.round(best.nand) : 0,
    hbmMix:hbmAllowed ? Math.round(best.hbm) : 0,
    sales:byProduct(p => Math.round(clamp(0.31*c.policy.sales[p] + 0.62*targetPrice[p] + 0.07*best.price + (c.id==='nanocron' ? 0.8 : 0),-28,32)))};
  d.investment = best.investment;
  if (!c.ops.research && c.cash > reserve + 300) {
    const priority: Array<'yield' | 'stack' | 'nand'> = c.id === 'gxmt' ? (c.entryStage < 3 ? ['yield'] : ['stack','yield']) :
      c.id === 'hmtc' || c.id === 'hioxia' ? ['nand'] : c.id === 'kynix' ? ['stack','yield','nand'] : ['yield','nand','stack'];
    const eligible = priority.filter(r => c.ops.tech[r] < MAX_TECH);
    eligible.sort((a, b) => c.ops.tech[a] - c.ops.tech[b]);
    d.research = eligible[0] ?? null;
  }
  if (q % 4 === 3) {
    d.wageRaise = c.cash < reserve ? 1 : c.org.morale < 58 ? 5 : 3;
    d.bonusRate = c.cash < reserve ? 2 : 6;
  }
  return d;
}

export interface MarketForecast { q:number; prices:Goods; low:Goods; high:Goods }
export function forecastMarket(world: World, companies: Company[], q: number): MarketForecast[] {
  let quotes = {...world.prices};
  const start = {q, prices:quotes, low:{...quotes}, high:{...quotes}};
  const outlook = [start];
  const player = companies.find(c => c.id === 'sasung');
  const runRate = player ? currentOpsSupply(player) : goods();
  const lastSupply = world.last?.supply ?? world.initialSupply;
  const estimates = world.last ? byProduct(p => marketableStock(world.last!,p)) : world.initialStock;
  let projectedStock = {...estimates};
  const knownNow = eventFactors(world.events, q);
  for (let h = 1; h <= 4; h++) {
    const supplyQuarter = q + h - 1;
    const known = eventFactors(world.events, supplyQuarter);
    const demand = byProduct(p => world.demand[p] * (1 + PRODUCT_MARKETS[p].quarterlyGrowth) ** (h - 1)
      * known[p] / knownNow[p] * (quotes[p] / world.prices[p]) ** -PRODUCT_MARKETS[p].elasticity);
    const supply = byProduct(p => {
      let ownExpected = runRate[p];
      if (player && h <= 2) {
        const due = player.ops.wip.filter(l => l.due === supplyQuarter && l.product === p &&
          (p === 'HBM' ? l.stage === 'packaging' : l.stage === 'frontEnd'));
        if (player.ops.opening.q === supplyQuarter) ownExpected = player.ops.opening.completed[p];
        else if (due.length) ownExpected = due.reduce((n, l) => n + l.quantity, 0);
        else if (supplyQuarter > q) ownExpected = p === 'HBM' ?
          Math.min(player.ops.capacity.packaging, player.ops.wip.filter(l => l.product === 'HBM' && l.stage === 'frontEnd'
            && l.due === supplyQuarter - 1).reduce((n,l) => n + l.quantity / DIES_PER_STACK, 0)) * FACTORY.packageYield : 0;
      }
      return Math.max(0, lastSupply[p] - runRate[p] + ownExpected);
    });
    projectedStock = byProduct(p => Math.max(0, projectedStock[p] + supply[p] - demand[p]));
    quotes = byProduct(p => pricePressure(quotes[p], PRODUCT_MARKETS[p].price, demand[p], supply[p], projectedStock[p]).price);
    const band = 0.055 + 0.030 * h;
    outlook.push({q:q+h, prices:quotes, low:byProduct(p => quotes[p] * (1-band)), high:byProduct(p => quotes[p] * (1+band))});
  }
  return outlook;
}

export function marketForecast(world: World, product: Product) {
  const next = forecastMarket(world, [], world.q)[1];
  return {low:next.low[product], base:next.prices[product], high:next.high[product]};
}
