import { activeDirectives, resolveGroup, directiveDetail, officeTerms, officeText, silenceCost, trustLevel, workAchieved } from '../engine/organization.js?v=0.9.1';
import { FAB_COST, PACKAGE_COST } from '../engine/ops-config.js?v=0.9.1';
import { quarterLabel, investmentsOf, researchesOf } from '../engine/types.js?v=0.9.1';
import { icon } from './icons.js?v=0.9.1';
const responses = {
    accept: '수용',
    amend: '수정안 제출',
    reject: '거절'
};
const statusLabels = {
    open: '회신 대기',
    accepted: '수용 확정',
    revised: '수정안 승인',
    rejected: '거절 확정',
    met: '이행 완료',
    missed: '미이행',
    expired: '기한 만료'
};
const esc = (v)=>officeText(v).replace(/[&<>"']/g, (key)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[key]);
const num = (v)=>Math.round(v).toLocaleString('ko-KR');
const money = (v)=>num(v) + '억 원';
const delta = (v)=>v > 0 ? '+' + num(v) : v < 0 ? '−' + num(-v) : '0';
const player = (s)=>s.companies[0];
export function directiveOverview(s, d) {
    const active = activeDirectives(player(s).org);
    const open = active.filter((x)=>x.status === 'open');
    return {
        active: active.length,
        open: open.length,
        selected: open.filter((x)=>d.responses[x.id]).length
    };
}
export function directivePreview(s, d) {
    const company = structuredClone(player(s));
    if (s.status !== 'playing') return {
        company,
        investmentAllowed: false,
        allowedInvestments: [],
        transfer: 0,
        notes: []
    };
    return {
        company,
        ...resolveGroup(company, d, s.quarterIndex, s.seed, s.campaignLength)
    };
}
function obligation(x) {
    if (x.status === 'rejected') return x.hard ? '기존 투자 한도가 계속 적용됩니다.' : '이 권고에 따른 이행 약정은 없습니다.';
    if (x.status === 'open') return x.score !== null ? '원안 회신 대기. 조건을 바꾸면 수정안을 다시 심사합니다.' : '회신 대기 중입니다.';
    if (x.status === 'met') return x.kind === 'support' || x.kind === 'transfer' ? money(x.amount) + ' 이전 완료' : x.responseNote || '기한 내 목표 이행 완료';
    if (x.status === 'expired' || x.status === 'missed') return x.responseNote;
    const terms = officeTerms(x);
    if (terms) return terms.target + ' · ' + quarterLabel(x.deadline) + ' 결산 기준';
    switch(x.kind){
        case 'budget':
            return quarterLabel(x.deadline) + '까지 연간 신규 약정 ' + money(x.amount) + ' 이내';
        case 'package':
            return quarterLabel(x.deadline) + '까지 패키징 신규·기존 공사비 납부 또는 증설 라인 가동';
        case 'research':
            return quarterLabel(x.deadline) + '까지 신규·기존 연구 과제 진척 또는 완료';
        case 'support':
            return '그룹에서 사업부로 ' + money(x.amount) + ' 지원 대기 · ' + quarterLabel(x.deadline) + ' 기한';
        case 'transfer':
            return '사업부에서 그룹으로 ' + money(x.amount) + ' 이전 대기 · ' + quarterLabel(x.deadline) + ' 기한';
        default:
            return x.responseNote || quarterLabel(x.deadline) + ' 결산 시 이행 확인';
    }
}
function candidateSummary(original, after, action) {
    if (action === 'reject') return original.hard ? '거절해도 기존 투자 한도 적용' : '권고 이행 의무 해제';
    if (action === 'amend' && after.status === 'open') {
        return after.responseNote.includes('마지막 분기') ? '캠페인 종료로 기한 연장 불가' : original.lastReview && original.lastReview === after.lastReview ? '이전과 같은 조건 · 재심의 보류' : '수정안 부결 예상 · 원안 유지';
    }
    const terms = officeTerms(after);
    if (terms) return terms.target + ' · ' + quarterLabel(after.deadline) + '까지';
    if (after.kind === 'transfer' || after.kind === 'support') {
        return after.status === 'met' ? (after.kind === 'transfer' ? '그룹에 ' : '사업부에 ') + money(after.amount) + ' 즉시 이전' : after.responseNote;
    }
    if (after.kind === 'budget') return '연간 투자 한도 ' + money(after.amount);
    return (action === 'amend' ? '기한 연장 · ' : '이행 기한 · ') + quarterLabel(after.deadline);
}
function alternatives(s, d, x) {
    const otherResponses = {
        ...d.responses
    };
    delete otherResponses[x.id];
    const without = directivePreview(s, {
        ...d,
        responses: otherResponses
    });
    return Object.keys(responses).map((action)=>{
        const result = directivePreview(s, {
            ...d,
            responses: {
                ...otherResponses,
                [x.id]: action
            }
        });
        const after = result.company.org.directives.find((y)=>y.id === x.id);
        const selected = d.responses[x.id] === action;
        const change = result.company.org.trust - without.company.org.trust;
        const reviewInfo = action === 'amend' && after.score !== null ? ' · ' + (after.status === 'open' ? '부결' : '승인') + ' 예상 ' + num(after.score) + '점' : '';
        const value = '신뢰 ' + (change === 0 ? '변동 없음' : delta(change)) + reviewInfo;
        const funding = action === 'amend' && after.reviewFunding ? '<small>' + esc(after.reviewFunding) + '</small>' : '';
        return `<button type="button" class="directive-option" data-response="${action}" data-id="${esc(x.id)}" aria-pressed="${selected}"><span class="directive-option-label"><i aria-hidden="true">${selected ? icon('check', 13) : ''}</i>${responses[action]}</span><span>${esc(candidateSummary(x, after, action))}</span><small>${value}</small>${funding}</button>`;
    }).join('');
}
function combined(s, d) {
    const first = player(s);
    const preview = directivePreview(s, d);
    const next = preview.company;
    const rows = [
        [
            '그룹 신뢰',
            first.org.trust,
            next.org.trust,
            false
        ],
        [
            '연간 투자 한도',
            first.org.budget,
            next.org.budget,
            true
        ],
        [
            '남은 투자 한도',
            first.org.budget - first.org.committed,
            next.org.budget - next.org.committed,
            true
        ],
        [
            '사업부 현금',
            first.cash,
            next.cash,
            true
        ],
        [
            '그룹 현금',
            first.org.treasury,
            next.org.treasury,
            true
        ]
    ];
    const ledger = rows.map(([label, before, after, cash])=>{
        const changed = Math.abs(after - before) > 0.00001;
        const format = cash ? money : num;
        return `<tr><th scope="row">${label}</th><td>${format(before)}</td><td class="${changed ? 'directive-changed' : ''}">${format(after)}${changed ? ` <small>(${delta(after - before)})</small>` : ''}</td></tr>`;
    }).join('');
    const orders = investmentsOf(d);
    let remaining = next.org.budget - next.org.committed;
    const gates = orders.map((kind)=>{
        const cost = kind === 'fab' ? FAB_COST : PACKAGE_COST;
        const name = kind === 'fab' ? '신규 팹' : '패키징 증설';
        if (!preview.allowedInvestments.includes(kind)) return `${name} ${money(cost)} · 한도 초과로 보류`;
        remaining -= cost;
        return `${name} ${money(cost)} · 한도 충족 · 착공 시 잔액 ${money(remaining)}`;
    });
    const gate = gates.join('<br>') || '이번 분기에 선택한 신규 설비 투자가 없습니다.';
    const commitments = activeDirectives(first.org).filter((x)=>d.responses[x.id] || x.status !== 'open').map((x)=>{
        const target = next.org.directives.find((y)=>y.id === x.id);
        const met = (target.status === 'accepted' || target.status === 'revised') && workAchieved(next, target, s.quarterIndex);
        return `<li><b>${esc(x.title)}</b><span>${met ? '기존 집행 기록으로 이번 결산에 이행 반영' : esc(obligation(target))}</span></li>`;
    }).join('');
    const level = trustLevel(next.org);
    return `<section class="directive-impact"><h3>전체 회신안의 예상 효과</h3>
    <p><b>${level.label}</b> · ${level.description}</p>
    <p>지시 접수 직후의 수치입니다. 심사에서는 기초 현금에서 급여·이자·송금 예정액·생산비와 기존 공사비를 우선합니다. 실제 착공과 신뢰 이행 평가는 분기 결산에서 확인하세요.</p><table><thead><tr><th scope="col">항목</th><th scope="col">현재 원장</th><th scope="col">회신 후 예상</th></tr></thead><tbody>${ledger}</tbody></table><div class="directive-investment"><b>투자 승인</b><span>${gate}</span></div>${commitments ? `<ul class="directive-obligations">${commitments}</ul>` : ''}</section>`;
}
function counterpoint(s, x) {
    const c = player(s), previous = s.history.at(-1)?.accounts.sasung, flow = previous?.people;
    switch(x.kind){
        case 'wageCap':
        case 'bonusCap':
            return [
                '제조총괄',
                flow ? `지난 분기 숙련 인력 ${num(flow.skilledHires)}명이 들어오고 ${num(flow.skilledExits)}명이 나갔습니다. 연말 보상안을 정할 때 이 숫자도 같이 보시죠.` : `현재 숙련 인력은 ${num(c.org.workforce.skilled)}명입니다. 보상 조건은 채용과 이직에 반영됩니다.`
            ];
        case 'stockSale':
            {
                const p = x.office?.product ?? 'NAND';
                return [
                    '전략마케팅실장',
                    `${p} 완제품 ${c.ops.inventory[p].toFixed(1)}천 단위가 있습니다. 시장에서 할인 폭을 바꾸며 예상 회수액과 매출총이익을 함께 보시죠.`
                ];
            }
        case 'waferCut':
            return [
                '제조총괄',
                `오늘 줄일 수 있는 건 새 투입입니다. 이미 투입한 NAND 중 ${c.ops.wip.filter((l)=>l.product === 'NAND').reduce((n, l)=>n + l.quantity, 0).toFixed(1)}천 단위는 그대로 완성을 기다립니다.`
            ];
        case 'research':
        case 'researchFocus':
            return [
                '개발담당',
                '연구비가 실제로 집행돼야 진척이 잡힙니다. 과제를 병행하면 같은 연구 인력을 나눠 써야 합니다.'
            ];
        case 'budget':
        case 'package':
            {
                const unpaid = c.ops.projects.reduce((n, p)=>n + Math.max(0, p.total - p.paid), 0);
                return [
                    '제조총괄',
                    `진행 중인 공사의 남은 납부액은 ${money(unpaid)}입니다. 패키징은 준공해야 쓸 수 있고, 처리할 다이가 있어야 출하로 이어집니다.`
                ];
            }
        case 'support':
        case 'transfer':
            return [
                '경영지원총괄',
                `사업부 현금은 ${money(c.cash)}입니다. 회신안별로 남는 현금과 신규 공사비 집행 여력을 아래에서 비교할 수 있습니다.`
            ];
    }
}
function projectNextStep(s, d, x) {
    if (x.kind === 'budget') return '투자·연구 계획에서 사업과 착공 순서를 선택하세요. 그룹은 수정 한도 내에서 첫 공사비를 납부할 수 있는 사업을 심사합니다. 연중 신규 약정 없이 한도만 지키면 신뢰는 그대로입니다.';
    const c = player(s);
    if (workAchieved(c, x, s.quarterIndex)) {
        const evidence = x.kind === 'package' ? '지시 발행 이후의 패키징 납부·가동 기록' : '지시 발행 이후의 연구 진척 기록';
        return evidence + (x.status === 'open' ? '이 목표를 충족했습니다. 수용 회신을 확정하면 이번 결산에 이행으로 기록됩니다.' : '이 목표를 충족했습니다. 이번 결산에 이행으로 기록됩니다.');
    }
    const ops = c.ops;
    if (x.kind === 'package') {
        if (ops.projects.some((p)=>p.kind === 'packaging' && p.ready === null)) return '진행 중인 패키징 증설의 다음 공사비를 기한 내 납부해도 이행됩니다. 투자·연구 계획에서 납부 일정을 확인하세요.';
        if (investmentsOf(d).includes('packaging')) return '이번 분기 계획에 패키징 증설을 선택했습니다. 분기 확정 후 첫 공사비 납부 결과를 확인하세요.';
        return '지시를 수용하면 증설 기한을 약속합니다. 투자·연구 계획에서 HBM 패키징 증설을 직접 선택하고 분기를 확정하세요.';
    }
    if (x.kind === 'research') {
        if (ops.research) return '진행 중인 과제에 연구비를 집행해 추가 진척을 내면 이행됩니다. 투자·연구 계획에서 진척도와 자금 일정을 확인하세요.';
        if (researchesOf(d).length) return '이번 분기에 시작할 연구를 선택했습니다. 분기를 확정하면 연구비 집행과 첫 진척을 확인할 수 있습니다.';
        return '지시를 수용하면 연구 진척을 약속합니다. 투자·연구 계획에서 연구 과제를 직접 선택하고 분기를 확정하세요.';
    }
    return '';
}
export function directiveDialog(s, d, focusedId) {
    const org = player(s).org;
    const active = activeDirectives(org);
    const chosen = org.directives.find((x)=>x.id === focusedId) ?? active.find((x)=>x.status === 'open' && !d.responses[x.id]) ?? active[0] ?? org.directives.at(-1);
    const name = officeText(org.groupName ?? '그룹');
    const terms = chosen ? officeTerms(chosen) : null;
    const title = name + ' 지시 회신';
    const hasWork = Boolean(chosen && s.status === 'playing' && active.some((x)=>x.id === chosen.id) && (chosen.kind === 'budget' || chosen.kind === 'package' || chosen.kind === 'research'));
    const canPlan = hasWork && !workAchieved(player(s), chosen, s.quarterIndex);
    const officeLink = terms && chosen && active.some((x)=>x.id === chosen.id) && s.status === 'playing' ? `<button type="button" class="primary" data-action="directive-work" data-route="${terms.route}" data-product="${esc(chosen.office?.product ?? 'NAND')}">${({
        annual: s.quarterIndex % 4 === 3 ? '연례 보상안 열기' : '본사 보상 일정 보기',
        production: '생산 계획 조정',
        sales: '판매가 검토',
        projects: '연구 계획 열기'
    })[terms.route]}</button>` : '';
    const planner = officeLink || (canPlan ? '<button type="button" class="primary" data-action="invest-plan">투자·연구 계획 열기</button>' : '');
    const foot = `<button type="button" class="${planner ? 'outline' : 'primary'}" data-action="close">경영 화면으로</button>${planner}`;
    if (!chosen) return {
        title,
        body: '<div class="directive-dialog"><p>현재 받은 그룹 지시가 없습니다.</p></div>',
        foot
    };
    const selected = d.responses[chosen.id];
    const editable = chosen.status === 'open' && s.status === 'playing';
    const stateLabel = editable && selected ? '회신안 선택 · 미확정' : statusLabels[chosen.status];
    const listed = active.some((x)=>x.id === chosen.id) ? active : [
        ...active,
        chosen
    ];
    const nav = listed.length > 1 ? '<nav class="directive-nav" aria-label="검토할 지시">' + listed.map((x)=>{
        const badge = x.status === 'open' ? d.responses[x.id] ? '선택됨' : '회신 대기' : statusLabels[x.status];
        return `<button type="button" data-action="directives" data-id="${esc(x.id)}" aria-pressed="${x.id === chosen.id}">${esc(x.title)}<small>${badge}</small></button>`;
    }).join('') + '</nav>' : '';
    const [speaker, reply] = counterpoint(s, chosen);
    const field = active.some((x)=>x.id === chosen.id) && s.status === 'playing' ? `<aside class="office-memo"><strong>${speaker}</strong><p class="office-counter">${esc(reply)}</p></aside>` : '';
    const criteria = terms ? `<div class="directive-next"><p><b>판정 기준</b> ${esc(terms.target)} · ${quarterLabel(chosen.deadline)}</p>${editable ? `<p><b>수정 제안</b> ${esc(terms.alternative)}</p>` : ''}${!editable && !active.some((x)=>x.id === chosen.id) ? '' : `<p>${esc(terms.action)}</p>`}</div>` : '';
    const header = `<div class="directive-caption"><span>${chosen.hard ? '투자 승인 조건' : chosen.office?.optional ? '선택 제안' : '그룹 권고'}</span><span>${quarterLabel(chosen.issued)} 발행 · ${quarterLabel(chosen.deadline)} 기한</span></div><h3 class="directive-title">${esc(chosen.title)} <small>${stateLabel}</small></h3><p class="directive-brief">${esc(directiveDetail(chosen))}</p>`;
    const persisted = chosen.responseNote ? `<p class="directive-official"><b>최근 확정 기록</b> ${esc(chosen.responseNote)}${chosen.reviewFunding ? ' · ' + esc(chosen.reviewFunding) : ''}</p>` : '';
    const choices = editable ? `<fieldset class="directive-choices"><legend>회신안 비교</legend><div>${alternatives(s, d, chosen)}</div></fieldset><div class="directive-draft-note" role="status"><div>${selected ? `<strong>${responses[selected]} 선택</strong> · ` : ''}분기 확정 전까지 회신안을 변경할 수 있습니다. ${silenceCost(chosen) ? '기한 내 무회신 시 신뢰 −' + silenceCost(chosen) + '.' : '거절하거나 답하지 않아도 신뢰 변동은 없습니다.'}</div>${selected ? `<button type="button" data-action="clear-response" data-id="${esc(chosen.id)}">선택 해제</button>` : ''}</div>` : '';
    const recent = org.directives.filter((x)=>!active.some((y)=>y.id === x.id)).slice(-5).reverse();
    const history = recent.length ? `<details class="directive-history"><summary>최근 종료된 지시 ${recent.length}건</summary><ul>${recent.map((x)=>`<li><button type="button" data-action="directives" data-id="${esc(x.id)}"><span>${esc(x.title)} · ${quarterLabel(x.issued)}</span><b>${statusLabels[x.status]}</b></button></li>`).join('')}</ul></details>` : '';
    const nextStep = hasWork && selected !== 'reject' ? `<p class="directive-next"><b>다음 행동</b> ${esc(projectNextStep(s, d, chosen))}</p>` : '';
    const body = `<div class="directive-dialog">${nav}<section class="directive-focus">${header}${criteria}${field}${persisted}${choices}${nextStep}</section>${s.status === 'playing' ? combined(s, d) : ''}${history}</div>`;
    return {
        title,
        body,
        foot
    };
}
