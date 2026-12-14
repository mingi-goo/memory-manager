import { PRODUCTS, quarterLabel } from '../engine/types.js?v=0.9.1';
import { forecastMarket, projectSales } from '../engine/market.js?v=0.9.1';
import { colors, num, priceControls, supplyControls, productTabs, packageQueue, productionEstimate } from './dashboard-controls.js?v=0.9.1';
import { campusInspector, campusMap, campusState } from './campus.js?v=0.9.1';
import { activeDirectives, officeTerms, officeText, trustLevel, workAchieved } from '../engine/organization.js?v=0.9.1';
import { icon } from './icons.js?v=0.9.1';
import { marketBalance, rivalPrices } from './market-insight.js?v=0.9.1';
import { renderNewsTicker } from './market-news.js?v=0.9.1';
import { GUIDE } from './guide.js?v=0.9.1';
import { openingBrief } from './opening-brief.js?v=0.9.1';
import { latestExecutiveBriefing } from './executive-briefing.js?v=0.9.1';
import { progressRow, projectTracks } from './project-progress.js?v=0.9.1';
export { num } from './dashboard-controls.js?v=0.9.1';
const go = (page, label)=>`<button class="text-link" data-page="${page}">${label}${icon('chevron', 14)}</button>`;
function chart(s, p, offers, d, starts) {
    const q = s.quarterIndex, closed = s.status !== 'playing';
    const past = s.history.slice(closed ? -6 : -4);
    const forecasts = closed ? [] : forecastMarket(s.world, s.companies, q, d.policy.sales, starts ? {
        policy: d.policy,
        starts
    } : undefined).filter((f)=>f.q < s.campaignLength);
    const rows = [
        ...past.map((r)=>({
                q: r.q,
                price: r.market.sold[p] > 0 ? r.market.prices[p] : null
            })),
        ...forecasts.map((f)=>({
                q: f.q,
                price: f.prices[p]
            }))
    ];
    if (!rows.length) return '';
    const values = rows.flatMap((r)=>r.price === null ? [] : [
            r.price
        ]);
    if (offers) values.push(offers[p].unitPrice);
    if (!values.length) return '<p class="desk-explain">아직 거래가격이 없습니다.</p>';
    const high = Math.max(...values), low = Math.min(...values), span = Math.max(high - low, high * .18, 1);
    const min = Math.max(0, low - span * .13), max = high + span * .13;
    const x = (i)=>3 + 94 * i / Math.max(1, rows.length - 1), y = (v)=>6 + (max - v) / (max - min) * 88;
    const anchor = past.length, forecastX = x(anchor);
    const grid = [
        max,
        (min + max) / 2,
        min
    ];
    const svg = grid.map((v)=>`<line x1="0" x2="100" y1="${y(v)}" y2="${y(v)}" stroke="#d5deea" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>`).join('');
    const points = rows.map((r, i)=>r.price === null ? '' : `<i style="left:${x(i)}%;top:${y(r.price)}%;--dot-color:${colors[p]}" class="desk-price-dot ${i < anchor ? 'realized' : 'projected'}" title="${quarterLabel(r.q)} · ${i < anchor ? '실현 ASP' : i === anchor ? '시장 기준가' : '기준가 전망'} ${num(r.price, 2)}억"></i>`).join('');
    const links = rows.slice(1).map((r, j)=>{
        const before = rows[j];
        if (r.price === null || before.price === null) return '';
        return `<line x1="${x(j)}" x2="${x(j + 1)}" y1="${y(before.price)}" y2="${y(r.price)}" stroke="${colors[p]}" stroke-width="2.4" vector-effect="non-scaling-stroke" ${j + 1 >= anchor ? 'stroke-dasharray="5 4"' : ''}/>`;
    }).join('');
    const chosen = offers ? `<i class="desk-offer-dot" title="당사 제시가 ${num(offers[p].unitPrice, 2)}억" style="left:${forecastX}%;top:${y(offers[p].unitPrice)}%;--dot-color:${colors[p]}"></i>` : '';
    const center = closed ? Math.floor((rows.length - 1) / 2) : anchor;
    const middle = x(center) - x(0) >= 22 && x(rows.length - 1) - x(center) >= 22 ? [
        center
    ] : [];
    const indices = [
        ...new Set([
            0,
            ...middle,
            rows.length - 1
        ])
    ];
    const xticks = indices.map((i)=>`<span style="left:${x(i)}%" class="${i === 0 ? 'start' : i === rows.length - 1 ? 'end' : 'mid'}">${quarterLabel(rows[i].q)}</span>`).join('');
    const ylabels = grid.map((v)=>`<span style="top:${y(v)}%">${num(v, 1)}</span>`).join('');
    const caption = closed ? '실현 ASP' : '● 실현 ASP　○ 기준가·전망　◇ 당사 제시가';
    return `<div class="desk-chart-caption"><span>억 원 / 천 단위</span><span>${caption}</span></div>
    <div class="desk-chart" role="img" aria-label="${p} 분기별 가격, 단위 억 원. ${rows.map((r, i)=>quarterLabel(r.q) + ' ' + (r.price === null ? '거래 없음' : num(r.price, 2)) + (i >= anchor ? ' 기준가' : ' 실현 ASP')).join(', ')}">
    <div class="desk-y-axis">${ylabels}</div><div class="desk-plot-area">${closed ? '' : `<i class="desk-future-area" style="left:${forecastX}%"></i>`}
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${svg}${links}</svg>${points}${chosen}<div class="desk-x-axis">${xticks}</div></div></div>`;
}
function reportLinks(s) {
    const last = s.history.at(-1);
    if (!last) return '';
    const endYear = s.history.filter((r)=>r.q % 4 === 3).at(-1);
    const year = endYear ? `<button type="button" class="outline" data-action="view-results" data-scope="year" data-q="${endYear.q}">+${Math.floor(endYear.q / 4)}년 연간 결산</button>` : '';
    return `<section class="panel desk-invest"><div class="panel-heading"><div class="icon-heading">${icon('book', 18)}<h2>결산 보고서</h2></div></div><div class="desk-report-actions"><button type="button" class="outline" data-action="view-results" data-scope="quarter" data-q="${last.q}">${quarterLabel(last.q)} 결산</button><button class="outline" data-action="replay-quarter" data-q="${last.q}">분기 다시 보기</button><button class="outline" type="button" data-action="view-rivals" aria-haspopup="dialog">경쟁사 동향</button>${year}</div></section>`;
}
function guidePanel(s) {
    const q = s.quarterIndex;
    if (q >= 10) return `<section class="guide-strip desk-guide"><i class="guide-symbol">${icon('book', 19)}</i><div><h3>최근 결산</h3><p>${s.history.at(-1)?.notes[0] ?? ''}</p></div>${go('ledger', '결산 기록')}</section>`;
    const guide = GUIDE[q];
    const route = guide[3] === 'inbox' && s.status === 'playing' && q % 4 === 3 ? 'data-action="annual"' : `data-page="${guide[3]}"`;
    const labels = {
        production: '생산 계획',
        ledger: '결산 기록',
        investment: '투자·연구',
        market: '시장 분석',
        inbox: '연례 보상'
    };
    return `<section class="guide-strip desk-guide"><i class="guide-symbol">${icon('flag', 19)}</i><div><div class="guide-kicker">경영 가이드 · ${String(q + 1).padStart(2, '0')} / 10</div><h3>${guide[1]}</h3><p>${guide[2]}</p></div><button type="button" class="text-link" ${route}>${labels[guide[3]]} 열기 ${icon('chevron', 14)}</button></section>`;
}
function urgentBriefing(s, d) {
    if (s.status !== 'playing') return '';
    const c = s.companies[0], q = s.quarterIndex, queue = packageQueue(s);
    const due = activeDirectives(c.org).filter((m)=>m.deadline <= q + 1).sort((a, b)=>a.deadline - b.deadline);
    const alerts = due.map((m)=>{
        const label = m.status === 'open' ? d.responses[m.id] ? '회신안 선택' : '회신 필요' : '이행 기한';
        return `<button type="button" data-action="directives" data-id="${m.id}"><b>${m.deadline <= q ? '이번 분기 마감' : '다음 분기 마감'}</b><span>${officeText(m.title)} · ${label}</span>${icon('chevron', 13)}</button>`;
    });
    if (q % 4 === 3) alerts.unshift(`<button type="button" data-action="annual"><b>연례 결정</b><span>임금 협상과 연간 성과급</span>${icon('chevron', 13)}</button>`);
    if (queue.queued > .05) alerts.push(`<button type="button" data-action="invest-plan"><b>HBM 패키징 병목</b><span>다이 ${num(queue.raw, 1)}천 개 대기 · ${num(queue.queued, 1)}천 스택 분량</span>${icon('chevron', 13)}</button>`);
    return alerts.length ? `<section class="desk-urgent" aria-label="기한과 생산 병목">${alerts.join('')}</section>` : '';
}
const dialogAction = (action, label)=>({
        label,
        attributes: {
            'data-action': action,
            'aria-haspopup': 'dialog'
        }
    });
const salesAction = (p)=>({
        label: p + ' 판매가격 조절',
        attributes: {
            'data-action': 'directive-work',
            'data-route': 'sales',
            'data-product': p,
            'aria-controls': 'campus-inspector'
        }
    });
const nandAction = {
    label: 'NAND 투입 조절',
    attributes: {
        'data-action': 'directive-work',
        'data-route': 'production',
        'data-product': 'NAND',
        'aria-controls': 'campus-inspector'
    }
};
const investmentAction = dialogAction('invest-plan', '투자·연구 계획');
const annualAction = dialogAction('annual', '임금·성과급 결정');
const reportAction = {
    label: '최종 성과표 보기',
    attributes: {
        'data-page': 'report'
    }
};
const portraits = {
    '회장(장사지원실)': 'group',
    '전략마케팅실장': 'sales',
    '제조총괄': 'make',
    '경영지원총괄': 'finance',
    '개발담당': 'lab'
};
const brief = (role, message, action)=>({
        role,
        portrait: portraits[role],
        message,
        action
    });
const firstSentence = (text)=>text.split(/(?<=[.!?])\s+/u)[0];
export function mobileExecutiveBrief(s, d) {
    const c = s.companies[0], q = s.quarterIndex, last = s.history.at(-1);
    if (s.status !== 'playing') {
        const message = s.status === 'dismissed' ? s.reason : s.status === 'insolvent' ? '필수 지출을 지급하지 못해 영업을 마쳤습니다. 최종 장부에서 현금과 차입금을 확인하세요.' : `${s.history.length}분기 경영을 마쳤습니다. 마지막 분기 영업이익은 ${num(last?.accounts.sasung.operatingProfit ?? 0, 1)}억 원입니다.`;
        return brief('경영지원총괄', message, reportAction);
    }
    if (q % 4 === 3) {
        const ytd = num(c.org.yearProfit, 1);
        return brief('경영지원총괄', `앞선 세 분기 성과급 전 영업이익은 ${ytd}억 원입니다. 올해 성과급과 내년 임금을 정해 주세요.`, annualAction);
    }
    if (!last) return brief('제조총괄', `NAND 완제품 재고는 ${num(c.ops.inventory.NAND, 1)}천 단위입니다. 오늘 감산하면 두 분기 뒤 입고부터 줄어듭니다.`, nandAction);
    if ((c.org.liquidity?.stressQuarters ?? 0) > 0) {
        return brief('경영지원총괄', `현재 현금은 ${num(c.cash, 1)}억 원이고 남은 신용 한도는 ${num(c.org.liquidity.remainingCredit, 1)}억 원입니다. 신규 투입 비용부터 확인해 주세요.`, {
            label: '생산비·투입 조절',
            attributes: {
                'data-page': 'production'
            }
        });
    }
    const urgent = activeDirectives(c.org).filter((m)=>m.deadline <= q + 1 && !workAchieved(c, m, q)).sort((a, b)=>a.deadline - b.deadline || Number(b.hard) - Number(a.hard) || Number(!!a.office?.optional) - Number(!!b.office?.optional));
    for (const m of urgent){
        const response = d.responses[m.id];
        if (m.status === 'open' && (!response || response === 'amend')) {
            const deadline = m.deadline === q ? '이번 분기' : '다음 분기';
            const action = dialogAction('directives', '지시 회신 보기');
            action.attributes['data-id'] = m.id;
            return brief('회장(장사지원실)', `‘${officeText(m.title)}’ 회신이 ${deadline} 마감입니다. ${response === 'amend' ? '수정 조건을 확인해 주세요.' : '이행할 조건을 골라 주세요.'}`, action);
        }
        if (m.status === 'open' && response !== 'accept') continue;
        const terms = officeTerms(m);
        if (terms?.route === 'sales' && m.office?.product) return brief('전략마케팅실장', `‘${m.title}’ 목표는 ${m.office.product} 실제 판매 ${num(m.amount)}천 단위입니다. 제시가를 정해 주세요.`, salesAction(m.office.product));
        if (terms?.route === 'production') return brief('제조총괄', `NAND 가동률 상한은 ${num(m.amount)}%입니다. 기존 재공품은 감산 뒤에도 완성됩니다.`, nandAction);
        if (terms?.route === 'projects' || m.kind === 'research' || m.kind === 'package') {
            return brief(m.kind === 'package' ? '제조총괄' : '개발담당', `‘${m.title}’ 이행 기한은 ${quarterLabel(m.deadline)}입니다. 진행 중인 과제와 다음 집행을 확인해 주세요.`, investmentAction);
        }
    }
    const meeting = latestExecutiveBriefing(s);
    const available = meeting?.leads.find((v)=>![
            'office-wageCap',
            'field-wageCap',
            'office-bonusCap',
            'field-bonusCap',
            'annual-pay',
            'staff'
        ].includes(v.topic));
    const speaker = available ?? meeting?.voices.find((v)=>v.role === '전략마케팅실장');
    if (speaker) {
        const product = PRODUCTS.find((p)=>speaker.topic.endsWith('-' + p));
        const office = last.accounts.sasung.groupClose?.officeRequests?.find((r)=>speaker.topic === 'office-' + r.kind || speaker.topic === 'field-' + r.kind);
        if (office?.kind === 'stockSale' && office.product) return brief('전략마케팅실장', `현재 ${office.product} 재고는 ${num(c.ops.inventory[office.product], 1)}천 단위입니다. 시험 판매에 이어 이번 제시가를 정해 주세요.`, salesAction(office.product));
        if (office?.kind === 'researchFocus') return brief('개발담당', `직전 결산에서 ‘${office.title}’의 진척을 점검했습니다. 이번 연구비 집행 순서를 확인해 주세요.`, investmentAction);
        if (office?.kind === 'waferCut') return brief('제조총괄', `직전 NAND 투입은 ${num(last.accounts.sasung.ops.starts.NAND, 1)}천 장이었습니다. 이번 분기 투입량을 정해 주세요.`, nandAction);
        if (speaker.role === '전략마케팅실장') {
            const p = product ?? [
                ...PRODUCTS
            ].sort((a, b)=>c.ops.inventory[b] - c.ops.inventory[a])[0];
            return brief(speaker.role, `직전 ${p} 판매는 ${num(last.market.sales.sasung[p], 1)}천 단위였고 현재 재고는 ${num(c.ops.inventory[p], 1)}천 단위입니다.`, salesAction(p));
        }
        if (speaker.role === '제조총괄') {
            if (speaker.topic.startsWith('die-')) return brief(speaker.role, c.ops.dieBank > 0 ? `HBM 다이 ${num(c.ops.dieBank, 1)}천 개가 패키징을 기다립니다. 증설 일정을 확인해 주세요.` : 'HBM 패키징 대기 물량이 해소됐습니다. 다음 증설 시점을 검토해 주세요.', investmentAction);
            if (product && product !== 'NAND') return brief(speaker.role, `이번 ${product} 입고는 ${num(c.ops.opening.completed[product], 1)}천 단위입니다. 먼저 투입한 로트가 완성됐습니다.`, {
                label: '생산 투입 검토',
                attributes: {
                    'data-page': 'production'
                }
            });
            return brief(speaker.role, `이번에 입고한 NAND ${num(c.ops.opening.completed.NAND, 1)}천 단위는 이전 투입분입니다. 새 투입량을 정해 주세요.`, nandAction);
        }
        if (speaker.role === '개발담당') return brief(speaker.role, firstSentence(speaker.speech), investmentAction);
        if (speaker.role === '회장(장사지원실)') {
            const room = Math.max(0, c.org.budget - c.org.committed);
            return brief(speaker.role, `올해 새 설비를 약정할 수 있는 금액은 ${num(room)}억 원입니다. 착공 순서를 검토해 주세요.`, investmentAction);
        }
    }
    return brief('경영지원총괄', `현재 현금은 ${num(c.cash, 1)}억 원입니다. 신규 사업에 앞서 이번 분기 투자 일정을 확인해 주세요.`, investmentAction);
}
function renderMobileBrief(s, d) {
    const b = mobileExecutiveBrief(s, d);
    const escape = (v)=>v.replace(/[&<>"']/g, (k)=>({
                '&': '&amp;',
                '<': '&lt;',
                '>': '&gt;',
                '"': '&quot;',
                "'": '&#39;'
            })[k]);
    const attrs = Object.entries(b.action.attributes).map(([k, v])=>`${k}="${escape(v)}"`).join(' ');
    return `<aside class="camp-mobile-brief" aria-label="이번 분기 임원 보고"><button type="button" ${attrs} aria-labelledby="camp-mobile-speaker camp-mobile-action" aria-describedby="camp-mobile-message">
    <img src="./assets/campus/portrait-${b.portrait}.png" width="38" height="38" alt=""><span class="camp-mobile-brief-head"><b id="camp-mobile-speaker">${escape(b.role)}</b><span id="camp-mobile-action">${escape(b.action.label)} ${icon('chevron', 13)}</span></span>
    <span id="camp-mobile-message">${escape(b.message)}</span></button></aside>`;
}
export function dashboard(s, d, mode, p = 'DRAM', facility) {
    const c = s.companies[0], q = s.quarterIndex, playing = s.status === 'playing', last = s.history.at(-1)?.accounts[c.id];
    const f = facility ?? (mode === 'price' ? 'market' : p === 'NAND' ? 'nand' : p === 'HBM' ? 'package' : 'front');
    const offers = playing ? projectSales(s, d.policy.sales) : null;
    const estimate = offers ? productionEstimate(s, d, offers) : null;
    const campus = campusState(s, d, estimate);
    const pricing = f === 'market' || f === 'warehouse', factory = f === 'front' || f === 'nand' || f === 'package';
    const knobs = pricing || factory ? `<div class="camp-switch"><div class="segmented" role="group" aria-label="경영 결정"><button data-mode="price" aria-pressed="${pricing}">판매가격</button><button data-mode="supply" aria-pressed="${factory}">생산 투입</button></div>${productTabs(p)}</div>` : '';
    const controls = !playing ? '' : pricing && offers ? priceControls(s, d, offers, projectSales(s, c.policy.sales), p) : factory && estimate ? supplyControls(s, d, p, estimate) : '';
    const analyst = f === 'market' ? `<section class="panel chart-card camp-chart"><div class="panel-heading"><div class="icon-heading">${icon('chart', 19)}<h2>${p} 시장 가격·수급</h2></div>${go('market', '시장 상세')}</div>${chart(s, p, offers, d, estimate?.funded.starts)}${marketBalance(s, p, d.policy.sales)}</section>` : '';
    const reports = reportLinks(s);
    const tracks = projectTracks(s, d).filter((t)=>t.area !== f);
    const progress = tracks.length ? `<section class="camp-progress"><header><h2>건설·연구 진행 현황</h2>${playing ? '<button type="button" data-action="invest-plan" aria-haspopup="dialog">계획 열기 ›</button>' : ''}</header>
    <div>${tracks.map((t)=>progressRow(t, 'overview')).join('')}</div></section>` : '';
    const completed = campus.newBuildings.map((project)=>`<p class="camp-commission">${project.kind === 'fab' ? '전공정 팹' : 'HBM 패키징'} +${num(project.units)} 준공 · 현재 가동 능력 ${num(c.ops.capacity[project.line], 1)}${project.kind === 'fab' ? '천 장 (단계 가동)' : '천 스택'}</p>`).join('');
    const resource = (label, value, unit, theme, ico)=>`<div class="camp-resource ${theme}">${icon(ico, 16)}<span>${label}</span><b>${value}<small>${unit}</small></b></div>`;
    return `<main class="camp-dashboard"><header class="camp-heading"><div><p>SASUNG ELECTONICS</p><h1>메모리 캠퍼스</h1></div><div class="camp-date"><strong>${quarterLabel(q)}</strong><span>${playing ? '경영 중' : '경영 종료'} · ${q + 1} / ${s.campaignLength}분기</span></div></header>
    <div class="camp-intro"><section class="camp-resources" aria-label="경영 자원">${resource('가용 현금', num(c.cash), '억', 'coin', 'wallet')}${resource('차입금', num(c.debt), '억', 'debt', 'brief')}${resource('최근 영업이익', last ? num(last.operatingProfit) : '—', last ? '억' : '', 'income', 'profit')}${resource('그룹 신뢰', num(c.org.trust), '/100', 'trust', 'trust')}</section>
    ${openingBrief(s, campus)}</div>
    ${playing && c.org.trust < 40 ? `<section class="camp-risk" role="status"><div><strong>${trustLevel(c.org).label}</strong> · ${trustLevel(c.org).description}</div>${go('inbox', '그룹 지시 확인')}</section>` : ''}
    ${renderMobileBrief(s, d)}
    <div class="camp-layout"><div class="camp-world"><section class="camp-map-frame"><div class="camp-map-caption"><h2>산업단지</h2><span>건물을 눌러 운영</span></div>${campusMap(s, campus, f, p)}<div class="camp-map-key"><span><i></i> 선택한 시설</span><span>${playing ? '전공정은 이번 지시의 예상 투입 · 패키징은 개장 시 처리 실적' : '최종 결산 가동 실적'}</span></div>${completed}</section>
    <div class="camp-dispatch">${renderNewsTicker(s)}${progress}${urgentBriefing(s, d)}</div></div>
    ${campusInspector(s, d, campus, f, p, knobs + controls)}</div>
    <div class="camp-after">${analyst}${f === 'market' ? rivalPrices(s) : ''}${reports}${guidePanel(s)}</div></main>`;
}
