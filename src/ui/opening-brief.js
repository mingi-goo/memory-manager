import { DIFFICULTIES, rivalResearchBoost } from '../engine/difficulty.js?v=0.9.1';
import { productQualification } from '../engine/market.js?v=0.9.1';
import { FAB_INSTALLMENTS, FAB_RAMP } from '../engine/ops-config.js?v=0.9.1';
import { quarterLabel } from '../engine/types.js?v=0.9.1';
import { num } from './dashboard-controls.js?v=0.9.1';
import { icon } from './icons.js?v=0.9.1';
const specialties = [
    [
        'kynix',
        'Kynix',
        'HBM',
        'HBM 적층'
    ],
    [
        'nanocron',
        'Nanocron',
        'DRAM',
        'DRAM'
    ],
    [
        'hioxia',
        'Hioxia',
        'NAND',
        'NAND'
    ]
];
const frontEnd = (c)=>c.ops.capacity.dram + c.ops.capacity.nand;
export function openingBrief(s, campus) {
    if (s.status !== 'playing' || s.quarterIndex !== 0) return '';
    const own = s.companies[0];
    const firms = s.companies.filter((c)=>c.active);
    const rank = 1 + firms.filter((c)=>frontEnd(c) > frontEnd(own)).length;
    const capacities = [
        `Sasung ${num(frontEnd(own))}`
    ];
    const rivals = specialties.map(([id, name, product, label])=>{
        const rival = firms.find((c)=>c.id === id);
        if (!rival) return '';
        capacities.push(`${name} ${num(frontEnd(rival))}`);
        const qualified = productQualification(firms, rival, product);
        const gap = qualified.generation - productQualification(firms, own, product).generation;
        const generation = gap === 0 ? '동일 세대' : `${gap > 0 ? '+' : ''}${gap}세대`;
        return `<span><b>${name}</b> ${label} <strong>${generation}</strong></span>`;
    }).join('');
    const hbm = productQualification(firms, own, 'HBM');
    const access = num(100 * hbm.eligibleDemand) + '%';
    const advice = hbm.generation < hbm.frontier ? `당사는 ${hbm.generation}세대라 HBM 수요의 ${access}에만 입찰할 수 있습니다. 최신 주문에 참여하려면 ‘HBM 적층 수율’을 연구하고 ${hbm.frontier}세대 고객 인증을 받으세요.` : `당사는 최신 ${hbm.generation}세대 인증을 받아 HBM 수요의 ${access}에 입찰할 수 있습니다. 가격을 정하기 전에 패키징 한도와 판매 가능 재고를 확인하세요.`;
    const fab = campus.work.find((p)=>p.kind === 'fab' && p.started < 0);
    const payment = fab ? `<span class="camp-opening-wide">승계 팹 납부액 <b>${num(campus.payment)}억 원</b></span>` : '';
    const construction = fab ? `<dt>승계 팹</dt><dd>남은 공사비 ${num(fab.total - fab.paid)}억 원 중 이번 분기에 ${num(campus.payment)}억 원을 냅니다. 제때 납부하면 ${quarterLabel(FAB_INSTALLMENTS.length - fab.paidStages)}부터 DRAM 계열 투입 한도가 ${num(fab.units * FAB_RAMP[0], 1)}천 장 늘어납니다.</dd>` : '';
    const difficulty = DIFFICULTIES[s.difficulty];
    const boost = rivalResearchBoost(s);
    const advantages = difficulty?.cashBonus ? `<dt>${difficulty.label}</dt><dd>경쟁 3사의 시작 현금은 기본 금액보다 ${num(100 * difficulty.cashBonus)}% 많습니다.${boost ? ' 연구 효율도 ' + num(100 * boost) + '% 높습니다.' : ''}</dd>` : '';
    return `<details class="camp-opening">
    <summary>
      <strong>취임 보고</strong>
      <span class="camp-opening-metrics">
        <span>전공정<span class="camp-opening-wide"> 규모</span> <b>${rank}위</b></span>
        <span>HBM 입찰 가능<span class="camp-opening-wide"> 수요</span> <b>${access}</b></span>
        ${payment}
      </span>${icon('chevron', 16)}
      <span class="camp-opening-label">당사 대비</span><span class="camp-opening-rivals">${rivals}</span>
    </summary>
    <div><dl>
      <dt>전공정</dt><dd>분기당 웨이퍼 투입 한도(천 장)　${capacities.join(' · ')}</dd>
      ${construction}
      <dt>HBM</dt><dd>${advice}</dd>
      ${advantages}
    </dl><button type="button" class="camp-action" data-action="invest-plan" aria-haspopup="dialog">투자·연구안 열기 ${icon('chevron', 13)}</button></div>
  </details>`;
}
