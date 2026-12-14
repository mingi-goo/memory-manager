import { PRODUCTS, quarterLabel } from '../engine/types.js?v=0.9.1';
import { availableOffers, baselineDemand, demandGrowth, effectiveOffers } from '../engine/market.js?v=0.9.1';
import { icon } from './icons.js?v=0.9.1';
const nf = new Intl.NumberFormat('ko-KR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
});
const price = new Intl.NumberFormat('ko-KR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
});
const colors = {
    DRAM: '#3367ea',
    HBM: '#098e86',
    NAND: '#c87b30'
};
const escape = (v)=>v.replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
const sumActive = (s, read, p)=>s.companies.reduce((sum, c)=>sum + (c.active ? read(c)[p] : 0), 0);
const lastRow = (s)=>s.history.at(-1)?.market;
export function actualPriceStrip(s, product) {
    const m = lastRow(s), historical = m ? `${quarterLabel(m.q)} 시장 ASP` : '첫 결산 전 · 시장 ASP';
    const cards = (product ? [
        product
    ] : PRODUCTS).map((p)=>{
        const realised = m && m.sold[p] > 0 ? price.format(m.prices[p]) : '—';
        return `<div><strong style="--market-product:${colors[p]}">${p}</strong><b>${realised}</b><small>${s.status === 'playing' ? '이번' : '최종'} 기준가 ${price.format(s.world.prices[p])}</small></div>`;
    }).join('');
    return `<div class="mi-price-strip"><p>${historical}<span>억 원 / 천 판매단위</span></p><div>${cards}</div></div>`;
}
function snapshot(s, sales) {
    const historical = s.status === 'playing' ? null : lastRow(s);
    const q = historical?.q ?? s.quarterIndex, last = lastRow(s);
    return {
        q,
        period: historical ? '최종 결산' : '개장',
        basic: baselineDemand(s.world, q),
        demand: historical?.demand ?? s.world.demand,
        available: historical?.offered ?? availableOffers(s),
        effective: historical ? historical.effectiveOffered : effectiveOffers(s, sales),
        incoming: (p)=>historical?.supply[p] ?? sumActive(s, (c)=>c.ops.opening.completed, p),
        inventory: (p)=>historical?.inventory[p] ?? sumActive(s, (c)=>c.ops.opening.inventoryBefore, p),
        stockLabel: historical ? '기말 재고' : '기초 재고',
        unmet: (p)=>last ? Math.max(0, last.demand[p] - last.sold[p]) : null,
        unmetPeriod: last ? `${quarterLabel(last.q)} 미충족 수요` : '미충족 수요'
    };
}
function balanceStatus(supply, demand) {
    const gap = supply - demand;
    if (Math.abs(gap) < .05) return {
        text: '공급·수요 균형',
        tone: 'even'
    };
    return {
        text: `${gap > 0 ? '공급 초과' : '공급 부족'} ${nf.format(Math.abs(gap))}`,
        tone: gap > 0 ? 'surplus' : 'shortage'
    };
}
function customerOrders(s, p) {
    const m = lastRow(s), customer = m?.customerDemand?.[p];
    if (!m) return '<p class="mi-order-note">첫 결산 후 실제 재주문과 경쟁 수주를 공개합니다.</p>';
    if (!customer || !m.retainedSales || !m.contestedSales) return '<p class="mi-order-note">이전 엔진의 결산에는 고객별 주문 구분이 기록되지 않았습니다.</p>';
    const firm = s.companies[0].id, retained = m.retainedSales[firm]?.[p] ?? 0, contested = m.contestedSales[firm]?.[p] ?? 0;
    return `<details class="desk-detail"><summary>${quarterLabel(m.q)} 고객 주문 · 당사 재주문 ${nf.format(retained)} / 경쟁 수주 ${nf.format(contested)}</summary>
    <p>시장 수요 ${nf.format(m.demand[p])}천 중 기존 공급선 우선 검토 ${nf.format(customer.repeat)}천, 재입찰 ${nf.format(customer.rebid)}천, 신규 ${nf.format(customer.newDemand)}천입니다. 우선 검토에서 풀린 ${nf.format(customer.released)}천은 경쟁 물량에 다시 배분합니다. 미충족 수요는 ${nf.format(customer.unfilled)}천입니다.</p></details>`;
}
export function marketBalance(s, p, sales) {
    const snap = snapshot(s, sales);
    const incoming = snap.incoming(p), available = snap.available[p], demand = snap.demand[p], effective = snap.effective?.[p];
    const physical = balanceStatus(available, demand);
    const scale = Math.max(1, snap.basic[p], demand, incoming, available, effective ?? 0);
    const bar = (label, v, kind)=>`<div class="mi-bar"><span>${label}</span><i><b class="${kind}" style="width:${100 * v / scale}%"></b></i><strong>${nf.format(v)}</strong></div>`;
    const unmet = snap.unmet(p), historical = lastRow(s);
    const conclusion = effective === undefined ? '해당 결산에는 유효 공급 추정 기록이 없습니다.' : `가격 반영 후 유효 공급은 수요보다 <b>${nf.format(Math.abs(effective - demand))}천 단위 ${effective >= demand ? '많습니다' : '적습니다'}.</b>`;
    const stock = historical?.overhang?.[p];
    return `<section class="mi-balance" aria-label="${p} 산업 수급"><div class="mi-caption"><b>${quarterLabel(snap.q)} ${snap.period} · ${p}</b><span>천 단위</span></div>
    <article style="--market-product:${colors[p]}"><header><h3>산업 수요와 공급</h3><span class="mi-gap ${physical.tone}">실물 ${physical.text}</span></header>
    ${bar('기준 수요', snap.basic[p], 'baseline')}${bar('실제 수요', demand, 'demand')}${bar('신규 완성', incoming, 'production')}${bar('판매 가능 총량', available, 'supply')}${effective === undefined ? '' : bar('유효 공급 추정', effective, 'effective')}
    <div class="mi-stock"><span>${snap.stockLabel} <b>${nf.format(snap.inventory(p))}</b></span><span>${snap.unmetPeriod} <b>${unmet === null ? '미결산' : nf.format(unmet)}</b></span></div></article>
    <p>${conclusion}</p><details class="desk-detail"><summary>기준 수요 성장률 · 분기당 +${price.format(demandGrowth(s.world, p) * 100)}% · 수급 집계 기준</summary><p>판매 가능 총량은 판매 자격을 갖춘 기업의 기초 재고와 신규 입고입니다. 유효 공급은 제시가격에서 실제로 주문받을 가능성을 반영한 물량입니다. 제품별 성장률은 캠페인 내내 유지됩니다. 실제 수요에는 경기·사건·가격도 반영됩니다.${stock === undefined ? '' : ` 직전 결산에서 즉시 판매가 어려운 재고는 ${nf.format(stock)}천 단위였습니다.`}</p></details>${customerOrders(s, p)}</section>`;
}
export function rivalPrices(s, compact = false) {
    const last = lastRow(s);
    const heading = `<div class="icon-heading">${icon('trend', 18)}<h2>경쟁사 실현 판매가</h2></div>`;
    const intro = last ? `<p>${quarterLabel(last.q)} 실제 판매 기준 · 억 원 / 천 판매단위</p>` : '<p>첫 분기 결산 후 회사별 실제 판매가가 공개됩니다.</p>';
    if (!last) return `<section class="panel mi-rivals ${compact ? 'mi-side' : ''}">${heading}${intro}</section>`;
    const lastByFirm = last.byProductRevenue;
    const firms = s.companies.filter((c)=>c.id !== 'sasung' && (c.active || PRODUCTS.some((p)=>(last.sales[c.id]?.[p] ?? 0) > 0)));
    const rows = firms.map((c)=>{
        const name = c.id === 'kynix' ? 'Kynix 그룹' : c.name;
        const prices = PRODUCTS.map((p)=>{
            const qty = last.sales[c.id]?.[p] ?? 0, earned = lastByFirm?.[c.id]?.[p];
            return `<td>${qty > 0 && Number.isFinite(earned) ? price.format(earned / qty) : '—'}</td>`;
        }).join('');
        return `<tr><th scope="row">${escape(name)}</th>${prices}</tr>`;
    }).join('');
    return `<section class="panel mi-rivals ${compact ? 'mi-side' : ''}">${heading}${intro}<div class="mi-table-wrap" tabindex="0" aria-label="직전 결산 경쟁사 제품별 판매단가"><table><thead><tr><th scope="col">공급사</th>${PRODUCTS.map((p)=>`<th scope="col">${p}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div><p class="mi-foot">제품별 외부 매출 ÷ 판매량. Kynix 그룹에는 Liquidigm이 포함됩니다. 거래 기록이 없으면 —로 표시합니다.</p></section>`;
}
