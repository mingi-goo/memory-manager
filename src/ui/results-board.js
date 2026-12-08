import { officeText } from '../engine/organization.js?v=0.6.1';
import { executiveBriefing } from './executive-briefing.js?v=0.6.1';
import { finalScoreSummary } from './scorecard.js?v=0.6.1';
import { COMPANIES } from '../engine/scenario.js?v=0.6.1';
import { RESEARCH_SPECS } from '../engine/ops-config.js?v=0.6.1';
import { PRODUCTS, goods, total, quarterLabel } from '../engine/types.js?v=0.6.1';
const fmt = (value, digits = 1)=>value.toLocaleString('ko-KR', {
        maximumFractionDigits: digits
    });
const cash = (value)=>fmt(value) + '억 원';
const escape = (text)=>text.replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
const pct = (part, total)=>total > 0 ? fmt(part / total * 100) + '%' : '—';
const rankText = (c)=>c.rank === null ? '—' : (c.tied ? '공동 ' : '') + c.rank + '위';
function statusAtClose(id, history, q) {
    const last = history.findLast((r)=>r.accounts[id]);
    if (!last) return '미진입';
    const account = last.accounts[id];
    const liquidity = account.liquidity;
    if (last.q < q || account.cash < -1e-8 || liquidity?.defaultQ != null || liquidity?.exitReason) return '영업 중단';
    if ((id === 'hmtc' || id === 'gxmt') && !history.some((r)=>(r.accounts[id]?.revenue ?? 0) > 0)) return '첫 판매 전';
    return '영업 중';
}
export function publicResults(s, q, scope = 'quarter') {
    const history = s.history.filter((row)=>row.q <= q);
    if (!Number.isInteger(q) || q < 0 || history.at(-1)?.q !== q) return null;
    const year = Math.floor(q / 4);
    const period = scope === 'quarter' ? history.slice(-1) : history.filter((row)=>Math.floor(row.q / 4) === year);
    if (scope === 'year' && (q % 4 !== 3 || period.length !== 4)) return null;
    const previous = scope === 'quarter' ? history.find((row)=>row.q === q - 1)?.market : undefined;
    const sold = goods();
    for (const row of period)for (const p of PRODUCTS)sold[p] += row.market.sold[p];
    const firms = COMPANIES.map(({ id, name })=>{
        const sales = goods();
        let revenue = 0, profit = 0, hasAccounts = false;
        for (const row of period){
            const account = row.accounts[id];
            if (!account) continue;
            revenue += account.revenue;
            profit += account.operatingProfit;
            hasAccounts = true;
            for (const p of PRODUCTS)sales[p] += row.market.sales[id]?.[p] ?? 0;
        }
        const shareChange = {};
        if (previous) for (const p of PRODUCTS){
            const previousSales = previous.sales[id]?.[p] ?? 0;
            if (sold[p] > 0 && previous.sold[p] > 0 && (hasAccounts || previousSales > 0)) {
                shareChange[p] = 100 * (sales[p] / sold[p] - previousSales / previous.sold[p]);
            }
        }
        const lastPublic = scope === 'quarter' ? history.findLast((row)=>row.q % 4 === 3 && row.accounts[id]) : undefined;
        const disclosedCash = lastPublic ? {
            q: lastPublic.q,
            cash: lastPublic.accounts[id].cash
        } : null;
        const closing = period.at(-1).accounts[id];
        const disclose = id === 'sasung' || scope === 'year';
        return {
            id,
            name,
            sales,
            revenue,
            profit,
            hasAccounts,
            shareChange,
            disclosedCash,
            cash: disclose ? closing?.cash ?? null : null,
            debt: disclose ? closing?.debt ?? null : null,
            status: statusAtClose(id, history, q),
            rank: null,
            tied: false
        };
    });
    const sellers = firms.filter((c)=>c.hasAccounts && c.revenue > 0);
    for (const firm of sellers){
        const tolerance = 1e-9 * Math.max(1, Math.abs(firm.revenue));
        firm.rank = 1 + sellers.filter((peer)=>peer.revenue > firm.revenue + tolerance).length;
        firm.tied = sellers.some((peer)=>peer !== firm && Math.abs(peer.revenue - firm.revenue) <= tolerance);
    }
    firms.sort((a, b)=>Number(b.hasAccounts) - Number(a.hasAccounts) || b.revenue - a.revenue);
    const playerPeriod = period.map((row)=>({
            q: row.q,
            account: row.accounts.sasung,
            notes: row.notes,
            forecastRevenue: row.forecastRevenue,
            actualRevenue: row.market.byProductRevenue.sasung,
            sales: row.market.sales.sasung,
            baseQuotes: row.market.quotes,
            premiums: row.market.premiums?.sasung ?? s.decisions[row.q]?.policy.sales
        }));
    return {
        q,
        year,
        period: playerPeriod,
        sold,
        firms,
        industryRevenue: firms.reduce((sum, c)=>sum + c.revenue, 0)
    };
}
function firmName(firm) {
    const name = firm.id === 'kynix' ? 'Kynix 그룹' : firm.name;
    return `<th scope="row"><b>${escape(name)}</b><small>${firm.id === 'sasung' ? '당사 · ' : ''}${firm.status}</small></th>`;
}
function financeTable(board, annual) {
    const showLastCash = !annual && board.q >= 3;
    const rows = board.firms.map((firm)=>{
        const cell = (n)=>firm.hasAccounts ? fmt(n) : '—';
        const closing = (n)=>n === null ? '미공시' : fmt(n);
        let balances = '';
        if (annual) balances = `<td>${closing(firm.cash)}</td><td>${closing(firm.debt)}</td>`;
        else if (showLastCash) {
            const d = firm.disclosedCash;
            balances = d ? `<td>${fmt(d.cash)}<small>${quarterLabel(d.q)} 말</small></td>` : '<td>미공시</td>';
        }
        return `<tr class="${firm.id === 'sasung' ? 'rb-own' : ''}">${firmName(firm)}
      <td>${rankText(firm)}</td><td>${cell(firm.revenue)}</td><td class="${firm.profit < 0 ? 'rb-loss' : ''}">${cell(firm.profit)}</td>
      <td>${firm.hasAccounts ? pct(firm.revenue, board.industryRevenue) : '—'}</td>
      ${balances}</tr>`;
    }).join('');
    return `<section class="rb-section"><div class="rb-heading"><h3>${annual ? '연간 재무 공시' : '분기 경영실적'}</h3><span>금액 단위 · 억 원</span></div>
    <div class="rb-scroll" tabindex="0" role="region" aria-label="기업별 실적 비교"><table class="rb-table rb-finance ${annual ? 'rb-annual' : ''}"><thead><tr>
      <th scope="col">회사</th><th scope="col">매출 순위</th><th scope="col">매출</th><th scope="col">영업이익</th><th scope="col">매출 점유율</th>
      ${annual ? '<th scope="col">연말 현금</th><th scope="col">연말 부채</th>' : showLastCash ? '<th scope="col">최근 공시 현금</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="rb-note">${annual ? '매출과 영업이익은 올해 결산 합계입니다. 현금과 부채는 4분기 말 잔액입니다.' : `매출 점유율은 해당 분기 산업 전체 외부 매출 대비 비중입니다. ${showLastCash ? '현금은 각 회사의 가장 최근 연말 공시 잔액입니다.' : '첫 연말 공시가 나오면 경쟁사 현금을 확인할 수 있습니다.'}`} 매출이 같은 회사는 공동 순위입니다.</p></section>`;
}
function shareTable(board) {
    const leaders = Object.fromEntries(PRODUCTS.map((p)=>{
        const sellers = board.firms.filter((firm)=>firm.hasAccounts && firm.sales[p] > 0);
        const best = Math.max(0, ...sellers.map((firm)=>firm.sales[p]));
        return [
            p,
            sellers.filter((firm)=>Math.abs(firm.sales[p] - best) <= 1e-9 * Math.max(1, best))
        ];
    }));
    const quarter = board.period.length === 1;
    const compare = quarter && board.q > 0;
    const rows = board.firms.map((firm)=>`<tr class="${firm.id === 'sasung' ? 'rb-own' : ''}">${firmName(firm)}${PRODUCTS.map((p)=>{
            const change = firm.shareChange[p];
            if (!firm.hasAccounts && change === undefined) return '<td>—</td>';
            if (board.sold[p] <= 0) return '<td><small>거래 없음</small></td>';
            const badge = leaders[p].includes(firm) ? `<em class="rb-lead">${leaders[p].length > 1 ? '공동 ' : ''}1위</em>` : '';
            let movement = '';
            if (compare) {
                if (change === undefined) movement = '<span class="rb-change">비교 불가</span>';
                else {
                    const tenths = Math.round(Math.abs(change) * 10);
                    const sign = tenths === 0 ? '' : change > 0 ? '+' : '−';
                    const direction = tenths === 0 ? 'flat' : change > 0 ? 'up' : 'down';
                    movement = `<span class="rb-change rb-change-${direction}">${sign}${(tenths / 10).toFixed(1)}%p</span>`;
                }
            }
            return `<td>${badge}<b>${pct(firm.sales[p], board.sold[p])}</b>${movement}<small>${fmt(firm.sales[p])}천</small></td>`;
        }).join('')}</tr>`).join('');
    return `<section class="rb-section"><div class="rb-heading"><h3>제품별 판매량 점유율</h3><span>${compare ? '전분기 대비 증감 · %p' : quarter ? '첫 분기 · 비교 기준 없음' : '연간 외부 판매 기준'}</span></div>
    <div class="rb-scroll" tabindex="0" role="region" aria-label="제품별 판매량 점유율 비교"><table class="rb-table rb-share"><thead><tr><th scope="col">회사</th>
    ${PRODUCTS.map((p)=>`<th scope="col">${p}</th>`).join('')}</tr></thead><tbody>${rows}</tbody>
    <tfoot><tr><th scope="row">시장 전체 판매량</th>${PRODUCTS.map((p)=>`<td>${fmt(board.sold[p])}천</td>`).join('')}</tr></tfoot></table></div>
    <p class="rb-note">각 제품의 점유율은 회사 판매량 ÷ 같은 제품의 전체 판매량입니다. 출하량은 천 판매단위로 표시합니다. ${compare ? '한 분기라도 시장 거래량이 0이면 증감은 비교할 수 없습니다. ' : ''}Liquidigm은 Kynix 그룹에 한 번만 집계합니다.</p></section>`;
}
function pair(label, content) {
    return `<div><dt>${label}</dt><dd>${content}</dd></div>`;
}
function personnelAndTech(board, annual) {
    const own = board.period.map((r)=>r.account);
    const last = own.at(-1);
    const labor = last.people;
    const coverage = own.every((a)=>a.people);
    let figures = '<p class="rb-note">이 원장에는 분기별 인력 이동 수치가 없습니다.</p>';
    if (labor) {
        const count = (key)=>coverage ? fmt(own.reduce((n, a)=>n + a.people[key], 0), 0) + '명' : '일부 미집계';
        figures = `<dl class="rb-kv">${pair('유입 인원', count('hires'))}${pair('이탈 인원', count('exits'))}${pair('기말 재직 인원', fmt(labor.closing, 0) + '명')}
      ${pair('숙련자 유입', count('skilledHires'))}${pair('숙련자 이탈', count('skilledExits'))}${pair('기말 숙련 인원', fmt(labor.skilled, 0) + '명')}</dl>
      <p class="rb-note">기말 인력 구성에 따른 운영 계수 · 기준 100%</p>
      <dl class="rb-kv">${pair('생산 능력', fmt(labor.capacityFactor * 100) + '%')}${pair('연구 속도', fmt(labor.researchFactor * 100) + '%')}${pair('신규 로트 수율', fmt(labor.yieldFactor * 100) + '%')}</dl>
      <p class="rb-note">연보상 지수는 당사 ${fmt(labor.offer)}, 경쟁사 기준 ${fmt(labor.peerOffer)}입니다. 보상 격차와 사기가 채용·이탈에 영향을 줍니다.</p>`;
    }
    const paid = own.reduce((n, a)=>n + a.ops.researchCash, 0);
    const projects = board.period.flatMap((row)=>{
        const ops = row.account.ops;
        if (ops.researchSpending?.length) return ops.researchSpending.map((project)=>`${quarterLabel(row.q)} · ${RESEARCH_SPECS[project.kind].title} · ${project.completed ? '연구 완료' : '진척 ' + pct(project.progress, project.target)}`);
        return ops.notes.filter((n)=>n.includes('연구') && n.includes('완료')).map((n)=>quarterLabel(row.q) + ' · ' + n);
    });
    const notes = projects.length ? `<ul>${projects.map((n)=>'<li>' + escape(n) + '</li>').join('')}</ul>` : '<p class="rb-note">이 기간에 기록된 과제별 진척이 없습니다.</p>';
    return `<section class="rb-section"><div class="rb-heading"><h3>당사 인력·기술</h3><span>${annual ? '연간 유입·이탈 합계' : '이번 분기 실적'}</span></div>
    <div class="rb-operations"><div><h4>인력 이동</h4>${figures}</div>
      <div><h4>연구개발</h4><dl class="rb-kv">${pair('연구비 집행', cash(paid))}</dl>${notes}
      <p class="rb-note">공정 연구는 이후 투입 로트의 수율에, 적층 연구는 이후 패키징의 완성률에 반영됩니다.</p></div></div></section>`;
}
function funds(row) {
    const a = row.account, l = a.liquidity;
    const closed = a.cash < -1e-8 || l?.defaultQ != null || !!l?.exitReason;
    const stress = (l?.stressQuarters ?? 0) > 0;
    const shortRunway = l?.cashRunway != null && l.cashRunway < 2;
    const present = (v)=>typeof v === 'number' && Number.isFinite(v);
    const duration = (n)=>n === null ? '순소모 없음' : fmt(n) + '분기';
    const figures = pair('기말 현금', cash(a.cash)) + pair('미사용 신용한도', l && present(l.remainingCredit) ? cash(l.remainingCredit) : '미기록') + (l ? pair('현금 지속 기간', duration(l.cashRunway)) + pair('신용 포함 지속 기간', duration(l.creditRunway)) : pair('기말 부채', cash(a.debt)));
    const note = l ? `최근 최대 4개 분기의 이자·보상 지급 후 평균 영업자금 소모액 ${cash(l.operatingBurn)} 기준 추정입니다.` : '이 결산 원장에는 신용 여력과 현금 지속 기간이 기록되지 않았습니다.';
    const alert = closed ? '지급불능' + (l?.exitReason ? ' · ' + escape(l.exitReason) : '') : stress ? `현금 소진과 이자 충당 부족이 ${fmt(l.stressQuarters, 0)}분기 연속 발생했습니다.` : shortRunway ? '현재 자금 소모 속도에서 현금 지속 기간이 두 분기 미만입니다.' : '';
    let evidence = '';
    if (alert) {
        const fixed = a.ops.fixedCash, carrying = a.ops.carryingCash;
        const costs = pair('설비 고정 현금비', present(fixed) && present(carrying) ? cash(fixed - carrying) : '미기록') + pair('재고 보관 현금비', present(carrying) ? cash(carrying) : '미기록');
        const cells = PRODUCTS.map((p)=>{
            const base = row.baseQuotes?.[p], premium = row.premiums?.[p], sold = row.sales?.[p], revenue = row.actualRevenue?.[p];
            const offer = present(base) && present(premium) ? fmt(base * (1 + premium / 100), 2) : '미기록';
            const realized = !present(sold) ? '미기록' : sold === 0 ? '거래 없음' : present(revenue) ? fmt(revenue / sold, 2) : '미기록';
            return `<tr><th scope="row">${p}</th><td>${offer}</td><td>${realized}</td><td>${!present(sold) ? '미기록' : sold > 0 && sold < .005 ? '0.01 미만' : fmt(sold, 2)}</td></tr>`;
        }).join('');
        evidence = `<div class="rb-operations" data-crisis-q="${row.q}"><div><h4>위기 분기 판매 실적</h4><div class="rb-scroll"><table class="rb-table"><thead><tr><th scope="col">제품</th><th scope="col">당사 제시가</th><th scope="col">당사 실현 ASP</th><th scope="col">판매량</th></tr></thead><tbody>${cells}</tbody></table></div><p class="rb-note">${quarterLabel(row.q)} 결산. 가격은 천 단위당 억 원, 판매량은 천 단위입니다. 실현 ASP는 당사 매출을 실제 판매량으로 나눈 값입니다.</p></div><div><h4>당기 현금 지출</h4><dl class="rb-kv">${costs}</dl><p class="rb-note">설비 고정 현금비는 전공정·패키징 설비 유지비입니다. 감가상각, 급여, 성과급은 제외했습니다.</p></div></div>`;
    }
    return `<dl class="rb-kv">${figures}</dl><p class="rb-note">${note}</p>${alert ? `<p class="rb-risk">${alert}</p>${evidence}` : ''}`;
}
function forecastComparison(row) {
    const estimate = row.forecastRevenue;
    if (!estimate) return '<p class="rb-note">이전 원장에는 당시의 매출 전망 기록이 없습니다.</p>';
    const actual = row.actualRevenue;
    const variance = (n)=>(n > 0 ? '+' : '') + fmt(n);
    const figures = (forecast, settled)=>`<td>${fmt(forecast)}</td><td>${fmt(settled)}</td><td class="${settled < forecast ? 'rb-loss' : ''}">${variance(settled - forecast)}</td>`;
    return `<details class="rb-forecast"><summary><span>당사 매출 전망과 실제</span><b>${cash(total(estimate))} 예상 · ${cash(total(actual))} 실현</b></summary>
    <div class="rb-scroll"><table class="rb-table"><thead><tr><th scope="col">제품</th><th scope="col">전망</th><th scope="col">실제</th><th scope="col">차이</th></tr></thead>
    <tbody>${PRODUCTS.map((p)=>`<tr><th scope="row">${p}</th>${figures(estimate[p], actual[p])}</tr>`).join('')}</tbody>
    <tfoot><tr><th scope="row">합계</th>${figures(total(estimate), total(actual))}</tr></tfoot></table></div>
    <p class="rb-note">단위는 억 원입니다. 전망은 결산 전 경쟁사의 직전 제시가로 계산하고, 실제 매출에는 이번 분기 동시 결정이 반영됩니다.</p></details>`;
}
function meetingMinutes(s, q) {
    const meeting = executiveBriefing(s, q);
    if (!meeting) return '';
    const speech = (v)=>`<article class="rb-speaker" data-council-topic="${escape(v.topic)}">
    <span class="rb-role">${escape(v.role)}</span><h4>${escape(v.headline)}</h4>
    <p>${escape(v.speech)}</p><small>${escape(v.evidence)}</small></article>`;
    return `<section class="rb-council" aria-label="분기 경영회의" data-council-q="${q}">
    <header><h3>분기 경영회의</h3><span>${quarterLabel(q)} 결산</span></header><p class="rb-meeting-summary">${escape(meeting.summary)}</p>
    <div class="rb-debate">${meeting.leads.map(speech).join('')}</div>
    <details><summary>경영회의 전체 회의록 · 5인</summary><div class="rb-minutes">${meeting.voices.map(speech).join('')}</div></details>
  </section>`;
}
function quarterDecisions(row) {
    const account = row.account;
    const group = account.notes.map(officeText).filter((n)=>n.includes('장사지원실'));
    const agreement = account.notes.find((n)=>n.includes('연간 협상'));
    let annual = '';
    if (row.q % 4 === 3) annual = `<p><b>올해 성과급 확정 ${cash(account.bonusExpense)}</b>${agreement ? ' · ' + escape(agreement.split(' · ').slice(0, 2).join(' · ')) : ''}</p>`;
    if (!annual && !group.length) return '';
    return `<div class="rb-decision">${annual}${group.map((n)=>'<p>' + escape(n) + '</p>').join('')}</div>`;
}
function selection(s, q, scope) {
    const periods = new Map();
    for (const row of s.history){
        const year = Math.floor(row.q / 4);
        if (!periods.has(year)) periods.set(year, []);
        periods.get(year).push(row);
    }
    const option = (mode, index, name)=>`<option value="${mode}/${index}" ${mode === scope && index === q ? 'selected' : ''}>${name}</option>`;
    const groups = [
        ...periods
    ].reverse().map(([year, records])=>{
        const final = records.at(-1);
        const annual = records.length === 4 && final.q % 4 === 3 ? option('year', final.q, `+${year}년 연간 공시`) : '';
        return `<optgroup label="+${year}년">${annual}${[
            ...records
        ].reverse().map((r)=>option('quarter', r.q, quarterLabel(r.q) + ' 실적')).join('')}</optgroup>`;
    }).join('');
    return `<label class="rb-selector"><span>지난 보고서</span><select data-results-period aria-label="결산 보고서 선택">${groups}</select></label>`;
}
export function resultsBoard(s, quarterIndex, scope = 'quarter') {
    const board = publicResults(s, quarterIndex, scope);
    if (!board) return {
        title: '공개 결산 보고서',
        body: '<p>해당 기간의 결산이 완료되면 실적을 확인할 수 있습니다.</p>',
        foot: '<button class="outline" data-action="close">닫기</button>'
    };
    const { q, year } = board;
    const annual = scope === 'year';
    const end = board.period.at(-1);
    const account = end.account;
    const own = board.firms.find((f)=>f.id === 'sasung');
    const otherScope = annual ? 'quarter' : 'year';
    const toggle = q % 4 === 3 ? `<button class="outline" type="button" data-action="view-results" data-q="${q}" data-scope="${otherScope}">${annual ? '4분기 실적 보기' : '연간 공시 보기'}</button>` : '';
    const title = annual ? `+${year}년 연간 공시 보고서` : `${quarterLabel(q)} 경쟁사 실적`;
    const resultNotes = [
        ...new Set([
            end.notes[0],
            ...account.notes
        ].filter(Boolean).map(officeText))
    ];
    const keyNotes = resultNotes.length ? `<ul>${resultNotes.map((n)=>'<li>' + escape(n) + '</li>').join('')}</ul>` : '';
    const body = `<article class="results-board" data-rb-period="${q}" data-rb-scope="${scope}">
    <div class="rb-toolbar">${selection(s, q, scope)}${toggle}</div>
    ${annual ? '' : finalScoreSummary(s, q)}
    <div class="rb-highlights">
      <div><span>당사 매출 순위</span><b>${rankText(own)}</b><small>산업 매출의 ${pct(own.revenue, board.industryRevenue)}</small></div>
      <div><span>${annual ? '연간' : '분기'} 매출</span><b>${fmt(own.revenue)}<em>억 원</em></b><small>Sasung Electonics</small></div>
      <div><span>${annual ? '연간' : '분기'} 영업이익</span><b>${fmt(own.profit)}<em>억 원</em></b><small>영업이익률 ${pct(own.profit, own.revenue)}</small></div>
    </div>
    ${annual ? '' : meetingMinutes(s, q) + forecastComparison(end)}${quarterDecisions(end)}
    ${financeTable(board, annual)}${shareTable(board)}
    <section class="rb-section"><div class="rb-heading"><h3>당사 유동성</h3><span>${quarterLabel(q)} 말</span></div>${funds(end)}</section>
    ${personnelAndTech(board, annual)}
    ${keyNotes ? `<details class="rb-details"><summary>${quarterLabel(q)} 경영 결정과 결산 설명</summary>${keyNotes}</details>` : ''}
  </article>`;
    const ended = s.status !== 'playing' && s.history.at(-1)?.q === q;
    const foot = `<button class="outline" type="button" data-page="ledger">분기 결산 기록</button>
    ${ended ? '<button class="primary" type="button" data-page="report">캠페인 성과표</button>' : '<button class="primary" type="button" data-action="close">보고서 닫기</button>'}`;
    return {
        title,
        body,
        foot
    };
}
