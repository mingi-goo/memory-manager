// Reuse the v0.7 benchmark's published adaptive rule without changing its thresholds.
import { activeResearch } from '../src/engine/operations.ts';
import { MAX_TECH } from '../src/engine/ops-config.ts';
import { choose } from './policies.mjs';

export function adaptive(s, price) {
  const d=choose(s,'balanced'), c=s.companies[0], o=c.ops, q=s.quarterIndex;
  const cover=p=>{
    const recent=s.history.slice(-4);
    if(!recent.length)return 1;
    const rate=recent.reduce((a,r)=>a+r.market.sales.sasung[p],0)/recent.length;
    return o.inventory[p]/Math.max(1,rate);
  };
  const utilization=p=>cover(p)>2.5 ? 55 : cover(p)>1.6 ? 75 : 95;
  d.policy.dramUtil=utilization('DRAM');
  d.policy.nandUtil=utilization('NAND');
  const slots=o.capacity.packaging;
  const target=slots*(cover('HBM')>2 ? .72 : 1.05)-o.dieBank/24;
  d.policy.hbmMix=Math.round(Math.max(0,Math.min(60,
    100*target/(o.capacity.dram*d.policy.dramUtil/100*o.yields.HBM))));
  d.investment=c.cash>3500 && slots<37 && q+7<s.campaignLength && cover('HBM')<1.45 &&
    !o.projects.some(p=>p.kind==='packaging' && p.ready===null) ? 'packaging' : null;
  const busy=activeResearch(o).map(p=>p.kind);
  d.researches=['stack','yield','nand'].filter(k=>q+6<s.campaignLength &&
    c.cash>1800 && o.tech[k]<MAX_TECH && !busy.includes(k));
  d.research=d.researches[0]??null;
  d.wageRaise=4;
  const tips=price(s);
  for(const p of ['DRAM','HBM','NAND']){
    d.policy.sales[p]=(cover(p)>2 ? tips.revenue : tips.grossProfit)[p];
  }
  return d;
}
