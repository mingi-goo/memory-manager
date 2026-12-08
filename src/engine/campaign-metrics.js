const EPS = 1e-7;
export function campaignMetrics(s) {
    const firms = s.companies.filter((c)=>c.id !== 'liquidigm').map((c)=>{
        const books = s.history.flatMap((h)=>h.accounts[c.id] ? [
                {
                    q: h.q,
                    a: h.accounts[c.id]
                }
            ] : []);
        const profit = books.reduce((n, b)=>n + b.a.operatingProfit, 0);
        const revenue = books.reduce((n, b)=>n + b.a.revenue, 0);
        const entrant = c.id === 'hmtc' || c.id === 'gxmt';
        const eligible = books.length > 0 && (!entrant || revenue > EPS);
        const last = books.at(-1), closed = s.history.at(-1);
        const stopped = !!last && (!c.active || last.q !== (closed?.q ?? last.q) || last.a.liquidity?.defaultQ != null || !!last.a.liquidity?.exitReason);
        const status = stopped ? '영업 중단' : !books.length ? '미진입' : entrant && revenue <= EPS ? '첫 판매 전' : '영업 중';
        return {
            id: c.id,
            name: c.id === 'kynix' ? 'Kynix 그룹' : c.name,
            profit,
            revenue,
            margin: revenue > EPS ? 100 * profit / revenue : null,
            quarters: books.length,
            eligible,
            status,
            rank: null,
            tied: false
        };
    });
    const ranked = firms.filter((f)=>f.eligible);
    for (const firm of ranked){
        firm.rank = 1 + ranked.filter((other)=>other.profit > firm.profit + EPS).length;
        firm.tied = ranked.some((other)=>other !== firm && Math.abs(other.profit - firm.profit) <= EPS);
    }
    firms.sort((a, b)=>Number(b.eligible) - Number(a.eligible) || b.profit - a.profit);
    const own = firms.find((f)=>f.id === 'sasung');
    const bestPeer = firms.find((f)=>f.id !== own.id && f.eligible) ?? null;
    const peers = firms.filter((f)=>f.id === 'kynix' || f.id === 'nanocron');
    const peerRevenue = peers.reduce((n, f)=>n + f.revenue, 0);
    const peerProfit = peers.reduce((n, f)=>n + f.profit, 0);
    const peerMargin = peerRevenue > EPS ? 100 * peerProfit / peerRevenue : null;
    return {
        firms,
        own,
        bestPeer,
        rankedCount: ranked.length,
        quarters: s.history.length,
        profitGap: bestPeer ? own.profit - bestPeer.profit : null,
        peerMargin,
        marginGap: own.margin !== null && peerMargin !== null ? own.margin - peerMargin : null
    };
}
