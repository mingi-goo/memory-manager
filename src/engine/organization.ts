import { draw, investmentsOf, researchesOf } from './types.ts';
import type { Company, Decision, Investment, Product, Research, QuarterRecord } from './types.ts';
import { LABOR, MANDATE, OFFICE, OFFICE_VOICE, PEOPLE, STAFF } from './org-config.ts';
import { activeResearch, runOps } from './operations.ts';
import { FAB_COST, FAB_INSTALLMENTS, MAX_TECH, PACKAGE_COST, PACKAGE_INSTALLMENTS, RESEARCH_SPECS } from './ops-config.ts';

export type GroupPosture = '보수적' | '균형' | '성장';
export type Response = 'accept' | 'amend' | 'reject';
export type OfficeKind = 'wageCap' | 'bonusCap' | 'waferCut' | 'stockSale' | 'researchFocus';
export type MandateKind = 'budget' | 'package' | 'research' | 'support' | 'transfer' | OfficeKind;
export interface OfficeOrder {
  baseline: number; alternate: number; reference: number;
  product?: Product; track?: Research; year?: number; actual?: number; optional?: boolean;
}
export const officeText = (text: string) => text.replaceAll('역삼', '장사지원실');
export type MandateStatus = 'open' | 'accepted' | 'revised' | 'rejected' | 'met' | 'missed' | 'expired';
export interface Directive {
  id: string;
  kind: MandateKind;
  title: string;
  detail: string;
  issued: number;
  deadline: number;
  status: MandateStatus;
  amount: number;
  hard: boolean;
  responseNote: string;
  lastReview: string;
  score: number | null;
  baseline: number;
  workBaseline?: number;
  reviewFunding?: string;
  office?: OfficeOrder;
}
export interface AnnualAward {
  id: string;
  year: number;
  profitBeforeBonus: number;
  bonusPercent: number;
  awarded: number;
  paid: number;
  wageProposalPercent: number;
  agreed: boolean;
  nextWage: number;
  applied: boolean;
}
export interface PeopleFlow {
  opening: number; hires: number; exits: number; closing: number; target: number;
  skilled: number; skilledHires: number; skilledExits: number; trained: number; closureExits: number;
  offer: number; peerOffer: number; retentionRate: number; staffing: number; skillShare: number;
  capacityFactor: number; researchFactor: number; yieldFactor: number; morale: number;
  laborTension?: number; slowdown?: number;
}
type BonusSignal = { earned: number; paid: number };
export interface Workforce {
  baseline: number; headcount: number; target: number; skilled: number;
  bonuses: BonusSignal[]; overdue: boolean; migrated: boolean; lastFlow: PeopleFlow|null;
}
export interface LiquidityState {
  remainingCredit: number; cashRunway: number|null; creditRunway: number|null;
  operatingBurn: number; stressQuarters: number; interestCoverage: number|null;
  defaultQ: number|null; exitReason: string;
  recentServiceCash: number[];
}
export interface OrgState {
  groupName: '장사지원실' | '역삼' | '수퍼스' | null;
  posture: GroupPosture;
  treasury: number;
  trust: number;
  budget: number;
  committed: number;
  commitmentIds: string[];
  creditLimit: number;
  basePayroll: number;
  wageIndex: number;
  morale: number;
  retention: number;
  conflict: boolean;
  laborTension?: number;
  reviewQuarters?: number;
  directives: Directive[];
  awards: AnnualAward[];
  yearProfit: number;
  profitYear: number;
  workforce: Workforce;
  liquidity: LiquidityState;
  lastClosed: number;
  lastOpened: number;
}
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const active = (d: Directive) => ['open', 'accepted', 'revised'].includes(d.status);
export const isAnnualQuarter = (q: number) => q >= 0 && q < 60 && q % 4 === 3;
export const outstandingAwards = (org: OrgState) => org.awards.reduce((n, a) => n + a.awarded - a.paid, 0);
export const activeDirectives = (org: OrgState) => org.directives.filter(active);

const MONEY_EPSILON = 1e-8;
export const debtInterest = (c: Company) => c.debt > MONEY_EPSILON ? c.debt * PEOPLE.quarterlyInterest : 0;

function formatPayment(amount: number) {
  if (amount > 0 && amount < 0.1) return '0.1억 원 미만';
  return amount.toLocaleString('ko-KR', {maximumFractionDigits:1}) + '억 원';
}

export function trustLevel(org: OrgState) {
  if (org.trust >= 80) return {
    label:'투자 자율', budgetFactor:1.15, approval:46, requestInterval:3,
    description:'다음 연간 투자 한도가 15% 늘고 투자 수정안 승인 기준이 46점으로 낮아집니다.',
  };
  if (org.trust >= 60) return {
    label:'일반 경영', budgetFactor:1, approval:52, requestInterval:3,
    description:'일반 투자 한도를 적용합니다. 투자 수정안은 52점부터 승인합니다.',
  };
  if (org.trust >= 40) return {
    label:'심사 강화', budgetFactor:1, approval:58, requestInterval:3,
    description:'그룹이 실적 개선을 요구합니다. 투자 수정안은 58점부터 승인합니다.',
  };
  if (org.trust >= 20) return {
    label:'경영 개입', budgetFactor:0.8, approval:60, requestInterval:2,
    description:'다음 연간 투자 한도가 20% 줄고 그룹 지시 간격은 최소 2분기로 짧아집니다.',
  };
  return {
    label:'경영개선 명령', budgetFactor:0.6, approval:64, requestInterval:2,
    description:`다음 연간 투자 한도가 40% 줄어듭니다. 신뢰 20 미만과 영업적자가 함께 ${MANDATE.lossReviewQuarters}분기 이어지면 CEO가 해임됩니다. 현재 ${org.reviewQuarters ?? 0}분기 연속입니다.`,
  };
}

export function dismissalReason(c: Company): string | null {
  const duration = c.org.reviewQuarters ?? 0;
  if (c.id !== 'sasung' || c.org.trust >= 20 || duration < MANDATE.lossReviewQuarters) return null;
  return `CEO 해임 · 그룹 신뢰 20 미만과 영업적자가 ${duration}분기 연속 이어져 이사회가 경영진 교체를 결정했습니다.`;
}

function initialWorkforce(basePayroll: number): Workforce {
  const baseline = Math.round(basePayroll * LABOR.staffPerPayroll);
  return {baseline, headcount:baseline, target:baseline, skilled:Math.round(baseline * LABOR.initialSkilledShare),
    bonuses:[], overdue:false, migrated:false, lastFlow:null};
}
function initialLiquidity(creditLimit: number): LiquidityState {
  return {remainingCredit:creditLimit, cashRunway:null, creditRunway:null, operatingBurn:0,
    stressQuarters:0, interestCoverage:null, defaultQ:null, exitReason:'', recentServiceCash:[]};
}

export function initOrg(id: string): OrgState {
  const grouped = id === 'sasung' || id === 'kynix';
  const [basePayroll, creditLimit] = STAFF[id] ?? [65, 1500];
  return {
    groupName: id === 'sasung' ? '장사지원실' : id === 'kynix' ? '수퍼스' : null,
    posture: '균형', treasury: grouped ? (id === 'sasung' ? 3900 : 3300) : 0,
    trust: grouped ? MANDATE.openingTrust : 50, budget: 0, committed: 0, commitmentIds: [],
    creditLimit, basePayroll, wageIndex: 100, morale: PEOPLE.baseMorale,
    retention: 1, conflict: false, laborTension: 0, reviewQuarters: 0, directives: [], awards: [],
    yearProfit: 0, profitYear: 0, lastClosed: -1, lastOpened: -1,
    workforce:initialWorkforce(basePayroll), liquidity:initialLiquidity(creditLimit),
  };
}

function workProgress(c: Company, kind: 'package' | 'research') {
  if (kind === 'package') {
    return c.ops.projects.reduce((sum, p) => sum + (p.kind === 'packaging' ? p.paid : 0), 0);
  }
  const completed = c.ops.tech.yield + c.ops.tech.stack + c.ops.tech.nand;
  return completed + activeResearch(c.ops).reduce((sum, p) => sum + p.progress / p.target, 0);
}

/** Establish opening benchmarks for pending directives from a previous ruleset. */
export function initializeMandates(c: Company, campaignLength: number, atIssue?: (q: number) => Company | undefined) {
  if (c.id === 'sasung') c.org.groupName = '장사지원실';
  for (const d of activeDirectives(c.org)) {
    d.deadline = Math.min(d.deadline, campaignLength - 1);
    if ((d.kind === 'package' || d.kind === 'research') && d.workBaseline === undefined) {
      const opening = d.issued < c.org.lastOpened ? atIssue?.(d.issued) : undefined;
      d.workBaseline = workProgress(opening ?? c, d.kind);
      d.detail = d.kind === 'package' ? PACKAGE_GOAL : RESEARCH_GOAL;
    }
  }
}

const PACKAGE_GOAL = '기한 내 신규 또는 진행 중인 패키징 증설의 공사비를 한 차례 이상 납부하거나, 증설 라인을 가동하세요.';
const RESEARCH_GOAL = '기한 내 신규 또는 진행 중인 연구에 연구비를 집행해 진척을 내거나 과제를 완료하세요.';

function officeVoice(c:Company,q:number,seed:number,kind:MandateKind) {
  const lines=OFFICE_VOICE[kind];
  const quote=lines[Math.floor(draw(seed,q,'office-voice',c.id+'/'+kind)*lines.length)];
  if(kind!=='budget' && kind!=='transfer' && kind!=='support') return quote;
  const bills=c.ops.projects.reduce((sum,p)=>{
    if(p.ready!==null)return sum;
    const installments=p.kind==='fab'?FAB_INSTALLMENTS:PACKAGE_INSTALLMENTS;
    return sum+(p.paidStages===installments.length-1?p.total-p.paid:p.total*installments[p.paidStages]);
  },0);
  return bills>0 ? quote+` 현재 공사의 이번 분기 납부 예정액은 ${Math.round(bills).toLocaleString('ko-KR')}억 원입니다.` : quote;
}

function addMandate(c: Company, q: number, kind: Exclude<MandateKind, OfficeKind>, amount: number, deadline: number, seed: number) {
  const org = c.org;
  if (activeDirectives(org).length >= 2) return;
  const terms: Record<Exclude<MandateKind, OfficeKind>, [string, string]> = {
    budget: ['연간 투자 한도', `올해 신규 팹·패키징 투자 약정의 합계를 ${Math.round(amount).toLocaleString('ko-KR')}억 원 이내로 유지하세요. 이미 승인한 공사의 분할 납부는 별도입니다.`],
    package: ['HBM 패키징 투자', PACKAGE_GOAL],
    research: ['기술개발 중간 점검', RESEARCH_GOAL],
    support: ['그룹 유동성 지원', `그룹 가용 자금에서 ${Math.round(amount)}억 원을 사업부로 이전할 수 있습니다.`],
    transfer: ['그룹 자금 이전', `그룹이 사업부 현금 ${Math.round(amount)}억 원의 이전을 요청했습니다. 수용 시 이번 분기에 집행합니다.`],
  };
  const [title, requirement] = terms[kind];
  const detail = c.id === 'sasung' ? officeVoice(c,q,seed,kind)+' '+requirement : requirement;
  const tech = c.ops.tech;
  org.directives.push({
    id: `${c.id}-${q}-${kind}`, kind, title, detail, issued: q, deadline,
    status: 'open', amount, hard: kind === 'budget', responseNote: '', lastReview: '',
    score: null, baseline: tech.nand + tech.yield + tech.stack,
    ...(kind === 'package' || kind === 'research' ? {workBaseline: workProgress(c, kind)} : {}),
  });
}


type OfficeProposal = {kind:OfficeKind; title:string; amount:number; office:OfficeOrder};
type OfficeRoute = 'annual'|'production'|'sales'|'projects';
const tenth = (v:number) => Number(v.toFixed(1));
const quarterStarts = (c:Company, q:number, p:Product) => c.ops.wip.reduce((n, lot) =>
  n + (lot.stage === 'frontEnd' && lot.product === p && lot.start === q ? lot.wafers : 0), 0);
function researchMark(c:Company, track:Research) {
  const work = activeResearch(c.ops).find(r => r.kind === track);
  return 100 * c.ops.tech[track] + (work ? 100 * work.progress / work.target : 0);
}

function targetText(d:Directive, amount:number, amended:boolean):string {
  const o=d.office!;
  switch(d.kind){
    case 'wageCap': return `내년도 기본급 인상률 ${amount}% 이내로 노사 합의`;
    case 'bonusCap': return `올해 성과급을 양수인 연간 이익의 ${amount}% 이내로 확정`;
    case 'waferCut': return `NAND 가동률 ${amount}% 이하, 실제 신규 웨이퍼 투입은 직전 ${tenth(o.reference)}천 장 미만`;
    case 'stockSale': return `${o.product} 제시가 조정 ${tenth(o.reference-(amended?2:5))}% 이하, 실제 ${amount}천 단위 이상 판매`;
    case 'researchFocus': return `${RESEARCH_SPECS[o.track!].title} 진척을 발행 당시보다 ${amount}%p 이상 높이기`;
    default: return '';
  }
}

export function officeTerms(d:Directive):{target:string;alternative:string;action:string;route:OfficeRoute}|null {
  if(!d.office)return null;
  const o=d.office;
  const target=targetText(d,d.amount,d.status==='revised'||d.amount===o.alternate);
  const alternative=targetText(d,o.alternate,true);
  switch(d.kind){
    case 'wageCap': return {target,alternative,route:'annual',action:'4분기 연례 협상에서 내년도 인상률과 성과급안을 정하세요. 노사 합의가 있어야 이행되며 새 임금은 다음 해 1분기부터 적용됩니다.'};
    case 'bonusCap': return {target,alternative,route:'annual',action:'4분기에 성과급률을 결정하세요. 당해 연간 실적으로 확정된 총액을 평가합니다. 연간 적자라 지급할 몫이 없으면 신뢰 가점은 없습니다.'};
    case 'waferCut': return {target,alternative,route:'production',action:'생산 계획에서 NAND 가동률을 낮추세요. 기존 재공품은 계속 완성되며 이번 신규 투입 원장에서 감산량을 확인합니다.'};
    case 'stockSale': return {target,alternative,route:'sales',action:`영업에서 ${o.product} 제시가를 조정하세요. 할인과 함께 실제 판매 수량을 확인합니다. 이 실험은 거절하거나 회신하지 않아도 신뢰가 유지됩니다.`};
    case 'researchFocus': return {target,alternative,route:'projects',action:`투자·연구 계획에서 ${RESEARCH_SPECS[o.track!].title} 과제를 선택하세요. 집행한 연구비에 따른 순진척을 확인합니다.`};
    default: return null;
  }
}

// Keep the original memo in the save. Present the binding amount and the agreed
// target from the current record, including directives migrated from older games.
export function directiveDetail(d: Directive) {
  if (d.status === 'open') return officeText(d.detail);
  if (d.office) return officeTerms(d)!.target + '.';
  if (d.kind === 'budget') return `연간 신규 팹·패키징 약정 한도는 ${formatPayment(d.amount)}입니다. 기존 공사 분할금은 별도입니다.`;
  if (d.kind === 'transfer') return `그룹으로 이전할 금액은 ${formatPayment(d.amount)}입니다.`;
  if (d.kind === 'support') return `그룹의 사업부 지원액은 ${formatPayment(d.amount)}입니다.`;
  return officeText(d.detail);
}

function officeCandidates(c:Company,q:number,seed:number,limit:number):OfficeProposal[] {
  const candidates:OfficeProposal[]=[];
  const o=c.org;
  const add=(p:OfficeProposal)=>{
    if (!o.directives.some(d=>d.kind===p.kind && q-d.issued<OFFICE.typeCooldown)) candidates.push(p);
  };
  if(q%4>=2){
    const prior=o.awards.at(-1);
    const wage=prior ? (prior.agreed ? prior.wageProposalPercent : 0) : 3;
    const floor=o.conflict || o.morale<52 ? 3 : 2;
    if(wage>floor) add({kind:'wageCap',title:'내년도 기본급 협상 상한',
      amount:floor,office:{year:Math.floor(q/4),baseline:wage,reference:o.wageIndex,alternate:Math.min(wage,floor+1)}});
    const bonus=prior?.bonusPercent??5;
    if(o.yearProfit>0 && bonus>=3) add({kind:'bonusCap',title:'연간 성과급 풀 축소',
      amount:Math.max(1,Math.floor(bonus*0.5)),office:{year:Math.floor(q/4),baseline:bonus,reference:o.yearProfit,alternate:Math.max(2,Math.ceil(bonus*0.8))}});
  }
  const wafers=quarterStarts(c,q-1,'NAND');
  if(c.policy.nandUtil>=55 && wafers>=10 && c.ops.inventory.NAND>=wafers*0.55) {
    add({kind:'waferCut',title:'NAND 전공정 투입 감축',
      amount:Math.floor(c.policy.nandUtil-18),office:{product:'NAND',baseline:c.policy.nandUtil,reference:wafers,alternate:Math.floor(c.policy.nandUtil-8)}});
  }
  if(q>=OFFICE.firstExperiment) {
    const goods=(['NAND','DRAM'] as Product[]).filter(p=>c.ops.inventory[p]>=25 && c.policy.sales[p]>=-45)
      .sort((a,b)=>c.ops.inventory[b]-c.ops.inventory[a]);
    const p=goods[0];
    if(p){
      const units=Math.max(5,Math.min(24,Math.floor(c.ops.inventory[p]*0.25)));
      add({kind:'stockSale',title:'창고 바닥 보이기',
        amount:units,office:{product:p,baseline:c.ops.inventory[p],reference:c.policy.sales[p],alternate:Math.max(3,Math.floor(units*0.6)),optional:true}});
    }
  }
  const factors=workforceFactors(c);
  if(c.cash>payroll(c)*6+800 && q+2<limit && factors.researchFactor>0.5) {
    const choices=(['yield','stack','nand'] as Research[]).filter(k=>c.ops.tech[k]<MAX_TECH && !activeResearch(c.ops).some(r=>r.kind===k));
    if(choices.length) {
      const k=choices[Math.floor(draw(seed,q,'office-research-track',c.id)*choices.length)];
      add({kind:'researchFocus',title:`${RESEARCH_SPECS[k].title} 진척 확인`,
        amount:20,office:{track:k,baseline:researchMark(c,k),reference:RESEARCH_SPECS[k].cost,alternate:10}});
    }
  }
  return candidates;
}

function issueOfficeOrder(c:Company,q:number,seed:number,limit:number,annualWindow:boolean) {
  const candidates=officeCandidates(c,q,seed,limit);
  const yearEnd=candidates.filter(p=>p.kind==='wageCap'||p.kind==='bonusCap');
  const pool=annualWindow && yearEnd.length ? yearEnd : candidates;
  if(!pool.length)return false;
  const p=pool[Math.floor(draw(seed,q,'office-order',c.id)*pool.length)];
  const deadline=p.office.year!==undefined ? q+(3-q%4) : p.kind==='researchFocus'?q+2:q;
  const d:Directive={...p,detail:officeVoice(c,q,seed,p.kind),id:`${c.id}-${q}-${p.kind}`,issued:q,deadline:Math.min(limit-1,deadline),
    status:'open',hard:false,responseNote:'',lastReview:'',score:null,baseline:0};
  d.detail+=' '+officeTerms(d)!.target+'.';
  c.org.directives.push(d);
  return true;
}

function choosePosture(c: Company, q: number, seed: number) {
  const org = c.org;
  if (q > 0 && (org.treasury < 650 || c.cash < payroll(c) * 3 || c.debt > org.creditLimit * 0.65)) return '보수적';
  const previousYear = org.awards.at(-1)?.profitBeforeBonus ?? 0;
  const bias = previousYear < 0 ? -0.13 : previousYear > 2000 ? 0.09 : 0;
  const inertia = q === 0 ? 0 : org.posture === '성장' ? 0.12 : org.posture === '보수적' ? -0.12 : 0;
  const x = draw(seed, q, 'group-posture', c.id) + inertia + bias + (c.id === 'kynix' ? 0.09 : 0);
  return x < 0.25 ? '보수적' : x > 0.72 ? '성장' : '균형';
}

/** Run once at the start of the planning quarter, before rendering or collecting decisions. */
export function openOrg(c: Company, q: number, seed: number, campaignLength: number = 60) {
  const org = c.org;
  if (q < 0 || q >= campaignLength || org.lastOpened >= q || org.liquidity?.defaultQ != null) return;
  if (org.lastOpened < 0 && org.liquidity) org.liquidity.remainingCredit = Math.max(0,org.creditLimit-c.debt);
  org.lastOpened = q;
  const deadline = (requested: number) => Math.min(requested, campaignLength - 1);
  const year = Math.floor(q / 4);
  const level = trustLevel(org);
  if (q % 4 === 0) {
    const prior = org.awards.find(a => a.year === year - 1);
    if (prior && !prior.applied) {
      org.wageIndex = prior.nextWage;
      prior.applied = true;
    }
    org.profitYear = year;
    org.yearProfit = 0;
    org.committed = 0;
    if (org.groupName) {
      org.posture = choosePosture(c, q, seed);
      const multiplier = org.posture === '성장' ? 1.5 : org.posture === '균형' ? 1.15 : 0.85;
      org.budget = Math.round(FAB_COST * multiplier * (0.9 + org.trust / 450) * level.budgetFactor / 10) * 10;
      addMandate(c, q, 'budget', org.budget, deadline(q + 3),seed);
    }
  }
  if (!org.groupName || activeDirectives(org).some(d => d.kind !== 'budget')) return;
  const lastNonBudget = org.directives.filter(d => d.kind !== 'budget').at(-1);
  if (lastNonBudget && q - lastNonBudget.issued < level.requestInterval) return;
  const world = draw(seed, q, 'group-request', c.id);
  const availableFunds = Math.max(0, org.treasury - MANDATE.reserveFloor);
  if (c.cash < MANDATE.supportBelow && availableFunds > 100 && org.trust >= 42) {
    addMandate(c, q, 'support', Math.min(MANDATE.supportMaximum, availableFunds), deadline(q + 1),seed);
    return;
  }
  const remittance = q > 0 && c.cash > MANDATE.transferAbove && (availableFunds < 1000 || world < 0.28);
  const routine = q % 4 === 0 || world < (org.trust < 40 ? 0.45 : 0.18);
  const office = c.id === 'sasung' && q >= OFFICE.firstOperatingOrder && !!lastNonBudget;
  const roll = draw(seed, q, 'office-issue', c.id);
  const annualWindow = q % 4 >= 2 && roll < OFFICE.annualWindow;
  if (office && (routine && roll < OFFICE.replaceRoutine || annualWindow) &&
      !(remittance && availableFunds < 1000) && issueOfficeOrder(c,q,seed,campaignLength,annualWindow)) return;
  if (remittance) {
    let amount = Math.min(MANDATE.transferMaximum, Math.floor(c.cash * 0.07));
    if (office && c.cash >= OFFICE.largeTransferCash && draw(seed,q,'office-treasury',c.id)<0.45) {
      const bills=c.ops.projects.filter(p=>p.ready===null).reduce((n,p)=>n+p.total-p.paid,0);
      const free=Math.max(0,c.cash-payroll(c)*8-bills-outstandingAwards(org));
      amount=Math.max(amount,Math.min(OFFICE.largeTransferMaximum,Math.floor(free*0.18/10)*10));
    }
    addMandate(c, q, 'transfer', amount, deadline(q + 1),seed);
  } else if (routine) {
    const kind = q === 0 ? 'package' : world > 0.5 ? 'research' : 'package';
    addMandate(c, q, kind, 0, deadline(q + (kind === 'package' ? 4 : 3)),seed);
  }
}

export function payroll(c: Company) {
  const w = c.org.workforce;
  return c.org.basePayroll * c.org.wageIndex / 100 * (w ? w.headcount / w.baseline : c.org.retention);
}

export function laborSlowdown(org: OrgState) {
  const tension = org.laborTension ?? 0;
  if (tension < LABOR.slowdownThreshold) return 0;
  return Math.min(LABOR.maximumSlowdown, 0.03 + (tension - LABOR.slowdownThreshold) * 0.002);
}

/** Current skills affect only operations that have not yet begun. */
export function workforceFactors(c: Company) {
  const w = c.org.workforce;
  const researchMultiplier=1+(c.researchBoost??0);
  if (!w) return {capacityFactor:c.org.retention, researchFactor:clamp(c.org.retention * (0.83 + c.org.morale / 400) * researchMultiplier,0,1.15), yieldFactor:1};
  const capacityFactor = clamp(w.headcount / Math.max(w.target,1), 0, 1) * (1 - laborSlowdown(c.org));
  const skillShare = w.headcount ? w.skilled / w.headcount : 0;
  const normalSkill = Math.round(w.baseline * LABOR.initialSkilledShare) / w.baseline;
  const skillIndex = skillShare / normalSkill;
  return {capacityFactor,
    researchFactor:clamp(capacityFactor * (0.32 + 0.68 * skillIndex) * (0.9 + 0.1 * c.org.morale / PEOPLE.baseMorale) * researchMultiplier,0,1.15),
    yieldFactor:clamp(0.72 + 0.28 * skillIndex - 0.08 * (1 - capacityFactor),0.70,1.035)};
}

function offerIndex(c: Company) {
  const w = c.org.workforce;
  if (!w) return c.org.wageIndex;
  // Each component is a percentage of one initial annual salary per employee.
  const bonus = w.bonuses.reduce((total,b) => total + b.earned * LABOR.bonusEarnedWeight + b.paid * LABOR.bonusPaidWeight,0);
  return Math.max(1, (c.org.wageIndex + bonus) * (w.overdue ? 1 - LABOR.arrearsPenalty : 1));
}

/** Snapshot competitive pay before any rival can see another company's current-year terms or hires. */
export function peerOffers(firms: Company[]): Record<string,number> {
  const active = firms.filter(c => c.active && c.org.liquidity?.defaultQ == null)
    .sort((a,b)=>a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  return Object.fromEntries(active.map(c => {
    const peers = active.filter(p => p.id !== c.id);
    const weights = peers.map(p => Math.sqrt(p.org.workforce?.headcount ?? p.org.basePayroll * LABOR.staffPerPayroll));
    const totalWeight = weights.reduce((a,b)=>a+b,0);
    return [c.id, totalWeight > 0 ? peers.reduce((sum,p,i)=>sum+offerIndex(p)*weights[i],0)/totalWeight : offerIndex(c)];
  }));
}

function annualBonusSignal(c: Company, headcount: number, earned: number, paid: number): BonusSignal {
  const annualBase = 4 * c.org.basePayroll * headcount / c.org.workforce.baseline;
  return annualBase > 0 ? {earned:100*earned/annualBase,paid:100*paid/annualBase} : {earned:0,paid:0};
}

function staffingTarget(c: Company) {
  const size = (cap: Company['ops']['capacity']) => cap.dram + cap.nand + 1.5 * cap.packaging;
  const openingSize = Math.max(1,size(c.ops.baseCapacity));
  const baseline = c.org.workforce.baseline;
  // A pilot's founding team includes its research staff. Reuse that team when
  // adding commercial lines and recruit operators at mature line density.
  const openingDensity = baseline / openingSize;
  const lineDensity = c.id==='gxmt' || c.id==='hmtc'
    ? Math.min(openingDensity,LABOR.staffPerPayroll) : openingDensity;
  return Math.max(1,Math.round(baseline + LABOR.expansionStaffWeight * lineDensity * (size(c.ops.capacity)-openingSize)));
}

export function initializePeople(c: Company, history: QuarterRecord[] = []) {
  if (c.org.workforce && c.org.liquidity) return;
  const rows = history.map(r => ({q:r.q,a:r.accounts[c.id]})).filter(r => r.a);
  if (!c.org.workforce) {
    const w = initialWorkforce(c.org.basePayroll);
    w.migrated = true;
    c.org.workforce = w;
    w.target = staffingTarget(c);
    // Legacy payroll scaled with the original headcount, independently of installed capacity.
    w.headcount = Math.max(1, Math.round(w.baseline * c.org.retention));
    w.skilled = Math.round(w.headcount * LABOR.initialSkilledShare);
    w.overdue = c.org.awards.some(a => a.year < Math.floor(c.org.lastClosed/4) && a.awarded-a.paid > 1e-8);
    w.bonuses = rows.slice(-4).map(({a}) => annualBonusSignal(c,w.headcount,a.bonusExpense,a.bonusPaid));
    c.org.retention = workforceFactors(c).capacityFactor;
  }
  if (!c.org.liquidity) {
    const l = initialLiquidity(c.org.creditLimit);
    c.org.liquidity = l;
    l.recentServiceCash = rows.slice(-4).map(({a}) => a.opCash-a.interest);
    const last = rows.at(-1);
    l.remainingCredit = Math.max(0,c.org.creditLimit-c.debt);
    if (last) {
      l.interestCoverage = last.a.interest>1e-8 ? last.a.opCash/last.a.interest : null;
      if (c.cash < -1e-8) {
        l.defaultQ = last.q;
        l.exitReason = '이전 캠페인에서 지급불능으로 영업 종료';
        l.remainingCredit = 0;
      }
      updateRunway(c);
    }
  }
}

type SettlementContext = {peerOffer?:number; operatingCash?:number; seed?:number};

function updateWorkforce(c: Company, q: number, context: SettlementContext, bonusExpense: number, bonusPaid: number, overdue: boolean): PeopleFlow {
  const org = c.org, w = org.workforce;
  const opening = w.headcount, oldSkilled = w.skilled;
  const target = staffingTarget(c);
  const offer = offerIndex(c), peerOffer = context.peerOffer ?? offer;
  const gap = clamp(offer/Math.max(1,peerOffer)-1,-0.5,0.5);
  // A missed annual agreement is charged once. Ongoing arrears or a sustained
  // compensation gap build pressure until pay and relations recover.
  const dispute = isAnnualQuarter(q) && org.conflict ? LABOR.tensionPerDispute : 0;
  const payPressure = Math.max(0, -gap - 0.08) * 18;
  const pressure = dispute + (overdue ? LABOR.tensionPerArrears : 0) + payPressure;
  const recovery = !org.conflict && pressure === 0 ? LABOR.tensionRecovery : 0;
  org.laborTension = clamp((org.laborTension ?? 0) + pressure - recovery, 0, 100);
  const slowdown = laborSlowdown(org);
  const weakMorale = Math.max(0,PEOPLE.baseMorale-org.morale);
  const departureRate = clamp(LABOR.baselineAttrition - gap * (gap<0 ? 0.15 : 0.035)
    + 0.0008*weakMorale + (org.conflict ? 0.008 : 0) + (w.overdue ? 0.01 : 0) + 0.06*slowdown,0.003,0.085);
  const seed = context.seed ?? 0;
  const exitJitter = 0.93 + 0.14*draw(seed,q,'labor-departures',c.id);
  const ordinaryExits = Math.min(opening,Math.round(opening*departureRate*exitJitter));
  const survivors = opening-ordinaryExits;
  const exitedSkilled = Math.min(oldSkilled, ordinaryExits, Math.max(ordinaryExits-(opening-oldSkilled),
    Math.round(ordinaryExits * (oldSkilled/Math.max(1,opening) + Math.max(0,-gap)*0.4 + slowdown*0.25))));
  const retainedSkills = oldSkilled-exitedSkilled;
  const stressDiscount = org.liquidity.stressQuarters>0 ? 0.22 : 0;
  const fillRate = clamp(0.78+1.25*gap+0.004*(org.morale-PEOPLE.baseMorale)-stressDiscount-(w.overdue?0.12:0),0.12,1);
  const vacancy = Math.max(0,target-survivors);
  const hiringCapacity = Math.max(0,Math.round(target*LABOR.campusHireLimit*(0.96+0.08*draw(seed,q,'labor-hires',c.id))*fillRate));
  const closingDown = org.liquidity.defaultQ !== null;
  const hires = closingDown ? 0 : Math.min(vacancy,hiringCapacity,Math.round(vacancy*fillRate));
  const skilledHires = Math.round(hires*clamp(0.25+0.6*gap,0.08,0.6));
  // New hires enter after training. Novices already on payroll may qualify this quarter.
  const trained = closingDown ? 0 : Math.round((survivors-retainedSkills)*LABOR.initialQuarterlyTraining);
  const closureExits = closingDown ? survivors : 0;
  const exits = ordinaryExits+closureExits;
  w.headcount = opening-exits+hires;
  w.skilled = closingDown ? 0 : retainedSkills+trained+skilledHires;
  w.target = target;
  w.bonuses = [...w.bonuses.slice(-3),annualBonusSignal(c,opening,bonusExpense,bonusPaid)];
  w.overdue = overdue;
  const factors = workforceFactors(c);
  org.retention = factors.capacityFactor;
  w.lastFlow = {opening,hires,exits,closing:w.headcount,target,skilled:w.skilled,skilledHires,
    skilledExits:closingDown?oldSkilled:exitedSkilled,trained,closureExits,offer,peerOffer,
    retentionRate:opening?(opening-exits)/opening:0,staffing:w.headcount/target,
    skillShare:w.headcount?w.skilled/w.headcount:0,...factors,morale:org.morale,laborTension:org.laborTension,slowdown};
  return {...w.lastFlow};
}

function updateRunway(c: Company) {
  const l = c.org.liquidity;
  const n = l.recentServiceCash.length;
  // Round the reporting denominator to one won. Close to break-even, tiny
  // JS rounding differences otherwise become large differences in runway.
  const average=n ? -l.recentServiceCash.reduce((a,b)=>a+b,0)/n : 0;
  l.operatingBurn = Math.max(0,Math.round(average*1e8)/1e8);
  l.cashRunway = l.operatingBurn>1e-8 ? Math.max(0,c.cash)/l.operatingBurn : null;
  l.creditRunway = l.operatingBurn>1e-8 ? (Math.max(0,c.cash)+l.remainingCredit)/l.operatingBurn : null;
}

const investmentCost = (kind: Decision['investment']) => kind === 'fab' ? FAB_COST : kind === 'packaging' ? PACKAGE_COST : 0;

function budgetOrders(c: Company, requested: Investment[], budget: number) {
  let remaining = budget - c.org.committed;
  const allowed: Investment[] = [];
  for (const kind of requested) {
    const cost = investmentCost(kind);
    if (c.org.groupName && cost > remaining) continue;
    allowed.push(kind);
    remaining -= cost;
  }
  return allowed;
}

const revisedBudget = (original: number) => Math.round(original * MANDATE.counterCapMultiplier / 10) * 10;
export const refusalCost = (d: Directive) => d.office?.optional ? 0 : d.hard ? 4 : 2;
export const silenceCost = (d: Directive) => d.office?.optional ? 0 : refusalCost(d) + 1;

type OfficeEvidence = {met:boolean;credit:boolean;actual:number;note:string};

function officeEvidence(c:Company,d:Directive,q:number,decision:Decision):OfficeEvidence|null {
  const o=d.office;
  if(!o)return null;
  const eps=1e-7;
  if(d.kind==='wageCap' || d.kind==='bonusCap'){
    const a=c.org.awards.find(a=>a.year===o.year);
    if(!isAnnualQuarter(q) || !a || a.year!==Math.floor(q/4))return null;
    if(d.kind==='wageCap'){
      const rate=100*(a.nextWage/o.reference-1);
      return {met:a.agreed && rate<=d.amount+eps, credit:a.agreed && rate<o.baseline-eps, actual:rate,
        note:a.agreed?`노사 합의 인상률 ${tenth(rate)}% · 상한 ${d.amount}%`:'노사 미합의 · 동결 금액은 합의 실적에서 제외'};
    }
    const eligible=Math.max(0,a.profitBeforeBonus);
    const cap=annualEstimate(c,d.amount);
    const prior=annualEstimate(c,o.baseline);
    const met=eligible===0 || a.awarded<=cap+eps;
    return {met, credit:eligible>0 && a.awarded<prior-eps, actual:a.awarded,
      note:`연간 성과급 전 이익 ${Math.round(a.profitBeforeBonus)}억 원 · 실제 확정 ${Math.round(a.awarded)}억 원 · 허용 ${Math.round(cap)}억 원`};
  }
  if(d.kind==='researchFocus'){
    const progress=researchMark(c,o.track!)-o.baseline;
    return {met:progress+eps>=d.amount,credit:progress>eps,actual:progress,
      note:`${RESEARCH_SPECS[o.track!].title} 실제 진척 +${tenth(progress)}%p · 목표 +${d.amount}%p`};
  }
  if(d.kind==='waferCut'){
    const actual=quarterStarts(c,q,'NAND');
    const met=decision.policy.nandUtil<=d.amount+eps && actual<o.reference-eps;
    return {met,credit:met,actual,note:`NAND 가동률 ${tenth(decision.policy.nandUtil)}% · 신규 투입 ${tenth(o.reference)} → ${tenth(actual)}천 장`};
  }
  if(d.kind==='stockSale'){
    const p=o.product!;
    const adjustment=decision.policy.sales[p];
    const sold=Math.max(0,c.ops.opening.inventoryBefore[p]+c.ops.opening.completed[p]-c.ops.inventory[p]);
    const requiredPrice=o.reference-(d.status==='revised'?2:5);
    const met=adjustment<=requiredPrice+eps && sold+eps>=d.amount;
    return {met,credit:met,actual:sold,note:`${p} 제시가 조정 ${tenth(adjustment)}% · 실제 판매 ${tenth(sold)}천 단위 · 목표 ${d.amount}천 단위`};
  }
  return null;
}

function officeReviewFit(c:Company,d:Directive,order:Decision,q:number) {
  const o=d.office!;
  if(d.kind==='wageCap')return !isAnnualQuarter(q)||order.wageRaise<=o.alternate;
  if(d.kind==='bonusCap')return !isAnnualQuarter(q)||order.bonusRate<=o.alternate;
  if(d.kind==='waferCut')return order.policy.nandUtil<=o.alternate;
  if(d.kind==='stockSale')return order.policy.sales[o.product!]<=o.reference-2;
  return activeResearch(c.ops).some(r=>r.kind===o.track)||researchesOf(order).includes(o.track!);
}

function review(c: Company, d: Directive, decision: Decision, q: number, seed: number) {
  const plannedBills = c.ops.projects.filter(p => p.ready === null).reduce((total, p) => total + Math.min(p.total - p.paid, p.total * 0.3), 0);
  const liquidity = clamp((c.cash - plannedBills) / (4 * payroll(c)), -1, 1);
  let fit = 0;
  let canRevise = true;
  let reviewFunding = '';
  if (d.office) {
    const fits=officeReviewFit(c,d,decision,q);
    fit=fits?1:0.4;
    reviewFunding=(fits?'수정안 집행 계획 확인 · ':'수정안 집행 계획 조정 필요 · ')+officeTerms(d)!.alternative;
  } else if (d.kind === 'transfer') fit = 1 - Math.max(liquidity, 0);
  else if (d.kind === 'support') fit = c.cash < MANDATE.supportBelow ? 1 : 0;
  else {
    const requested = investmentsOf(decision);
    const allowed = budgetOrders(c, requested, d.hard ? revisedBudget(d.amount) : c.org.budget);
    // The board underwrites with opening cash only. A selected remittance has
    // priority even when its reply appears later in the inbox. Sales can fund
    // additional work at closing, but cannot establish strategic fit in advance.
    const remittances = activeDirectives(c.org).filter(x => x.kind === 'transfer' &&
      (x.status !== 'open' || decision.responses[x.id] === 'accept' || decision.responses[x.id] === 'amend'));
    const reserve = remittances.reduce((sum, x) => sum + x.amount, 0);
    const draft = structuredClone(c);
    const order = {...decision, investments: allowed, investment: allowed[0] ?? null};
    runOps(draft, q, order, {seed, ...workforceFactors(c), cashAvailable: Math.max(0, c.cash - payroll(c) - debtInterest(c) - reserve)});
    const built = draft.ops.projects.filter(p => p.started === q && p.paidStages > 0).map(p => p.kind);
    if (d.kind === 'budget') {
      canRevise = built.length > 0;
      fit = built.includes('packaging') || c.org.posture === '성장' && built.length > 0 ? 1 : 0.35;
      reviewFunding = '수정 한도·기초 현금 기준 착공 가능 사업 ' + (built.map(k => k === 'fab' ? '신규 팹' : '패키징 증설').join(', ') || '없음');
    } else if (d.kind === 'package'||d.kind === 'research') {
      const hasProgress = workProgress(draft, d.kind) > workProgress(c, d.kind) + 1e-9;
      fit = hasProgress ? 1 : 0.5;
      reviewFunding = (d.kind === 'package' ? '패키징 공사비 납부' : '연구 진척') + (hasProgress ? ' 가능' : ' 미확인');
    }
  }
  const score = Math.round(0.49 * c.org.trust + 18 * (d.kind === 'transfer' ? 1 - Math.max(liquidity, 0) : liquidity) + 28 * fit);
  // Rounding noise by itself must not cause a second vote on the same plan.
  const fingerprint = JSON.stringify([c.cash, c.debt, c.org.trust, plannedBills, c.org.posture, c.org.budget, score, reviewFunding],
    (_,v)=>typeof v==='number'?Number(v.toFixed(7)):v);
  return {score, fingerprint, reviewFunding, canRevise};
}

function moveFunds(c: Company, d: Directive, q: number) {
  const support = d.kind === 'support';
  const available = support ? Math.max(0, c.org.treasury - MANDATE.reserveFloor) : Math.max(0, c.cash - payroll(c));
  if (available < d.amount || d.amount <= 0) {
    d.responseNote = support ? '그룹의 가용 현금이 부족해 자금 이전을 보류했습니다.' : '급여를 제외한 가용 현금이 부족해 자금 이전을 보류했습니다.';
    return 0;
  }
  const transfer = (support ? 1 : -1) * d.amount;
  c.cash += transfer;
  c.org.treasury -= transfer;
  d.status = 'met';
  c.org.trust = clamp(c.org.trust + 2, 0, 100);
  d.responseNote = `+${Math.floor(q / 4)}년 ${q % 4 + 1}분기 ${Math.round(d.amount)}억 원 이전 완료`;
  return transfer;
}

/** Respond to open mandates once, then gate the proposed new commitment against the binding budget. */
export function resolveGroup(c: Company, decision: Decision, q: number, seed = 0, campaignLength: number = 60) {
  const org = c.org;
  const notes: string[] = [];
  let transfer = 0;
  for (const d of activeDirectives(org)) {
    const action = decision.responses[d.id];
    if (q < d.issued || q > d.deadline) continue;
    if (d.status === 'open' && action) {
      if (action === 'reject') {
        d.status = 'rejected';
        d.responseNote = d.hard ? '거절을 기록했습니다. 기존 승인 한도는 계속 적용됩니다.' : '권고를 거절했습니다.';
        org.trust = clamp(org.trust - refusalCost(d), 0, 100);
      } else if (action === 'amend') {
        const {score, fingerprint, reviewFunding, canRevise} = review(c, d, decision, q, seed);
        if (fingerprint === d.lastReview) continue;
        d.lastReview = fingerprint;
        d.score = score;
        if (reviewFunding) d.reviewFunding = reviewFunding;
        const extend = d.kind === 'package' || d.kind === 'research';
        const threshold = d.hard ? trustLevel(org).approval : 52;
        if (extend && d.deadline >= campaignLength - 1) {
          d.responseNote = '수정안 부결 · 캠페인 마지막 분기 이후로 기한을 연장할 수 없습니다.';
        } else if (!canRevise) {
          d.responseNote = '수정안 부결 · 수정 한도 내에 기초 현금으로 착공할 수 있는 신규 설비 계획이 없습니다.';
        } else if (score >= threshold) {
          d.status = 'revised';
          if (d.hard) {
            org.budget = revisedBudget(d.amount);
            d.amount = org.budget;
          } else if (d.office) d.amount=d.office.alternate;
          else if (d.kind === 'transfer' || d.kind === 'support') d.amount = Math.round(d.amount * 0.7);
          else d.deadline += 1;
          d.responseNote = d.office ? '수정안 승인 · '+officeTerms(d)!.target : d.hard ? `수정안 승인 · 올해 투자 한도 ${Math.round(org.budget)}억 원` : `수정안 승인 · ${d.kind === 'transfer' || d.kind === 'support' ? `${d.amount}억 원으로 조정` : '기한 1분기 연장'}`;
        } else d.responseNote = `수정안 부결 · 심사 ${score}/100 (승인 기준 ${threshold}). 유동성·투자 일정·전략·신뢰를 반영합니다.`;
      } else if (action === 'accept') {
        d.status = 'accepted';
        d.responseNote = '지시를 수용했습니다.';
      }
      if (d.responseNote) notes.push(`${org.groupName} · ${d.title} · ${d.responseNote}`);
    }
    if ((d.kind === 'transfer' || d.kind === 'support') && (d.status === 'accepted' || d.status === 'revised')) {
      transfer += moveFunds(c, d, q);
      notes.push(d.responseNote);
    }
  }
  const requested = investmentsOf(decision);
  const allowedInvestments = budgetOrders(c, requested, org.budget);
  for (const kind of requested.filter(k => !allowedInvestments.includes(k))) {
    notes.push(`${org.groupName} 연간 투자 한도를 초과해 ${kind === 'fab' ? '신규 팹' : '패키징 증설'} 투자가 보류됐습니다.`);
  }
  return {investmentAllowed: allowedInvestments.length === requested.length, allowedInvestments, transfer, notes};
}

/** Only call after operations accepted a real project; an approval or a request alone spends no budget. */
export function recordWork(c: Company, q: number, investmentStarted: Decision['investment'], _researchStarted: Decision['research']) {
  if (c.org.groupName && investmentStarted && !c.org.commitmentIds.includes(`${q}-${investmentStarted}`)) {
    c.org.committed += investmentCost(investmentStarted);
    c.org.commitmentIds.push(`${q}-${investmentStarted}`);
  }
}

export function workAchieved(c: Company, d: Directive, q: number) {
  if (d.kind !== 'package' && d.kind !== 'research') return false;
  if (d.workBaseline !== undefined && workProgress(c, d.kind) > d.workBaseline + 1e-9) return true;
  if (d.kind === 'package') {
    return c.ops.projects.some(p => p.kind === 'packaging' && (
      p.started >= d.issued && p.paidStages > 0 || p.ready !== null && p.ready >= d.issued && p.ready <= q
    ));
  }
  const tech = c.ops.tech;
  return tech.yield + tech.stack + tech.nand > d.baseline ||
    activeResearch(c.ops).some(p => p.started >= d.issued && p.progress > 0);
}

function evaluateMandates(c: Company, q: number, notes: string[], decision: Decision) {
  const org = c.org;
  for (const d of activeDirectives(org)) {
    if (d.status === 'open') {
      if (q >= d.deadline) {
        d.status = 'expired';
        d.responseNote = silenceCost(d) ? `무회신으로 기한 만료 · 신뢰 −${silenceCost(d)}` : '실험 제안 종료 · 신뢰 변동 없음';
        org.trust = clamp(org.trust - silenceCost(d), 0, 100);
        notes.push(`${org.groupName} · ${d.title} · ${d.responseNote}`);
      }
      continue;
    }
    const evidence=officeEvidence(c,d,q,decision);
    if(evidence && d.office)d.office.actual=evidence.actual;
    const achieved = evidence ? evidence.met : d.kind === 'budget' ? q >= d.deadline && org.committed <= d.amount : workAchieved(c, d, q);
    if (achieved || q >= d.deadline) {
      d.status = achieved ? 'met' : 'missed';
      const idleBudget = d.kind === 'budget' && achieved && org.committed === 0;
      const credit = !idleBudget && (!evidence || evidence.credit);
      const change = achieved ? (credit ? (d.office?.optional ? 1 : 3) : 0) : d.office?.optional ? -1 : -4;
      org.trust = clamp(org.trust + change, 0, 100);
      d.responseNote = idleBudget ? '한도 준수 · 신규 투자 약정이 없어 신뢰 변동 없음.' :
        achieved ? '약정한 기한과 목표를 지켰습니다.' : '약정 기한까지 목표에 도달하지 못했습니다.';
      if(evidence)d.responseNote=evidence.note+' · '+(achieved?'이행':'미달');
      if(d.office&&!change)d.responseNote+=' · 신뢰 변동 없음';
      notes.push(`${org.groupName} · ${d.title} ${evidence ? evidence.note+' · ' : ''}${achieved ? '이행' : '미달'} · 신뢰 ${change > 0 ? '+' : ''}${change}`);
    }
  }
}

/** Rough planning estimate. Supply a projected Q4 operating profit, before the bonus, when available. */
export function annualEstimate(c: Company, bonusPercent: number, projectedQuarterPreBonus = 0) {
  const rate = clamp(bonusPercent, 0, PEOPLE.maxBonusPercent) / 100;
  return Math.min(Math.max(0, c.org.yearProfit + projectedQuarterPreBonus) * rate, PEOPLE.maximumAnnualBonusInPayrolls * payroll(c));
}

/** Payroll and production already hit cash and earnings in the caller. This function pays only finance and vested prior-year awards. */
export function closeOrg(c: Company, decision: Decision, q: number, preBonusOperatingProfit: number, context: SettlementContext = {}) {
  const org = c.org;
  if (q < 0 || q >= 60 || q <= org.lastClosed) throw Error('이미 결산했거나 범위를 벗어난 분기입니다.');
  if (![c.cash, c.debt, preBonusOperatingProfit, decision.wageRaise, decision.bonusRate].every(Number.isFinite)) throw Error('유효하지 않은 재무·보상 입력입니다.');
  initializePeople(c);
  if (org.liquidity.defaultQ !== null) throw Error('영업이 종료된 회사입니다.');
  org.lastClosed = q;
  const year = Math.floor(q / 4);
  const notes: string[] = [];
  let bonusExpense = 0;
  let bonusPaid = 0;
  // Credit interest is a finance charge. Servicing principal never enters operating earnings.
  if (Math.abs(c.debt) <= MONEY_EPSILON) c.debt = 0;
  const interest = debtInterest(c);
  c.cash -= interest;
  if (org.profitYear !== year) {
    org.profitYear = year;
    org.yearProfit = 0;
  }
  org.yearProfit += preBonusOperatingProfit;
  // Payroll/operations have priority, then the oldest vested award. Carry the unpaid part forward.
  for (const award of org.awards) {
    if (award.year >= year) continue;
    const due = Math.max(award.awarded - award.paid, 0);
    const payment = Math.min(due, Math.max(c.cash, 0));
    award.paid += payment;
    c.cash -= payment;
    bonusPaid += payment;
  }
  if (bonusPaid > MONEY_EPSILON) notes.push(`기확정 성과급 ${formatPayment(bonusPaid)} 지급`);
  if (isAnnualQuarter(q)) {
    const wageProposalPercent = clamp(decision.wageRaise, 0, PEOPLE.maxRaisePercent);
    const bonusPercent = clamp(decision.bonusRate, 0, PEOPLE.maxBonusPercent);
    const requiredRaise = org.morale < 52 || org.conflict ? 3 : 2;
    const agreed = wageProposalPercent >= requiredRaise || (wageProposalPercent >= 1 && bonusPercent >= 10 && org.yearProfit > 0 && !org.conflict);
    const nextWage = agreed ? org.wageIndex * (1 + wageProposalPercent / 100) : org.wageIndex;
    bonusExpense = annualEstimate(c, bonusPercent);
    org.awards.push({
      id: `${c.id}-year-${year}`, year, profitBeforeBonus: org.yearProfit,
      bonusPercent, awarded: bonusExpense, paid: 0, wageProposalPercent,
      agreed, nextWage, applied: false,
    });
    org.conflict = !agreed;
    const bonusMorale = Math.min(3.2, 2 * bonusExpense / Math.max(1, payroll(c)));
    org.morale = clamp(org.morale + (agreed ? 1 + wageProposalPercent * 0.45 : -5.5) + bonusMorale, 0, 100);
    notes.push(`연간 협상 ${agreed ? '합의' : '미합의'} · 다음 해 기본급 ${agreed ? `+${wageProposalPercent}%` : '동결'} · 성과급 ${formatPayment(bonusExpense)} 확정`);
  }
  const overdue = org.awards.filter(a => a.year < year).some(a => a.paid + 1e-8 < a.awarded);
  const moraleTarget = PEOPLE.baseMorale - (org.conflict ? 10 : 0) - (overdue ? 8 : 0);
  org.morale += (moraleTarget - org.morale) * 0.075;
  evaluateMandates(c, q, notes, decision);
  if (c.id === 'sasung') {
    const underReview = org.trust < 20 && preBonusOperatingProfit - bonusExpense < -MONEY_EPSILON;
    org.reviewQuarters = underReview ? (org.reviewQuarters ?? 0) + 1 : 0;
    if (underReview) notes.push(`경영개선 명령 · 신뢰 20 미만과 영업적자 ${org.reviewQuarters}/${MANDATE.lossReviewQuarters}분기 연속. 흑자 전환 또는 신뢰 20 회복 시 심사가 해제됩니다.`);
    else if (org.trust < 60 && preBonusOperatingProfit - bonusExpense < -MONEY_EPSILON) {
      notes.push(`${trustLevel(org).label} · 그룹이 다음 분기 영업손익 개선을 요구했습니다.`);
    }
  }
  const liquidity = org.liquidity;
  const serviceCash = (context.operatingCash ?? preBonusOperatingProfit) - bonusPaid;
  const netService = serviceCash - interest;
  liquidity.interestCoverage = interest > 1e-8 ? serviceCash/interest : null;
  liquidity.recentServiceCash = [...liquidity.recentServiceCash.slice(-3),netService];
  if (Math.abs(c.cash) <= MONEY_EPSILON) c.cash = 0;
  const serviceFailure = c.cash <= 0 && (c.debt > MONEY_EPSILON || c.cash < 0) && netService < -MONEY_EPSILON;
  liquidity.stressQuarters = serviceFailure ? liquidity.stressQuarters+1 : 0;
  const frozen = liquidity.stressQuarters >= LABOR.stressLimit;
  const creditAvailable = frozen ? 0 : Math.max(0, org.creditLimit-c.debt);
  const borrowed = Math.min(Math.max(0, -c.cash),creditAvailable);
  c.debt += borrowed;
  c.cash += borrowed;
  const reserve = Math.max(300, payroll(c) * 5);
  const repaid = Math.min(c.debt, Math.max(0, c.cash - reserve) * 0.35);
  c.cash -= repaid;
  c.debt -= repaid;
  const insolvent = c.cash < -1e-8;
  if (borrowed > MONEY_EPSILON) notes.push(`약정 신용한도에서 ${formatPayment(borrowed)} 차입`);
  liquidity.remainingCredit = insolvent || frozen ? 0 : Math.max(0,org.creditLimit-c.debt);
  if (insolvent) {
    const reason = frozen ? `이자 차감 후 영업현금 적자와 기말 현금 소진이 ${liquidity.stressQuarters}분기 지속되어 추가 차입 중단` : `약정 신용한도 ${Math.round(org.creditLimit)}억 원 소진`;
    liquidity.defaultQ = q;
    liquidity.exitReason = `${reason} · 필수 지출 부족액 ${Math.ceil(-c.cash)}억 원`;
    notes.push(liquidity.exitReason);
  } else if (serviceFailure) {
    notes.push(`유동성 경고 ${liquidity.stressQuarters}/${LABOR.stressLimit}분기 · 현금 소진과 이자 차감 후 영업현금 적자가 연속되면 신규 차입이 중단됩니다.`);
  }
  updateRunway(c);
  const people = updateWorkforce(c,q,context,bonusExpense,bonusPaid,overdue);
  if (people.slowdown && !insolvent) {
    notes.push(`노사 갈등 누적 · 가용 인력 기준 생산능력 ${tenth(100 * people.slowdown)}% 감소. 임금 합의와 보상 격차·체불 해소로 회복할 수 있습니다.`);
  }
  if (overdue) notes.push('가용 현금 부족으로 이전 연도 미지급 성과급을 이월합니다.');
  return {bonusExpense, bonusPaid, interest, borrowed, repaid, insolvent, notes, people,
    liquidity:structuredClone(liquidity), insolvencyReason:liquidity.exitReason};
}
