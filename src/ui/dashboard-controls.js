import { PRODUCTS, quarterLabel } from '../engine/types.js?v=0.6.1';
import { fundedProduction, planProduction } from '../engine/operations.js?v=0.6.1';
import { PRICE_ADJUSTMENT_LIMIT } from '../engine/market-config.js?v=0.6.1';
import { projectSales, recommendSalesPrices } from '../engine/market.js?v=0.6.1';
import { FACTORY } from '../engine/ops-config.js?v=0.6.1';
import { payroll, workforceFactors } from '../engine/organization.js?v=0.6.1';
import { directivePreview } from './directives.js?v=0.6.1';
import { icon } from './icons.js?v=0.6.1';
import { factoryForecastTable, packagingStatus, packagingSummary } from './operations-forecast.js?v=0.6.1';
export const num = (n, digits = 0)=>n.toLocaleString('ko-KR', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits
    });
export const colors = {
    DRAM: '#3367ea',
    HBM: '#08a69d',
    NAND: '#ec9850'
};
const objectiveNames = {
    revenue: '매출 최대',
    grossProfit: '매출총이익 최대'
};
const suggestions = new WeakMap();
function advisor(s) {
    let found = suggestions.get(s);
    if (!found) {
        const { revenue, grossProfit } = recommendSalesPrices(s);
        const revenueForecast = projectSales(s, revenue);
        const samePrices = PRODUCTS.every((p)=>revenue[p] === grossProfit[p]);
        found = {
            revenue: {
                prices: revenue,
                projected: revenueForecast
            },
            grossProfit: {
                prices: grossProfit,
                projected: samePrices ? revenueForecast : projectSales(s, grossProfit)
            }
        };
        suggestions.set(s, found);
    }
    return found;
}
export const recommendedSales = (s, objective = 'revenue')=>({
        ...advisor(s)[objective].prices
    });
function signed(value, digits) {
    const rounded = Number(value.toFixed(digits));
    return `${rounded > 0 ? '+' : rounded < 0 ? '−' : ''}${num(Math.abs(rounded), digits)}`;
}
function range(key, label, value, min, max, disabled) {
    const id = 'desk-' + key.replaceAll('.', '-');
    return `<label class="desk-range" for="${id}">
    <span class="desk-range-head"><span>${label}</span><output>${min < 0 ? signed(value, 0) : num(value)}%</output></span>
    <input id="${id}" type="range" min="${min}" max="${max}" step="1" value="${value}" data-policy="${key}"
      aria-label="${label}" ${disabled ? 'disabled' : ''}>
    <span class="desk-range-ends"><span>${min}%</span>${min < 0 ? '<span>시장 기준가</span>' : ''}<span>${min < 0 ? '+' : ''}${max}%</span></span>
  </label>`;
}
function comparison(value, base, unit, digits = 1) {
    return `<small class="desk-delta">기존 대비 ${signed(value - base, digits)}${unit}</small>`;
}
function stat(label, repr, delta = '') {
    return `<div><dt>${label}</dt><dd>${repr}</dd>${delta}</div>`;
}
export function productTabs(selected) {
    return `<div class="desk-tabs" role="group" aria-label="제품 선택">${PRODUCTS.map((p)=>`<button type="button" data-focus-product="${p}" aria-pressed="${p === selected}" style="--desk-product:${colors[p]}"><i></i>${p}</button>`).join('')}</div>`;
}
function comparePrices(s, d, now, p) {
    const advice = advisor(s);
    const alternatives = [
        advice.revenue,
        advice.grossProfit
    ];
    const prices = [
        d.policy.sales[p],
        ...alternatives.map((option)=>option.prices[p])
    ];
    const estimates = [
        now[p],
        ...alternatives.map((option)=>option.projected[p])
    ];
    const metric = (field, label, unit)=>{
        const cells = estimates.map((row, index)=>{
            const current = index === 0 ? ` data-sales-${field}="${p}"` : '';
            const margin = field === 'grossProfit' && row.revenue > 0 ? `<small>${num(100 * row.grossProfit / row.revenue, 1)}%</small>` : '';
            return `<td${current}>${num(row[field], 1)}${margin}</td>`;
        }).join('');
        return `<tr data-price-metric="${field}"><th scope="row">${label} <small>${unit}</small></th>${cells}</tr>`;
    };
    const controls = [
        'revenue',
        'grossProfit'
    ].map((objective)=>{
        const chosen = advice[objective].prices[p] === d.policy.sales[p];
        const name = objectiveNames[objective];
        return `<button type="button" data-recommend="${p}" data-objective="${objective}" aria-label="${p} ${name} 가격 ${chosen ? '적용 중' : '적용'}" aria-disabled="${chosen}">${name} ${chosen ? '적용 중' : '적용'}</button>`;
    }).join('');
    const quote = s.history.length ? '경쟁사가 직전 분기의 할인·할증률을 유지한다고 가정합니다.' : '첫 분기는 경쟁사의 초기 할인·할증률을 사용합니다.';
    const note = now[p].available <= 0 ? '현재 판매 가능 재고가 없어 두 기준의 예상 판매량은 0입니다.' : prices[1] === prices[2] ? '이번 분기는 두 기준의 추천 가격이 같습니다.' : '';
    return `<div class="price-compare"><table data-price-comparison="${p}"><caption>${p} 판매가격 비교</caption>
    <thead><tr><th scope="col">예상 지표</th><th scope="col">현재안</th><th scope="col">매출 최대</th><th scope="col">매출총이익 최대</th></tr></thead><tbody>
    <tr><th scope="row">제시가 <small>억/천 단위</small></th>${estimates.map((row, i)=>`<td${i === 0 ? ` data-sales-unit="${p}"` : ''}>${num(row.unitPrice, 2)}<small>${signed(prices[i], 0)}%</small></td>`).join('')}</tr>
    ${metric('quantity', '판매량', '천 단위')}${metric('revenue', '매출·현금 회수', '억 원')}${metric('grossProfit', '매출총이익', '억 원 · 이익률')}${metric('remaining', '판매 후 재고', '천 단위')}
    </tbody></table><div class="price-options">${controls}</div>
    ${note ? `<p class="price-note">${note}</p>` : ''}
    <p class="price-assumption">${quote} 당사 재고와 장부원가, 현재 시장 수요로 계산한 예상치입니다. 경쟁사가 이번 분기 제시가를 바꾸면 결산 판매량과 손익도 달라질 수 있습니다.</p></div>`;
}
export function priceControls(s, d, now, previous, p) {
    const row = now[p], prior = previous[p];
    const margin = row.revenue > 0 ? `${num(100 * row.grossProfit / row.revenue, 1)}%` : '—';
    const unitCost = row.available > 0 ? s.companies[0].ops.inventoryValue[p] / row.available : null;
    const last = s.history.at(-1)?.market;
    const historical = last && last.sold[p] > 0 ? `${num(last.prices[p], 2)}억` : '거래 기록 없음';
    const money = (value)=>`${num(value, 1)} <small>억 원</small>`;
    const qty = (value)=>`${num(value, 1)} <small>천 단위</small>`;
    const unit = `${num(row.unitPrice, 2)} <small>억/천 단위</small>`;
    const figures = stat('당사 제시가', unit, comparison(row.unitPrice, prior.unitPrice, '억', 2)) + stat('예상 판매량', qty(row.quantity), comparison(row.quantity, prior.quantity, '천')) + stat('매출 · 현금 회수', money(row.revenue), comparison(row.revenue, prior.revenue, '억')) + stat('예상 매출총이익', money(row.grossProfit), comparison(row.grossProfit, prior.grossProfit, '억')) + stat('매출총이익률', margin) + stat('판매 후 재고', qty(row.remaining), comparison(row.remaining, prior.remaining, '천'));
    const loss = row.grossProfit < -.00001 ? `<p class="desk-alert" role="status">판매단가가 장부원가보다 낮습니다. 예상 판매 시 매출총손실 ${num(-row.grossProfit, 1)}억 원입니다.</p>` : '';
    const advice = s.status === 'playing' ? advisor(s) : null;
    const recommendation = advice ? comparePrices(s, d, now, p) : '';
    return `<section class="panel desk-controls desk-single" aria-label="판매가격 결정"><div class="desk-title"><div class="icon-heading">${icon('settings', 18)}<h2>${p} 판매가격 결정</h2></div><span>이번 분기</span></div>
    <p class="desk-reference">시장 기준가 <b>${num(row.quote, 2)}억</b> · 직전 시장 ASP <b>${historical}</b> <small>/ 천 단위</small></p>
    <div class="desk-decision" style="--desk-product:${colors[p]}">${range(`sales.${p}`, `${p} 가격 조정`, d.policy.sales[p], -PRICE_ADJUSTMENT_LIMIT, PRICE_ADJUSTMENT_LIMIT, s.status !== 'playing')}</div>
    ${recommendation}${loss}
    <div class="camp-orders"><b>예상 주문 구성</b><span>기존 공급선 재주문 <strong>${num(row.retained, 1)}</strong>천 · 경쟁 수주 <strong>${num(row.contested, 1)}</strong>천</span>
    <i aria-hidden="true"><em style="width:${row.quantity > 0 ? 100 * row.retained / row.quantity : 0}%"></em></i></div>
    <details class="desk-detail"><summary>직전 정책 대비 손익·현금 회수</summary><dl class="desk-figures">${figures}</dl><p>현재 재고 ${num(row.available, 1)}천 단위 · 평균 장부원가 ${unitCost === null ? '—' : num(unitCost, 2) + '억/천 단위'}. 판매대금은 당기에 회수합니다. 매출총이익은 예상 매출에서 판매될 재고의 장부원가를 차감한 금액입니다. 기존 대비는 같은 시장에서 직전 정책을 유지할 때와의 차이입니다.</p>
    <p>전 제품 예상 매출 ${num(PRODUCTS.reduce((sum, k)=>sum + now[k].revenue, 0), 1)}억 원.</p>${advice ? `<button type="button" class="outline" data-recommend="all" data-objective="revenue" ${PRODUCTS.every((k)=>d.policy.sales[k] === advice.revenue.prices[k]) ? 'disabled' : ''}>세 제품 매출 최대 가격 적용</button>` : ''}</details>
    </section>`;
}
export function productionEstimate(s, d, offers = projectSales(s, d.policy.sales)) {
    const c = directivePreview(s, d).company;
    const revenue = PRODUCTS.reduce((sum, p)=>sum + offers[p].revenue, 0);
    const capacityFactor = workforceFactors(c).capacityFactor;
    const cashAvailable = Math.max(0, c.cash + revenue - payroll(c));
    const requested = planProduction(c, d.policy, capacityFactor);
    const funded = fundedProduction(c, d.policy, capacityFactor, cashAvailable);
    const shortfall = Math.max(0, requested.feVariable + requested.fixedCash + c.ops.opening.packageVariable - cashAvailable);
    const prior = fundedProduction(c, c.policy, capacityFactor, cashAvailable);
    return {
        requested,
        funded,
        prior,
        shortfall,
        cashAvailable,
        offers
    };
}
export function packageQueue(s) {
    const pack = packagingStatus(s);
    return {
        raw: pack.raw,
        queued: pack.queued,
        capacity: pack.staffed ?? pack.nominal,
        used: pack.used
    };
}
export function supplyControls(s, d, p, estimate = productionEstimate(s, d)) {
    const q = s.quarterIndex, stop = s.status !== 'playing';
    const { requested, funded, prior, shortfall, cashAvailable } = estimate;
    const shared = p !== 'NAND';
    const util = shared ? range('dramUtil', 'DRAM 계열 가동률', d.policy.dramUtil, 0, 100, stop) : range('nandUtil', 'NAND 가동률', d.policy.nandUtil, 0, 100, stop);
    const mix = shared ? range('hbmMix', '공유 웨이퍼 중 HBM 비중', d.policy.hbmMix, 0, 100, stop) : '';
    const cash = (v)=>`${num(v, 1)} <small>억 원</small>`;
    const wafer = (v)=>`${num(v, 1)} <small>천 장</small>`;
    const cost = stat('희망 웨이퍼 투입', wafer(requested.starts[p])) + stat('자금 반영 예상 투입', wafer(funded.starts[p])) + stat('미투입 예상', wafer(requested.starts[p] - funded.starts[p])) + stat('신규 투입 변동비', cash(funded.feVariable), comparison(funded.feVariable, prior.feVariable, '억')) + stat('설비 고정 현금비', cash(funded.fixedCash - funded.carryingCash)) + stat('예상 단위당 고정비', funded.unitFixed === null ? '투입 없음' : `${num(funded.unitFixed, 2)} <small>억/천 단위</small>`);
    const lag = FACTORY.frontEndLead + (p === 'HBM' ? FACTORY.packageLead : 0);
    const timing = q + lag >= s.campaignLength ? '이번 웨이퍼는 캠페인 종료 후에야 입고할 수 있습니다.' : `지금 투입하면 <b>${quarterLabel(q + lag)}</b>부터 입고할 수 있습니다${p === 'HBM' ? ' (패키징 여유 시)' : ''}.`;
    return `<section class="panel desk-controls desk-single" aria-label="생산 투입 결정">
    <div class="desk-title"><div class="icon-heading">${icon('factory', 18)}<h2>${p} 생산 투입 결정</h2></div><span>이번 분기</span></div>
    <p class="desk-reference">${timing} 기존 WIP는 감산 후에도 완성됩니다.</p>
    <div class="desk-decision desk-production-knobs" style="--desk-product:${colors[p]}">${util}${mix}</div>
    ${shortfall > .05 ? `<p class="desk-alert" role="status">생산 자금 ${num(shortfall, 1)}억 원 부족 예상 · ${requested.feVariable > 0 ? `전 제품 희망 투입의 ${num(100 * funded.fundingFraction, 1)}%를 집행할 수 있습니다.` : '기존 설비·패키징 비용을 충당할 현금이 부족합니다.'}</p>` : ''}
    ${factoryForecastTable(s, d, p, funded.starts, estimate.offers)}
    ${p === 'HBM' ? packagingSummary(s) : ''}
    <dl class="desk-figures">${cost}</dl><details class="desk-detail"><summary>전 제품 자금 산정</summary><p>그룹 이전, 예상 판매대금과 급여를 반영한 생산용 현금 ${num(cashAvailable, 1)}억 원. 고정비, 재고 보유비, 기존 패키징비를 먼저 반영합니다. 신규 변동비와 단위당 고정비는 전 제품 기준입니다. 기존 대비는 같은 자금으로 직전 가동률을 유지할 때와의 차이입니다.</p></details>
    </section>`;
}
