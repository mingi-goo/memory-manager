import { investmentsOf, researchesOf, quarterLabel } from '../engine/types.js';
import { activeResearch } from '../engine/operations.js';
import { FAB_INSTALLMENTS, FAB_RAMP, PACKAGE_INSTALLMENTS, RESEARCH_SPECS } from '../engine/ops-config.js';
import { activeDirectives, officeText, payroll, workforceFactors } from '../engine/organization.js';
import { num, productionEstimate } from './dashboard-controls.js';
import { packagingStatus, packagingSummary } from './operations-forecast.js';
export const names = {
    front: 'DRAM·HBM 전공정',
    nand: 'NAND 전공정',
    package: 'HBM 패키징',
    research: '연구소',
    warehouse: '물류 창고',
    hq: '본사',
    market: '판매·시장',
    construction: '증설 부지'
};
const facilities = Object.keys(names);
const role = {
    front: [
        'make',
        '제조총괄'
    ],
    nand: [
        'make',
        '제조총괄'
    ],
    package: [
        'make',
        '제조총괄'
    ],
    warehouse: [
        'sales',
        '전략마케팅실장'
    ],
    market: [
        'sales',
        '전략마케팅실장'
    ],
    hq: [
        'group',
        '장사지원실'
    ],
    research: [
        'lab',
        '개발담당'
    ],
    construction: [
        'finance',
        '경영지원총괄'
    ]
};
const qname = (q)=>q < 0 ? '취임 전' : quarterLabel(q);
const esc = (v)=>v.replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
const fraction = (used, cap)=>cap > 0 ? 100 * used / cap : 0;
const money = (n)=>num(n, 1) + '억 원';
const button = (action, label, off = false)=>`<button class="camp-action" type="button" data-action="${action}" ${off ? 'disabled' : ''}>${label}</button>`;
const link = (page, label)=>`<button class="camp-action" type="button" data-page="${page}">${label} ›</button>`;
const fact = (label, value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
const projectsAt = (c, line, q)=>c.ops.projects.filter((x)=>x.line === line && x.ready !== null && x.ready <= q);
function capacityAt(c, line, q) {
    return projectsAt(c, line, q).reduce((n, x)=>n + x.units * (x.kind === 'fab' ? FAB_RAMP[Math.min(3, q - x.ready)] : 1), c.ops.baseCapacity[line]);
}
function knownProjectPayment(x) {
    if (x.ready !== null) return 0;
    const parts = x.kind === 'fab' ? FAB_INSTALLMENTS : PACKAGE_INSTALLMENTS;
    return x.paidStages === parts.length - 1 ? x.total - x.paid : x.total * (parts[x.paidStages] ?? 0);
}
export function campusState(s, d, estimate) {
    const c = s.companies[0], q = s.quarterIndex, playing = s.status === 'playing', prev = s.history.at(-1);
    const op = prev?.accounts[c.id]?.ops;
    const starts = estimate?.funded.starts ?? op?.starts ?? {
        DRAM: 0,
        HBM: 0,
        NAND: 0
    };
    const pol = playing ? d.policy : s.decisions.at(-1)?.policy ?? c.policy;
    const labor = workforceFactors(c).capacityFactor;
    const cashLimited = estimate ? estimate.funded.fundingFraction < .99999 : !!op?.notes.some((note)=>note.includes('가용 현금에 맞춰'));
    const line = (key)=>{
        const cap = c.ops.capacity[key], used = key === 'dram' ? starts.DRAM + starts.HBM : starts.NAND;
        const target = key === 'dram' ? pol.dramUtil : pol.nandUtil;
        const label = target === 0 ? '계획 정지' : cashLimited && used + 1e-5 < cap * target / 100 ? '현금 제약' : (playing ? labor < .9999 : used + .05 < cap * target / 100) ? '인력 제약' : target < 100 ? '계획 감산' : '가동 중';
        return {
            cap,
            used,
            target,
            label,
            pct: fraction(used, cap)
        };
    };
    const pack = packagingStatus(s);
    const projects = c.ops.projects, work = projects.filter((x)=>x.ready === null), paid = projects.filter((x)=>x.ready !== null && x.ready > q), newBuildings = projects.filter((x)=>x.ready === q);
    return {
        playing,
        prev,
        op,
        front: line('dram'),
        nand: line('nand'),
        pack: {
            cap: pack.nominal,
            used: pack.used,
            pct: fraction(pack.used, pack.nominal),
            label: pack.reason,
            backlog: pack.queued
        },
        work,
        paid,
        newBuildings,
        unpaid: work.reduce((n, x)=>n + x.total - x.paid, 0),
        payment: work.reduce((n, x)=>n + knownProjectPayment(x), 0),
        research: activeResearch(c.ops),
        directives: activeDirectives(c.org)
    };
}
function pallets(quantity) {
    const count = Math.min(12, Math.ceil(Math.max(0, quantity) / 30));
    return `<span class="camp-pallets" aria-hidden="true">${Array.from({
        length: count
    }, ()=>'<i></i>').join('')}</span>`;
}
function moduleArt(c, key, q) {
    const projects = projectsAt(c, key, q);
    if (!projects.length) return '';
    return `<span class="camp-wings" aria-hidden="true">${projects.slice(0, 4).map(()=>'<i></i>').join('')}${projects.length > 4 ? `<b>+${projects.length - 4}</b>` : ''}</span>`;
}
export function campusMap(s, data, selected, p) {
    const c = s.companies[0], q = s.quarterIndex, investStatus = data.work.length ? `공사 ${data.work.length}건` : data.paid.length ? '납부 완료' : '착공 가능';
    const lastSales = data.prev?.market.sales[c.id]?.[p];
    const tags = {
        front: data.front.label,
        nand: data.nand.label,
        package: data.pack.label,
        research: data.research.length ? `연구 ${data.research.length}건` : '과제 선택',
        warehouse: `${p} ${num(c.ops.inventory[p])}천`,
        hq: data.directives.length ? `지시 ${data.directives.length}건` : '인사·자금',
        market: lastSales === undefined ? '제시가 결정' : `직전 ${num(lastSales, 1)}천 판매`,
        construction: investStatus
    };
    const sites = facilities.map((f)=>{
        const line = f === 'front' ? 'dram' : f === 'nand' ? 'nand' : f === 'package' ? 'packaging' : null;
        const run = f === 'front' ? data.front : f === 'nand' ? data.nand : f === 'package' ? data.pack : null;
        const works = f === 'construction' && data.work.length === 0;
        const actual = run ? Math.min(4, Math.ceil(run.pct / 25)) : 0;
        const light = run ? `<span class="camp-lights" aria-hidden="true">${[
            1,
            2,
            3,
            4
        ].map((n)=>`<i class="${n <= actual ? 'on' : ''}"></i>`).join('')}</span>` : '';
        const alert = run?.label === '현금 제약' || run?.label === '다이 부족' || run?.label === '인력 제약' || run?.label === '설비 포화';
        const newLine = line && data.newBuildings.some((x)=>x.line === line);
        return `<button type="button" class="camp-site ${alert ? 'camp-constrained' : ''}" data-campus-building="${f}" aria-pressed="${f === selected}" aria-controls="campus-inspector" aria-label="${names[f]} · ${tags[f]}">
      <span class="camp-building ${works ? 'camp-empty-site' : ''}"><img src="./assets/campus/${works ? 'vacant' : f}.png" alt="">${line ? moduleArt(c, line, q) : ''}${f === 'warehouse' ? pallets(c.ops.inventory[p]) : ''}${light}</span>
      <span class="camp-sign">${names[f]}</span><span class="camp-status">${newLine ? '새 설비 가동' : run ? `${tags[f]} · ${num(run.pct)}%` : tags[f]}</span></button>`;
    }).join('');
    return `<div class="camp-map" role="group" aria-label="메모리 캠퍼스 시설 지도">${sites}</div>`;
}
function previousRate(s, key) {
    const row = s.history.at(-1), c = s.companies[0], ops = row?.accounts[c.id].ops;
    if (!row || !ops) return '첫 분기 결산 후 공개';
    const cap = capacityAt(c, key, row.q), used = key === 'dram' ? ops.starts.DRAM + ops.starts.HBM : key === 'nand' ? ops.starts.NAND : ops.opening.packageAttempts;
    return `${qname(row.q)} · ${num(used, 1)} / 명목 ${num(cap, 1)}${key === 'packaging' ? '천 스택' : '천 장'} (${num(fraction(used, cap), 1)}%)`;
}
function operatingInfo(s, data, f, p) {
    const c = s.companies[0], key = f === 'front' ? 'dram' : f === 'nand' ? 'nand' : 'packaging', run = f === 'package' ? data.pack : data[f];
    const isPack = f === 'package', base = c.ops.baseCapacity[key], stage = isPack ? '천 스택' : '천 장';
    const figures = (isPack ? '' : fact(data.playing ? '자금 반영 투입 예상' : '최종 실제 투입', num(run.used, 1) + '천 장')) + fact(isPack ? '명목 기준 실제 가동률' : data.playing ? '명목 기준 예상 가동률' : '명목 기준 실가동률', `${num(run.pct, 1)}% · ${run.label}`) + fact('명목 가동 능력', `기존 ${num(base)} + 증설 ${num(run.cap - base, 1)}${stage}/분기`) + (isPack ? '' : fact('생산 지시', `${num(data[f].target)}%`));
    const selected = f === 'nand' ? 'NAND' : f === 'package' ? 'HBM' : p === 'HBM' ? 'HBM' : 'DRAM';
    const wip = c.ops.wip.filter((l)=>l.product === selected);
    const recentMix = s.decisions.slice(-3).map((decision)=>num(decision.policy.hbmMix) + '%').join(' → ');
    const history = recentMix && isPack ? `<p>직전 최대 3개 결산의 HBM 배분 ${recentMix}. 입고 다이는 과거 전공정 투입분입니다.</p>` : '';
    const info = `${isPack && !data.playing ? packagingSummary(s) : ''}<dl class="camp-facts">${figures}</dl><p class="camp-small">${data.playing ? '최근 결산' : '마지막 결산'} 실가동 · ${previousRate(s, key)}</p>
    <details class="camp-more"><summary>${selected} 공정 원장 · WIP ${wip.length}건</summary>${history}
    ${wip.map((l)=>`<p>${qname(l.start)} ${l.stage === 'packaging' ? '패키징' : '전공정'} → ${qname(l.due)} · ${num(l.quantity, 1)}천 ${l.product === 'HBM' ? l.stage === 'frontEnd' ? '다이' : '스택' : '단위'} · 수율 ${num(l.yieldAtStart * 100, 1)}%</p>`).join('') || '<p>현재 공정 중인 로트가 없습니다.</p>'}</details>`;
    const reasons = {
        '현금 제약': `가동 지시를 채우기엔 생산 자금이 부족합니다. ${data.playing ? '예상 판매대금이 달라지면 실제 투입량도 변합니다.' : '이 분기의 웨이퍼 투입을 현금에 맞춰 줄였습니다.'}`,
        '인력 제약': '현재 인원으로 운영할 수 있는 설비만 가동합니다.',
        '계획 정지': '이번 신규 투입을 멈추는 계획입니다. 기존 WIP는 예정대로 완성됩니다.',
        '계획 감산': '설정한 가동률만큼 투입합니다. 남은 설비에도 고정비가 발생합니다.',
        '다이 부족': '패키징에 도착한 다이가 설비보다 적습니다. 이전 분기의 HBM 웨이퍼 배분을 확인하세요.',
        '설비 없음': '설치된 패키징 설비가 없습니다.',
        '설비 포화': `투입을 마친 뒤 ${num(data.pack.backlog, 1)}천 스택 분량의 다이가 남았습니다. 패키징 능력을 비교해 보세요.`,
        '가동 중': isPack ? '도착한 다이를 적층 중입니다. 패키징을 마친 양품은 다음 분기에 입고됩니다.' : '생산 지시에 따라 웨이퍼를 투입합니다. 일반 메모리는 두 분기 뒤부터 입고됩니다.'
    };
    return {
        info,
        advice: reasons[run.label]
    };
}
function warehouse(s, data, p) {
    const c = s.companies[0], op = data.op, prev = data.prev, lastSale = prev?.market.sales[c.id][p] ?? 0;
    const unit = p === 'HBM' ? '천 스택' : '천 단위';
    const stock = c.ops.inventory[p], cover = lastSale > .00001 ? `${num(stock / lastSale, 1)}분기분` : '환산 불가';
    const lastLedger = op && prev ? `<p class="camp-ledger"><b>${qname(prev.q)} 재고 원장</b><span>기초 ${num(op.opening.inventoryBefore[p], 1)} + 입고 ${num(op.completed[p], 1)} − 판매 ${num(lastSale, 1)} = 기말 ${num(prev.accounts[c.id].inventory[p], 1)}</span></p>` : '<p class="camp-small">첫 결산 후 기초재고·입고·출고 원장이 표시됩니다.</p>';
    const facts = fact('판매 가능 재고', num(stock, 1) + unit) + fact('직전 1분기 판매량 환산', cover) + fact('재고 장부원가', money(c.ops.inventoryValue[p])) + fact('이번 완제품 입고', num(c.ops.opening.completed[p], 1) + unit);
    return {
        info: `<dl class="camp-facts">${facts}</dl>${lastLedger}<p class="camp-small">판매속도는 마지막 결산의 판매량을 기준으로 환산합니다.</p>`,
        advice: `${p} 완제품이 ${num(stock, 1)}${unit} 있습니다. 제시가를 바꿔 판매량과 회수 현금을 비교하세요.`
    };
}
function construction(s, d, data) {
    const c = s.companies[0], q = s.quarterIndex;
    const progress = c.ops.projects.slice().reverse().map((x)=>{
        const rate = fraction(x.paid, x.total), ready = x.ready !== null && x.ready <= q;
        const state = ready ? `${qname(x.ready)} 가동` : x.ready !== null ? `납부 완료 · ${qname(x.ready)} 가동` : `공사 중 · 다음 납부 ${money(knownProjectPayment(x))}`;
        return `<li><b>${x.kind === 'fab' ? '전공정 팹' : '패키징'} +${num(x.units)}</b><span>${state}</span><small>납부 ${money(x.paid)} / ${money(x.total)}${x.delay ? ` · 누적 지연 ${x.delay}분기` : ''}</small><progress value="${rate}" max="100" aria-label="납부율"></progress></li>`;
    }).join('');
    const newChoice = investmentsOf(d).map((k)=>k === 'fab' ? '전공정 팹' : 'HBM 패키징').join(' · ') || '없음';
    return {
        info: `<dl class="camp-facts">${fact('공사 중', data.work.length + '건')}${fact('남은 납부 약정', money(data.unpaid))}${fact(data.playing ? '이번 도래 납부액' : '차기 예정 납부액', money(data.payment))}${fact('현금 잔액', money(c.cash))}</dl>
    ${data.playing ? `<p class="camp-small">이번 착공 제안 · ${newChoice}</p>${button('invest-plan', '투자·연구안 결정')}` : ''}
    <details class="camp-more" open><summary>부지별 납부·가동 ${c.ops.projects.length}건</summary><ul class="camp-projects">${progress}</ul></details>`,
        advice: data.work.length ? `진행 중인 공사 ${data.work.length}건의 다음 분할금은 ${money(data.payment)}입니다. 납부를 마친 설비는 다음 분기부터 가동합니다.` : '새 시설을 착공하면 분할 납부 뒤 가동 능력이 늘어납니다.'
    };
}
function research(s, d, data) {
    const o = s.companies[0].ops;
    const tracks = data.research.map((x)=>`<li><b>${RESEARCH_SPECS[x.kind].title}</b><span>진척 ${num(100 * x.progress / x.target)}% · 집행 ${money(x.paid)}</span><progress value="${x.progress}" max="${x.target}" aria-label="연구 진척"></progress></li>`).join('');
    const lastSpent = data.op?.researchSpending ?? [], newTech = lastSpent.filter((t)=>t.completed);
    return {
        info: `<dl class="camp-facts">${Object.entries(o.tech).map(([k, v])=>fact(RESEARCH_SPECS[k].title, `${v}단계`)).join('')}${fact('이번 선택', researchesOf(d).length + '건')}</dl>
    ${newTech.length ? `<p class="camp-small">직전 완료 · ${newTech.map((t)=>RESEARCH_SPECS[t.kind].title).join(' · ')}</p>` : ''}
    ${tracks ? `<ul class="camp-projects">${tracks}</ul>` : '<p class="camp-small">현재 진행 중인 연구가 없습니다.</p>'}${data.playing ? button('invest-plan', '연구 과제 선택') : ''}${link('investment', '연구·투자 원장')}`,
        advice: data.research.length ? '기술 개발은 예산과 연구 인력이 함께 필요합니다. 각 과제에 집행한 금액을 확인하세요.' : '공정 수율과 HBM 적층 수율을 연구할 수 있습니다. 기술 완성은 이후 새로 투입하는 로트부터 적용됩니다.'
    };
}
function headquarters(s, d, data) {
    const c = s.companies[0], q = s.quarterIndex;
    const priority = [
        ...data.directives
    ].sort((a, b)=>Number(b.status === 'open' && !d.responses[b.id]) - Number(a.status === 'open' && !d.responses[a.id]) || Number(a.kind === 'budget') - Number(b.kind === 'budget') || a.deadline - b.deadline);
    const detail = priority[0]?.detail ?? '';
    const voice = detail.match(/“[^”]+”/u)?.[0] ?? detail.match(/^.*?[.!?](?=\s|$)/u)?.[0] ?? detail;
    const notices = priority.map((m)=>`<button class="camp-message" type="button" ${data.playing ? `data-action="directives" data-id="${esc(m.id)}"` : 'data-page="inbox"'}><strong>${esc(officeText(m.title))}</strong><span>${qname(m.deadline)}까지 · ${m.status === 'open' ? d.responses[m.id] ? '회신안 선택' : '회신 대기' : '이행 중'}</span></button>`).join('');
    return {
        info: `<dl class="camp-facts">${fact('그룹 신뢰', num(c.org.trust) + ' / 100')}${fact('분기 급여', money(payroll(c)))}${fact('인원', c.org.workforce ? num(c.org.workforce.headcount) + '명' : '기록 없음')}${fact('연간 승인 한도', money(c.org.budget))}</dl>
    ${notices}${q % 4 === 3 && data.playing ? button('annual', '연간 임금·성과급 결정') : ''}${link('inbox', '인사·그룹 원장')}`,
        advice: voice ? officeText(voice) : '임금 협상과 성과급은 매년 4분기에 결정합니다.'
    };
}
export function campusInspector(s, d, data, f, p, controls) {
    const selected = f === 'front' || f === 'nand' || f === 'package' ? operatingInfo(s, data, f, p) : f === 'warehouse' ? warehouse(s, data, p) : f === 'hq' ? headquarters(s, d, data) : f === 'research' ? research(s, d, data) : f === 'construction' ? construction(s, d, data) : {
        info: '',
        advice: `${p}의 과거 공급선 재주문과 새로 경쟁하는 주문이 함께 판매량을 결정합니다. 예상치와 업계 결산을 비교하세요.`
    };
    const [portrait, title] = role[f];
    return `<aside id="campus-inspector" tabindex="-1" class="camp-inspector" aria-label="${names[f]} 운영 패널">
  <header><span>선택 시설</span><h2>${names[f]}</h2><img src="./assets/campus/${f}.png" alt=""></header>
  <div class="camp-advisor"><img src="./assets/campus/portrait-${portrait}.png" alt=""><div><b>${title}</b><p>${esc(selected.advice)}</p></div></div>
  ${selected.info}${controls}</aside>`;
}
