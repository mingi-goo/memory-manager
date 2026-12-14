// Run with Node 24. The same decisions are available to a player using the UI.
import * as current from '../src/legacy-v070/index.ts';
import * as previous from '../src/legacy-v050/index.ts';
import { projectSales, recommendSalesPrices } from '../src/legacy-v070/market.ts';
import { PRICE_ADJUSTMENT_LIMIT } from '../src/legacy-v070/market-config.ts';
import { PRODUCTS, goods } from '../src/legacy-v070/types.ts';
import { recommendSalesPrices as oldPrices } from '../src/legacy-v050/market.ts';
import { activeResearch } from '../src/legacy-v070/operations.ts';
import { MAX_TECH } from '../src/legacy-v070/ops-config.ts';
import { campaignMetrics } from '../src/legacy-v070/campaign-metrics.ts';
import { choose, sampleSeeds } from '../tests/policies.mjs';

// Observe only our own factory, prior shipments, public quotes and group requests.
function adaptive(s, price) {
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

const old=process.argv.includes('--previous');
const engine=old ? previous : current, price=old ? oldPrices : recommendSalesPrices;
const extraSeeds=Array.from({length:30},(_,i)=>1009+i*31);
const seeds=process.argv.includes('--extra') ? extraSeeds : sampleSeeds;

// Each product has an independent order book. Varying the three prices
// together therefore covers every individual grid point in a single pass.
if(process.argv.includes('--prices')){
  let tested=0, reversals=0;
  for(const seed of [...sampleSeeds,...extraSeeds]){
    let state=current.createGame(seed,60);
    while(state.status==='playing'){
      let last;
      for(let n=-PRICE_ADJUSTMENT_LIMIT;n<=PRICE_ADJUSTMENT_LIMIT;n++){
        const next=projectSales(state,goods(n,n,n));
        for(const p of PRODUCTS){
          if(last && next[p].quantity>last[p].quantity+1e-7){
            console.error({seed,q:state.quarterIndex,p,n,prior:last[p].quantity,now:next[p].quantity});
            reversals++;
          }
          tested++;
        }
        last=next;
      }
      state=current.advance(state,choose(state,'balanced'),state.quarterIndex);
    }
  }
  console.log({tested,reversals});
  process.exit(reversals?1:0);
}
const policies={
  idle:s=>engine.defaultDecision(s),
  grossProfit:s=>{
    const d=engine.defaultDecision(s);
    d.policy.sales=price(s).grossProfit;
    return d;
  },
  balanced:s=>choose(s,'balanced'),
  adaptive:s=>adaptive(s,price),
  conserve:s=>choose(s,'conserve'),
  expand:s=>choose(s,'expand')
};
const entrantOnly=process.argv.includes('--entrants');
const names=entrantOnly ? ['balanced','conserve','expand'] : ['idle','grossProfit','balanced','adaptive'];
const horizon=process.argv.includes('--short') ? 32 : 60;
const rows=[];
for(const name of names){
  const row={policy:name,games:seeds.length,completed:0,first:0,insolvent:0,dismissed:0,
    gxmtExit:0,gxmtHBM:0,gxmtProfitable:0,hmtcProfitable:0};
  for(const seed of seeds){
    let s=engine.createGame(seed,horizon);
    while(s.status==='playing')s=engine.advance(s,policies[name](s),s.quarterIndex);
    const complete=s.status==='complete';
    if(complete)row.completed++;
    else row[s.status]++;
    if(complete && campaignMetrics(s).own.rank===1)row.first++;
    const gxmt=s.companies.find(c=>c.id==='gxmt');
    if(!gxmt.active && s.history.some(h=>h.accounts.gxmt))row.gxmtExit++;
    if(s.history.some(h=>h.market.sales.gxmt?.HBM>1e-8))row.gxmtHBM++;
    for(const id of ['hmtc','gxmt']){
      const year=s.history.slice(-4).map(h=>h.accounts[id]);
      if(complete && year.every(Boolean) && year.reduce((v,a)=>v+a.operatingProfit,0)>0)
        row[id+'Profitable']++;
    }
  }
  rows.push(row);
}
console.log(engine.createGame(0).engineVersion,horizon,'quarters',seeds.length,'seeds');
console.table(rows);
