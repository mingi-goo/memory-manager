import { MAX_TECH } from './ops-config.js?v=0.9.1';
import { campaignMetrics } from './campaign-metrics.js?v=0.9.1';
import { outstandingAwards } from './organization.js?v=0.9.1';
const evidence = (label, value, unit = '')=>({
        label,
        value,
        unit
    });
const points = (value, maximum)=>value === null ? 0 : Math.round(Math.min(maximum, Math.max(0, value)));
export function finalScore(s) {
    if (s.status === 'playing') return null;
    const metrics = campaignMetrics(s);
    const { own, bestPeer, profitGap } = metrics;
    const company = s.companies.find((c)=>c.id === own.id);
    const relativeBase = bestPeer && own.quarters > 0 ? Math.max(1, own.revenue, bestPeer.revenue) : null;
    const relativePercent = profitGap !== null && relativeBase !== null ? 100 * profitGap / relativeBase : null;
    const recent = s.history.slice(-4);
    const ownAccounts = recent.flatMap((r)=>r.accounts[own.id] ? [
            r.accounts[own.id]
        ] : []);
    const close = s.history.at(-1)?.accounts[own.id];
    const bonusDue = Math.max(0, outstandingAwards(company.org));
    const capexDue = company.ops.projects.reduce((sum, p)=>sum + Math.max(0, p.total - p.paid), 0);
    const cashAfterObligations = close ? close.cash - close.debt - bonusDue - capexDue : null;
    const costs = ownAccounts.reduce((sum, a)=>sum + a.payroll + a.ops.fixedCash, 0);
    const averageCost = ownAccounts.length > 0 ? costs / ownAccounts.length : null;
    const cashQuarters = cashAfterObligations !== null && averageCost !== null && averageCost > 0 ? Math.max(0, cashAfterObligations) / averageCost : null;
    const ownRecentRevenue = ownAccounts.reduce((sum, a)=>sum + a.revenue, 0);
    const marketRevenue = recent.reduce((sum, r)=>sum + metrics.firms.reduce((n, f)=>n + (r.accounts[f.id]?.revenue ?? 0), 0), 0);
    const share = marketRevenue > 0 && ownAccounts.length > 0 ? 100 * ownRecentRevenue / marketRevenue : null;
    const { tech } = company.ops;
    const { workforce, morale, trust, awards, laborTension = 0 } = company.org;
    const lastAward = awards.at(-1);
    const skilledCoverage = Math.min(1, workforce.skilled / Math.max(1, workforce.target));
    const moraleFactor = Math.max(0, morale - laborTension / 2) / 100;
    const sharing = lastAward && lastAward.profitBeforeBonus > 0 ? Math.min(1, lastAward.bonusPercent / 5) : 1;
    const skills = 2 * skilledCoverage + moraleFactor + 2 * sharing;
    const levels = tech.yield + tech.stack + tech.nand;
    const components = [
        {
            id: 'competitiveness',
            label: '누적 이익 경쟁력',
            max: 30,
            points: points(relativePercent === null ? null : 15 + 0.75 * relativePercent, 30),
            explanation: '당사와 누적 영업이익 1위 경쟁사의 이익 차이를 양사 중 큰 누적 매출(최소 1억 원)로 나눕니다. 동률은 15점이며 격차율 −20%에서 0점, +20%에서 30점입니다. 비교할 회사 실적이 없으면 0점입니다.',
            evidence: [
                evidence('당사 누적 영업이익', own.quarters ? own.profit : null, '억 원'),
                evidence('비교 경쟁사', bestPeer?.name ?? null),
                evidence('비교 가능 경쟁사', metrics.rankedCount - Number(own.eligible), '개사'),
                evidence('경쟁사 누적 영업이익', bestPeer?.profit ?? null, '억 원'),
                evidence('이익 격차', relativeBase === null ? null : profitGap, '억 원'),
                evidence('비교 기준 매출', relativeBase, '억 원'),
                evidence('매출 대비 이익 격차율', relativePercent, '%')
            ]
        },
        {
            id: 'margin',
            label: '누적 영업이익률',
            max: 20,
            points: points(own.margin === null ? null : 20 * own.margin / 30, 20),
            explanation: '전체 결산의 영업이익 합계를 같은 기간 매출 합계로 나눕니다. 이익률 0% 이하는 0점, 30% 이상은 20점이며 매출이 없으면 0점입니다.',
            evidence: [
                evidence('집계 기간', own.quarters, '분기'),
                evidence('누적 영업이익', own.quarters ? own.profit : null, '억 원'),
                evidence('누적 매출', own.quarters ? own.revenue : null, '억 원'),
                evidence('누적 영업이익률', own.margin, '%')
            ]
        },
        {
            id: 'liquidity',
            label: '현금 안전성',
            max: 15,
            points: points(cashQuarters === null ? null : 15 * cashQuarters / 8, 15),
            explanation: '기말 현금에서 차입금·미지급 성과급·미납 설비 약정액을 차감합니다. 잔액으로 최근 최대 4분기의 평균 급여와 고정 현금비(보관비 포함)를 몇 분기 충당할지 평가합니다. 0분기는 0점, 8분기 이상은 15점이며 비용 기준이 없으면 0점입니다.',
            evidence: [
                evidence('기말 현금', close?.cash ?? null, '억 원'),
                evidence('기말 차입금', close?.debt ?? null, '억 원'),
                evidence('미지급 성과급', bonusDue, '억 원'),
                evidence('미납 설비 투자 약정', capexDue, '억 원'),
                evidence('의무 차감 후 현금', cashAfterObligations, '억 원'),
                evidence('비용 집계 기간', ownAccounts.length, '분기'),
                evidence('급여·고정 현금비 분기평균', averageCost, '억 원'),
                evidence('비용 충당 가능 기간', cashQuarters, '분기')
            ]
        },
        {
            id: 'share',
            label: '최근 매출 점유율',
            max: 15,
            points: points(share === null ? null : 15 * share / 50, 15),
            explanation: '최근 최대 4분기의 당사 매출을 같은 기간 모든 회사의 외부 매출 합계로 나눕니다. 0%는 0점, 50% 이상은 15점이며 산업 매출이 없으면 0점입니다.',
            evidence: [
                evidence('매출 집계 기간', recent.length, '분기'),
                evidence('당사 매출', ownAccounts.length ? ownRecentRevenue : null, '억 원'),
                evidence('산업 매출', recent.length ? marketRevenue : null, '억 원'),
                evidence('매출 점유율', share, '%')
            ]
        },
        {
            id: 'technology',
            label: '기술 경쟁력',
            max: 10,
            points: points(close ? 10 * levels / (3 * MAX_TECH) : null, 10),
            explanation: `DRAM 공정, HBM 적층, NAND 신뢰성에서 완료한 연구 단계의 합계를 전체 ${3 * MAX_TECH}단계로 나눠 10점을 배분합니다.`,
            evidence: [
                evidence('DRAM 공정', tech.yield),
                evidence('HBM 적층', tech.stack),
                evidence('NAND 신뢰성', tech.nand)
            ]
        },
        {
            id: 'people',
            label: '인적자본·조직 안정성',
            max: 5,
            points: points(close ? skills : null, 5),
            explanation: '필요 인원 대비 숙련 인력에 2점, 사기에서 노사 긴장도의 절반을 뺀 값에 1점을 배분합니다. 최근 연례 결산이 흑자이면 성과급 배분율 0~5%에 따라 0~2점을 줍니다. 적자이거나 연례 결산 전이면 이 2점을 유지합니다.',
            evidence: [
                evidence('숙련 인력 충원율', 100 * skilledCoverage, '%'),
                evidence('사기', morale),
                evidence('노사 긴장도', laborTension),
                evidence('최근 연간 배분율', lastAward?.bonusPercent ?? null, '%'),
                evidence('성과 배분 평가', lastAward && lastAward.profitBeforeBonus > 0 ? '흑자 연도' : '배분 의무 없음')
            ]
        },
        {
            id: 'trust',
            label: '그룹 신뢰도',
            max: 5,
            points: points(close ? trust / 20 : null, 5),
            explanation: '마지막 결산의 그룹 신뢰도 0~100을 0~5점으로 환산합니다.',
            evidence: [
                evidence('최종 그룹 신뢰', trust)
            ]
        }
    ];
    const subtotal = components.reduce((sum, c)=>sum + c.points, 0);
    const quarters = s.history.length;
    const completionRatio = Math.min(1, quarters / s.campaignLength);
    const reason = s.status === 'dismissed' ? 'CEO 해임' : s.status === 'insolvent' ? '지급불능' : null;
    const total = reason ? Math.min(39, Math.round(subtotal * completionRatio)) : subtotal;
    const adjustment = reason ? {
        reason,
        points: total - subtotal,
        cap: 39,
        completionRatio,
        explanation: `${reason} 종료로 ${s.campaignLength}분기 중 ${quarters}분기를 결산했습니다. 항목 합계에 진행률을 곱해 반올림하고 최대 39점을 적용합니다.`
    } : null;
    return {
        total,
        max: 100,
        subtotal,
        quarters,
        campaignLength: s.campaignLength,
        components,
        adjustment
    };
}
