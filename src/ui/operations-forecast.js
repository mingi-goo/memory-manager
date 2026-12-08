import { goods, quarterLabel } from '../engine/types.js?v=0.6.1';
import { projectSales } from '../engine/market.js?v=0.6.1';
import { projection } from '../engine/operations.js?v=0.6.1';
import { DIES_PER_STACK, FACTORY } from '../engine/ops-config.js?v=0.6.1';
import { workforceFactors } from '../engine/organization.js?v=0.6.1';
const number = new Intl.NumberFormat('ko-KR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1
});
const fmt = (n)=>number.format(n);
export function packagingStatus(s) {
    const c = s.companies[0], o = c.ops, opening = o.opening;
    const factor = s.status === 'playing' ? workforceFactors(c).capacityFactor : s.quarterIndex === 0 ? 1 : s.history[s.quarterIndex - 1]?.accounts[c.id]?.people?.capacityFactor;
    const nominal = o.capacity.packaging, staffed = factor === undefined ? null : nominal * Math.min(1, Math.max(0, factor));
    const available = (opening.dieBefore + opening.receivedDies) / DIES_PER_STACK;
    const used = opening.packageAttempts, raw = opening.dieAfter;
    const bottleneck = raw > .000001 && staffed !== null && used + .000001 >= staffed;
    const reason = nominal === 0 ? '설비 없음' : bottleneck && staffed !== null && staffed + .000001 < nominal ? '인력 제약' : bottleneck ? '설비 포화' : staffed !== null && available + .000001 < staffed ? '다이 부족' : staffed !== null && staffed + .000001 < nominal ? '인력 제약' : '가동 중';
    return {
        nominal,
        staffed,
        used,
        available,
        raw,
        queued: raw / DIES_PER_STACK,
        expected: opening.packagedGood,
        reason
    };
}
export function packagingSummary(s) {
    const k = packagingStatus(s);
    const precision = k.staffed !== null && k.staffed < k.nominal - .000001 && fmt(k.nominal) === fmt(k.staffed) ? 3 : 1;
    const capacity = (value)=>value.toLocaleString('ko-KR', {
            minimumFractionDigits: 1,
            maximumFractionDigits: precision
        });
    const labels = [
        [
            '명목 설비',
            capacity(k.nominal)
        ],
        [
            '인력 반영 한도',
            k.staffed === null ? '미기록' : capacity(k.staffed)
        ],
        [
            '이번 실제 투입',
            capacity(k.used)
        ]
    ];
    return `<div class="op-package" aria-label="HBM 패키징 제약"><div class="op-section-title"><h3>HBM 패키징</h3><span>천 스택/분기</span></div><dl>${labels.map(([l, v])=>`<div><dt>${l}</dt><dd>${v}</dd></div>`).join('')}</dl>
    <p>${k.reason} · 남은 다이 <b>${fmt(k.raw)}천 개</b> (${fmt(k.queued)}천 스택분). 스택당 다이 ${DIES_PER_STACK}개를 사용합니다. 이번 패키징 투입분 중 양품 ${fmt(k.expected)}천 스택은 다음 분기 입고 예정입니다.</p></div>`;
}
export function factoryOutlook(s, d, p, starts, offers) {
    const q = s.quarterIndex, c = s.companies[0], recent = s.history.slice(-4);
    const currentOffer = (offers ?? projectSales(s, d.policy.sales))[p];
    const recentRate = recent.length ? recent.reduce((n, row)=>n + row.market.sales[c.id][p], 0) / recent.length : null;
    const rate = recentRate ?? currentOffer.quantity;
    const schedule = s.status === 'playing' && q + 1 < s.campaignLength ? projection(c, q, d.policy, starts).filter((r)=>r.q < s.campaignLength) : [];
    const stop = {
        ...d.policy,
        dramUtil: 0,
        nandUtil: 0
    };
    const oldHBM = p === 'HBM' && schedule.length ? projection(c, q, stop, goods()) : [];
    const proposalHBM = oldHBM.length ? projection(c, q, stop, starts) : [];
    let end = currentOffer.remaining, continuedEnd = end;
    const rows = schedule.map((step, i)=>{
        const committed = step.committed[p];
        const olderPackaging = p === 'HBM' ? oldHBM[i].planned.HBM : 0;
        const proposal = p === 'HBM' ? Math.max(0, proposalHBM[i].planned.HBM - olderPackaging) : step.q === q + FACTORY.frontEndLead ? step.planned[p] : 0;
        const later = Math.max(0, step.planned[p] - proposal - olderPackaging);
        const available = end + committed + olderPackaging + proposal;
        const sales = Math.min(rate, available);
        end = Math.max(0, available - sales);
        const continuedAvailable = continuedEnd + committed + step.planned[p];
        continuedEnd = Math.max(0, continuedAvailable - rate);
        return {
            q: step.q,
            committed,
            olderPackaging,
            proposal,
            later,
            rate,
            sales,
            end,
            continuedEnd
        };
    });
    return {
        q,
        p,
        firstProposal: rows.find((row)=>row.proposal > 1e-8)?.q ?? null,
        proposalTotal: rows.reduce((sum, row)=>sum + row.proposal, 0),
        fundedWafers: starts[p],
        recentCount: recent.length,
        recentRate,
        rate,
        openingStock: currentOffer.available,
        currentSales: currentOffer.quantity,
        startingStock: currentOffer.remaining,
        rows
    };
}
export function factoryForecastTable(s, d, p, starts, offers) {
    const v = factoryOutlook(s, d, p, starts, offers), unit = p === 'HBM' ? '천 스택' : '천 단위';
    const next = v.firstProposal === null ? v.fundedWafers > .000001 ? '표시 기간 내 도착 없음' : '신규 투입 없음' : quarterLabel(v.firstProposal) + '부터';
    if (!v.rows.length) return `<section class="op-forecast"><h3>${p} 창고 전망</h3><p class="op-note">캠페인 내 남은 입고 분기가 없습니다. 이번 분기 예상 판매 후 재고 ${fmt(v.startingStock)}${unit}.</p></section>`;
    const cell = (key, label, value, foot = '')=>`<td data-field="${key}" data-label="${label}"><b>${fmt(value)}</b>${foot ? `<small>${foot}</small>` : ''}</td>`;
    return `<section class="op-forecast" data-forecast-product="${p}" aria-label="${p} 생산과 재고 전망"><div class="op-section-title"><h3>${p} 입고·재고 전망</h3><span>${unit}</span></div>
    <p class="op-arrival">이번 제안 <strong data-proposal-starts>${fmt(v.fundedWafers)}천 장</strong> → <strong data-first-arrival>${next}</strong>${v.firstProposal === null ? '' : ` · 표 안에 ${fmt(v.proposalTotal)}${unit} 입고 예상`}</p>
    <p class="op-scenario">이번 투입까지만 반영 · 이후 신규 투입 0</p>
    <div class="op-table-wrap"><table aria-label="${p} 향후 4분기 공급 전망"><thead><tr><th scope="col">입고 분기</th><th scope="col">기투입 WIP 확정</th><th scope="col">이번 제안 도착</th><th scope="col">판매속도</th><th scope="col">기말재고 예상</th></tr></thead><tbody>
    ${v.rows.map((row)=>`<tr data-forecast-q="${row.q}"><th scope="row">${quarterLabel(row.q)}</th>${cell('committed', '기투입 확정', row.committed, row.olderPackaging > .000001 ? `기존 다이 후처리 +${fmt(row.olderPackaging)} 예상` : '')}${cell('proposal', '이번 제안 도착', row.proposal)}${cell('rate', '판매속도', row.rate, row.sales + .000001 < row.rate ? `가용량 ${fmt(row.sales)}까지` : '')}${cell('stock', '기말재고 예상', row.end)}</tr>`).join('')}</tbody></table></div>
    <p class="op-note">현재 재고 ${fmt(v.openingStock)} − 당기 예상 판매 ${fmt(v.currentSales)} = 전망 시작 재고 <b>${fmt(v.startingStock)}${unit}</b>. ${v.recentCount ? `판매속도는 직전 ${v.recentCount}개 결산의 당사 평균 판매량입니다.` : '첫 결산 전이므로 판매속도에 당기 예상 판매량을 임시 적용했습니다.'} 기말재고는 가용 재고만큼 판매하고, 다음 분기부터 새 웨이퍼를 더 넣지 않는 경우입니다.</p>
    <details class="op-assumptions"><summary>이후에도 현재 가동률을 유지하면</summary><p>이번 제안에 더해 이후 분기에도 같은 가동률로 투입하고 생산 자금이 확보되는 경우입니다. 두 전망 모두 인력·연구단계 유지와 기존 공사비 정상 납부를 가정합니다.${p === 'HBM' ? ' 기존 다이와 전공정 WIP는 먼저 패키징합니다. 최종 공정에 이미 들어간 스택만 WIP 확정에 포함됩니다.' : ''}</p>
    <dl>${v.rows.map((row)=>`<div><dt>${quarterLabel(row.q)}</dt><dd>후속 투입 입고 +${fmt(row.later)} · 기말재고 ${fmt(row.continuedEnd)}${unit}</dd></div>`).join('')}</dl></details></section>`;
}
