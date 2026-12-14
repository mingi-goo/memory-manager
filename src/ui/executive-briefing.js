import { officeText } from '../engine/organization.js?v=0.9.1';
import { PRODUCTS, quarterLabel, total } from '../engine/types.js?v=0.9.1';
import { RESEARCH_SPECS } from '../engine/ops-config.js?v=0.9.1';
const roles = [
    '회장(장사지원실)',
    '전략마케팅실장',
    '제조총괄',
    '경영지원총괄',
    '개발담당'
];
const numbers = new Intl.NumberFormat('ko-KR', {
    maximumFractionDigits: 1
});
const n = (v)=>numbers.format(v);
const won = (v)=>n(v) + '억 원';
const signed = (v)=>(v > 0 ? '+' : '') + n(v);
const remark = (role, topic, priority, headline, speech, evidence)=>({
        role,
        topic,
        priority,
        headline,
        speech,
        evidence
    });
function chairman(row) {
    const a = row.accounts.sasung;
    const closing = a.groupClose;
    const groupNote = a.notes.map(officeText).filter((v)=>v.includes('장사지원실'));
    const decision = groupNote.find((v)=>/부결|보류|초과|미달/.test(v)) ?? groupNote.find((v)=>/수정안 승인|이행|거절/.test(v));
    const balance = closing ? `그룹 신뢰 ${n(closing.trust)}점 · 신규 설비 약정 ${won(closing.committed)} / 연간 한도 ${won(closing.budget)}` : '';
    if (a.transfer !== 0) return remark(roles[0], 'transfer', 75, a.transfer > 0 ? '사업부에 자금을 보냈습니다' : '이번 분기 그룹 송금을 마쳤습니다', a.transfer > 0 ? '지원금이 들어왔습니다. 다음 공사 대금을 집행하기 전에 사업부 자체 영업현금도 보여 주세요.' : '그룹 송금까지 집행한 뒤에 남은 현금으로 다음 공사와 급여를 감당해야 합니다.', `그룹 순이전 ${signed(a.transfer)}억 원 · 사업부 기말 현금 ${won(a.cash)}`);
    if (decision) return remark(roles[0], /부결|보류|초과|미달/.test(decision) ? 'group-delay' : 'group-review', /부결|보류|초과|미달/.test(decision) ? 84 : 60, /부결|보류|초과|미달/.test(decision) ? '그룹 심사 결과를 다음 안에 반영해 주세요' : '약정 이행 내역을 확인했습니다', /부결|보류|초과|미달/.test(decision) ? '다음 제안에는 어떤 설비를 먼저 착공할지, 얼마를 약정할지 적어 주세요.' : '올해 승인된 약정과 실제로 집행한 자금을 계속 구분해서 보고해 주세요.', [
        decision,
        balance
    ].filter(Boolean).join(' · '));
    if (closing) return remark(roles[0], 'group-room', 24, '올해 설비 약정의 여력을 보고받았습니다', `올해 추가로 약정할 수 있는 금액은 ${won(Math.max(0, closing.budget - closing.committed))}입니다. 다음 착공안은 이 범위에서 준비해 주세요.`, balance);
    return remark(roles[0], 'group-cash', 19, '사업부의 자금 집행을 확인했습니다', '새 투자안에는 기존 공사 대금과 첫 납부액을 함께 적어 주세요.', groupNote[0] ?? `당기 그룹 순이전 ${won(a.transfer)} · 설비 지출 ${won(a.ops.capex)}`);
}
const officeStatus = {
    open: '회신 대기',
    accepted: '수용',
    revised: '수정 승인',
    met: '이행',
    missed: '미달',
    expired: '무회신 만료',
    rejected: '거절'
};
function officeSpeakers(row, request) {
    const a = row.accounts.sasung, kind = request.kind, p = request.product ?? 'NAND', target = n(request.target), h = a.people;
    const status = officeStatus[request.status] ?? request.status;
    const actual = n(request.actual ?? 0);
    let lead, field, proof, measure, actualText, role;
    switch(kind){
        case 'wageCap':
        case 'bonusCap':
            {
                const wage = kind === 'wageCap';
                lead = wage ? '내년도 월급표에는 노사가 합의한 인상률만 올리세요. 합의 없는 동결까지 절감액으로 잡으면 곤란합니다.' : '성과급 풀은 네 분기 실적을 모두 합쳐 계산하세요. 이번에 확정한 액수와 실제 지급할 현금은 따로 보겠습니다.';
                measure = wage ? `기본급 인상률 상한 ${target}%` : `연간 성과급률 상한 ${target}%`;
                actualText = wage ? `결산 기본급 변동률 ${actual}%` : `확정 성과급 ${actual}억 원`;
                role = roles[3];
                field = '보상 상한을 적용할 때는 다음 교대조에 숙련자가 몇 명 남는지도 함께 검토해 주세요.';
                proof = h ? `이번 분기 숙련자 유입 ${n(h.skilledHires)}명, 이탈 ${n(h.skilledExits)}명 · 재직 ${n(h.closing)}명` : `분기 급여 ${won(a.payroll)} · 성과급 현금 지급 ${won(a.bonusPaid)}`;
                break;
            }
        case 'waferCut':
            lead = '가동률 계획표는 받았습니다. NAND 발주에서 실제로 몇 천 장을 뺐는지, 투입 원장으로 맞춰 보세요.';
            measure = `NAND 가동률 상한 ${target}%`;
            actualText = `실제 신규 투입 ${actual}천 장`;
            role = roles[2];
            field = '새 웨이퍼는 오늘 줄일 수 있습니다. 이미 공정에 들어간 NAND는 완성되고, 라인 유지비도 계속 지급합니다.';
            proof = `신규 NAND 투입 ${n(a.ops.starts.NAND)}천 장 · 기존 로트 입고 ${n(a.ops.completed.NAND)}천 단위 · 설비 고정 현금비 ${won(a.ops.fixedCash - a.ops.carryingCash)}`;
            break;
        case 'stockSale':
            lead = `${p} 창고에 새 가격표를 붙인 건 매출이 아닙니다. 출하한 물량과 그 대금을 판매 장부에서 보겠습니다.`;
            measure = `${p} 시험 판매 목표 ${target}천 단위`;
            actualText = `실제 판매 ${actual}천 단위`;
            role = roles[1];
            field = '가격을 내리면 물량이 더 나가도 매출이 줄 수 있습니다. 남은 재고와 실제 회수한 금액을 함께 보시죠.';
            proof = `${p} 실제 판매 ${n(row.market.sales.sasung[p])}천 · 매출 ${won(row.market.byProductRevenue.sasung[p])} · 기말 재고 ${n(a.inventory[p])}천`;
            break;
        case 'researchFocus':
            {
                const name = request.track ? RESEARCH_SPECS[request.track].title : '지정 과제';
                lead = `${name} 보고서에는 집행한 연구비와 달성한 진척을 같이 써 주세요. 제안서 분량은 실적으로 세지 않습니다.`;
                measure = `발행 시점 대비 연구 진척 목표 +${target}%p`;
                actualText = `실제 진척 ${actual}%p`;
                role = roles[4];
                field = '지정한 과제에 투입된 인력과 자금으로 진척이 결정됩니다. 다른 과제와 병행하면 연구 인력을 나눠 써야 합니다.';
                const track = a.ops.researchSpending?.find((r)=>r.kind === request.track);
                proof = `${name} 당기 집행 ${won(track?.cash ?? 0)} · 전체 연구비 ${won(a.ops.researchCash)}`;
                break;
            }
        default:
            return [];
    }
    const terms = `${request.title} · ${status} · 기한 ${quarterLabel(request.deadline)} · ${measure}${request.actual === undefined ? '' : ' · ' + actualText}`;
    const priority = request.status === 'missed' || request.status === 'expired' ? 86 : request.status === 'met' ? 83 : 72;
    return [
        remark(roles[0], 'office-' + kind, priority, `${request.title} 안건을 ${status === '이행' ? '결산했습니다' : '점검합니다'}`, lead, terms),
        remark(role, 'field-' + kind, priority - 2, `${request.title}에 대한 현장 보고입니다`, field, proof)
    ];
}
function marketing(row, previous, order, priorOrder, previousStock) {
    const a = row.accounts.sasung, m = row.market, sold = m.sales.sasung;
    const change = (p)=>order.policy.sales[p] - (priorOrder?.policy.sales[p] ?? order.policy.sales[p]);
    const repriced = [
        ...PRODUCTS
    ].sort((a, b)=>Math.abs(change(b)) - Math.abs(change(a)))[0];
    if (priorOrder && Math.abs(change(repriced)) >= 8) {
        const p = repriced;
        return remark(roles[1], 'repricing-' + p, 78, `${p} 제시가를 ${change(p) > 0 ? '올린' : '내린'} 뒤의 거래입니다`, `기준가 대비 ${signed(priorOrder.policy.sales[p])}%에서 ${signed(order.policy.sales[p])}%로 조정했습니다. 다음 제시가를 정할 때 실제 거래량과 남은 재고를 함께 보겠습니다.`, `직전 판매 ${n(previous.market.sales.sasung[p])}천 → 이번 ${n(sold[p])}천 · 기말 재고 ${n(a.inventory[p])}천`);
    }
    if (previousStock) {
        const p = previousStock.product, old = previousStock.row.accounts.sasung.inventory[p];
        if (old > 5 && (a.inventory[p] < old * .7 || a.inventory[p] / Math.max(1, sold[p]) <= 1.15)) return remark(roles[1], 'stock-relief-' + p, 82, `지난 회의에서 지적한 ${p} 재고를 다시 점검했습니다`, `${quarterLabel(previousStock.row.q)}에 보고한 재고와 지금의 판매 속도를 비교했습니다. ${sold[p] > 0 ? '현재 잔량은 이번 판매량의 ' + n(a.inventory[p] / sold[p]) + '분기분입니다.' : '이번 분기 판매는 없었습니다.'}`, `당시 ${n(old)}천 → 이번 기말 ${n(a.inventory[p])}천 · 이번 분기 판매 ${n(sold[p])}천`);
    }
    const forecast = row.forecastRevenue;
    if (forecast) {
        const actual = m.byProductRevenue.sasung;
        const p = [
            ...PRODUCTS
        ].sort((x, y)=>Math.abs(actual[y] - forecast[y]) - Math.abs(actual[x] - forecast[x]))[0];
        const delta = actual[p] - forecast[p];
        if (Math.abs(delta) > Math.max(65, forecast[p] * .2)) return remark(roles[1], 'forecast-' + p, 74, `${p} 매출이 분기 전 전망을 ${delta > 0 ? '웃돌았습니다' : '밑돌았습니다'}`, '전망에는 경쟁사의 직전 제시가를 사용했습니다. 이번 실제 거래에 맞춰 가격별 수주 물량을 다시 비교하겠습니다.', `예상 매출 ${won(forecast[p])} · 실제 ${won(actual[p])} · 차이 ${signed(delta)}억 원`);
    }
    const cover = (p)=>a.inventory[p] / Math.max(1, sold[p]);
    const p = [
        ...PRODUCTS
    ].sort((x, y)=>cover(y) - cover(x))[0];
    if (a.inventory[p] > 5 && cover(p) > 1.6) return remark(roles[1], 'stock-' + p, 66, `${p} 재고가 판매 속도보다 많습니다`, sold[p] > 0 ? `이번 판매 속도라면 남은 물량이 ${n(a.inventory[p] / sold[p])}분기분입니다. 더 받을 수 있는 가격과 이번에 소진할 물량 중 어디에 무게를 둘지 정해 주세요.` : '이번 분기에 거래가 없었습니다. 가격을 유지할 때 재고를 더 보유할 여력이 있는지 봐야 합니다.', `당사 판매 ${n(sold[p])}천 · 기말 재고 ${n(a.inventory[p])}천 · 기준가 대비 제시가 ${signed(order.policy.sales[p])}%`);
    const leader = [
        ...PRODUCTS
    ].sort((x, y)=>m.byProductRevenue.sasung[y] - m.byProductRevenue.sasung[x])[0];
    return remark(roles[1], 'sales-' + leader, 36, `${leader}이 이번 매출에서 가장 컸습니다`, '다음 물량 배분은 이 제품의 실제 수주 규모와 공급 가능량을 함께 놓고 판단하겠습니다.', `${leader} 매출 ${won(m.byProductRevenue.sasung[leader])} · 당사 판매 ${n(sold[leader])}천 / 시장 ${n(m.sold[leader])}천`);
}
function manufacturing(row, source, sourceOrder, priorSource, backlogWarning) {
    const { ops } = row.accounts.sasung, opening = ops.opening;
    const backlog = opening.dieAfter;
    const origins = opening.inputQuarters.HBM;
    const originLabel = (t)=>t < 0 ? '취임 전' : quarterLabel(t);
    const oldest = origins.length ? Math.min(...origins) : null, newest = origins.length ? Math.max(...origins) : null;
    const provenance = oldest !== null && newest !== null ? ` · 이번 HBM 완제품의 웨이퍼 투입 ${originLabel(oldest)}${oldest !== newest ? '~' + originLabel(newest) : ''}` : '';
    if (backlogWarning) {
        const previous = backlogWarning.accounts.sasung.ops.opening.dieAfter;
        if (backlog < previous * .65 || backlog <= Math.max(1, opening.usedDies)) return remark(roles[2], 'die-relief', 82, '패키징 대기 물량이 완화됐습니다', `${quarterLabel(backlogWarning.q)}에 보고한 대기 물량을 다시 확인했습니다. 생산 배분을 바꿀 때 지금 들어오는 다이와 처리량을 함께 보겠습니다.`, `당시 대기 ${n(previous)}천 다이 → 이번 ${n(backlog)}천 다이 · 패키징 투입 ${n(opening.usedDies)}천 다이`);
    }
    if (source && sourceOrder) {
        const change = (p)=>source.accounts.sasung.ops.starts[p] - (priorSource?.accounts.sasung.ops.starts[p] ?? source.accounts.sasung.ops.starts[p]);
        const p = Math.abs(change('DRAM')) > Math.abs(change('NAND')) ? 'DRAM' : 'NAND';
        if (Math.abs(change(p)) >= 10 || !priorSource && (source.accounts.sasung.ops.starts.NAND === 0 || source.accounts.sasung.ops.starts.DRAM === 0)) {
            const product = !priorSource && source.accounts.sasung.ops.starts.NAND === 0 ? 'NAND' : !priorSource && source.accounts.sasung.ops.starts.DRAM === 0 ? 'DRAM' : p;
            const starts = source.accounts.sasung.ops.starts[product];
            return remark(roles[2], 'lag-' + product, 81, `${quarterLabel(source.q)} 투입 결정이 이번 ${product} 입고에 반영됐습니다`, `${product} 웨이퍼 ${n(starts)}천 장을 투입했고 두 분기가 지나 완제품 ${n(ops.completed[product])}천 단위가 입고됐습니다. 지금 정할 가동률도 같은 시차를 두고 출하 여력을 바꿉니다.`, `${quarterLabel(source.q)} ${product === 'DRAM' ? 'DRAM 계열' : 'NAND'} 가동률 ${n(product === 'DRAM' ? sourceOrder.policy.dramUtil : sourceOrder.policy.nandUtil)}% · ${quarterLabel(row.q)} ${product} 입고 ${n(ops.completed[product])}천`);
        }
    }
    if (backlog > 0 && backlog > Math.max(1, opening.usedDies) * 1.35) return remark(roles[2], 'die-backlog', 73, 'HBM 다이가 패키징 앞에 쌓였습니다', '다음 HBM 웨이퍼를 늘리기 전에 쌓인 다이를 지금의 패키징 설비로 얼마나 소화할 수 있는지 확인해 주세요.', `분기 중 패키징 투입 ${n(opening.usedDies)}천 다이 · 투입 후 대기 ${n(backlog)}천 다이${provenance}`);
    const inherited = !source;
    return remark(roles[2], inherited ? 'inherited' : 'receipts', inherited ? 56 : 34, inherited ? '전임자가 투입한 물량을 받았습니다' : '이전 투입분이 완제품으로 들어왔습니다', inherited ? '오늘 가동률을 바꿔도 이미 착수한 로트는 끝까지 처리합니다. 신규 투입의 첫 일반 메모리 입고까지 두 분기가 걸립니다.' : `${quarterLabel(source.q)}의 일반 메모리 투입분을 입고했습니다. HBM 다이는 패키징을 거친 뒤 판매할 수 있습니다.`, `입고 DRAM ${n(ops.completed.DRAM)}천 · NAND ${n(ops.completed.NAND)}천 · HBM ${n(ops.completed.HBM)}천 스택`);
}
function support(row, order, pastAnnual, pastAnnualQ) {
    const a = row.accounts.sasung, l = a.liquidity, h = a.people;
    if (l && (l.defaultQ != null || l.stressQuarters > 0 || l.cashRunway != null && l.cashRunway < 2)) {
        const closed = l.defaultQ != null;
        return remark(roles[3], closed ? 'default' : 'runway', closed || l.stressQuarters >= 3 ? 101 : 91, closed ? '필수 지출을 지급하지 못했습니다' : '현금과 신용 여력부터 확보해야 합니다', closed ? l.exitReason : '영업현금에서 이자까지 지급한 뒤의 잔액으로 급여와 기존 공사 대금부터 점검해 주세요.', `기말 현금 ${won(a.cash)} · 미사용 한도 ${won(l.remainingCredit)} · 영업현금 ${won(a.opCash)}`);
    }
    if (row.q % 4 === 3) return remark(roles[3], 'annual-pay', 76, '연간 성과급과 다음 해 임금 조건이 정해졌습니다', a.notes.find((x)=>x.includes('연간 협상')) ?? '확정한 성과급은 연간 실적으로 결산하고, 합의한 기본급은 다음 해 1분기부터 적용합니다.', `임금 인상 제시 ${n(order.wageRaise)}% · 성과급률 ${n(order.bonusRate)}% · 연간 성과급 확정 ${won(a.bonusExpense)}`);
    if (h && (h.exits - h.hires > 5 || h.staffing < 0.88)) return remark(roles[3], 'staff', 83, '현장 인력과 숙련자를 지킬 보상이 필요합니다', pastAnnual ? `${quarterLabel(pastAnnualQ)}에 임금 인상 ${n(pastAnnual.wageRaise)}%와 성과급 ${n(pastAnnual.bonusRate)}%를 제시했습니다. 이번 채용·이탈과 경쟁사 보상 수준을 다음 협상에 반영하겠습니다.` : '채용 속도와 숙련자 이탈을 함께 봐야 합니다. 인력 부족은 다음 분기 생산·연구 여력을 낮춥니다.', `유입 ${h.hires}명 · 이탈 ${h.exits}명 · 충원율 ${n(h.staffing * 100)}% · 연보상 지수 당사 ${n(h.offer)} / 경쟁사 ${n(h.peerOffer)}`);
    const writeDown = a.ops.inventoryWriteDown ? total(a.ops.inventoryWriteDown) : 0;
    if (Math.abs(writeDown) > Math.max(40, a.revenue * .06)) return remark(roles[3], 'inventory-value', 80, writeDown > 0 ? '완제품 평가손실이 손익에 반영됐습니다' : '완제품의 종전 평가손실 일부를 환입했습니다', '재고 장부가가 변하면 당기 영업이익도 바뀝니다. 실제 판매로 회수할 현금은 거래 실적에서 별도로 확인하세요.', `재고 평가${writeDown > 0 ? '손실' : '환입'} ${won(Math.abs(writeDown))} · 기말 완제품 장부가 ${won(a.inventoryValue)} · 영업현금 ${won(a.opCash)}`);
    const gap = a.opCash < 0 && a.operatingProfit > 0;
    return remark(roles[3], gap ? 'cash-gap' : a.opCash < 0 ? 'cash-burn' : 'cash-flow', gap ? 79 : a.opCash < 0 ? 67 : 33, gap ? '흑자 결산에도 영업현금은 줄었습니다' : a.opCash < 0 ? '이번 영업에서 현금이 빠져나갔습니다' : '영업에서 확보한 현금을 보고합니다', gap ? '아직 팔리지 않은 제품의 생산비도 현금으로 먼저 지급합니다. 증산과 공사에 쓸 현금을 따로 점검해 주세요.' : '다음 투입을 결정할 때 현금 잔액에서 급여와 기존 투자비를 먼저 확인해 주세요.', `영업이익 ${won(a.operatingProfit)} · 영업현금 ${won(a.opCash)} · 설비 지출 ${won(a.ops.capex)}`);
}
function development(row, earlier) {
    const a = row.accounts.sasung, tracks = a.ops.researchSpending ?? [];
    const project = tracks.find((r)=>r.completed) ?? tracks.find((r)=>r.delayed) ?? tracks.find((r)=>r.started) ?? tracks[0];
    if (project) {
        const name = RESEARCH_SPECS[project.kind].title;
        const start = project.started ? row : earlier.findLast((x)=>x.accounts.sasung.ops.researchSpending?.some((r)=>r.kind === project.kind && r.started));
        const focus = project.kind === 'stack' ? '신규 HBM 패키징' : '신규 웨이퍼 투입';
        if (project.delayed) return remark(roles[4], 'pilot-' + project.kind, 82, `${name} 시제품을 다시 검증합니다`, '이 과제는 한 분기 동안 진척률을 유지하고 연구비 집행을 다음 분기로 미룹니다. 총연구비는 그대로입니다.', `${name} 진척 ${n(project.progress / project.target * 100)}% · 당기 해당 과제 집행 ${won(project.cash)}`);
        const rollout = a.ops.notes.find((x)=>x.startsWith(name) && x.includes('고객 인증'));
        return remark(roles[4], (project.completed ? 'completed-' : project.started ? 'start-' : 'continue-') + project.kind, project.completed ? 89 : project.started ? 69 : 42, `${name} ${project.completed ? '연구를 마쳤습니다' : project.started ? '연구에 착수했습니다' : '연구가 진행 중입니다'}`, project.completed ? rollout ? `${start ? quarterLabel(start.q) + '에 착수한 ' : ''}${rollout}` : `${start ? quarterLabel(start.q) + '에 착수한 ' : ''}과제를 완료했습니다. 개선된 수율은 다음 ${focus}부터 반영됩니다.` : tracks.length > 1 ? `현재 ${tracks.length}개 과제가 연구 인력을 나눠 쓰고 있습니다. 먼저 양산에 적용할 기술의 일정을 확인해 주세요.` : '확보한 연구비를 집행했습니다. 수율 개선은 과제를 마친 뒤 시작하는 로트에서 확인할 수 있습니다.', `${name} 진척 ${n(project.progress / project.target * 100)}% · 당기 해당 과제 집행 ${won(project.cash)}`);
    }
    const old = a.ops.notes.find((note)=>note.includes('연구') && note.includes('완료'));
    return remark(roles[4], old ? 'legacy-completion' : 'research-spend', old ? 78 : 22, old ? '공정 연구를 완료했습니다' : a.ops.researchCash > 0 ? '연구비를 집행했습니다' : '이번 분기 연구비 집행은 없었습니다', old ?? (a.ops.researchCash > 0 ? '이 결산에는 과제별 진척률 기록이 없습니다.' : '원가와 수율을 개선할 제품을 정하면 과제별 소요 기간과 연구비를 제시하겠습니다.'), `연구비 집행 ${won(a.ops.researchCash)}`);
}
function issue(topic, row) {
    const a = row.accounts.sasung;
    if (topic.startsWith('office-') || topic.startsWith('field-')) {
        const kind = topic.slice(topic.indexOf('-') + 1), r = a.groupClose?.officeRequests?.find((r)=>r.kind === kind);
        return {
            level: 0,
            urgency: 0,
            increment: 1,
            clear: !r,
            signature: r ? `${r.deadline}/${r.status}/${r.target}/${r.actual ?? ''}` : undefined
        };
    }
    const product = PRODUCTS.find((p)=>topic === 'stock-' + p);
    if (product) {
        const quantity = a.inventory[product], coverage = quantity / Math.max(1, row.market.sales.sasung[product]);
        return {
            level: quantity,
            urgency: coverage,
            increment: 12,
            clear: quantity <= 5 || coverage <= 1.15
        };
    }
    if (topic === 'die-backlog') {
        const o = a.ops.opening;
        return {
            level: o.dieAfter,
            urgency: 0,
            increment: Math.max(10, o.usedDies),
            clear: o.dieAfter <= Math.max(1, o.usedDies)
        };
    }
    if (topic === 'staff' && a.people) {
        const h = a.people;
        return {
            level: Math.max(0, 100 * (1 - h.staffing)),
            urgency: Math.max(0, h.exits - h.hires),
            increment: 6,
            clear: h.staffing > .93 && h.exits <= h.hires + 5
        };
    }
    if (topic === 'runway' && a.liquidity) {
        const l = a.liquidity, underTwo = l.cashRunway !== null && l.cashRunway < 2;
        return {
            level: 20 * l.stressQuarters + (underTwo ? 8 * (2 - l.cashRunway) : 0),
            urgency: 0,
            increment: 5,
            clear: l.stressQuarters === 0 && !underTwo
        };
    }
    const forecast = PRODUCTS.find((p)=>topic === 'forecast-' + p);
    if (forecast && row.forecastRevenue) {
        const expected = row.forecastRevenue[forecast], delta = row.market.byProductRevenue.sasung[forecast] - expected;
        return {
            level: Math.abs(delta),
            urgency: 0,
            increment: 65,
            clear: Math.abs(delta) <= Math.max(65, expected * .2),
            signature: delta < 0 ? 'below' : 'above'
        };
    }
    if (topic === 'group-delay') {
        const issue = a.notes.map(officeText).find((note)=>note.includes('장사지원실') && /부결|보류|초과|미달/.test(note));
        return {
            level: 0,
            urgency: 0,
            increment: 1,
            clear: !issue,
            signature: issue
        };
    }
    if (topic.startsWith('continue-')) {
        const track = a.ops.researchSpending?.find((r)=>topic === 'continue-' + r.kind);
        return {
            level: track ? 100 * track.progress / track.target : 0,
            urgency: 0,
            increment: 25,
            clear: !track || track.completed
        };
    }
    if (topic === 'cash-gap' || topic === 'cash-burn') return {
        level: Math.max(0, -a.opCash),
        urgency: 0,
        increment: 65,
        clear: a.opCash >= 0
    };
    return null;
}
function businessSummary(v, row, previous) {
    const a = row.accounts.sasung, p = PRODUCTS.find((p)=>v.topic === 'stock-' + p);
    let subject;
    if (p) subject = `판매 후 ${p} 재고가 ${n(a.inventory[p])}천 단위 남았습니다.`;
    else if (v.topic === 'die-backlog') subject = `HBM 다이 ${n(a.ops.opening.dieAfter)}천 개가 패키징 순서를 기다리고 있습니다.`;
    else if (v.topic === 'staff') subject = `필요 인원 ${n(a.people.target)}명 중 ${n(a.people.closing)}명이 재직 중입니다.`;
    else if (v.topic.startsWith('forecast-') && row.forecastRevenue) {
        const product = PRODUCTS.find((p)=>v.topic === 'forecast-' + p);
        const delta = row.market.byProductRevenue.sasung[product] - row.forecastRevenue[product];
        subject = `${product} 실제 매출이 전망보다 ${won(Math.abs(delta))} ${delta < 0 ? '적었습니다' : '많았습니다'}.`;
    } else if (v.topic === 'annual-pay') subject = `올해 실적으로 확정한 성과급은 ${won(a.bonusExpense)}입니다.`;
    else if (v.topic === 'group-delay' && a.groupClose) subject = `장사지원실 심사·이행 결과를 검토했습니다. 올해 남은 설비 약정 여력은 ${won(a.groupClose.budget - a.groupClose.committed)}입니다.`;
    else if (v.topic === 'transfer') subject = `장사지원실과의 자금 이전으로 사업부 현금이 ${won(Math.abs(a.transfer))} ${a.transfer < 0 ? '줄었습니다' : '늘었습니다'}.`;
    else if (v.role === roles[4] && a.ops.researchSpending?.length) {
        const r = a.ops.researchSpending.find((r)=>r.completed) ?? a.ops.researchSpending.find((r)=>r.started) ?? a.ops.researchSpending[0];
        subject = `${RESEARCH_SPECS[r.kind].title} 진척률은 ${n(r.progress / r.target * 100)}%이고 당기 연구비는 ${won(r.cash)}입니다.`;
    } else if (v.topic === 'cash-gap') return `영업이익은 ${won(a.operatingProfit)}이지만 영업현금은 ${won(-a.opCash)} 순유출됐습니다.`;
    else if (v.topic === 'default') return '기말 현금으로 필수 지출을 지급하지 못했습니다.';
    else if (v.topic === 'cash-flow' || v.topic === 'group-room' || v.topic === 'receipts') {
        const difference = previous ? a.revenue - previous.accounts.sasung.revenue : 0;
        return previous ? `매출은 직전 분기보다 ${won(Math.abs(difference))} ${difference >= 0 ? '늘었고' : '줄었고'} 영업현금은 ${won(a.opCash)}입니다.` : `취임 후 첫 분기에 매출 ${won(a.revenue)}, 영업현금 ${won(a.opCash)}을 기록했습니다.`;
    } else subject = v.headline.replace(/\.$/, '') + '.';
    return `${subject} 분기 영업이익은 ${won(a.operatingProfit)}입니다.`;
}
export function executiveBriefing(s, q) {
    if (!Number.isInteger(q) || q < 0 || s.history[q]?.q !== q) return null;
    const recent = [], tracked = new Map();
    for(let t = 0; t <= q; t++){
        const row = s.history[t], order = s.decisions[t], previous = s.history[t - 1], annualQ = t - t % 4 - 1;
        const product = PRODUCTS.find((p)=>{
            const prior = tracked.get('stock-' + p);
            return prior && (row.accounts.sasung.inventory[p] < prior.accounts.sasung.inventory[p] * .7 || issue('stock-' + p, row)?.clear);
        });
        const previousStock = product ? {
            product,
            row: tracked.get('stock-' + product)
        } : undefined;
        const voices = [
            chairman(row),
            marketing(row, previous, order, s.decisions[t - 1], previousStock),
            manufacturing(row, s.history[t - 2], s.decisions[t - 2], s.history[t - 3], tracked.get('die-backlog')),
            support(row, order, s.decisions[annualQ], annualQ),
            development(row, s.history.slice(0, t))
        ];
        const requests = row.accounts.sasung.groupClose?.officeRequests ?? [];
        const request = requests.find((r)=>r.status === 'met' || r.status === 'missed') ?? requests[0];
        if (request) for (const report of officeSpeakers(row, request)){
            const index = voices.findIndex((v)=>v.role === report.role);
            if (voices[index].priority < 90) voices[index] = report;
        }
        const eligible = voices.filter((v)=>{
            const last = tracked.get(v.topic), now = issue(v.topic, row), old = last && issue(v.topic, last);
            return !old || !now || now.signature !== old.signature || now.level - old.level >= Math.max(now.increment, old.level * .35) || now.urgency - old.urgency >= Math.max(1, old.urgency * .55);
        });
        const score = (v)=>v.priority - (v.priority >= 100 ? 0 : (recent.at(-1)?.includes(v.topic) ? 48 : 0) + (recent.at(-2)?.includes(v.topic) ? 20 : 0));
        if (!eligible.length) {
            const checkIn = remark(roles[0], 'standing', 20, '지난 회의 안건을 계속 점검하고 있습니다', '지난번에 보고한 안건의 변화를 살펴봤습니다. 수치가 다시 크게 움직이면 결정이 필요한 사안부터 올려 주세요.', voices[0].evidence);
            voices[0] = checkIn;
            eligible.push(checkIn);
        }
        eligible.sort((a, b)=>score(b) - score(a));
        const leads = eligible.slice(0, eligible[1] && score(eligible[1]) >= 52 ? 2 : 1);
        if (t === q) return {
            q,
            summary: businessSummary(leads[0], row, previous),
            leads,
            voices
        };
        for (const [topic] of tracked)if (issue(topic, row)?.clear) tracked.delete(topic);
        for (const v of leads){
            if (issue(v.topic, row)) tracked.set(v.topic, row);
            const original = v.topic === 'die-relief' ? 'die-backlog' : v.topic.startsWith('stock-relief-') ? v.topic.replace('stock-relief-', 'stock-') : null;
            if (original && !issue(original, row)?.clear) tracked.set(original, row);
        }
        recent.push(leads.map((x)=>x.topic));
    }
    return null;
}
const latestMeeting = new WeakMap();
export function latestExecutiveBriefing(s) {
    if (!latestMeeting.has(s.history)) latestMeeting.set(s.history, executiveBriefing(s, s.history.length - 1));
    return latestMeeting.get(s.history) ?? null;
}
