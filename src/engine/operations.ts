import { PRODUCTS, draw, goods, total, investmentsOf, researchesOf } from './types.ts';
import type { Company, Decision, Goods, Investment, Policy, Product, Research } from './types.ts';
import { workforceFactors } from './organization.ts';
import {
  DIES_PER_STACK, DIES_PER_WAFER, FAB_COST, FAB_INSTALLMENTS, FAB_RAMP, FAB_UNITS,
  FACTORY, FRONT_COST, INITIAL_LINES, MAX_TECH, PACKAGE_COST, PACKAGE_INSTALLMENTS,
  PACKAGE_UNITS, RESEARCH_RISK, RESEARCH_SPECS, START_YIELDS, TECH_EFFECT
} from './ops-config.ts';

type Capacity = { dram:number; nand:number; packaging:number };
type Tech = Record<Research,number>;
export type Lot = {
  id:string; product:Product; stage:'frontEnd'|'packaging'; start:number; due:number;
  wafers:number; quantity:number; yieldAtStart:number; generation:number; cost:number;
  waferStarts:number[]; bitFactor?:number;
};
export type CapitalProject = {
  id:string; kind:Investment; line:keyof Capacity; started:number; paidStages:number;
  total:number; paid:number; units:number; ready:number|null; delay:number;
};
export type ResearchProject = {
  kind:Research; started:number; progress:number; target:number; total:number; paid:number; minQuarters:number;
  reviewed?:boolean; delay?:number;
};
type Rollout = {level:number; completed:number; qualifies:number; initialLoss:number};
export type Opening = {
  q:number; inventoryBefore:Goods; completed:Goods; dieBefore:number; receivedDies:number;
  usedDies:number; dieAfter:number; packageAttempts:number; packagedGood:number; packageScrap:number;
  packageVariable:number; packageIdle:number; packageFixedPool?:number; inputQuarters:Record<Product,number[]>;
  maturedWafers:Goods; maturedAmounts:Goods;
  commissioned?:{kind:Investment; line:keyof Capacity; units:number; installed:number}[];
};
export type Operations = {
  inventory:Goods; inventoryValue:Goods; inventoryAllowance?:Goods; capacity:Capacity; baseCapacity:Capacity;
  dieBank:number; dieValue:number; dieSources:{started:number;quantity:number;cost:number}[]; wip:Lot[]; projects:CapitalProject[];
  research:ResearchProject|null; parallelResearch?:ResearchProject[]; tech:Tech; processed:Goods; yields:Goods;
  rollouts?:Partial<Record<Research,Rollout>>;
  opening:Opening; lastClosed:number;
};
export function activeResearch(o:Operations):ResearchProject[] {
  return o.research ? [o.research,...(o.parallelResearch??[])] : [];
}
export function researchTerms(o:Operations, kind:Research) {
  const base=RESEARCH_SPECS[kind], level=o.tech[kind], risk=RESEARCH_RISK;
  return {title:base.title,
    cost:Math.round(base.cost*(1+risk.linearCost*level+risk.quadraticCost*level*level)),
    minQuarters:base.minQuarters+Math.floor((level+1)/2),
    delayRisk:risk.delayBase+risk.delayPerLevel*level,
    initialLoss:risk.initialLoss[kind]+risk.lossPerLevel*level,
    qualificationQuarters:risk.qualification[kind]+Number(level>=3)};
}
// Older campaigns have no pending qualification. Until a new certificate
// takes effect the supplier can still bid using its previous generation.
export function certifiedLevel(o:Operations,kind:Research,q=o.opening.q) {
  const rollout=o.rollouts?.[kind];
  return rollout && q<rollout.qualifies ? rollout.level-1 : o.tech[kind];
}
export function rampLoss(o:Operations,kind:Research,q=o.opening.q) {
  const rollout=o.rollouts?.[kind];
  return rollout ? rollout.initialLoss*(RESEARCH_RISK.ramp[q-rollout.completed-1] ?? 0) : 0;
}
export type ResearchSpend = {kind:Research; cash:number; started:boolean; completed:boolean; progress:number; target:number; delayed?:boolean};
export type OpsResult = {
  researchSpending?:ResearchSpend[]; inventoryWriteDown?:Goods;
  starts:Goods; expected:Goods; completed:Goods; fixedCash:number; variableCash:number;
  capex:number; researchCash:number; periodExpense:number; unitFixed:number|null;
  idleExpense:number; depreciation:number; carryingCash:number; notes:string[];
  opening:Opening;
};
export type OpsContext = {
  seed?:number; cashAvailable?:number; capacityFactor?:number; researchFactor?:number;
  legacyResearch?:boolean;
};
const bound = (n:number, lo:number, hi:number) => Math.max(lo,Math.min(n,hi));
const schedule = (kind:Investment):readonly number[] => kind === 'fab' ? FAB_INSTALLMENTS : PACKAGE_INSTALLMENTS;
const entry = (id:string) => id === 'gxmt' || id === 'hmtc';

function blankOpening(q:number, inventory:Goods, dieBank:number):Opening {
  return {q,inventoryBefore:{...inventory},completed:goods(),dieBefore:dieBank,receivedDies:0,
    usedDies:0,dieAfter:dieBank,packageAttempts:0,packagedGood:0,packageScrap:0,
    packageVariable:0,packageIdle:0,inputQuarters:{DRAM:[],HBM:[],NAND:[]},
    maturedWafers:goods(),maturedAmounts:goods()};
}
function makeProject(companyId:string,kind:Investment,q:number):CapitalProject {
  const line = kind === 'packaging' ? 'packaging' : ['hmtc','hioxia'].includes(companyId) ? 'nand' : 'dram';
  return {id:[companyId,kind,q].join('/'),kind,line,started:q,paidStages:0,
    total: kind === 'fab' ? FAB_COST : PACKAGE_COST, paid:0,
    units:kind === 'fab' ? FAB_UNITS : PACKAGE_UNITS,ready:null,delay:0};
}
// Only new starts get the density of a newly qualified process. HBM front-end
// dies use the DRAM process; stacking research improves the subsequent step.
export function bitFactor(ops:Operations, product:Product) {
  const level=product==='NAND' ? ops.tech.nand : ops.tech.yield;
  return 1+level*TECH_EFFECT.bitsPerLevel[product];
}
function addFrontLots(companyId:string, ops:Operations,q:number, starts:Goods, fixedRate:number) {
  for (const product of PRODUCTS) {
    const wafers=starts[product];
    if (wafers<=0) continue;
    const yieldAtStart=ops.yields[product];
    const density=bitFactor(ops,product);
    ops.wip.push({
      id:[companyId,'front',q,product].join('/'),product,stage:'frontEnd',start:q,
      due:q+FACTORY.frontEndLead,wafers,bitFactor:density,quantity:wafers*DIES_PER_WAFER[product]*yieldAtStart*density,
      yieldAtStart,generation:1+(product === 'NAND' ? ops.tech.nand : ops.tech.yield),
      waferStarts:[q],cost:wafers*(FRONT_COST[product]+fixedRate)
    });
  }
}
export function packagingYield(ops:Operations,q=ops.opening.q) {
  return Math.min(TECH_EFFECT.maximumStackYield,FACTORY.packageYield+TECH_EFFECT.stackYieldPerLevel*ops.tech.stack)-rampLoss(ops,'stack',q);
}
export function initOps(id:string):Operations {
  const openingLine=INITIAL_LINES[id];
  if (!openingLine) throw Error('초기 생산설비를 찾을 수 없습니다.');
  const {dram,nand,packaging,stock,mix}=openingLine;
  const capacity={dram,nand,packaging};
  const inventory=goods(...stock);
  const yields=entry(id) ? goods(0.55,0.45,0.55) : {...START_YIELDS};
  const ops:Operations={
    inventory,inventoryValue:goods(stock[0]*7.5,stock[1]*17.8,stock[2]*5.9),
    baseCapacity:{...capacity},capacity,dieBank:0,dieValue:0,dieSources:[],wip:[],projects:[],
    tech:{yield:0,stack:0,nand:0},research:null,processed:goods(),yields,
    opening:blankOpening(-1,inventory,0),lastClosed:-1
  };
  if (entry(id)) return ops;
  const starts=goods(dram*0.88*(1-mix),dram*0.88*mix,nand*0.94);
  const fixedRate=(FACTORY.facilitiesCash+FACTORY.facilitiesDepreciation)/FACTORY.normalUtil;
  for (const q of [-2,-1]) addFrontLots(id,ops,q,starts,fixedRate);
  const attempts=Math.min(packaging,starts.HBM*yields.HBM);
  if (attempts>0) {
    ops.wip.push({id:id+'/package/-1',product:'HBM',stage:'packaging',start:-1,due:0,wafers:0,
      quantity:attempts*packagingYield(ops),yieldAtStart:packagingYield(ops),generation:1,waferStarts:[-3],
      cost:attempts*( (FRONT_COST.HBM+fixedRate)/yields.HBM+FACTORY.packageVariable+
        (FACTORY.packageFixedCash+FACTORY.packageDepreciation)/FACTORY.normalUtil)});
  }
  if (id==='sasung') {
    const inherited=makeProject(id,'fab',-5);
    inherited.paidStages=5;
    inherited.paid=inherited.total*FAB_INSTALLMENTS.slice(0,5).reduce((a,b)=>a+b,0);
    ops.projects.push(inherited);
  }
  return ops;
}
function updateCapacity(ops:Operations,q:number) {
  ops.capacity={...ops.baseCapacity};
  for (const project of ops.projects) {
    if (project.ready===null || q<project.ready) continue;
    const ramp=project.kind==='fab' ? FAB_RAMP[Math.min(q-project.ready,3)] : 1;
    ops.capacity[project.line]+=project.units*ramp;
  }
}
// Opening lines have a reduced opening book value. Completed projects carry their
// actual construction cost, including the fab inherited while under construction.
export function assetDepreciation(ops:Operations,q:number) {
  const life=FACTORY.assetLifeQuarters;
  // Opening equipment spans vintages with 1..20 quarters of remaining life.
  const openingShare=bound((life-Math.max(0,q))/life,0,1);
  let front=openingShare*(ops.baseCapacity.dram+ops.baseCapacity.nand)*FACTORY.facilitiesDepreciation;
  let packaging=openingShare*ops.baseCapacity.packaging*FACTORY.packageDepreciation;
  for(const project of ops.projects){
    if(project.ready===null || q<project.ready || q>=project.ready+life)continue;
    if(project.kind==='fab')front+=project.paid/life;
    else packaging+=project.paid/life;
  }
  return {front,packaging};
}
function learnYield(c:Company,q:number) {
  const o=c.ops;
  const initial=entry(c.id) ? goods(0.55,0.45,0.55) : START_YIELDS;
  const workforceYield=workforceFactors(c).yieldFactor;
  for (const p of PRODUCTS) {
    const level=p==='NAND' ? o.tech.nand : o.tech.yield;
    const learning=(1-Math.exp(-o.processed[p]/FACTORY.learningScale))*FACTORY.yieldLearningHeadroom;
    // Pilot producers can catch up through completed research, not the passing of turns.
    const researchGain=entry(c.id) ? TECH_EFFECT.entrantYieldPerLevel : TECH_EFFECT.incumbentYieldPerLevel;
    const stable=bound((initial[p]+level*researchGain+learning)*workforceYield,FACTORY.minProcessYield,FACTORY.maxProcessYield);
    o.yields[p]=Math.max(FACTORY.minProcessYield,stable-rampLoss(o,p==='NAND'?'nand':'yield',q));
  }
}
// The empty ledger is replaced just once at a quarter boundary. Book and cash costs of
// today's packaging enter the same quarter's settlement through runOps.
export function openOps(c:Company,q:number,packageFactor=1):Opening {
  const o=c.ops;
  if (q===o.opening.q) return o.opening;
  if (q<o.opening.q || q<=o.lastClosed) throw Error('이미 처리된 생산 분기입니다.');
  updateCapacity(o,q);
  const opening=blankOpening(q,o.inventory,o.dieBank);
  // Commissioning and first-quarter usable capacity can differ during a fab ramp.
  opening.commissioned=o.projects.filter(project=>project.ready===q).map(project=>({
    kind:project.kind, line:project.line, installed:project.units,
    units:project.units*(project.kind==='fab'?FAB_RAMP[0]:1),
  }));
  const pending:Lot[]=[];
  for (const lot of o.wip) {
    if (lot.due>q) {pending.push(lot);continue;}
    const p=lot.product;
    if (lot.stage==='frontEnd') {
      o.processed[p]+=lot.wafers;
      opening.maturedWafers[p]+=lot.wafers;
      opening.maturedAmounts[p]+=lot.quantity;
    }
    if (lot.stage==='frontEnd' && p==='HBM') {
      opening.receivedDies+=lot.quantity;
      o.dieBank+=lot.quantity;
      o.dieValue+=lot.cost;
      o.dieSources.push({started:lot.start,quantity:lot.quantity,cost:lot.cost});
    } else {
      opening.completed[p]+=lot.quantity;
      opening.inputQuarters[p].push(...lot.waferStarts);
      o.inventory[p]+=lot.quantity;
      o.inventoryValue[p]+=lot.cost;
    }
  }
  o.wip=pending;
  learnYield(c,q);
  const attempts=Math.min(o.dieBank/DIES_PER_STACK,o.capacity.packaging*bound(packageFactor,0,1));
  const used=attempts*DIES_PER_STACK;
  const fixedPool=o.capacity.packaging*FACTORY.packageFixedCash+assetDepreciation(o,q).packaging;
  opening.packageFixedPool=fixedPool;
  const fixedRate=fixedPool/Math.max(1e-12,o.capacity.packaging*FACTORY.normalUtil,attempts);
  opening.packageIdle=Math.max(0,fixedPool-fixedRate*attempts);
  if (attempts>0) {
    let dieCost=0, need=used;
    const waferStarts:number[]=[];
    for (const source of o.dieSources) {
      if (need<=0) break;
      const take=Math.min(need,source.quantity);
      const cost=take/source.quantity*source.cost;
      waferStarts.push(source.started);
      source.quantity-=take;
      source.cost-=cost;
      dieCost+=cost;
      need-=take;
    }
    o.dieSources=o.dieSources.filter(source=>source.quantity>1e-12);
    o.dieBank=Math.max(0,o.dieBank-used);
    o.dieValue=Math.max(0,o.dieValue-dieCost);
    const yieldAtStart=packagingYield(o,q);
    opening.usedDies=used; opening.packageAttempts=attempts;
    opening.packagedGood=attempts*yieldAtStart;
    opening.packageScrap=attempts-opening.packagedGood;
    opening.packageVariable=attempts*FACTORY.packageVariable;
    o.wip.push({id:c.id+'/package/'+q,product:'HBM',stage:'packaging',start:q,due:q+FACTORY.packageLead,
      wafers:0,quantity:opening.packagedGood,yieldAtStart,generation:1+o.tech.stack,
      waferStarts,cost:dieCost+opening.packageVariable+attempts*fixedRate});
  }
  opening.dieAfter=o.dieBank;
  o.opening=opening;
  return opening;
}
function expectedGoods(o:Operations,starts:Goods):Goods {
  return goods(
    starts.DRAM*o.yields.DRAM*bitFactor(o,'DRAM'),
    // New dies reach the stacking line only after the front-end lead time.
    starts.HBM*o.yields.HBM*bitFactor(o,'HBM')*packagingYield(o,o.opening.q+FACTORY.frontEndLead),
    starts.NAND*o.yields.NAND*bitFactor(o,'NAND')
  );
}
function amounts(o:Operations,starts:Goods) {
  const installed=o.capacity.dram+o.capacity.nand;
  const frontDepreciation=assetDepreciation(o,o.opening.q).front;
  const feFixed=installed*FACTORY.facilitiesCash+frontDepreciation;
  // A restored vintage quarter can already have a packaging batch at its old cost.
  const packagePool=o.opening.packageFixedPool??o.capacity.packaging*(FACTORY.packageFixedCash+FACTORY.packageDepreciation);
  const feVariable=PRODUCTS.reduce((s,p)=>s+starts[p]*FRONT_COST[p],0);
  const carryingCash=total(o.inventory)*FACTORY.inventoryCarry;
  const fixedCash=installed*FACTORY.facilitiesCash+o.capacity.packaging*FACTORY.packageFixedCash+carryingCash;
  const depreciation=frontDepreciation+packagePool-o.capacity.packaging*FACTORY.packageFixedCash;
  const fixedRate=feFixed/Math.max(1e-12,installed*FACTORY.normalUtil,total(starts));
  const idleExpense=Math.max(0,feFixed-total(starts)*fixedRate)+o.opening.packageIdle;
  const expected=expectedGoods(o,starts);
  const unitFixed=total(expected)>0 ? (feFixed+packagePool)/total(expected) : null;
  return {starts,expected,feVariable,variableCash:feVariable+o.opening.packageVariable,fixedCash,
    depreciation,unitFixed,carryingCash,fixedRate,idleExpense};
}
export function planProduction(c:Company,policy:Policy,capacityFactor=1) {
  const factor=bound(capacityFactor,0,1);
  const dram=c.ops.capacity.dram*factor*bound(policy.dramUtil,0,100)/100;
  const hbm=(c.id==='gxmt' && c.entryStage<3 ? 0 : dram*bound(policy.hbmMix,0,100)/100);
  const nand=c.ops.capacity.nand*factor*bound(policy.nandUtil,0,100)/100;
  return amounts(c.ops,goods(dram-hbm,hbm,nand));
}
export function fundedProduction(c:Company,policy:Policy,capacityFactor:number,cashAvailable:number) {
  const desired=planProduction(c,policy,capacityFactor);
  const budget=Math.max(0,cashAvailable-desired.fixedCash-c.ops.opening.packageVariable);
  if(desired.feVariable<=budget)return {...desired,fundingFraction:1};
  const fundingFraction=budget/desired.feVariable;
  const starts=goods();
  for(const p of PRODUCTS)starts[p]=desired.starts[p]*fundingFraction;
  return {...amounts(c.ops,starts),fundingFraction};
}
function payProjects(c:Company,q:number,orders:Investment[],available:number,notes:string[]) {
  const projects=c.ops.projects;
  for (const order of new Set(orders)) {
    const proposal=makeProject(c.id,order,q);
    const firstPayment=proposal.total*schedule(order)[0];
    if (order==='packaging' && c.ops.capacity.dram<=0) notes.push('DRAM 전공정이 없어 패키징 투자를 보류했습니다.');
    else {
      const priorPayments=projects.filter(p=>p.ready===null).reduce((sum,p)=>
        sum+p.total*schedule(p.kind)[p.paidStages],0);
      if (available-priorPayments<firstPayment) {
        notes.push((order==='fab'?'신규 팹':'패키징 증설')+' 첫 지급액이 부족해 착공을 보류했습니다.');
      } else projects.push(proposal);
    }
  }
  let capex=0;
  for (const project of projects) {
    if (project.ready!==null) continue;
    const plan=schedule(project.kind);
    const installment=project.paidStages===plan.length-1 ? project.total-project.paid : project.total*plan[project.paidStages];
    if (installment>available-capex+1e-9) {
      project.delay++;
      notes.push((project.kind==='fab'?'팹':'패키징')+' 투자대금 부족으로 공사가 한 분기 지연됐습니다.');
      continue;
    }
    capex+=installment;
    project.paid+=installment;
    project.paidStages++;
    if (project.paidStages===plan.length) {
      project.ready=q+1;
      notes.push((project.kind==='fab'?'신규 팹':'패키징 라인')+'의 마지막 투자대금을 지급했습니다. 다음 분기부터 투입할 수 있습니다.');
    }
  }
  return capex;
}
// Keep a project's level cap and its minimum duration even with extra staff.
// Parallel tracks split the available research effort. Prior commitments have
// funding priority; new tracks need room for their first nominal installment.
function advanceResearch(c:Company,q:number,orders:Research[],available:number,ctx:OpsContext,notes:string[]) {
  const o=c.ops;
  const tracks=activeResearch(o);
  let reserved=tracks.reduce((sum,r)=>sum+Math.min(r.total-r.paid,r.total/r.minQuarters),0);
  for(const kind of new Set(orders)) {
    if(tracks.some(r=>r.kind===kind) || o.tech[kind]>=MAX_TECH) continue;
    const spec=researchTerms(o,kind), first=spec.cost/spec.minQuarters;
    if(available-reserved<first) {
      notes.push(spec.title+' 착수 예산이 부족합니다.');
      continue;
    }
    reserved+=first;
    tracks.push({kind,started:q,progress:0,target:100,total:spec.cost,paid:0,minQuarters:spec.minQuarters,reviewed:false});
  }
  const effort=bound(ctx.researchFactor??1,0,1.2)/Math.max(1,tracks.length);
  const remaining:ResearchProject[]=[], spending:ResearchSpend[]=[];
  let totalCash=0;
  for (const r of tracks) {
    const terms=researchTerms(o,r.kind);
    const variation=0.92+0.12*draw(ctx.seed??0,q,'research',c.id+'/'+r.kind+'/'+r.started);
    const maxStep=r.target/r.minQuarters;
    // Fully funded production can leave a few floating-point bits of cash.
    // That is not a funded pilot review. Preserve the former test on v0.8 replay.
    const balance=available-totalCash;
    const budget=balance>(ctx.legacyResearch?0:1e-8)?balance:0;
    let step=Math.max(0,Math.min(r.target-r.progress,maxStep,maxStep*effort*variation,budget/r.total*r.target));
    // One review per funded project. Older projects keep their original contract.
    let delayed=false;
    if(r.reviewed===false && step>0 && r.progress>=r.target/2) {
      r.reviewed=true;
      if(draw(ctx.seed??0,r.started,'pilot-review',c.id+'/'+r.kind+'/'+o.tech[r.kind])<terms.delayRisk){
        r.delay=1;
        delayed=true;
        step=0;
        notes.push(terms.title+' 시제품 재검증으로 연구가 1분기 지연됐습니다. 이번 분기 연구비는 이월합니다.');
      }
    }
    const cash=step/r.target*r.total;
    r.paid+=cash; r.progress+=step; totalCash+=cash;
    const completed=r.progress>=r.target-1e-9 && q-r.started+1>=r.minQuarters;
    spending.push({kind:r.kind,cash,started:r.started===q,completed,progress:r.progress,target:r.target,...(delayed?{delayed}: {})});
    if(completed) {
      const level=++o.tech[r.kind];
      const qualifies=q+1+terms.qualificationQuarters;
      (o.rollouts??={})[r.kind]={level,completed:q,qualifies,initialLoss:terms.initialLoss};
      notes.push(terms.title+' 연구를 완료했습니다. 다음 분기 신규 투입부터 수율 안정화가 시작되고 고객 인증에 '+terms.qualificationQuarters+'분기가 걸립니다.');
    } else remaining.push(r);
  }
  o.research=remaining[0]??null;
  if(remaining.length>1)o.parallelResearch=remaining.slice(1);
  else delete o.parallelResearch;
  return {totalCash,spending};
}
export function runOps(c:Company,q:number,d:Decision,ctx:OpsContext={}):OpsResult {
  const o=c.ops;
  if (o.opening.q!==q || q<=o.lastClosed) throw Error('생산 분기 순서가 맞지 않습니다.');
  const notes:string[]=[];
  for (const kind of ['yield','stack','nand'] as const) {
    const rollout=o.rollouts?.[kind];
    if(rollout?.qualifies===q) notes.push(RESEARCH_SPECS[kind].title+' '+(1+rollout.level)+'세대 고객 인증을 완료했습니다.');
  }
  const cash=Math.max(0,ctx.cashAvailable??c.cash);
  const plan=fundedProduction(c,d.policy,ctx.capacityFactor??1,cash);
  if(plan.fundingFraction<1)notes.push('가용 현금에 맞춰 신규 웨이퍼 투입을 줄였습니다.');
  addFrontLots(c.id,o,q,plan.starts,plan.fixedRate);
  const available=Math.max(0,cash-plan.fixedCash-plan.variableCash);
  const capex=payProjects(c,q,investmentsOf(d),available,notes);
  // A legacy scalar order was not an instruction to open another active track.
  const orders=d.researches===undefined && o.research ? [] : researchesOf(d);
  const work=advanceResearch(c,q,orders,Math.max(0,available-capex),ctx,notes);
  const researchCash=work.totalCash;
  o.lastClosed=q;
  return {starts:plan.starts,expected:plan.expected,completed:{...o.opening.completed},
    fixedCash:plan.fixedCash,variableCash:plan.variableCash,capex,researchCash,
    periodExpense:plan.idleExpense+plan.carryingCash+researchCash,
    unitFixed:plan.unitFixed,idleExpense:plan.idleExpense,depreciation:plan.depreciation,
    ...(work.spending.length ? {researchSpending:work.spending} : {}),
    carryingCash:plan.carryingCash,notes,opening:structuredClone(o.opening)};
}
export function sellGoods(c:Company,qty:Goods):number {
  const o=c.ops;
  for (const p of PRODUCTS) {
    if (!Number.isFinite(qty[p]) || qty[p]<0 || qty[p]>o.inventory[p]+1e-8) throw Error('판매 물량이 가용 재고를 초과합니다.');
  }
  let cogs=0;
  for (const p of PRODUCTS) {
    const sold=Math.min(qty[p],o.inventory[p]);
    if (sold<=0) continue;
    const share=sold/o.inventory[p];
    const value=o.inventoryValue[p]*share;
    if(o.inventoryAllowance)o.inventoryAllowance[p]*=1-share;
    o.inventory[p]-=sold;
    o.inventoryValue[p]=Math.max(0,o.inventoryValue[p]-value);
    cogs+=value;
  }
  return cogs;
}
// Reassess remaining finished goods after sales. Reversals cannot exceed the
// allowance still attached to unsold units; neither valuation entry moves cash.
export function markFinishedInventory(o:Operations,asp:Goods,sold:Goods):Goods {
  const change=goods();
  const allowance=o.inventoryAllowance??=goods();
  for(const p of PRODUCTS){
    if(sold[p]<=0)continue;
    const originalCost=o.inventoryValue[p]+allowance[p];
    const nextValue=Math.min(originalCost,o.inventory[p]*asp[p]);
    change[p]=o.inventoryValue[p]-nextValue;
    o.inventoryValue[p]=nextValue;
    allowance[p]=originalCost-nextValue;
  }
  return change;
}
// Committed supply counts only lots already in the final manufacturing stage.
// Other receipts assume the draft policy, today's staffing, and timely payment of signed projects.
export function projection(c:Company,q:number,policy:Policy,firstStarts?:Goods) {
  const simulated=structuredClone(c);
  const committedLots=c.ops.wip.filter(lot=>lot.stage==='packaging' || lot.product!=='HBM');
  const output:{q:number;committed:Goods;planned:Goods}[]=[];
  const staffing=c.org.retention;
  for (let t=q;t<q+4;t++) {
    const plan=t===q && firstStarts ? amounts(simulated.ops,firstStarts) : planProduction(simulated,policy,staffing);
    addFrontLots(simulated.id,simulated.ops,t,plan.starts,plan.fixedRate);
    const outstanding=simulated.ops.projects.reduce((sum,p)=>sum+p.total-p.paid,0);
    payProjects(simulated,t,[],outstanding,[]);
    const opening=openOps(simulated,t+1,staffing);
    const committed=goods();
    for (const l of committedLots) if (l.due===t+1) committed[l.product]+=l.quantity;
    const planned=goods();
    for (const p of PRODUCTS) planned[p]=Math.max(0,opening.completed[p]-committed[p]);
    output.push({q:t+1,committed,planned});
  }
  return output;
}
