import { draw } from './types.ts';
import type { Company, Decision } from './types.ts';
import { MANDATE, PEOPLE, STAFF } from './org-config.ts';
import { FAB_COST, PACKAGE_COST } from './ops-config.ts';

export type GroupPosture = '보수적' | '균형' | '성장';
export type Response = 'accept' | 'amend' | 'reject';
export type MandateKind = 'budget' | 'package' | 'research' | 'support' | 'transfer';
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
export interface OrgState {
  groupName: '역삼' | '수퍼스' | null;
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
  directives: Directive[];
  awards: AnnualAward[];
  yearProfit: number;
  profitYear: number;
  lastClosed: number;
  lastOpened: number;
}
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const active = (d: Directive) => ['open', 'accepted', 'revised'].includes(d.status);
export const isAnnualQuarter = (q: number) => q >= 0 && q < 60 && q % 4 === 3;
export const outstandingAwards = (org: OrgState) => org.awards.reduce((n, a) => n + a.awarded - a.paid, 0);
export const activeDirectives = (org: OrgState) => org.directives.filter(active);

export function initOrg(id: string): OrgState {
  const grouped = id === 'sasung' || id === 'kynix';
  const [basePayroll, creditLimit] = STAFF[id] ?? [65, 1500];
  return {
    groupName: id === 'sasung' ? '역삼' : id === 'kynix' ? '수퍼스' : null,
    posture: '균형', treasury: grouped ? (id === 'sasung' ? 3900 : 3300) : 0,
    trust: grouped ? MANDATE.openingTrust : 50, budget: 0, committed: 0, commitmentIds: [],
    creditLimit, basePayroll, wageIndex: 100, morale: PEOPLE.baseMorale,
    retention: 1, conflict: false, directives: [], awards: [],
    yearProfit: 0, profitYear: 0, lastClosed: -1, lastOpened: -1,
  };
}

function addMandate(c: Company, q: number, kind: MandateKind, amount: number, deadline: number) {
  const org = c.org;
  if (activeDirectives(org).length >= 2) return;
  const terms: Record<MandateKind, [string, string]> = {
    budget: ['연간 투자 한도', `올해 신규 팹·패키징 투자 약정의 합계를 ${Math.round(amount).toLocaleString('ko-KR')}억 원 이내로 유지하세요. 이미 승인한 공사의 분할 납부는 별도입니다.`],
    package: ['HBM 패키징 투자', '기한 내 패키징 증설에 착수해 첫 공사비를 납부하거나, 진행 중인 패키징 증설을 가동하세요.'],
    research: ['기술개발 중간 점검', '기한 내 연구를 착수해 진척을 내거나 기존 연구를 완료하세요.'],
    support: ['그룹 유동성 지원', `그룹 가용 자금에서 ${Math.round(amount)}억 원을 사업부로 이전할 수 있습니다.`],
    transfer: ['그룹 자금 이전', `그룹이 사업부 현금 ${Math.round(amount)}억 원의 이전을 요청했습니다. 수용 시 이번 분기에 집행합니다.`],
  };
  const [title, detail] = terms[kind];
  const tech = c.ops.tech;
  org.directives.push({
    id: `${c.id}-${q}-${kind}`, kind, title, detail, issued: q, deadline,
    status: 'open', amount, hard: kind === 'budget', responseNote: '', lastReview: '',
    score: null, baseline: tech.nand + tech.yield + tech.stack,
  });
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
export function openOrg(c: Company, q: number, seed: number) {
  const org = c.org;
  if (q < 0 || q >= 60 || org.lastOpened >= q) return;
  org.lastOpened = q;
  const year = Math.floor(q / 4);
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
      org.budget = Math.round(FAB_COST * multiplier * (0.9 + org.trust / 450) / 10) * 10;
      addMandate(c, q, 'budget', org.budget, q + 3);
    }
  }
  if (!org.groupName || activeDirectives(org).some(d => d.kind !== 'budget')) return;
  const lastNonBudget = org.directives.filter(d => d.kind !== 'budget').at(-1);
  if (lastNonBudget && q - lastNonBudget.issued < 3) return;
  const world = draw(seed, q, 'group-request', c.id);
  const availableFunds = Math.max(0, org.treasury - MANDATE.reserveFloor);
  if (c.cash < MANDATE.supportBelow && availableFunds > 100 && org.trust >= 42) {
    addMandate(c, q, 'support', Math.min(MANDATE.supportMaximum, availableFunds), q + 1);
  } else if (q > 0 && c.cash > MANDATE.transferAbove && (availableFunds < 1000 || world < 0.28)) {
    addMandate(c, q, 'transfer', Math.min(MANDATE.transferMaximum, Math.floor(c.cash * 0.07)), q + 1);
  } else if (q % 4 === 0 || world < 0.18) {
    const kind = q === 0 ? 'package' : world > 0.5 ? 'research' : 'package';
    addMandate(c, q, kind, 0, q + (kind === 'package' ? 4 : 3));
  }
}

export function payroll(c: Company) {
  return c.org.basePayroll * c.org.wageIndex / 100 * c.org.retention;
}

const investmentCost = (kind: Decision['investment']) => kind === 'fab' ? FAB_COST : kind === 'packaging' ? PACKAGE_COST : 0;

function review(c: Company, d: Directive, decision: Decision) {
  // Compare the revised request with actual liquidity and already approved construction bills.
  const plannedBills = c.ops.projects.filter(p => p.ready === null).reduce((total, p) => total + Math.min(p.total - p.paid, p.total * 0.3), 0);
  const liquidity = clamp((c.cash - plannedBills) / (4 * payroll(c)), -1, 1);
  const strategicFit = d.kind === 'budget' ? (decision.investment === 'packaging' || c.org.posture === '성장' ? 1 : 0.35)
    : d.kind === 'transfer' ? 1 - Math.max(liquidity, 0)
    : d.kind === 'support' ? (c.cash < MANDATE.supportBelow ? 1 : 0)
    : decision.research || decision.investment ? 1 : 0.5;
  const score = Math.round(0.49 * c.org.trust + 18 * (d.kind === 'transfer' ? 1 - Math.max(liquidity, 0) : liquidity) + 28 * strategicFit);
  const fingerprint = JSON.stringify([c.cash, c.debt, c.org.trust, plannedBills, c.org.posture, decision.investment, decision.research, c.org.budget]);
  return {score, fingerprint};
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
export function resolveGroup(c: Company, decision: Decision, q: number, _seed = 0) {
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
        org.trust = clamp(org.trust - (d.hard ? 4 : 2), 0, 100);
      } else if (action === 'amend') {
        const {score, fingerprint} = review(c, d, decision);
        if (fingerprint === d.lastReview) continue;
        d.lastReview = fingerprint;
        d.score = score;
        if (score >= 52) {
          d.status = 'revised';
          if (d.hard) {
            org.budget = Math.round(d.amount * MANDATE.counterCapMultiplier / 10) * 10;
            d.amount = org.budget;
          } else if (d.kind === 'transfer' || d.kind === 'support') d.amount = Math.round(d.amount * 0.7);
          else d.deadline += 1;
          d.responseNote = d.hard ? `수정안 승인 · 올해 투자 한도 ${Math.round(org.budget)}억 원` : `수정안 승인 · ${d.kind === 'transfer' || d.kind === 'support' ? `${d.amount}억 원으로 조정` : '기한 1분기 연장'}`;
        } else d.responseNote = `수정안 부결 · 심사 ${score}/100 (승인 기준 52). 유동성·투자 일정·전략·신뢰를 반영합니다.`;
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
  const investmentAllowed = !org.groupName || !decision.investment || org.committed + investmentCost(decision.investment) <= org.budget;
  if (!investmentAllowed) notes.push(`${org.groupName} 연간 투자 한도를 초과해 신규 투자가 보류됐습니다.`);
  return {investmentAllowed, transfer, notes};
}

/** Only call after operations accepted a real project; an approval or a request alone spends no budget. */
export function recordWork(c: Company, q: number, investmentStarted: Decision['investment'], _researchStarted: Decision['research']) {
  if (c.org.groupName && investmentStarted && !c.org.commitmentIds.includes(`${q}-${investmentStarted}`)) {
    c.org.committed += investmentCost(investmentStarted);
    c.org.commitmentIds.push(`${q}-${investmentStarted}`);
  }
}

function evaluateMandates(c: Company, q: number, notes: string[]) {
  const org = c.org;
  for (const d of activeDirectives(org)) {
    if (d.status === 'open') {
      if (q >= d.deadline) {
        d.status = 'expired';
        d.responseNote = '회신 기한이 지났습니다.';
        org.trust = clamp(org.trust - 1, 0, 100);
      }
      continue;
    }
    let achieved = false;
    if (d.kind === 'package') {
      achieved = c.ops.projects.some(p => p.kind === 'packaging' && (p.started >= d.issued && p.paidStages > 0 || p.ready !== null && p.ready >= d.issued && p.ready <= q));
    } else if (d.kind === 'research') {
      const tech = c.ops.tech;
      achieved = tech.yield + tech.stack + tech.nand > d.baseline || Boolean(c.ops.research && c.ops.research.started >= d.issued && c.ops.research.progress > 0);
    } else if (d.kind === 'budget') achieved = q >= d.deadline && org.committed <= d.amount;
    if (achieved || q >= d.deadline) {
      d.status = achieved ? 'met' : 'missed';
      org.trust = clamp(org.trust + (achieved ? 3 : -4), 0, 100);
      d.responseNote = achieved ? '약정한 기한과 목표를 지켰습니다.' : '약정 기한까지 목표에 도달하지 못했습니다.';
      notes.push(`${org.groupName} · ${d.title} ${achieved ? '이행' : '미달'} · 신뢰 ${achieved ? '+3' : '−4'}`);
    }
  }
}

/** Rough planning estimate. Supply a projected Q4 operating profit, before the bonus, when available. */
export function annualEstimate(c: Company, bonusPercent: number, projectedQuarterPreBonus = 0) {
  const rate = clamp(bonusPercent, 0, PEOPLE.maxBonusPercent) / 100;
  return Math.min(Math.max(0, c.org.yearProfit + projectedQuarterPreBonus) * rate, PEOPLE.maximumAnnualBonusInPayrolls * payroll(c));
}

/** Payroll and production already hit cash and earnings in the caller. This function pays only finance and vested prior-year awards. */
export function closeOrg(c: Company, decision: Decision, q: number, preBonusOperatingProfit: number) {
  const org = c.org;
  if (q < 0 || q >= 60 || q <= org.lastClosed) throw Error('이미 결산했거나 범위를 벗어난 분기입니다.');
  if (![c.cash, c.debt, preBonusOperatingProfit, decision.wageRaise, decision.bonusRate].every(Number.isFinite)) throw Error('유효하지 않은 재무·보상 입력입니다.');
  org.lastClosed = q;
  const year = Math.floor(q / 4);
  const notes: string[] = [];
  let bonusExpense = 0;
  let bonusPaid = 0;
  // Credit interest is a finance charge. Servicing principal never enters operating earnings.
  const interest = c.debt * PEOPLE.quarterlyInterest;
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
  if (bonusPaid > 0) notes.push(`기확정 성과급 ${Math.round(bonusPaid)}억 원 지급`);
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
    notes.push(`연간 협상 ${agreed ? '합의' : '미합의'} · 다음 해 기본급 ${agreed ? `+${wageProposalPercent}%` : '동결'} · 성과급 ${Math.round(bonusExpense)}억 원 확정`);
  }
  const overdue = org.awards.filter(a => a.year < year).some(a => a.paid + 1e-8 < a.awarded);
  const moraleTarget = PEOPLE.baseMorale - (org.conflict ? 10 : 0) - (overdue ? 8 : 0);
  org.morale += (moraleTarget - org.morale) * 0.075;
  const targetRetention = clamp(0.88 + (org.morale - 48) * 0.004, PEOPLE.staffFloor, 1);
  org.retention += (targetRetention - org.retention) * 0.25;
  evaluateMandates(c, q, notes);
  const borrowed = Math.min(Math.max(0, -c.cash), Math.max(0, org.creditLimit - c.debt));
  c.debt += borrowed;
  c.cash += borrowed;
  const reserve = Math.max(300, payroll(c) * 5);
  const repaid = Math.min(c.debt, Math.max(0, c.cash - reserve) * 0.35);
  c.cash -= repaid;
  c.debt -= repaid;
  const insolvent = c.cash < -1e-8;
  if (borrowed > 0) notes.push(`약정 신용한도에서 ${Math.round(borrowed)}억 원 차입`);
  if (insolvent) notes.push(`약정 신용한도 ${Math.round(org.creditLimit)}억 원 소진 · 필수 지출 부족액 ${Math.ceil(-c.cash)}억 원`);
  if (overdue) notes.push('가용 현금 부족으로 이전 연도 미지급 성과급을 이월합니다.');
  return {bonusExpense, bonusPaid, interest, borrowed, repaid, insolvent, notes};
}
