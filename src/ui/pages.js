import { actualPriceStrip, marketBalance, rivalPrices } from './market-insight.js?v=0.9.1';
import { campaignScore } from './end-score.js?v=0.9.1';
import { finalScorecard } from './scorecard.js?v=0.9.1';
import { quarterLabel, investmentsOf, researchesOf } from '../engine/types.js?v=0.9.1';
import { activeResearch, openOps, researchTerms } from '../engine/operations.js?v=0.9.1';
import { forecastMarket, productQualification, projectSales } from '../engine/market.js?v=0.9.1';
import { RIVAL_PROFILES } from '../engine/rival-planning.js?v=0.9.1';
import { rivalWatch } from './rival-watch.js?v=0.9.1';
import { priceControls, productTabs, supplyControls, productionEstimate } from './dashboard-controls.js?v=0.9.1';
import { directivePreview } from './directives.js?v=0.9.1';
import { packagingSummary } from './operations-forecast.js?v=0.9.1';
import { constructionTrack, progressBar, progressRow, projectTracks, researchTrack, rolloutNotice } from './project-progress.js?v=0.9.1';
import { activeDirectives, officeText, trustLevel, directiveDetail, outstandingAwards, isAnnualQuarter, payroll } from '../engine/organization.js?v=0.9.1';
import { FAB_COST, PACKAGE_COST, RESEARCH_SPECS, FAB_INSTALLMENTS, PACKAGE_INSTALLMENTS, FACTORY, MAX_TECH, TECH_EFFECT } from '../engine/ops-config.js?v=0.9.1';
const PRODUCTS = [
    'DRAM',
    'HBM',
    'NAND'
];
const labels = {
    yield: '공정 수율 개선',
    stack: 'HBM 적층 공정',
    nand: 'NAND 공정 개발',
    fab: 'DRAM 팹 신설',
    packaging: 'HBM 패키징 증설'
};
const esc = (value)=>officeText(String(value ?? '')).replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c] ?? c);
const numeric = (value, digits = 1)=>Number.isFinite(value) ? value.toLocaleString('ko-KR', {
        maximumFractionDigits: digits
    }) : '—';
const cash = (n)=>`${numeric(n, 1)}억 원`;
const amount = (n)=>numeric(n, 1);
const pct = (n)=>`${numeric(n, 1)}%`;
const product = (p)=>`<span class="mm-product" style="--prod-color:var(--mm-${p.toLowerCase()})">${p}</span>`;
const chip = (label, style = '')=>`<span class="mm-chip ${style}">${esc(label)}</span>`;
const date = (q)=>q < 0 ? '취임 전' : quarterLabel(q);
const title = (name, desc, q)=>`<header class="mm-heading"><div><h1>${esc(name)}</h1><p>${esc(desc)}</p></div><span class="mm-date">${date(q)}</span></header>`;
const box = (name, body, aside = '')=>`<section class="mm-box"><div class="mm-box-head"><h2>${esc(name)}</h2>${aside}</div>${body}</section>`;
const help = (s)=>`<p class="mm-help">${esc(s)}</p>`;
const note = (s)=>`<p class="mm-note">${esc(s)}</p>`;
const empty = (s)=>`<p class="mm-empty">${esc(s)}</p>`;
const kv = (name, value)=>`<div class="mm-kv"><span>${esc(name)}</span><strong class="mm-value">${esc(value)}</strong></div>`;
const facts = (rows)=>`<div class="mm-facts">${rows.map(([label, val])=>`<div class="mm-fact"><small>${esc(label)}</small><strong class="mm-value">${esc(val)}</strong></div>`).join('')}</div>`;
const table = (cols, rows, wide = false)=>`<div class="mm-table-scroll" tabindex="0" role="region" aria-label="${esc(cols.join(', '))} 표"><table class="mm-table ${wide ? 'mm-table--wide' : ''}"><thead><tr>${cols.map((c)=>`<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r)=>`<tr>${r.map((cell, i)=>i === 0 ? `<td>${cell}</td>` : `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const picker = (field, value, text, picked, disabled = false)=>`<button type="button" class="mm-btn" aria-pressed="${picked}" data-select="${esc(field)}" data-value="${esc(value)}" ${disabled ? 'disabled' : ''}>${esc(text)}</button>`;
function production(s, d, focus) {
    const c = s.companies[0], o = c.ops, q = s.quarterIndex;
    const stock = table([
        '제품',
        '현재 완제품',
        '재고 장부원가'
    ], PRODUCTS.map((p)=>[
            product(p),
            amount(o.inventory[p]) + (p === 'HBM' ? '천 스택' : '천 단위'),
            cash(o.inventoryValue[p])
        ]));
    const inventory = box('판매 가능 재고', stock + (s.status === 'playing' ? '' : packagingSummary(s)));
    const lots = o.wip.slice().sort((a, b)=>a.due - b.due);
    const wip = box('공정 중인 로트', lots.length ? `<details><summary>${lots.length}개 로트 일정·원가</summary>${table([
        '제품',
        '공정',
        '투입 시점',
        '완료 예정',
        '완료 수량',
        '수율',
        '공정 세대',
        '누적원가'
    ], lots.map((l)=>[
            product(l.product),
            l.stage === 'packaging' ? '패키징' : '전공정',
            date(l.start),
            date(l.due),
            amount(l.quantity) + (l.product === 'HBM' ? l.stage === 'frontEnd' ? '천 다이' : '천 스택' : '천 단위'),
            pct(l.yieldAtStart * 100),
            String(l.generation),
            cash(l.cost)
        ]), true)}</details>` : empty('현재 생산 중인 로트가 없습니다.'));
    let controls = '';
    if (s.status === 'playing') {
        const offers = projectSales(s, d.policy.sales);
        const estimate = productionEstimate(s, d, offers);
        const comparison = table([
            '제품',
            '자금 반영 투입 (천 장)',
            '이번 투입분 예상 산출',
            '예상 매출총이익',
            '판매 후 재고 (천 단위)'
        ], PRODUCTS.map((p)=>[
                product(p),
                amount(estimate.funded.starts[p]),
                amount(estimate.funded.expected[p]) + (p === 'HBM' ? '천 스택분' : '천 단위'),
                cash(offers[p].grossProfit),
                amount(offers[p].remaining)
            ]), true);
        controls = productTabs(focus) + supplyControls(s, d, focus, estimate) + priceControls(s, d, offers, projectSales(s, c.policy.sales), focus) + `<details class="mm-box"><summary>전 제품 투입·판매 계획 비교</summary>${comparison}${note('HBM 예상 산출은 이번 웨이퍼의 다이를 현재 수율로 모두 패키징했을 때의 스택 수입니다. 실제 입고 시점과 수량은 위 전망에서 확인하세요.')}</details>`;
    }
    return title('생산·판매', '제품별 웨이퍼 투입과 완제품 제시가를 결정합니다.', q) + `<div class="desk-secondary">${controls}${inventory}${wip}</div>`;
}
function market(s, d, focus) {
    const q = s.quarterIndex, w = s.world, last = s.history.at(-1)?.market, rows = s.history.map((h)=>h.market);
    const offers = s.status === 'playing' ? projectSales(s, d.policy.sales) : null;
    const plan = offers ? {
        policy: d.policy,
        starts: productionEstimate(s, d, offers).funded.starts
    } : undefined;
    const pricing = offers ? priceControls(s, d, offers, projectSales(s, s.companies[0].policy.sales), focus) : '';
    const actual = productTabs(focus) + box('시장 거래가격', actualPriceStrip(s, focus)) + pricing + box('제품별 수급', marketBalance(s, focus, d.policy.sales));
    const predictions = s.status === 'playing' ? forecastMarket(w, s.companies, q, d.policy.sales, plan).filter((f)=>f.q > q && f.q < s.campaignLength) : [];
    const forecast = box('향후 기준가격 전망', predictions.length ? table([
        '분기',
        ...PRODUCTS
    ], predictions.map((f)=>[
            date(f.q),
            ...PRODUCTS.map((p)=>`${numeric(f.prices[p], 2)} <span class="mm-small">(${numeric(f.low[p], 2)}~${numeric(f.high[p], 2)})</span>`)
        ]), true) + note('각 칸은 기준 전망과 약세~강세 범위입니다. 자사는 이번 투입안과 기존 다이의 패키징 순서를 반영합니다. 이후 같은 가동률과 경쟁사의 직전 호가를 가정합니다.') : empty('남은 캠페인 분기의 가격 전망이 없습니다.'));
    const brandRows = s.companies.flatMap((c)=>{
        const brand = last?.brandSales[c.id];
        const entry = c.entryStage === 0 ? '준비 단계' : c.entryStage === 1 ? '범용 인증' : c.entryStage === 2 ? '모바일 인증' : '고급 제품 인증';
        const action = c.active ? `DRAM ${pct(c.policy.dramUtil)} · NAND ${pct(c.policy.nandUtil)}` : '진입 준비';
        const isNew = c.id === 'hmtc' || c.id === 'gxmt';
        const stopped = c.id === 'sasung' && s.status === 'insolvent';
        const state = stopped ? '영업 중단' : c.active ? isNew ? entry : '가동 중' : isNew && c.entryStage === 0 ? '진입 준비' : '영업 중단';
        const group = c.org.groupName ? `<br><span class="mm-small">${esc(c.org.groupName)} · ${esc(c.org.posture)}</span>` : '';
        const building = c.ops.projects.filter((x)=>x.ready === null);
        const publicProject = building.length ? building.map((x)=>`${x.kind === 'fab' ? '팹' : '패키징'} · ${date(q + (x.kind === 'fab' ? FAB_INSTALLMENTS.length : PACKAGE_INSTALLMENTS.length) - x.paidStages)}`).join('<br>') : '—';
        const one = [
            esc(c.name) + group,
            esc(state),
            esc(c.active && !stopped ? action : '—'),
            publicProject,
            ...PRODUCTS.map((p)=>brand ? amount(brand[p]) : '—')
        ];
        if (c.id !== 'kynix') return [
            one
        ];
        return [
            one,
            [
                'Liquidigm',
                'Kynix 자회사',
                'SSD 영업',
                '그룹 공용',
                ...PRODUCTS.map((p)=>last?.brandSales.liquidigm ? amount(last.brandSales.liquidigm[p]) : '—')
            ]
        ];
    });
    const priorities = {
        kynix: 'HBM 선점과 패키징 증설, Liquidigm을 통한 기업용 SSD 판매',
        nanocron: '이익률과 현금 확보, 채산성 악화 시 조기 감산',
        hioxia: 'NAND 원가 절감과 대량 공급',
        hmtc: '단계별 보조금으로 NAND 양산 확대와 저가 수주',
        gxmt: 'DRAM 인증과 양산을 거쳐 HBM 진입 시도'
    };
    const strategies = s.companies.filter((c)=>RIVAL_PROFILES[c.id]).map((c)=>[
            esc(c.name),
            RIVAL_PROFILES[c.id].horizon + '분기',
            priorities[c.id]
        ]);
    const competitors = box('공급사와 브랜드 출하', table([
        '회사·브랜드',
        '시장 상태',
        '직전 생산정책',
        '진행 공사·가동 예정',
        ...PRODUCTS
    ], brandRows, true) + note('출하량은 브랜드별 외부 판매입니다. Liquidigm의 NAND 출하량은 Kynix의 재고에서 배정됩니다.') + '<details><summary>경쟁사별 투자 성향과 전망 기간</summary>' + table([
        '회사',
        '전망 기간',
        '운영 전략'
    ], strategies, true) + '</details>');
    const eventRows = w.events.filter((e)=>e.announced <= q && e.end >= q).map((e)=>[
            esc(e.title),
            q < e.start ? '예고' : '진행 중',
            date(e.start),
            date(e.end),
            esc(e.description)
        ]);
    const events = box('시장 사건', eventRows.length ? table([
        '사건',
        '상태',
        '시작',
        '마지막 적용',
        '영향'
    ], eventRows, true) : empty('현재 예고되었거나 적용 중인 시장 사건이 없습니다.'));
    const records = rows.length ? `<details><summary>분기별 시장 원장 펼치기 · ${rows.length}분기</summary>${table([
        '분기',
        '제품',
        '실제 ASP',
        '수요',
        '생산',
        '판매 제시',
        '실제 판매',
        '재고'
    ], rows.slice().reverse().flatMap((r)=>PRODUCTS.map((p)=>[
                date(r.q),
                p,
                r.noTrades.includes(p) ? '거래 없음' : numeric(r.prices[p], 2),
                amount(r.demand[p]),
                amount(r.supply[p]),
                amount(r.offered[p]),
                amount(r.sold[p]),
                amount(r.inventory[p])
            ])), true)}</details>` : empty('첫 분기 결산 후 실제 거래 내역이 쌓입니다.');
    return title('시장 정보', '제품별 수급과 경쟁사의 공급 계획을 확인합니다.', q) + actual + rivalPrices(s) + box('경쟁사 동향', rivalWatch(s)) + forecast + competitors + events + box('시장 이력', records);
}
const facilityCost = (kind)=>kind === 'fab' ? FAB_COST : PACKAGE_COST;
const facilityList = (d)=>investmentsOf(d).map((k)=>labels[k]).join(' · ');
const researchList = (d)=>researchesOf(d).map((k)=>RESEARCH_SPECS[k].title).join(' · ');
function investmentBudget(s, d) {
    const current = s.companies[0].org;
    const preview = directivePreview(s, d);
    const proposed = preview.company.org;
    const mandate = activeDirectives(current).find((m)=>m.kind === 'budget');
    const review = mandate ? proposed.directives.find((m)=>m.id === mandate.id) : undefined;
    const amended = mandate?.status === 'open' && d.responses[mandate.id] === 'amend';
    const verdict = amended ? review?.status === 'revised' ? '수정안 승인 예상' : '수정안 부결 예상 · 기존 한도 적용' : '';
    return {
        current,
        proposed,
        remaining: proposed.budget - proposed.committed,
        allowed: preview.allowedInvestments,
        mandate,
        verdict
    };
}
function budgetOverview(s, d) {
    const budget = investmentBudget(s, d);
    const figures = facts([
        [
            '현재 연간 승인 한도',
            cash(budget.current.budget)
        ],
        [
            '현재 승인 잔액',
            cash(budget.current.budget - budget.current.committed)
        ],
        [
            '회신 반영 예상 잔액',
            cash(budget.remaining)
        ],
        [
            '선택 설비 착공 후 예상 잔액',
            cash(budget.remaining - budget.allowed.reduce((sum, k)=>sum + facilityCost(k), 0))
        ]
    ]);
    const m = budget.mandate;
    const details = m ? `<button type="button" class="mm-text-link" data-action="directives" data-id="${esc(m.id)}">장사지원실 투자 한도 지시 보기</button>` : '';
    const review = budget.verdict ? note(budget.verdict + ' · 예상 연간 한도 ' + cash(budget.proposed.budget)) : '';
    return figures + review + details;
}
function facilityOptions(s, d, compact = false) {
    const q = s.quarterIndex, tracks = projectTracks(s, d);
    return [
        'fab',
        'packaging'
    ].map((kind)=>{
        const fab = kind === 'fab', cost = fab ? FAB_COST : PACKAGE_COST;
        const schedule = fab ? FAB_INSTALLMENTS : PACKAGE_INSTALLMENTS;
        const orders = investmentsOf(d), selected = orders.includes(kind);
        const ready = q + schedule.length;
        const delivery = fab ? `첫 웨이퍼 ${date(ready)} · 일반 DRAM ${date(ready + FACTORY.frontEndLead)} · HBM ${date(ready + FACTORY.frontEndLead + FACTORY.packageLead)}` : `패키징 투입 ${date(ready)} · 첫 완제품 ${date(ready + FACTORY.packageLead)}`;
        const requested = selected ? orders : [
            ...orders,
            kind
        ];
        const hypothetical = investmentBudget(s, {
            ...d,
            investments: requested,
            investment: requested[0]
        });
        const prior = requested.slice(0, requested.indexOf(kind)).filter((k)=>hypothetical.allowed.includes(k));
        const before = hypothetical.remaining - prior.reduce((sum, k)=>sum + facilityCost(k), 0);
        const allowed = hypothetical.allowed.includes(kind);
        const gate = allowed ? `그룹 한도 충족 예상 · 이 설비 착공 직후 잔액 ${cash(before - cost)}` : `한도 초과로 착공 보류 예상 · ${cash(Math.max(0, cost - before))} 부족`;
        const approval = s.status === 'playing' ? `<p class="${allowed ? 'mm-approved-note' : 'mm-budget-note'}">${hypothetical.verdict ? esc(hypothetical.verdict) + '<br>' : ''}${esc(gate)}</p>` : '';
        const installments = compact ? '' : `<details><summary>예정 지급액</summary>${table([
            '분기',
            '지급액'
        ], schedule.map((part, i)=>[
                date(q + i),
                cash(cost * part)
            ]))}</details>`;
        return `<div class="mm-decision ${selected ? 'mm-picked' : ''}"><h3>${esc(labels[kind])}</h3>
      <p>총 ${cash(cost)} <span class="mm-small">· ${schedule.length}분기</span></p>
      <p class="mm-small">첫 지급액 ${cash(cost * schedule[0])}</p>
      ${compact ? '' : `<p class="mm-small">${delivery}</p>`}${installments}
      ${approval}
      <div class="mm-actions">${picker('investment', kind, selected ? '착공안 선택 해제' : '착공안 추가', selected, s.status !== 'playing')}</div>
      ${tracks.filter((t)=>t.kind === kind).map((t)=>progressRow(t, 'card')).join('')}</div>`;
    }).join('');
}
function researchOptions(s, d, compact = false) {
    const o = s.companies[0].ops, tracks = projectTracks(s, d);
    const density = (p)=>pct(100 * TECH_EFFECT.bitsPerLevel[p]);
    return [
        'yield',
        'stack',
        'nand'
    ].map((kind)=>{
        const spec = researchTerms(o, kind), capped = o.tech[kind] >= MAX_TECH, selected = researchesOf(d).includes(kind);
        const current = activeResearch(o).find((r)=>r.kind === kind);
        const locked = !!current, label = capped ? '최고 단계' : locked ? '같은 과제 진행 중' : selected ? '연구안 선택 해제' : '연구안 추가';
        const effect = kind === 'stack' ? `신규 패키징 세대 +1 · 고급 HBM 인증 경쟁력 향상 · 적층 수율 +${numeric(TECH_EFFECT.stackYieldPerLevel * 100)}%p (상한 ${pct(TECH_EFFECT.maximumStackYield * 100)})` : `${kind === 'yield' ? 'DRAM·HBM 다이' : 'NAND'} 신규 공정 세대 +1 · 초기 대비 웨이퍼당 산출량 ${kind === 'yield' ? 'DRAM +' + density('DRAM') + ', HBM 다이 +' + density('HBM') : 'NAND +' + density('NAND')} · 기준 수율 +${numeric(TECH_EFFECT.incumbentYieldPerLevel * 100)}%p (인력·상한 적용)`;
        const qualification = productQualification(s.companies, s.companies[0], kind === 'yield' ? 'DRAM' : kind === 'stack' ? 'HBM' : 'NAND');
        const cost = current?.total ?? spec.cost, duration = current?.minQuarters ?? spec.minQuarters;
        const limits = capped ? '' : compact ? `<p class="mm-small">총 ${cash(cost)} · 단독 최소 ${duration}분기</p>` : kv('연구 예산', cash(cost)) + kv('단독 수행 최소 기간', duration + '분기');
        const funding = current ? `잔여 연구비 ${cash(cost - current.paid)}` : `착수 필요액 ${cash(cost / duration)}`;
        const review = !current || current.reviewed === false ? ` · 1분기 지연 확률 ${pct(100 * spec.delayRisk)}` : '';
        const risk = capped ? '' : `<p class="mm-small">${funding}${review}</p>
      <p class="mm-small">완료 후 고객 인증 ${spec.qualificationQuarters}분기 · 초기 수율 −${numeric(spec.initialLoss * 100)}%p, 다음 분기 절반, 3분기째 정상화</p>`;
        const rollout = rolloutNotice(o, kind);
        return `<div class="mm-decision ${selected ? 'mm-picked' : ''}"><h3>${esc(spec.title)}</h3>
      <p class="mm-small">현재 기술 ${o.tech[kind]} / ${MAX_TECH}단계</p>${limits}${risk}
      ${capped ? '' : `<p class="mm-small">${esc(effect)}</p>`}
      <p class="mm-small">당사 인증 ${qualification.generation}세대 · 업계 최고 ${qualification.frontier}세대 · 입찰 가능 수요 ${pct(100 * qualification.eligibleDemand)}</p>
      ${rollout ? `<p class="mm-small"><b>${rollout}</b></p>` : ''}
      <div class="mm-actions">${picker('research', kind, label, selected, s.status !== 'playing' || locked || capped)}</div>
      ${tracks.filter((t)=>t.kind === kind).map((t)=>progressRow(t, 'card')).join('')}</div>`;
    }).join('');
}
function selectedWork(_s, d) {
    return facts([
        [
            '설비 착공 신청 순서',
            facilityList(d) || '선택 없음'
        ],
        [
            '연구 착수 신청 순서',
            researchList(d) || '선택 없음'
        ]
    ]);
}
export function investmentDialog(s, d) {
    const body = `<div class="mm-page mm-investment-dialog">
    ${selectedWork(s, d)}
    ${help('복수 선택 후 분기를 확정하세요. 기존 공사비를 낸 뒤 설비는 선택 순서대로 착공합니다. 서로 다른 연구는 연구 인력을 나누어 병행합니다.')}
    <section><h3>설비 착공</h3>${budgetOverview(s, d)}
    <div class="mm-grid">${facilityOptions(s, d, true)}</div></section>
    <section><h3>연구 착수</h3>${note('진척률 50% 이후 시제품을 한 번 검증합니다. 재검증에는 1분기가 더 걸리며 총연구비는 같습니다. 새 세대 인증 전에는 기존 인증으로 입찰합니다.')}
    <div class="mm-grid3">${researchOptions(s, d, true)}</div></section></div>`;
    return {
        title: '설비 투자와 기술 연구',
        body,
        foot: '<button type="button" class="primary" data-action="close">선택 내용 확인</button>'
    };
}
function investment(s, d) {
    const c = s.companies[0], q = s.quarterIndex, ops = c.ops;
    const fiscal = box('투자 여력', budgetOverview(s, d) + kv('현재 사업부 현금', cash(c.cash)));
    const draft = box('이번 분기 계획', selectedWork(s, d) + note('팹과 패키징을 각각 한 건씩 함께 신청할 수 있습니다. 먼저 선택한 설비부터 승인 한도와 첫 지급액을 확인합니다. 순서를 바꾸려면 해제한 뒤 다시 선택하세요.'));
    const spending = box('설비 투자안', `<div class="mm-grid">${facilityOptions(s, d)}</div>` + note('새 설비는 총사업비만큼 연간 승인 잔액이 필요합니다. 기존 공사 분할금을 먼저 지급하며, 남은 현금으로 첫 지급액을 낼 수 있을 때 착공합니다. 승인된 공사는 새 투자와 함께 이어갈 수 있습니다.'));
    const projectRows = ops.projects.map((p)=>{
        const stages = p.kind === 'fab' ? FAB_INSTALLMENTS.length : PACKAGE_INSTALLMENTS.length;
        const ready = p.ready ?? q + stages - p.paidStages;
        const status = p.ready === null ? `${p.paidStages} / ${stages}회 납부` : p.ready > q ? '준공 · 가동 대기' : '가동';
        const track = constructionTrack(p, q);
        return [
            esc(labels[p.kind]),
            date(p.started),
            `${status} · ${track.percent}%${progressBar(track)}`,
            cash(p.paid),
            cash(Math.max(0, p.total - p.paid)),
            date(ready),
            p.delay + '분기'
        ];
    });
    const projects = box('건설 및 투자 약정', projectRows.length ? table([
        '사업',
        '착공',
        '상태',
        '납부 누계',
        '잔여 약정',
        '가동 예정·실적',
        '누적 지연'
    ], projectRows, true) + note('가동 예정일은 남은 공사비를 제때 지급했을 때의 일정입니다. 지급이 밀린 분기만큼 투자와 첫 출하가 늦어집니다.') : empty('진행 중인 설비 투자가 없습니다.'));
    const research = box('기술 연구', `<div class="mm-grid3">${researchOptions(s, d)}</div>` + note('진척률 50% 이후 시제품을 한 번 검증합니다. 재검증 분기에는 해당 연구비를 다음 분기로 미루고 진척률을 유지합니다. 새 세대 인증이 끝날 때까지 기존 인증으로 입찰합니다.') + note('한 번에 서로 다른 과제 3종을 연구할 수 있습니다. 설비 투자와 기존 연구비를 반영한 뒤 예산이 있는 과제부터 신청 순서대로 시작합니다. 병행 과제는 연구 인력을 나눕니다. 연구 완료 후 신규 로트에 새 세대와 수율을 적용하며 진행 중인 로트는 투입 당시 사양으로 완성됩니다.') + note('공정이 뒤처지면 판매 가능한 고객군이 줄어듭니다. 시장 정보에서 제품별 판매 자격을 확인하세요. 후발업체는 수율·생산 경험과 공정 연구 수준에 따라 범용에서 모바일·고급 제품으로 진입합니다.'));
    return title('투자·연구', '생산능력을 늘리고 공정 수율을 개선합니다.', q) + `<div class="mm-grid">${draft}${fiscal}</div>` + spending + projects + research;
}
const directiveStatus = {
    open: '응답 대기',
    accepted: '수용',
    revised: '수정안 채택',
    rejected: '거절',
    met: '이행 완료',
    missed: '미이행',
    expired: '만료'
};
const replyLabels = {
    accept: '수용',
    amend: '수정안 제출',
    reject: '거절'
};
function inbox(s, d) {
    const c = s.companies[0], org = c.org, q = s.quarterIndex, stop = s.status !== 'playing';
    const direct = activeDirectives(org).map((x)=>{
        const pick = d.responses[x.id];
        const pending = x.status === 'open' && pick;
        const stateText = pending ? `${replyLabels[pick]} 선택 · 확정 대기` : directiveStatus[x.status];
        return `<button type="button" class="mm-directive" data-action="directives" data-id="${esc(x.id)}">
      <span class="mm-inline"><strong>${esc(x.title)}</strong>${chip(x.hard ? '승인 조건' : x.office?.optional ? '선택 제안' : '권고 목표', x.hard ? 'mm-warning-chip' : '')}</span>
      <span class="mm-directive-detail">${esc(directiveDetail(x))}</span>
      <span class="mm-directive-date">${date(x.issued)} 발행 · ${date(x.deadline)} 기한</span>
      <span class="mm-directive-foot"><span>${esc(stateText)}</span><span>${x.status === 'open' && !stop ? pick ? '선택한 회신 보기' : '내용과 회신안 보기' : '처리 내용 보기'}</span></span></button>`;
    }).join('');
    const completed = org.directives.filter((x)=>![
            'open',
            'accepted',
            'revised'
        ].includes(x.status)).slice().reverse();
    const group = box('장사지원실 지시', direct || empty('현재 대응할 그룹 지시가 없습니다.'), chip(`신뢰 ${Math.round(org.trust)} / 100`, 'mm-active-chip'));
    const prior = completed.length ? `<details><summary>종료된 지시 ${completed.length}건</summary>${table([
        '지시',
        '기한',
        '처리 결과'
    ], completed.map((x)=>[
            `<button type="button" class="mm-text-link" data-action="directives" data-id="${esc(x.id)}">${esc(x.title)}</button>`,
            date(x.deadline),
            esc(directiveStatus[x.status])
        ]))}</details>` : '';
    const level = trustLevel(org);
    const groupStats = box('그룹 현황', kv('경영 권한', level.label) + note(level.description) + kv('그룹 기조', org.posture) + kv('연간 투자 승인 한도', cash(org.budget)) + kv('연간 투자 약정액', cash(org.committed)) + kv('그룹 가용 자금', cash(org.treasury)) + prior);
    const people = org.workforce, flow = people.lastFlow;
    const staffing = flow ? kv('이번 분기 채용 / 유출', `${numeric(flow.hires)}명 / ${numeric(flow.exits)}명`) + kv('숙련 인력 / 전체 인력', `${numeric(flow.skilled)}명 / ${numeric(flow.closing)}명`) + kv('보상 매력도 · 당사 / 동종사', `${numeric(flow.offer, 1)} / ${numeric(flow.peerOffer, 1)}`) + kv('생산인력 충족 효과 / 연구 속도', `${pct(flow.capacityFactor * 100)} / ${pct(flow.researchFactor * 100)}`) : people.migrated ? note('이전 버전의 결산에는 채용·유출 인원이 기록되지 않았습니다.') : kv('취임 시 인원', numeric(people.headcount) + '명');
    const hr = box('인력 현황', staffing + kv('분기 급여', cash(payroll(c))) + kv('기본 임금지수', numeric(org.wageIndex, 1)) + kv('직원 사기', numeric(org.morale, 1) + ' / 100') + kv('노사 긴장도', numeric(org.laborTension ?? 0) + ' / 100') + kv('노사 상태', org.conflict ? '협상 갈등' : '합의 유지') + kv('노사 갈등에 따른 생산 차질', pct(100 * (flow?.slowdown ?? 0))) + note('동종사 대비 임금과 성과급 지급 실적은 채용·이탈에 영향을 줍니다. 숙련 인력은 생산 수율과 연구 진척에 반영됩니다.'));
    const annual = isAnnualQuarter(q) && !stop;
    const pay = annual ? kv('다음 해 기본 임금 인상 제안', pct(d.wageRaise)) + kv('올해 성과급 지급률 제안', pct(d.bonusRate)) + kv('1~3분기 차감 전 누적 영업이익', cash(org.yearProfit)) + `<div class="mm-annual-open"><button type="button" class="mm-btn mm-btn--primary" data-action="annual">연례 보상 결정 열기</button></div>` + note('현재 경영안의 제안입니다. 해당 연도 4분기 결산에서 합의 여부와 성과급이 확정됩니다.') : stop ? kv('마지막 연례 결산', org.awards.length ? `+${org.awards.at(-1).year}년 4분기` : '내역 없음') : kv('다음 연례 결정', date(q + (3 - q % 4))) + note('임금과 성과급은 매년 4분기에 정합니다. 합의한 기본 임금은 다음 해 1분기부터 적용됩니다.');
    const annualCard = box(annual ? '연례 보상 제안' : '연간 보상 일정', pay + kv('확정 후 미지급 성과급', cash(outstandingAwards(org))), annual ? chip('4분기 결정', 'mm-active-chip') : '');
    const awards = [
        ...org.awards
    ].reverse();
    const history = awards.length ? table([
        '결산 연도',
        '연간 성과급 차감 전 이익',
        '성과급 지급률',
        '확정액',
        '지급액',
        '미지급액',
        '임금협상 결과',
        '차기 임금지수'
    ], awards.map((a)=>[
            `+${a.year}년`,
            cash(a.profitBeforeBonus),
            pct(a.bonusPercent),
            cash(a.awarded),
            cash(a.paid),
            cash(Math.max(0, a.awarded - a.paid)),
            a.agreed ? `${pct(a.wageProposalPercent)} 인상 합의` : '미합의 · 동결',
            numeric(a.nextWage, 1)
        ]), true) : empty('첫 연례 결정은 +0년 4분기 결산에서 기록됩니다.');
    return title('수신함·인사', '그룹 지시와 회신 내역, 연간 임금·성과급 기록을 확인합니다.', q) + `<div class="mm-grid">${group}${groupStats}</div><div class="mm-grid">${annualCard}${hr}</div>` + box('연간 보상 원장', history);
}
function ledger(s) {
    const c = s.companies[0], last = s.history.at(-1), q = s.quarterIndex;
    const head = title('분기 결산', '확정한 결정과 실제 입고·판매·현금 이동을 대조합니다.', q);
    if (!last) return head + box('취임 시점', facts([
        [
            '기초 현금',
            cash(c.cash)
        ],
        [
            '기초 부채',
            cash(c.debt)
        ],
        [
            '승계한 WIP',
            `${c.ops.wip.length}개 로트`
        ]
    ]) + help('첫 분기를 확정하면 손익, 현금흐름, 제품별 물량 원장과 결정 기록이 표시됩니다.'));
    const a = last.accounts[c.id], op = a.ops, balance = last.market, decision = s.decisions[last.q];
    const newBuilds = c.ops.projects.filter((p)=>p.started === last.q && p.paidStages > 0);
    const newResearch = op.researchSpending?.filter((r)=>r.started) ?? [];
    const buildResults = investmentsOf(decision).map((kind)=>{
        const built = newBuilds.find((p)=>p.kind === kind);
        return built ? `${labels[kind]} 착공 · 첫 지급 ${cash(built.paid)}` : `${labels[kind]} 보류`;
    });
    const researchResults = researchesOf(decision).map((kind)=>{
        const launch = newResearch.find((r)=>r.kind === kind);
        const legacy = op.researchSpending === undefined && c.ops.research?.kind === kind && c.ops.research.started === last.q;
        return launch || legacy ? `${RESEARCH_SPECS[kind].title} 착수 · ${cash(launch?.cash ?? op.researchCash)} 집행` : `${RESEARCH_SPECS[kind].title} 신규 착수 보류`;
    });
    const confirmedWork = kv('신규 설비 집행', buildResults.join(' / ') || '신규 착공 없음') + kv('기존 공사 분할금 지급', cash(Math.max(0, op.capex - newBuilds.reduce((sum, p)=>sum + p.paid, 0)))) + kv('신규 연구 집행', researchResults.join(' / ') || '신규 착수 없음');
    const choice = kv('DRAM 가동률 / HBM 비중', `${pct(decision.policy.dramUtil)} / ${pct(decision.policy.hbmMix)}`) + kv('NAND 가동률', pct(decision.policy.nandUtil)) + kv('설비 투자안', facilityList(decision) || '신규 제안 없음') + kv('연구 착수안', researchList(decision) || '신규 제안 없음') + confirmedWork;
    const eventTitles = last.events.flatMap((id)=>s.world.events.filter((e)=>e.id === id).map((e)=>'시장 사건 · ' + e.title));
    const opsNotes = [
        ...new Set([
            ...a.notes,
            ...last.notes,
            ...eventTitles
        ])
    ];
    const source = (p)=>{
        const qs = op.opening.inputQuarters[p];
        return qs.length ? [
            ...new Set(qs.map((x)=>date(x)))
        ].join(', ') : '—';
    };
    const flow = table([
        '제품',
        '이번 웨이퍼 투입',
        '입고 출처¹',
        '입고',
        '판매',
        '기말 재고'
    ], PRODUCTS.map((p)=>[
            product(p),
            amount(op.starts[p]),
            esc(source(p)),
            amount(op.completed[p]),
            amount(balance.sales[c.id][p]),
            amount(a.inventory[p])
        ]), true) + note('¹ 입고 출처는 완제품의 웨이퍼 투입 분기입니다. HBM은 패키징 대기 중 섞인 여러 로트에서 출하될 수 있습니다. 물량은 제품별 천 단위입니다.');
    const valuation = op.inventoryWriteDown;
    const revaluation = valuation ? PRODUCTS.reduce((n, p)=>n + valuation[p], 0) : null;
    const changes = valuation ? kv('제품별 재고 평가비용', PRODUCTS.map((p)=>`${p} ${cash(valuation[p])}`).join(' · ')) : '';
    const nonCash = kv('재고 평가비용 (음수는 환입)', revaluation === null ? '기록 없음' : cash(revaluation)) + changes + kv('설비 감가상각 발생액 (비현금)', cash(op.depreciation)) + note('감가상각은 생산원가와 유휴 비용에 배분됩니다. 재고 평가비용과 감가상각에는 당기 현금 지급이 없습니다.');
    const finance = box('손익 원장', kv('외부 매출', cash(a.revenue)) + kv('매출원가', cash(a.cogs)) + kv('분기 급여', cash(a.payroll)) + kv('연구비', cash(op.researchCash)) + kv('유휴 비용', cash(op.idleExpense)) + kv('재고 보관비', cash(op.carryingCash)) + kv('성과급 차감 전 영업이익', cash(a.preBonusProfit)) + kv('당기 확정 성과급', cash(a.bonusExpense)) + kv('영업이익', cash(a.operatingProfit)) + nonCash);
    const treasury = box('현금흐름', kv('기초 현금', cash(a.openingCash)) + kv('영업현금흐름', cash(a.opCash)) + kv('설비 투자 지출', cash(op.capex)) + kv('그룹 이전 순유입', cash(a.transfer)) + kv('지원금 수입', cash(a.subsidy)) + kv('신규 차입 / 상환', `${cash(a.borrowed)} / ${cash(a.repaid)}`) + kv('이자 지급', cash(a.interest)) + kv('기말 현금', cash(a.cash)));
    const past = s.history.slice().reverse().map((r)=>{
        const hist = s.decisions[r.q], b = r.accounts[c.id];
        return [
            date(r.q),
            pct(hist.policy.dramUtil),
            pct(hist.policy.hbmMix),
            pct(hist.policy.nandUtil),
            ...PRODUCTS.map((p)=>amount(b.ops.starts[p])),
            facilityList(hist) || '—',
            researchList(hist) || '—'
        ];
    });
    const policyHistory = `<details><summary>확정 정책과 실제 웨이퍼 투입량</summary>${table([
        '분기',
        'DRAM 가동',
        'HBM 비중',
        'NAND 가동',
        'DRAM 투입',
        'HBM 투입',
        'NAND 투입',
        '투자안',
        '연구안'
    ], past, true)}</details>`;
    const trail = [
        ...s.history
    ].reverse().map((r)=>{
        const b = r.accounts[c.id];
        return [
            date(r.q),
            cash(b.revenue),
            cash(b.operatingProfit),
            cash(b.opCash),
            cash(b.cash),
            cash(b.inventoryValue)
        ];
    });
    return head + box(`${date(last.q)} 결산`, facts([
        [
            '매출',
            cash(a.revenue)
        ],
        [
            '영업이익',
            cash(a.operatingProfit)
        ],
        [
            '기말 현금',
            cash(a.cash)
        ],
        [
            '성과급 현금 지급',
            cash(a.bonusPaid)
        ]
    ])) + box('제품별 물량 원장', flow) + `<div class="mm-grid">${finance}${treasury}</div><div class="mm-grid">${box('확정한 경영안', choice)}${box('결과 설명', opsNotes.length ? `<ul class="mm-timeline">${opsNotes.map((n)=>`<li>${esc(n)}</li>`).join('')}</ul>` : empty('추가적인 특이사항이 없습니다.'))}</div>` + box('누적 분기 기록', `<details><summary>전체 ${trail.length}분기 보기</summary>${table([
        '분기',
        '매출',
        '영업이익',
        '영업현금',
        '현금',
        '재고원가'
    ], trail, true)}</details>` + policyHistory);
}
export function handoverMetrics(s) {
    const recent = s.history.slice(-4), last = recent.at(-1);
    if (!last) return null;
    const c = s.companies[0], o = c.ops, id = c.id;
    const revenue = recent.reduce((sum, r)=>sum + r.accounts[id].revenue, 0);
    const industry = recent.reduce((sum, r)=>sum + Object.values(r.market.revenues).reduce((n, v)=>n + v, 0), 0);
    const continued = structuredClone(c);
    const pipeline = [
        1,
        2,
        3
    ].map((offset)=>{
        const q = last.q + offset, finished = {
            DRAM: 0,
            HBM: 0,
            NAND: 0
        };
        let dies = 0;
        for (const lot of o.wip.filter((l)=>l.due === q)){
            if (lot.product === 'HBM' && lot.stage === 'frontEnd') dies += lot.quantity;
            else finished[lot.product] += lot.quantity;
        }
        const opening = openOps(continued, q, continued.org.retention);
        const additionalStacks = Math.max(0, opening.completed.HBM - finished.HBM);
        return {
            q,
            finished,
            dies,
            additionalStacks
        };
    });
    return {
        quarters: recent.length,
        operatingCash: recent.reduce((n, r)=>n + r.accounts[id].opCash, 0),
        profit: recent.reduce((n, r)=>n + r.accounts[id].operatingProfit, 0),
        revenueShare: industry > 0 ? 100 * revenue / industry : null,
        people: last.accounts[id].people,
        finishedValue: PRODUCTS.reduce((n, p)=>n + o.inventoryValue[p], 0),
        wipValue: o.wip.reduce((n, l)=>n + l.cost, 0),
        dieValue: o.dieValue,
        dieCount: o.dieBank,
        pipeline
    };
}
function report(s) {
    const c = s.companies[0], o = c.ops, org = c.org, last = s.history.at(-1), q = last?.q ?? 0;
    const cum = s.history.reduce((n, r)=>n + r.accounts[c.id].opCash, 0);
    const remaining = o.projects.reduce((n, p)=>n + Math.max(0, p.total - p.paid), 0);
    const market = last?.market;
    const shares = PRODUCTS.map((p)=>{
        const sold = market?.sales[c.id]?.[p] ?? 0, industry = market?.sold[p] ?? 0;
        return [
            product(p),
            amount(o.inventory[p]) + (p === 'HBM' ? '천 스택' : '천 단위'),
            cash(o.inventoryValue[p]),
            amount(sold),
            industry > 0 ? pct(sold / industry * 100) : '—'
        ];
    });
    const award = org.awards.at(-1);
    const left = kv('잔여 설비 투자 약정', cash(remaining)) + kv('진행 연구 잔여 예산', cash(activeResearch(o).reduce((sum, r)=>sum + Math.max(0, r.total - r.paid), 0))) + kv('미지급 성과급', cash(outstandingAwards(org))) + kv('차기 임금 약정', award && !award.applied ? `+${award.year + 1}년 · 지수 ${numeric(award.nextWage, 1)}${award.agreed ? ' · 합의' : ' · 동결'}` : '미적용 약정 없음');
    const tech = Object.keys(RESEARCH_SPECS).map((k)=>kv(RESEARCH_SPECS[k].title, `${o.tech[k]}단계`)).join('') + activeResearch(o).map((r)=>progressRow(researchTrack(r), 'inspector')).join('');
    const head = title('캠페인 성과표', s.reason || (s.status === 'complete' ? `${s.campaignLength}분기 경영을 마쳤습니다.` : '지급 의무를 이행할 수 없어 경영을 종료했습니다.'), q);
    const balance = box(s.status === 'complete' ? `${s.campaignLength}분기 완주` : s.status === 'dismissed' ? 'CEO 해임' : '지급불능 종료', facts([
        [
            '완료 분기',
            `${s.history.length} / ${s.campaignLength}`
        ],
        [
            '현금',
            cash(c.cash)
        ],
        [
            '누적 영업현금',
            cash(cum)
        ],
        [
            '부채',
            cash(c.debt)
        ]
    ]));
    const h = handoverMetrics(s);
    let handover = '';
    if (h) {
        const people = h.people;
        const staffing = people ? kv('재직 / 필요 인원', `${numeric(people.closing, 0)} / ${numeric(people.target, 0)}명`) + kv('충원율', pct(100 * people.staffing)) + kv('숙련 인원', `${numeric(people.skilled, 0)}명`) : help('이 결산 원장에는 재직·숙련 인원이 기록되지 않았습니다.');
        const performance = box(`최근 ${h.quarters}분기 경영 성과`, facts([
            [
                '영업이익 합계',
                cash(h.profit)
            ],
            [
                '영업현금 합계',
                cash(h.operatingCash)
            ],
            [
                '매출 점유율',
                h.revenueShare === null ? '거래 없음' : pct(h.revenueShare)
            ]
        ]));
        const inventory = box('제조 단계별 재고', kv('완제품 장부가', cash(h.finishedValue)) + kv('공정 중인 재공품 장부가', cash(h.wipValue)) + kv('패키징 대기 HBM 다이 장부가', cash(h.dieValue)) + kv('패키징 대기 다이', `${amount(h.dieCount)}천 개`));
        const due = box('기투입 로트의 향후 3분기 입고 일정', table([
            '완료 예정',
            'DRAM 확정',
            'HBM 확정',
            'NAND 확정',
            'HBM 다이 입고',
            '추가 HBM 예상'
        ], h.pipeline.map((r)=>[
                date(r.q),
                ...PRODUCTS.map((p)=>amount(r.finished[p])),
                amount(r.dies),
                amount(r.additionalStacks)
            ]), true) + note('물량은 천 단위이며 HBM 완제품은 천 스택입니다. 확정분은 종료 전에 마지막 공정에 들어간 물량입니다. 추가 HBM은 새 웨이퍼 투입 없이 기존 다이와 입고될 다이를 종료 시점 인력·수율로 계속 패키징할 때의 예상량입니다.'));
        handover = performance + `<div class="mm-grid">${inventory}${box('종료 시점의 인력', staffing)}</div>` + due;
    }
    return head + finalScorecard(s) + campaignScore(s) + balance + handover + box('재고와 최종 분기 점유율', table([
        '제품',
        '재고 (천 단위)',
        '재고원가',
        '당사 판매',
        '제품별 물량 점유율'
    ], shares, true)) + `<div class="mm-grid">${box('지급 의무와 차기 임금', left)}${box('기술 진척', tech)}</div>` + `<div class="mm-actions"><button type="button" class="mm-btn mm-btn--primary" data-action="new-game">새 게임</button></div>`;
}
export function renderPage(page, state, draft, focus = 'DRAM') {
    let body;
    switch(page){
        case 'production':
            body = production(state, draft, focus);
            break;
        case 'market':
            body = market(state, draft, focus);
            break;
        case 'investment':
            body = investment(state, draft);
            break;
        case 'inbox':
            body = inbox(state, draft);
            break;
        case 'ledger':
            body = ledger(state);
            break;
        case 'report':
            body = report(state);
            break;
        default:
            return '';
    }
    const closed = state.history.at(-1);
    const access = (page === 'ledger' || page === 'report') && closed ? `<div class="mm-actions"><button class="mm-btn" data-action="view-results" data-q="${closed.q}" data-scope="quarter">분기 경쟁사 실적 비교</button>${closed.q >= 3 ? `<button class="mm-btn" data-action="view-results" data-q="${closed.q - (closed.q + 1) % 4}" data-scope="year">최근 연간 공시</button>` : ''}</div>` : '';
    return `<main class="mm-page">${body}${access}</main>`;
}
