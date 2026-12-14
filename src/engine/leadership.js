import { draw } from './types.js?v=0.9.1';
export const styleNames = {
    growth: '성장 중심',
    technology: '기술 중심',
    finance: '재무 중심',
    share: '점유율 중심'
};
export const strategyNames = {
    balance: '균형 운영',
    expansion: '생산 확대',
    margin: '수익성 우선',
    defense: '점유율 방어',
    technology: '기술 우선',
    survival: '현금 보전'
};
const styles = Object.keys(styleNames);
function appointment(id, seed, q, prior) {
    const pool = styles.filter((s)=>s !== prior?.style);
    const style = pool[Math.floor(draw(seed, q, 'board-appointment', id) * pool.length)];
    return {
        style,
        since: q,
        term: (prior?.term ?? 0) + 1,
        strategy: 'balance',
        strategySince: q,
        recent: prior?.recent ?? [],
        losses: 0,
        weakReviews: 0
    };
}
export function seatExecutives(s) {
    for (const c of s.companies)if (c.active && c.id !== 'sasung') c.leadership ??= appointment(c.id, s.seed, s.quarterIndex);
}
export function settleBoard(c, a, industryRevenue, plan, q, seed, canAppoint, priorStrategy) {
    const board = c.leadership ??= appointment(c.id, seed, q);
    const changed = priorStrategy !== undefined && priorStrategy !== plan.strategy;
    const report = {
        style: board.style,
        strategy: plan.strategy,
        changed,
        reason: plan.reason,
        candidates: plan.alternatives.length,
        horizon: plan.horizon
    };
    if (board.strategy !== plan.strategy) {
        board.strategy = plan.strategy;
        board.strategySince = q;
    }
    const share = industryRevenue > 0 ? a.revenue / industryRevenue : 0;
    board.recent.push({
        q,
        profit: a.operatingProfit,
        revenue: a.revenue,
        share,
        ...board.nextForecast === undefined ? {} : {
            forecast: board.nextForecast
        }
    });
    if (board.recent.length > 8) board.recent.shift();
    board.nextForecast = Math.round(plan.forecast * 100) / 100;
    const selling = c.entryStage === 3 && c.ops.capacity.dram + c.ops.capacity.nand >= 24;
    board.losses = selling && a.operatingProfit < -1e-7 ? board.losses + 1 : 0;
    if ((q + 1 - board.since) % 4 === 0) {
        const year = board.recent.slice(-4);
        const profit = year.reduce((n, r)=>n + r.profit, 0);
        const revenue = year.reduce((n, r)=>n + r.revenue, 0);
        const forecasts = year.filter((r)=>r.forecast !== undefined);
        const error = forecasts.reduce((n, r)=>n + r.profit - r.forecast, 0);
        const shareLoss = year[0].share - year[3].share;
        const weak = selling && profit < -1e-7 && (shareLoss > .015 || error < -.08 * revenue || c.debt > c.org.creditLimit * .65);
        board.review = {
            q,
            profit,
            weak,
            ...forecasts.length ? {
                error
            } : {}
        };
        board.weakReviews = weak ? board.weakReviews + 1 : 0;
    }
    const reason = board.losses >= 6 ? '6분기 연속 영업적자' : board.weakReviews >= 2 ? '두 차례 연속 경영평가 부진' : '';
    if (reason && canAppoint && c.active) {
        const successor = appointment(c.id, seed, q + 1, board);
        report.replacement = {
            style: successor.style,
            reason
        };
        c.leadership = successor;
    }
    return report;
}
