import type { Operations, OpsResult } from './operations.ts';
import type { OrgState, PeopleFlow, LiquidityState } from './organization.ts';
import type { World, MarketRow } from './market.ts';
import type { Difficulty } from './difficulty.ts';
import type { Leadership, ManagementRecord } from './leadership.ts';
import type { RivalPlan } from './rival-planning.ts';

export const PRODUCTS = ['DRAM', 'HBM', 'NAND'] as const;
export type Product = typeof PRODUCTS[number];
export type Goods = Record<Product, number>;
export const goods = (d = 0, h = 0, n = 0): Goods => ({ DRAM: d, HBM: h, NAND: n });
export const total = (v: Goods): number => v.DRAM + v.HBM + v.NAND;
export const quarterLabel = (q: number): string => `+${Math.floor(q / 4)}년 ${q % 4 + 1}분기`;
export function draw(seed: number, q: number, system: string, id = ''): number {
  let h = 2166136261;
  for (const c of [seed, q, system, id].join('|')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  h = Math.imul(h ^ (h >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}
export type Policy = { dramUtil: number; nandUtil: number; hbmMix: number; sales: Goods };
export type Investment = 'fab' | 'packaging';
export type Research = 'yield' | 'stack' | 'nand';
export type Response = 'accept' | 'amend' | 'reject';
export type Decision = {
  plan?:RivalPlan;
  policy: Policy; investment: Investment | null; research: Research | null;
  investments?: Investment[]; researches?: Research[];
  responses: Record<string, Response>; wageRaise: number; bonusRate: number;
};
// Supplied lists preserve the user's priority; older records carry a single order.
export const investmentsOf = (d:Decision): Investment[] => d.investments ?? (d.investment ? [d.investment] : []);
export const researchesOf = (d:Decision): Research[] => d.researches ?? (d.research ? [d.research] : []);
function toggle<T>(items:T[], key:T) {return items.includes(key) ? items.filter(x=>x!==key) : [...items,key];}
export function toggleProject(d:Decision, field:'investment'|'research', kind:string) {
  if (field==='investment' && (kind==='fab' || kind==='packaging')) {
    d.investments=toggle(investmentsOf(d),kind);
    d.investment=d.investments[0]??null;
  } else if (field==='research' && (kind==='yield' || kind==='stack' || kind==='nand')) {
    d.researches=toggle(researchesOf(d),kind);
    d.research=d.researches[0]??null;
  }
}
export type Company = {
  leadership?:Leadership;
  researchBoost?:number;
  id: string; name: string; active: boolean; cash: number; debt: number;
  ops: Operations; org: OrgState; policy: Policy; entryStage: number; subsidy: number; bias: number;
};
export const baseDecision = (c: Company): Decision => ({
  policy: structuredClone(c.policy), investment: null, research: null, responses: {}, wageRaise: 3, bonusRate: 5
});
export type Account = {
  management?:ManagementRecord;
  groupClose?:{trust:number;posture:string;budget:number;committed:number;
    officeRequests?:{kind:string;title:string;deadline:number;status:string;target:number;actual?:number;product?:Product;track?:Research}[]};
  people?:PeopleFlow; liquidity?:LiquidityState;
  revenue: number; cogs: number; payroll: number; operatingProfit: number; preBonusProfit:number; bonusExpense:number;
  opCash:number; cash:number; debt:number; openingCash:number; transfer:number; subsidy:number; interest:number;
  bonusPaid:number; borrowed:number; repaid:number; inventory:Goods; inventoryValue:number; ops:OpsResult; notes:string[];
};
export type QuarterRecord = {
  q:number; forecastRevenue?:Goods; market:MarketRow; accounts:Record<string,Account>; notes:string[]; events:string[];
};
export type GameState = {
  schemaVersion:number; engineVersion:string; seed:number; quarterIndex:number;
  campaignLength:32|60; difficulty:Difficulty; v08Quarters?:number; legacyQuarters?:number; v04Quarters?:number; v041Quarters?:number; v05Quarters?:number; v07Quarters?:number;
  status:'playing'|'complete'|'insolvent'|'dismissed'; reason:string; companies:Company[]; world:World;
  history:QuarterRecord[]; decisions:Decision[]; grants:{id:string;cash:number;reason:string}[];
};
