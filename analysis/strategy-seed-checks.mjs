import fs from 'node:fs';
import {createGame,advance} from '../src/legacy-v050/index.ts';
import {activeDirectives} from '../src/legacy-v050/organization.ts';
if(!process.argv[2])throw Error('사용법: node analysis/strategy-seed-checks.mjs <32분기 저장 JSON 경로>');
const saved=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(saved.decisions.length!==32||saved.campaignLength!==32)throw Error('완료한 32분기 저장이 필요합니다.');
const seeds=[42,7,11,19,77,2025,1106908856];
const variants=['original','dram_cap_minus10','dram_zero','hbm_always_plus50'];
const results=[];
for(const seed of seeds)for(const variant of variants){
 let state=createGame(seed,saved.campaignLength), dropped=[],unanswered=[],numericDiffs=0,peakCash=state.companies[0].cash,maxCashDrawdown=0,minCash=peakCash;
 for(let q=0;q<saved.decisions.length&&state.status==='playing';q++){
  const d=structuredClone(saved.decisions[q]);
  if(variant==='dram_cap_minus10')d.policy.sales.DRAM=Math.max(-10,d.policy.sales.DRAM);
  if(variant==='dram_zero')d.policy.sales.DRAM=0;
  if(variant==='hbm_always_plus50')d.policy.sales.HBM=50;
  const active=activeDirectives(state.companies[0].org), live=new Set(active.map(x=>x.id));
  for(const id of Object.keys(d.responses))if(!live.has(id)){dropped.push({q,id});delete d.responses[id];}
  unanswered.push(...active.filter(x=>x.status==='open'&&!d.responses[x.id]).map(x=>({q,id:x.id,kind:x.kind})));
  state=advance(state,d,state.quarterIndex);
  const cash=state.companies[0].cash;
  peakCash=Math.max(peakCash,cash); minCash=Math.min(minCash,cash);maxCashDrawdown=Math.max(maxCashDrawdown,peakCash-cash);
  if(seed===saved.seed&&variant==='original'){
   const diff=(a,b)=>{if(typeof a==='number'&&typeof b==='number'&&Math.abs(a-b)>1e-8)numericDiffs++; else if(a&&b&&typeof a==='object'&&typeof b==='object')for(const k of Object.keys(b))if(k in a)diff(a[k],b[k]);};
   diff(state.history.at(-1),saved.history[q]);
  }
 }
 const companies=Object.fromEntries(state.companies.map(c=>{
  const records=state.history.map(h=>h.accounts[c.id]).filter(Boolean);
  const sum=k=>records.reduce((n,a)=>n+(a[k]??0),0);
  return [c.id,{profit:sum('operatingProfit'),cash:c.cash,debt:c.debt,active:c.active,revenue:sum('revenue'),opCash:sum('opCash'),capex:records.reduce((n,a)=>n+a.ops.capex,0),research:records.reduce((n,a)=>n+a.ops.researchCash,0),inventory:c.ops.inventory}];
 }));
 const rivalBest=Math.max(...Object.entries(companies).filter(([id])=>id!=='sasung').map(([,a])=>a.profit));
 const r={seed,variant,status:state.status,reason:state.reason,quarters:state.history.length,dropped,unanswered,numericDiffs,minCash,maxCashDrawdown,profitGapToBestRival:companies.sasung.profit-rivalBest,companies};
 results.push(r);
 console.log(JSON.stringify({seed,variant,status:r.status,quarters:r.quarters,profit:r.companies.sasung.profit,cash:r.companies.sasung.cash,debt:r.companies.sasung.debt,minCash,maxCashDrawdown,profitGapToBestRival:r.profitGapToBestRival,filtered:dropped.length,unanswered:unanswered.length,numericDiffs}));
}
fs.writeFileSync(new URL('./strategy-seed-results.json',import.meta.url),JSON.stringify(results,null,2));
