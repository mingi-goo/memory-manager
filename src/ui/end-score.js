import { quarterLabel } from '../engine/types.js?v=0.9.1';
import { DIFFICULTIES } from '../engine/difficulty.js?v=0.9.1';
import { campaignMetrics } from '../engine/campaign-metrics.js?v=0.9.1';
export { campaignMetrics } from '../engine/campaign-metrics.js?v=0.9.1';
const EPS = 1e-7;
const esc = (x)=>String(x).replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
const fmt = (n)=>n.toLocaleString('ko-KR', {
        maximumFractionDigits: 1
    });
const signed = (n)=>`${Math.abs(n) < 0.05 ? '' : n > 0 ? '+' : '−'}${fmt(Math.abs(n))}`;
const rank = (f)=>f.rank === null ? '미집계' : `${f.tied ? '공동 ' : ''}${f.rank}위`;
const money = (n)=>`${fmt(n)}억 원`;
const trophy = '<svg viewBox="0 0 24 24" aria-hidden="true" shape-rendering="crispEdges"><path fill="#714b29" d="M6 2h12v2h4v9h-4v2h-4v4h4v3H6v-3h4v-4H6v-2H2V4h4z"/><path fill="#e9ac41" d="M8 4h8v8h-2v2h-4v-2H8zM4 6h2v5H4zm14 0h2v5h-2zM8 20h8v1H8z"/><path fill="#ffe49a" d="M9 5h2v5H9z"/></svg>';
const chart = '<svg viewBox="0 0 24 24" aria-hidden="true" shape-rendering="crispEdges"><path fill="#405878" d="M3 3h2v16h16v2H3z"/><path fill="#74bfa9" d="M7 12h3v5H7zm5-4h3v9h-3zm5-4h3v13h-3z"/></svg>';
function ledgerVersions(s) {
    const ends = [
        [
            '0.3.0',
            s.legacyQuarters
        ],
        [
            '0.4.0',
            s.v04Quarters
        ],
        [
            '0.4.1',
            s.v041Quarters
        ],
        [
            '0.5.0',
            s.v05Quarters
        ],
        [
            '0.7.0',
            s.v07Quarters
        ],
        [
            '0.8.0',
            s.v08Quarters
        ],
        [
            s.engineVersion,
            s.history.length
        ]
    ];
    const segments = [];
    let start = 0;
    for (const [version, end] of ends){
        if (end === undefined || end <= start) continue;
        segments.push({
            version,
            count: end - start
        });
        start = end;
    }
    if (segments.length < 2) return segments[0]?.version ?? s.engineVersion;
    return segments.map((x)=>x.version + ' (' + x.count + '분기)').join(' → ');
}
export function campaignScore(s) {
    const b = campaignMetrics(s), own = b.own;
    const stopped = s.status === 'insolvent' || s.status === 'dismissed';
    const headline = stopped ? '경영 중단 · 성과 기록' : s.status === 'playing' ? '현재까지의 경영 성적' : own.profit < -EPS ? '완주 · 누적 적자' : own.profit > EPS ? '완주 · 누적 흑자' : '완주 · 손익분기';
    const winner = s.status === 'complete' && own.rank === 1 && own.profit > EPS;
    const card = (label, value, detail)=>`<div class="mm-score-card"><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(detail)}</small></div>`;
    const cards = card('누적 영업이익 순위', rank(own), `${b.rankedCount}개 회사 집계`) + card('당사 누적 영업이익', money(own.profit), `${b.quarters}개 결산 분기 합계`) + card('최고 이익 경쟁사와의 격차', b.profitGap === null ? '비교 불가' : signed(b.profitGap) + '억 원', b.bestPeer ? `${b.bestPeer.name} ${money(b.bestPeer.profit)} 대비` : '경쟁사 실적 없음') + card('당사 누적 영업이익률', own.margin === null ? '계산 불가' : fmt(own.margin) + '%', b.marginGap === null ? '주요 2사와 비교 불가' : `주요 2사 대비 ${signed(b.marginGap)}%p`);
    const rows = b.firms.map((f)=>`<tr${f.id === own.id ? ' class="mm-score-own"' : ''}><th scope="row">${esc(f.name)}${f.id === own.id ? '<small>당사</small>' : ''}</th><td>${esc(rank(f))}</td><td>${esc(money(f.profit))}</td><td>${esc(money(f.revenue))}</td><td>${f.margin === null ? '—' : esc(fmt(f.margin)) + '%'}</td><td>${esc(f.id === own.id && stopped ? '경영 중단' : f.status)}</td></tr>`).join('');
    const period = b.quarters ? `${quarterLabel(s.history[0].q)} ~ ${quarterLabel(s.history.at(-1).q)}` : '결산 전';
    return `<section class="mm-box mm-end-score" aria-labelledby="campaign-score-title">
    <header class="mm-score-head"><span class="mm-score-icon">${winner ? trophy : chart}</span><div><p>CEO 경영 성적표</p><h2 id="campaign-score-title">${esc(headline)}</h2></div></header>
    <div class="mm-score-cards">${cards}</div>
    <p class="mm-note">격차가 양수이면 가장 높은 누적 영업이익을 낸 경쟁사보다 앞섭니다. 영업이익률은 회사 규모 차이를 함께 살펴보는 지표입니다.</p>
    <div class="mm-table-scroll" tabindex="0" role="region" aria-label="전체 회사 누적 경영 성적"><table class="mm-table mm-table--wide mm-score-table"><thead><tr><th scope="col">회사</th><th scope="col">영업이익 순위</th><th scope="col">누적 영업이익</th><th scope="col">누적 매출</th><th scope="col">영업이익률</th><th scope="col">종료 시점 상태</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="mm-note">영업이익률 = 누적 영업이익 ÷ 누적 매출. 주요 2사는 Kynix·Nanocron이며 두 회사의 이익과 매출을 각각 합산해 비교합니다. Liquidigm은 Kynix 그룹에 포함됩니다. 첫 판매 전 후발업체는 순위에서 제외하고, 판매를 시작하면 준비 기간의 손익도 모두 포함합니다.</p>
    <p class="mm-note">누적 영업이익은 재고 평가손익과 성과급 비용이 반영된 회계이익이며 현금 잔액과 다릅니다. 투자 약정과 미지급 의무는 아래에서 함께 확인하세요. ${stopped ? '중도 종료 기록은 완주 기록과 구분합니다. ' : ''}다른 플레이와 비교할 때는 시드·난이도·캠페인 길이·엔진 버전을 맞추세요.</p>
    <p class="mm-score-meta">시드 ${esc(s.seed)} · ${DIFFICULTIES[s.difficulty].label} · ${esc(period)} · ${b.quarters}/${s.campaignLength}분기 · 결산 엔진 ${esc(ledgerVersions(s))}</p>
  </section>`;
}
