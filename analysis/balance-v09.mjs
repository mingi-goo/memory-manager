// One seed per job. Keep every policy on the same external shocks and
// aggregate in input order, independently of CPU count / worker timing.
import { isMainThread, Worker, parentPort, workerData } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { pathToFileURL } from 'node:url';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { createGame, defaultDecision, advance } from '../src/engine/index.ts';
import { goods, PRODUCTS } from '../src/engine/types.ts';
import { PRICE_ADJUSTMENT_LIMIT } from '../src/engine/market-config.ts';
import { productQualification, projectSales, recommendSalesPrices } from '../src/engine/market.ts';
import { campaignMetrics } from '../src/engine/campaign-metrics.ts';
import { choose, sampleSeeds } from '../tests/policies.mjs';
import { adaptive } from '../tests/adaptive.mjs';
import { auditQuarter } from '../tests/invariants.mjs';

const allSeeds=[...sampleSeeds,...Array.from({length:90},(_,i)=>1009+31*i)];
const strategies=['balanced','conserve','expand','grossProfit','adaptive'];
const difficulties=['easy','normal','hard','hell'];
const comparison=['balanced','adaptive'];
// Reuse the normal-policy runs for the difficulty table. Each worker owns
// whole seeds, so all eleven games for a seed can check the same shock path.
const jobs=difficulties.flatMap(difficulty=>(difficulty==='normal'?strategies:comparison)
  .map(policy=>({difficulty,policy})));
function decide(s,policy){
  if(policy==='adaptive')return adaptive(s,recommendSalesPrices);
  if(policy!=='grossProfit')return choose(s,policy);
  const d=defaultDecision(s);
  d.policy.sales=recommendSalesPrices(s).grossProfit;
  return d;
}

// A peak is confirmed only by a subsequent decline. Count completed
// peak-to-peak cycles with both a 15% drawdown and a 15% recovery.
export function cycleLengths(quotes) {
  const peaks=[];
  let high=0,low=0,falling=false;
  for(let i=1;i<quotes.length;i++){
    if(!falling){
      if(quotes[i]>quotes[high])high=i;
      if(quotes[i]<=quotes[high]*.85){peaks.push(high);low=i;falling=true}
    }else{
      if(quotes[i]<quotes[low])low=i;
      if(quotes[i]>=quotes[low]*1.15){high=i;falling=false}
    }
  }
  return peaks.slice(1).map((p,i)=>p-peaks[i]);
}
const zero=()=>Object.fromEntries(PRODUCTS.map(p=>[p,0]));
const firmRecord=()=>({games:0,exits:0,first:0,revenue:0,techLead:zero(),changes:0,appointments:0,
  plans:0,candidates:0,delays:0,parallel:0,hbmSeller:0});
function sample(seed,policy,difficulty,shocks){
  let s=createGame(seed,60,difficulty),checks=0;
  assert.equal(s.difficulty,difficulty);
  const firms=Object.fromEntries(s.companies.map(c=>[c.id,firmRecord()]));
  while(s.status==='playing'){
    const q=s.quarterIndex, before=s;
    const external=[s.world.macro,s.world.sector,s.world.trend,s.world.events];
    if(shocks[q])assert.deepEqual(external,shocks[q]);
    else shocks[q]=external;
    for(const p of PRODUCTS) {
      const leaders=before.companies.filter(c=>{
        if(!c.active)return false;
        const cert=productQualification(before.companies,c,p);
        return cert.tier>=0&&cert.generation===cert.frontier;
      });
      for(const c of leaders)firms[c.id].techLead[p]+=1/leaders.length;
    }
    s=advance(s,decide(s,policy),q);
    const {material,numeric}=auditQuarter(before,s,q);
    checks+=material+numeric;
    const row=s.history.at(-1);
    for(const [id,a] of Object.entries(row.accounts)){
      const f=firms[id];
      f.games=1;
      f.revenue+=a.revenue;
      f.hbmSeller ||= Number(row.market.sales[id].HBM>1e-7);
      f.exits ||= Number(a.liquidity?.defaultQ!=null);
      f.delays+=(a.ops.researchSpending??[]).filter(r=>r.delayed).length;
      f.parallel+=Number((a.ops.researchSpending??[]).length>=2);
      if(id==='sasung')continue;
      const b=a.management;
      assert.ok(b && b.candidates>=2 && b.horizon>=4 && b.horizon<=8,id+' missing plan at '+q);
      const prior=before.history.at(-1)?.accounts[id]?.management;
      assert.equal(b.changed,!!prior && prior.strategy!==b.strategy,id+' false strategy change at '+q);
      f.plans++;
      f.candidates+=b.candidates;
      f.changes+=Number(b.changed);
      f.appointments+=Number(!!b.replacement);
    }
  }
  const stats=campaignMetrics(s);
  if(s.status==='complete')for(const c of stats.firms)firms[c.id].first=Number(c.rank===1);
  const cycles=Object.fromEntries(PRODUCTS.map(p=>[p,cycleLengths(s.history.map(row=>row.market.quotes[p]))]));
  return {seed,policy,difficulty,turns:s.history.length,status:s.status,checks,firms,cycles,profit:stats.own.profit};
}
function run(seed){
  const shocks=[];
  return jobs.map(({policy,difficulty})=>{
    try{return sample(seed,policy,difficulty,shocks)}
    catch(e){throw new Error('seed '+seed+' difficulty '+difficulty+' policy '+policy+' '+e.message,{cause:e})}
  });
}
const sum=(xs,fn)=>xs.reduce((a,x)=>a+fn(x),0);
const round=n=>Number(n.toFixed(3));
function policyStats(rows,policies,seedCount){
  return Object.fromEntries(policies.map(name=>{
    const group=rows.filter(r=>r.policy===name);
    assert.equal(group.length,seedCount);
    assert.equal(new Set(group.map(r=>r.seed)).size,seedCount);
    return [name,{games:group.length,first:sum(group,r=>r.firms.sasung.first),complete:group.filter(r=>r.status==='complete').length,
      dismissed:group.filter(r=>r.status==='dismissed').length,insolvent:group.filter(r=>r.status==='insolvent').length,
      averageProfit:round(sum(group,r=>r.profit)/group.length)}];
  }));
}
function summary(rows,seedCount){
  const byPolicy=policyStats(rows,strategies,seedCount);
  const turns=sum(rows,r=>r.turns);
  const sales=sum(rows,r=>sum(Object.values(r.firms),f=>f.revenue));
  const companies={};
  for(const id of Object.keys(rows[0].firms)){
    const result=companies[id]=firmRecord();
    for(const key of Object.keys(result))if(key!=='techLead')result[key]=sum(rows,r=>r.firms[id][key]);
    for(const p of PRODUCTS)result.techLead[p]=round(100*sum(rows,r=>r.firms[id].techLead[p])/turns);
    result.revenueShare=round(100*result.revenue/sales);
    delete result.revenue;
  }
  const cycles=Object.fromEntries(PRODUCTS.map(p=>{
    const periods=rows.flatMap(r=>r.cycles[p]);
    return [p,{gamesWithCycle:rows.filter(r=>r.cycles[p].length).length,cycles:periods.length,
      meanQuarters:periods.length?round(sum(periods,n=>n)/periods.length):null}];
  }));
  return {version:createGame(0).engineVersion,games:rows.length,turns,checks:sum(rows,r=>r.checks),byPolicy,companies,cycles};
}
// Separate product books allow one pass over the premium grid for all three.
function checkPrices(seeds) {
  let tested=0;
  for (const seed of seeds) {
    let s=createGame(seed,60);
    while(s.status==='playing'){
      let prior;
      for(let n=-PRICE_ADJUSTMENT_LIMIT;n<=PRICE_ADJUSTMENT_LIMIT;n++) {
        const sales=projectSales(s,goods(n,n,n));
        for(const p of PRODUCTS){
          if(prior)assert.ok(sales[p].quantity<=prior[p].quantity+1e-7,
            'increasing volume at seed '+seed+', quarter '+s.quarterIndex+', '+p+' '+n);
          tested++;
        }
        prior=sales;
      }
      s=advance(s,choose(s,'balanced'),s.quarterIndex);
    }
  }
  return tested;
}

if(!isMainThread){
  const {seeds,prices}=workerData;
  parentPort.postMessage(prices?checkPrices(seeds):seeds.flatMap(run));
}else if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
  assert.equal(createGame(0,60).difficulty,'normal','Default difficulty must match the normal benchmark');
  const flags=process.argv.slice(2);
  for(const flag of flags)assert.ok(['--quick','--prices'].includes(flag),'Unknown option '+flag);
  const quick=flags.includes('--quick'),prices=flags.includes('--prices');
  const seeds=quick?sampleSeeds:allSeeds;
  assert.equal(new Set(seeds).size,seeds.length);
  const workers=Math.min(5,Math.max(1,availableParallelism()-1),seeds.length);
  const chunks=await Promise.all(Array.from({length:workers},(_,i)=>new Promise((resolve,reject)=>{
    const worker=new Worker(new URL(import.meta.url),{workerData:{prices,seeds:seeds.filter((_,j)=>j%workers===i)}});
    worker.once('message',resolve);
    worker.once('error',reject);
    worker.once('exit',code=>{if(code!==0)reject(new Error('worker exit '+code))});
  })));
  if(prices){
    console.log({seeds:seeds.length,tested:sum(chunks,n=>n)});
  }else{
    const all=chunks.flat().sort((a,b)=>a.seed-b.seed);
    assert.equal(all.length,seeds.length*jobs.length);
    const normal=all.filter(r=>r.difficulty==='normal');
    const difficultyComparison=Object.fromEntries(difficulties.map(difficulty=>[
      difficulty,policyStats(all.filter(r=>r.difficulty===difficulty),comparison,seeds.length)
    ]));
    const allRuns={games:all.length,turns:sum(all,r=>r.turns),checks:sum(all,r=>r.checks)};
    const stats={...summary(normal,seeds.length),allRuns,difficultyComparison};
    console.log(JSON.stringify(stats,null,2));
    if(!quick)writeFileSync(new URL('./balance-v09-results.json',import.meta.url),JSON.stringify({
      ...stats,seeds,definition:'60 quarters. Cumulative operating profit rank 1 at completion. Revenue pooled across all observed quarters. Certified leadership percentages split ties by product. Quote cycles require a 15% fall and recovery between confirmed peaks. Top-level metrics and results use normal difficulty. The difficulty comparison reuses its balanced and adaptive runs. All runs use the same seeds and check external shocks and accounting identities each quarter.',
      results:normal.map(r=>[r.seed,r.policy,r.turns,r.status,r.firms.sasung.first,round(r.profit)]),
      columns:['seed','policy','quarters','status','first','operatingProfit']
    },null,2)+'\n');
  }
}
