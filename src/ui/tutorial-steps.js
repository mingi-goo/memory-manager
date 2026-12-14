import { availableOffers, productQualification } from '../engine/market.js?v=0.9.1';
import { DIES_PER_STACK, FAB_INSTALLMENTS, PACKAGE_INSTALLMENTS } from '../engine/ops-config.js?v=0.9.1';
import { campusState } from './campus.js?v=0.9.1';
import { num, productionEstimate } from './dashboard-controls.js?v=0.9.1';
import { factoryOutlook } from './operations-forecast.js?v=0.9.1';
export function tutorialSteps(state, draft) {
    const company = state.companies[0];
    const { policy } = draft;
    const estimate = productionEstimate(state, draft);
    const { funded, offers } = estimate;
    const { starts } = funded;
    const nand = offers.NAND;
    const outlook = factoryOutlook(state, draft, 'NAND', starts, offers);
    const campus = campusState(state, draft, estimate);
    const change = policy.sales.NAND;
    const premium = `${change > 0 ? '+' : ''}${change}%`;
    const supply = availableOffers(state).NAND;
    const demand = state.world.demand.NAND;
    const hbmAccess = productQualification(state.companies, company, 'HBM').eligibleDemand;
    return [
        {
            id: 'resources',
            facility: 'front',
            product: 'DRAM',
            target: '.camp-intro',
            title: '취임 보고를 펼쳐 보세요',
            body: hbmAccess < 1 ? `경쟁사의 인증 세대와 비교하세요. 지금은 HBM 수요의 ${num(100 * hbmAccess)}%에만 입찰할 수 있어요. 가격을 내려도 최신 인증이 필요한 주문은 받지 못합니다.` : '경쟁사의 인증 세대와 비교하세요. 지금은 모든 HBM 주문에 입찰할 자격이 있습니다. 실제 판매량은 가격과 재고에 따라 달라집니다.',
            hint: `현금 ${num(company.cash)}억 원 · 차입금 ${num(company.debt)}억 원. 급여와 생산비 외에 이번 공사비 ${num(campus.payment)}억 원도 남겨 두세요.`
        },
        {
            id: 'map',
            facility: 'front',
            product: 'DRAM',
            target: '.camp-map',
            title: '건물을 눌러 회사를 운영하세요',
            body: '공장에서는 생산량을, 판매·시장에서는 가격을 정합니다. 이번에는 창고에 쌓인 NAND를 얼마나 팔고 새로 만들지 정해 봅니다.',
            hint: '물류 창고를 눌러 보세요. 다른 건물을 누르면 해당 시설의 설명으로 바로 이동합니다.'
        },
        {
            id: 'stock',
            facility: 'warehouse',
            product: 'NAND',
            target: '.camp-facts',
            title: '물류 창고에서 팔 수량을 확인하세요',
            body: '판매 가능 재고에는 이번 입고도 포함됩니다. 재고 장부원가 중 팔린 물량에 해당하는 금액이 매출원가가 됩니다.',
            hint: `NAND ${num(nand.available, 1)}천 단위 중 현재 가격으로 ${num(nand.quantity, 1)}천 단위를 팔 수 있을 전망입니다.`
        },
        {
            id: 'demand',
            facility: 'market',
            product: 'NAND',
            target: '.mi-balance article',
            title: '시장 전체에 물량이 넘치나요?',
            body: '실제 수요와 판매 가능 총량을 비교하세요. 경쟁사까지 합친 공급이 수요를 넘으면 가격이 하락할 수 있습니다.',
            hint: `NAND 수요 ${num(demand, 1)}천 단위 · 공급 ${num(supply, 1)}천 단위. 유효 공급은 가격까지 고려한 추정치입니다.`
        },
        {
            id: 'asp',
            facility: 'market',
            product: 'NAND',
            target: '.desk-reference',
            title: '기준가와 ASP를 구분하세요',
            body: '기준가는 이번 가격 조정의 출발점입니다. ASP는 시장에서 실제로 팔린 물량의 평균 단가라서 첫 결산부터 비교할 수 있습니다.',
            hint: `NAND를 0%로 놓으면 천 단위당 ${num(nand.quote, 2)}억 원에 제시합니다.`
        },
        {
            id: 'price',
            facility: 'market',
            product: 'NAND',
            target: 'label[for="desk-sales-NAND"]',
            title: 'NAND 가격을 움직여 보세요',
            body: '슬라이더를 왼쪽으로 옮겨 판매량이 얼마나 늘어나는지 보세요. 한 개당 남는 돈이 줄어들면 더 많이 팔아도 총이익은 줄 수 있습니다.',
            hint: `현재 ${premium} · 예상 판매 ${num(nand.quantity, 1)}천 단위 · 매출총이익 ${num(nand.grossProfit, 1)}억 원`
        },
        {
            id: 'recommendation',
            facility: 'market',
            product: 'NAND',
            target: '.price-compare',
            title: '판매 목표별 추천가를 적용해 보세요',
            body: '현금 회수가 목표라면 ‘매출 최대’, 판매 원가를 뺀 이익이 목표라면 ‘매출총이익 최대’를 눌러 보세요. 경쟁사 가격에 따라 실적은 달라집니다.',
            hint: `현재안 ${premium} · 예상 회수액 ${num(nand.revenue, 1)}억 원 · 판매 후 재고 ${num(nand.remaining, 1)}천 단위`
        },
        {
            id: 'nand',
            facility: 'nand',
            product: 'NAND',
            target: 'label[for="desk-nandUtil"]',
            title: 'NAND 공장 가동률을 낮춰 보세요',
            body: '가동률은 이번에 새로 넣을 웨이퍼 양을 정합니다. 낮추면 당장 생산비를 아끼지만 완제품 입고량은 두 분기 뒤부터 줄어듭니다.',
            hint: `가동률 ${policy.nandUtil}% · 예상 투입 ${num(starts.NAND, 1)}천 장 · 두 분기 뒤 입고 ${num(outlook.proposalTotal, 1)}천 단위`
        },
        {
            id: 'forecast',
            facility: 'nand',
            product: 'NAND',
            target: '.op-table-wrap',
            title: '감산해도 다음 분기에 입고됩니다',
            body: 'WIP는 이미 생산 중인 물량입니다. ‘이번 제안 도착’과 구분하세요. 기말재고가 계속 쌓이면 가격이나 가동률을 다시 검토하세요.',
            hint: '첫 전망은 이번 예상 판매 속도가 유지되고, 다음 분기부터 새 투입이 없다고 가정합니다.'
        },
        {
            id: 'costs',
            facility: 'nand',
            product: 'NAND',
            target: '.desk-figures',
            title: '공장이 쉬어도 고정비는 듭니다',
            body: '감산하면 재료비 같은 변동비는 줄지만 설비 고정비는 남습니다. 생산량이 줄수록 제품 하나가 부담할 고정비는 커집니다.',
            hint: `전 제품 신규 투입 변동비 ${num(funded.feVariable, 1)}억 원 · 설비 고정 현금비 ${num(funded.fixedCash - funded.carryingCash, 1)}억 원`
        },
        {
            id: 'dram',
            facility: 'front',
            product: 'DRAM',
            target: 'label[for="desk-dramUtil"]',
            title: 'DRAM과 HBM은 공장을 공유합니다',
            body: '이 가동률을 움직이면 두 제품에 배분할 웨이퍼 총량이 달라집니다. 인력이나 생산 자금이 부족하면 지시한 만큼 투입하지 못할 수 있습니다.',
            hint: `가동률 ${policy.dramUtil}% · 총 ${num(starts.DRAM + starts.HBM, 1)}천 장 투입 예상. DRAM은 두 분기 뒤 입고됩니다.`
        },
        {
            id: 'mix',
            facility: 'front',
            product: 'HBM',
            target: 'label[for="desk-hbmMix"]',
            title: 'HBM에 얼마나 배분할까요?',
            body: '비중을 높이면 같은 가동률에서 일반 DRAM용 웨이퍼가 줄어듭니다. HBM은 적층 공정이 있어 입고까지 최소 세 분기가 걸립니다.',
            hint: `HBM 비중 ${policy.hbmMix}% · DRAM ${num(starts.DRAM, 1)}천 장 · HBM ${num(starts.HBM, 1)}천 장 투입 예상`
        },
        {
            id: 'packaging',
            facility: 'package',
            product: 'HBM',
            target: '.op-package',
            title: 'HBM이 어디에서 밀리는지 보세요',
            body: `다이 ${DIES_PER_STACK}개를 쌓아 한 스택을 만듭니다. 실제 투입이 인력 반영 한도에 닿고 다이가 남으면, 전공정을 더 돌려도 대기 물량이 늘 수 있습니다.`,
            hint: `현재 ${num(campus.pack.backlog, 1)}천 스택분 대기 중입니다. 대기가 반복되면 패키징 증설을 검토하세요.`
        },
        {
            id: 'construction',
            facility: 'construction',
            product: 'HBM',
            target: '.camp-facts',
            title: '증설 부지에서 납부 일정을 보세요',
            body: `‘투자·연구안 결정’에서 착공하면 공사비를 나눠 냅니다. 제때 납부하면 팹은 ${FAB_INSTALLMENTS.length}분기, 패키징은 ${PACKAGE_INSTALLMENTS.length}분기 뒤 가동합니다.`,
            hint: `기존 공사비 중 이번 납부액은 ${num(campus.payment, 1)}억 원입니다. 새 투자 전에 이 돈을 남겨 두세요.`
        },
        {
            id: 'research',
            facility: 'research',
            product: 'HBM',
            target: '.camp-facts',
            title: '연구소에서 수율을 높이세요',
            body: '수율은 투입한 물량에서 양품이 나오는 비율입니다. 새 공정을 도입하면 첫 두 분기는 수율이 낮아질 수 있어요. 고객 인증 전에는 기존 세대로 입찰합니다.',
            hint: '여러 과제를 동시에 시작하면 연구 인력이 나뉘어 개별 과제의 진척이 느려질 수 있습니다.'
        },
        {
            id: 'hq',
            facility: 'hq',
            product: 'HBM',
            target: '.camp-facts',
            title: '본사에서 지시와 인력을 관리하세요',
            body: '‘지시 확인’을 눌러 기한과 이행 조건을 살펴보세요. 약속을 지키면 그룹 신뢰에 도움이 됩니다. 인력 부족은 생산과 연구를 늦춥니다.',
            hint: `올해 투자 승인 한도 ${num(company.org.budget)}억 원. 임금과 성과급은 매년 4분기에 결정합니다.`
        },
        {
            id: 'advance',
            facility: 'hq',
            product: 'HBM',
            target: '[data-action="advance"]',
            title: '첫 분기를 결산할 차례입니다',
            body: '‘분기 확정’을 누르면 지금까지 조정한 안으로 판매와 생산을 진행합니다. 결산 보고서에서 영업이익을 확인하고 ‘당사 매출 전망과 실제’를 펼쳐 예상과 실적을 비교하세요.',
            hint: `NAND 가격 ${premium} · NAND 가동률 ${policy.nandUtil}% · DRAM 계열 가동률 ${policy.dramUtil}% · HBM 비중 ${policy.hbmMix}%`
        }
    ];
}
export function savedTutorial(state, draft, value) {
    if (state.status !== 'playing' || state.quarterIndex !== 0 || typeof value !== 'string') return null;
    if (value === 'welcome') return value;
    return tutorialSteps(state, draft).some((step)=>step.id === value) ? value : null;
}
