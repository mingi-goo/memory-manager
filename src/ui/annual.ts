import type { Decision, GameState } from '../engine/types.ts';
import { quarterLabel } from '../engine/types.ts';
import { activeDirectives, closeOrg, isAnnualQuarter, officeTerms, payroll, peerOffers } from '../engine/organization.ts';
import { LABOR, PEOPLE } from '../engine/org-config.ts';
import { icon } from './icons.ts';

export type AnnualStage = 'plan' | 'settle';
const number = (n: number) => n.toLocaleString('ko-KR', { maximumFractionDigits: 1 });
const money = (n: number) => number(n) + '억 원';

function annualProjection(state: GameState, decision: Decision) {
  const company = state.companies[0];
  const year = Math.floor(state.quarterIndex / 4);
  const quarters = state.history.filter(row => Math.floor(row.q / 4) === year)
    .map(row => row.accounts[company.id].preBonusProfit);
  const estimate = quarters.at(-1) ?? 0;
  // Only a copy receives this hypothetical close. The real fourth quarter still
  // has to clear its sales and post earnings before a wage or award can vest.
  const projected = structuredClone(company);
  const peerOffer = peerOffers(state.companies)[company.id];
  const {people} = closeOrg(projected, decision, state.quarterIndex, estimate, {peerOffer, seed:state.seed});
  const award = projected.org.awards.at(-1)!;
  return {
    quarters, estimate, award, people, currentWage: company.org.wageIndex,
    proposedWage: company.org.wageIndex * (1 + decision.wageRaise / 100),
    accrued: company.org.yearProfit,
    nextPayroll: payroll(company) * award.nextWage / company.org.wageIndex,
    cap: PEOPLE.maximumAnnualBonusInPayrolls * payroll(company),
  };
}

function rate(field: 'wageRaise' | 'bonusRate', label: string, value: number, max: number) {
  return `<label class="annual-rate" for="annual-${field}">
    <span class="annual-rate-label"><span>${label}</span><output data-annual-output="${field}" for="annual-${field}">${number(value)}%</output></span>
    <input type="range" id="annual-${field}" min="0" max="${max}" step="1" value="${value}" data-policy="${field}" aria-label="${label}">
    <span class="annual-range-ends" aria-hidden="true"><span>0%</span><span>${max}%</span></span>
  </label>`;
}

function previewValues(view: ReturnType<typeof annualProjection>) {
  const slowdown = view.people.slowdown ?? 0;
  return {
    tension: number(view.people.laborTension ?? 0) + ' / 100',
    slowdown: slowdown ? `생산능력 ${number(slowdown*100)}% 감소 예상` : '생산 차질 없음',
    nextPayroll: money(view.nextPayroll), currentWage: number(view.currentWage), proposedWage: number(view.proposedWage),
    agreed: view.award.agreed ? '합의 예상' : '미합의 · 기존 임금 유지 예상',
    effectiveWage: number(view.award.nextWage), payout: money(view.award.awarded), cap: money(view.cap),
  };
}

function officeReview(state:GameState,decision:Decision,view:ReturnType<typeof annualProjection>) {
  const order=activeDirectives(state.companies[0].org).find(x=>x.office?.year===view.award.year && (x.kind==='bonusCap'||x.kind==='wageCap'));
  if(!order?.office)return '';
  const terms=officeTerms(order)!;
  const original=order.office.baseline;
  const isBonus=order.kind==='bonusCap';
  const applied=isBonus?decision.bonusRate:(view.award.nextWage/view.currentWage-1)*100;
  const reference=isBonus
    ? Math.min(view.cap,Math.max(0,view.award.profitBeforeBonus)*original/100)
    : payroll(state.companies[0])*(1+original/100);
  const difference=reference-(isBonus?view.award.awarded:view.nextPayroll);
  const selected=order.status==='open' ? decision.responses[order.id] : undefined;
  const response=selected==='reject'?'거절 예정':selected==='amend'?'수정안 심사 예정':selected==='accept'?'수용 예정':order.status==='revised'?'수정안 승인':order.status==='accepted'?'수용 확정':'회신 대기';
  const cost=isBonus?'예상 성과급 총액':'다음 분기 예상 급여';
  return `<div class="office-memo office-annual"><strong>장사지원실 · ${order.title} · ${response}</strong>
    <span>${terms.target}</span><span>현재 안으로 ${isBonus?'제안한 배분율':'실제 적용 예상 인상률'} ${number(applied)}%. ${original}% 기준안 대비 ${cost} ${money(Math.abs(difference))} ${difference>0?'감소':difference<0?'증가':'차이'}.</span>
    <button type="button" class="mm-text-link" data-action="directives" data-id="${order.id}">원안·수정안·거절 비교</button></div>`;
}

function value(key: keyof ReturnType<typeof previewValues>, text: string) {
  return `<strong data-annual-field="${key}">${text}</strong>`;
}

export function annualDialog(state: GameState, decision: Decision, stage: AnnualStage = 'plan') {
  const q = state.quarterIndex;
  if (state.status !== 'playing' || !isAnnualQuarter(q)) {
    const schedule = state.status === 'playing' ? `다음 연례 협상은 ${quarterLabel(q + 3 - (q % 4))}입니다.` : '캠페인 성과표에서 확정된 연간 보상 내역을 확인하세요.';
    return { title: '연례 보상 일정', body: `<p>${schedule}</p>`, foot: '<button class="outline" data-action="close">닫기</button>' };
  }
  const view = annualProjection(state, decision);
  const output = previewValues(view);
  const staff = state.companies[0].org.workforce;
  const people = state.history.slice(q - q % 4, q).map(row => row.accounts.sasung.people);
  const movement = people.length && people.every(flow => flow)
    ? ` · 올해 1~3분기 채용 ${number(people.reduce((n,flow)=>n+(flow?.hires??0),0))}명, 이탈 ${number(people.reduce((n,flow)=>n+(flow?.exits??0),0))}명` : '';
  const quarters = [...view.quarters, view.estimate].map((profit, i) => `<div class="annual-period ${i === 3 ? 'annual-estimate' : ''}">
    <dt>${i + 1}분기${i === 3 ? ' 추정' : ''}</dt><dd class="${profit < 0 ? 'annual-loss' : ''}">${money(profit)}</dd></div>`).join('');
  const isFinal = q === state.campaignLength - 1;
  const calendar = isFinal
    ? '이번 결산으로 캠페인이 끝납니다. 합의한 차기 임금은 향후 약정으로, 확정 성과급은 미지급 채무로 성과표에 남습니다.'
    : `${quarterLabel(q + 1)}부터 합의한 임금으로 급여를 지급합니다. 성과급은 이번 결산에서 확정하고 다음 해부터 가용 현금으로 지급합니다.`;
  const body = `<div class="annual-review" data-annual-stage="${stage}" data-annual-q="${q}">
    <section class="annual-earnings" aria-label="성과급 산정 기준">
      <div class="annual-earnings-head"><div><span>성과급 차감 전 영업이익</span><h3>연간 실적 전망</h3></div><b>${number(view.award.profitBeforeBonus)}<small>억 원</small></b></div>
      <dl class="annual-periods">${quarters}</dl>
      <p>1~3분기 누적 ${money(view.accrued)} · 4분기는 3분기 실적으로 추정했습니다.</p>
    </section>
    <div data-annual-office>${officeReview(state,decision,view)}</div>
    <div class="annual-controls">
      <section class="annual-card" aria-labelledby="annual-wages-title">
        <h3 id="annual-wages-title"><span class="annual-icon">${icon('brief',17)}</span>기본 임금 협상</h3>
        ${rate('wageRaise','기본 임금 인상 제안',decision.wageRaise,PEOPLE.maxRaisePercent)}
        <div class="annual-figures">
          <div><span>현재 임금지수</span>${value('currentWage',output.currentWage)}</div>
          <div><span>제안한 임금지수</span>${value('proposedWage',output.proposedWage)}</div>
          <div><span>현 인원 유지 시 다음 분기 급여</span>${value('nextPayroll',output.nextPayroll)}</div>
          <div class="annual-key"><span>차기 적용 예상 지수</span>${value('effectiveWage',output.effectiveWage)}</div>
        </div>
        <p class="annual-cap-note">현재 ${number(staff.headcount)}명 / 필요 인원 ${number(staff.target)}명${movement}</p>
        <div class="annual-agreement" data-agreed="${view.award.agreed}">${value('agreed',output.agreed)}</div>
      </section>
      <section class="annual-card" aria-labelledby="annual-bonus-title">
        <h3 id="annual-bonus-title"><span class="annual-icon">${icon('wallet',17)}</span>연간 성과급</h3>
        ${rate('bonusRate','연간 이익 배분율',decision.bonusRate,PEOPLE.maxBonusPercent)}
        <div class="annual-figures">
          <div><span>올해 예상 이익</span><strong>${money(view.award.profitBeforeBonus)}</strong></div>
          <div><span>성과급 상한</span>${value('cap',output.cap)}</div>
          <div class="annual-key"><span>예상 확정액</span>${value('payout',output.payout)}</div>
        </div>
        <p class="annual-cap-note">연간 적자 시 0원 · 상한은 현재 분기 급여 ${PEOPLE.maximumAnnualBonusInPayrolls}회분입니다.</p>
        ${q===state.campaignLength-1?'<p class="annual-cap-note">마지막 해가 흑자면 성과급 배분율 0~5%에 따라 CEO 조직 평가에 최대 2점이 반영됩니다.</p>':''}
        <div class="annual-figures">
          <div><span>현재 보상지수 · 당사 / 동종사</span><strong>${number(view.people.offer)} / ${number(view.people.peerOffer)}</strong></div>
          <div><span>예상 노사 긴장도</span>${value('tension',output.tension)}</div>
          <div><span>가용 인력 기준</span>${value('slowdown',output.slowdown)}</div>
        </div>
        <p class="annual-cap-note">협상 결렬, 성과급 체불, 동종사 대비 낮은 보상이 누적되면 숙련 인력이 이탈합니다. 노사 긴장도 ${LABOR.slowdownThreshold}부터 생산능력이 줄어듭니다.</p>
      </section>
    </div>
    <p class="annual-calendar">${icon('calendar',18)}<span>${calendar}</span></p>
  </div>`;
  const confirm = stage === 'settle' ? (isFinal ? '보상안 확정 · 최종 결산' : '보상안 확정 · 분기 결산') : '이번 분기 보상안 반영';
  const foot = `<button class="outline" data-action="close">나중에 결정</button><button class="primary" data-action="confirm-annual" data-stage="${stage}" data-q="${q}">${confirm}</button>`;
  return { title: `${quarterLabel(q)} 임금협상·성과급`, body, foot };
}

/** Update the figures in place so dragging a slider keeps its pointer and keyboard focus. */
export function refreshAnnualPreview(container: HTMLElement, state: GameState, decision: Decision) {
  const review = container.querySelector<HTMLElement>('.annual-review');
  if (!review || state.status !== 'playing' || !isAnnualQuarter(state.quarterIndex)) return;
  const view = annualProjection(state, decision);
  const office=review.querySelector<HTMLElement>('[data-annual-office]');
  if(office)office.innerHTML=officeReview(state,decision,view);
  const values = previewValues(view);
  for (const [field, text] of Object.entries(values)) {
    const item = review.querySelector<HTMLElement>(`[data-annual-field="${field}"]`);
    if (item) item.textContent = text;
  }
  for (const field of ['wageRaise', 'bonusRate'] as const) {
    const out = review.querySelector<HTMLOutputElement>(`[data-annual-output="${field}"]`);
    if (out) out.value = number(decision[field]) + '%';
  }
  const badge = review.querySelector<HTMLElement>('.annual-agreement');
  if (badge) badge.dataset.agreed = String(view.award.agreed);
}
