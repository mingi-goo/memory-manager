import { PRODUCTS, quarterLabel, total } from '../engine/types.js?v=0.6.1';
const preferenceKey = 'memory-manager-quarter-replay';
const timings = {
    normal: 3600,
    fast: 1200,
    reduced: 3600
};
const numbers = new Intl.NumberFormat('ko-KR', {
    maximumFractionDigits: 1
});
const amount = (v)=>v > 0 && v < .05 ? '<0.1' : numbers.format(v);
const nameOf = (p)=>p === 'HBM' ? 'HBM 스택' : p;
const esc = (s)=>s.replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
const isMode = (v)=>v === 'normal' || v === 'fast' || v === 'reduced' || v === 'off';
const systemMode = ()=>typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'reduced' : 'normal';
let currentMode;
export function replayPreference() {
    if (currentMode) return currentMode;
    try {
        const stored = localStorage.getItem(preferenceKey);
        if (isMode(stored)) return stored;
    } catch  {}
    return systemMode();
}
export function setReplayPreference(mode) {
    if (!isMode(mode)) return;
    currentMode = mode;
    try {
        localStorage.setItem(preferenceKey, mode);
    } catch  {}
}
export function replayPreferenceControl() {
    const mode = replayPreference();
    return `<label class="qr-preference">분기 현장 연출 <select data-replay-mode aria-label="분기 현장 연출 속도">${[
        [
            'normal',
            '표준 · 3.6초'
        ],
        [
            'fast',
            '빠르게 · 1.2초'
        ],
        [
            'reduced',
            '동작 줄이기'
        ],
        [
            'off',
            '연출 끄기'
        ]
    ].map(([value, title])=>`<option value="${value}" ${mode === value ? 'selected' : ''}>${title}</option>`).join('')}</select></label>`;
}
function originLabel(origins) {
    if (!origins.length) return '투입 시점 미기록';
    const dates = [
        ...new Set([
            ...origins
        ].sort((a, b)=>a - b).map((q)=>q < 0 ? '취임 전' : quarterLabel(q)))
    ];
    return dates.length === 1 ? dates[0] + ' 투입' : dates[0] + '~' + dates.at(-1) + ' 투입';
}
function quantities(goods) {
    return PRODUCTS.filter((p)=>goods[p] > 0).map((p)=>`${nameOf(p)} ${amount(goods[p])}천`).join(' · ');
}
export function quarterScenes(row) {
    const a = row.accounts.sasung, ops = a.ops, opening = ops.opening, completed = ops.completed, sold = row.market.sales.sasung;
    const received = PRODUCTS.filter((p)=>completed[p] > 0);
    const origins = received.map((p)=>`${nameOf(p)} ${amount(completed[p])}천 (${originLabel(opening.inputQuarters[p])})`);
    if (opening.receivedDies > 0) origins.push(`HBM 다이 ${amount(opening.receivedDies)}천 (${originLabel([
        row.q - 2
    ])} · 패키징 전)`);
    const incoming = origins.length > 0, shipping = total(sold) > 0;
    const commissioned = opening.commissioned;
    const operating = Boolean(commissioned?.length);
    const notices = [];
    if (operating) for (const site of commissioned){
        const line = site.line === 'packaging' ? 'HBM 패키징' : site.line === 'nand' ? 'NAND 팹' : 'DRAM 팹';
        const unit = site.kind === 'packaging' ? '천 스택' : '천 장';
        notices.push(`${line} 가동 시작 · 이번 가용 ${amount(site.units)}${unit} / 정격 ${amount(site.installed)}${unit}`);
    }
    const short = ops.notes.find((note)=>note.includes('가용 현금') && note.includes('투입'));
    if (short) notices.push(`웨이퍼 자금 부족 · 실제 투입 ${amount(total(ops.starts))}천 장`);
    else if (total(ops.starts) === 0) notices.push('신규 웨이퍼 투입 0장 · 기존 로트는 공정 계속');
    if (a.people && a.people.staffing < .9) notices.push(`인력 부족 · 필요 ${numbers.format(a.people.target)}명 중 ${numbers.format(a.people.closing)}명 재직`);
    if (opening.dieAfter > 0) notices.push(`패키징 대기 HBM 다이 ${amount(opening.dieAfter)}천 개`);
    if (a.liquidity?.exitReason) notices.push('필수 지급액 부족 · 영업 중단');
    const emptyStock = PRODUCTS.filter((p)=>a.inventory[p] <= 1e-9 && sold[p] > 0);
    if (emptyStock.length) notices.push(`${emptyStock.join('·')} 판매 후 잔량 0`);
    if (!operating && ops.capex > 0) notices.push(`설비 투자 집행 ${amount(ops.capex)}억 원${commissioned ? ' · 이번 신규 가동 없음' : ''}`);
    if (!notices.length) notices.push(commissioned ? '신규 가동 설비 없음 · 기존 라인 운영' : '신규 가동 설비 이력 미기록');
    if (total(ops.starts) > 0 && !short) notices.push(`이번 신규 웨이퍼 ${amount(total(ops.starts))}천 장 투입 · 전공정 2분기 소요`);
    const shipReason = shipping ? `판매 확정 물량 · 매출 ${amount(a.revenue)}억 원` : total(a.inventory) <= 1e-9 ? '판매 가능한 완제품이 없어 차량 대기' : '판매 체결 0건 · 완제품은 창고에 보관';
    return {
        q: row.q,
        incoming,
        shipping,
        commissioning: operating,
        packing: opening.usedDies > 0,
        phases: [
            {
                id: 'receipt',
                label: '기존 로트 입고',
                lines: incoming ? origins : [
                    '이번 분기 완성된 기존 로트가 없어 입고 대기'
                ]
            },
            {
                id: 'shipment',
                label: '주문 출하',
                lines: [
                    ...shipping ? [
                        quantities(sold)
                    ] : [],
                    shipReason
                ]
            },
            {
                id: 'site',
                label: '설비·병목',
                lines: notices
            }
        ]
    };
}
const ink = '#15223b', navy = '#263953', steel = '#536b81', light = '#a5b9b8', pale = '#d4dcc6', glow = '#ffe5a2', orange = '#ef9b68', mint = '#80d0be';
function paint(canvas, scene, phase, t) {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    const rect = (x, y, w, h, color)=>{
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(x), Math.round(y), w, h);
    };
    const pallet = (x, y)=>{
        rect(x, y + 5, 11, 2, ink);
        rect(x + 1, y, 9, 5, orange);
        rect(x + 2, y + 1, 7, 1, glow);
        rect(x + 6, y, 2, 5, '#965d52');
    };
    const wafer = (x, y)=>{
        rect(x + 1, y, 7, 1, mint);
        rect(x, y + 1, 9, 3, light);
        rect(x + 2, y + 1, 5, 1, pale);
        rect(x + 1, y + 4, 7, 1, steel);
        rect(x - 1, y + 5, 11, 2, ink);
    };
    const tire = (x, y)=>{
        rect(x + 1, y, 4, 5, ink);
        rect(x, y + 1, 6, 3, ink);
        rect(x + 2, y + 2, 2, 1, light);
    };
    const forklift = (x, y, loaded)=>{
        rect(x + 2, y + 6, 13, 6, ink);
        rect(x + 1, y + 7, 13, 3, orange);
        rect(x + 1, y + 5, 5, 3, '#d98656');
        rect(x + 5, y, 8, 1, pale);
        rect(x + 5, y + 1, 1, 5, ink);
        rect(x + 12, y + 1, 1, 7, ink);
        rect(x + 8, y + 2, 2, 2, glow);
        rect(x + 7, y + 4, 4, 3, steel);
        rect(x + 15, y, 2, 11, pale);
        rect(x + 15, y + 10, 12, 1, pale);
        tire(x + 1, y + 10);
        tire(x + 11, y + 10);
        if (loaded) wafer(x + 17, y + 3);
    };
    const truck = (x, y, loaded)=>{
        rect(x, y + 3, 27, 15, ink);
        rect(x + 1, y + 4, 25, 12, loaded ? light : steel);
        rect(x + 2, y + 4, 23, 2, loaded ? pale : light);
        for(let i = 0; i < 5; i++)rect(x + 4 + i * 4, y + 7, 1, 7, loaded ? steel : navy);
        rect(x + 27, y + 8, 9, 10, ink);
        rect(x + 27, y + 6, 6, 2, mint);
        rect(x + 27, y + 8, 7, 7, mint);
        rect(x + 28, y + 8, 5, 3, navy);
        rect(x + 34, y + 12, 3, 5, mint);
        rect(x + 35, y + 14, 2, 1, glow);
        rect(x - 1, y + 17, 38, 2, ink);
        tire(x + 3, y + 16);
        tire(x + 25, y + 16);
    };
    rect(0, 0, 336, 113, '#718899');
    rect(0, 22, 336, 18, '#8c9f9d');
    rect(0, 40, 336, 28, '#afafa0');
    for (const [x, y, len] of [
        [
            6,
            14,
            23
        ],
        [
            74,
            10,
            18
        ],
        [
            122,
            18,
            29
        ],
        [
            268,
            15,
            25
        ],
        [
            302,
            8,
            12
        ]
    ]){
        rect(x, y, len, 2, '#c0c1ad');
        rect(x + 5, y - 2, len - 8, 2, '#c0c1ad');
    }
    for(let i = 0; i < 18; i++){
        const x = i * 21 - 4, h = 9 + i * 17 % 23;
        rect(x, 64 - h, 14, h, '#667a84');
        rect(x + 3, 61 - h, 6, 3, '#667a84');
        for(let j = 0; j < 3; j++)rect(x + 2 + j * 4, 67 - h, 2, 2, '#a1aba5');
    }
    rect(0, 66, 336, 23, '#8e9d96');
    rect(0, 87, 336, 3, light);
    rect(0, 90, 336, 23, navy);
    rect(0, 92, 336, 1, steel);
    for(let x = -6; x < 336; x += 23)rect(x, 105, 11, 1, '#809096');
    rect(7, 49, 105, 35, ink);
    rect(8, 50, 102, 32, '#65848c');
    rect(5, 47, 109, 4, navy);
    rect(7, 47, 105, 1, pale);
    for(let x = 16; x < 95; x += 19){
        rect(x, 39, 12, 8, steel);
        rect(x + 1, 38, 10, 2, light);
        rect(x + 2, 42, 8, 1, navy);
        rect(x + 2, 44, 8, 1, navy);
    }
    rect(14, 55, 76, 8, navy);
    for(let x = 16; x < 86; x += 9){
        rect(x, 56, 7, 4, mint);
        rect(x, 56, 6, 1, pale);
    }
    rect(15, 70, 21, 12, steel);
    rect(17, 71, 17, 10, navy);
    for(let x = 40; x < 93; x += 7)rect(x, 69, 3, 9, light);
    rect(114, 53, 40, 3, ink);
    rect(110, 50, 44, 3, pale);
    rect(124, 54, 2, 22, navy);
    rect(141, 54, 2, 22, navy);
    rect(148, 53, 79, 31, navy);
    rect(150, 54, 74, 28, '#ab9f85');
    rect(144, 50, 85, 4, ink);
    rect(145, 50, 82, 1, glow);
    for (const x of [
        156,
        181,
        206
    ]){
        rect(x, 62, 13, 20, ink);
        rect(x + 1, 63, 11, 5, steel);
        rect(x + 1, 69, 11, 11, navy);
        rect(x + 5, 58, 4, 2, glow);
    }
    rect(145, 81, 85, 3, steel);
    rect(145, 81, 85, 1, pale);
    rect(245, 57, 65, 25, steel);
    rect(244, 55, 67, 3, ink);
    rect(249, 53, 54, 2, pale);
    for(let x = 250; x < 300; x += 10)rect(x, 62, 7, 4, navy);
    rect(307, 38, 3, 44, navy);
    rect(305, 37, 27, 2, navy);
    rect(327, 39, 3, 2, glow);
    if (scene.commissioning) {
        rect(267, 25, 3, 29, orange);
        rect(249, 23, 41, 3, ink);
        rect(249, 23, 40, 1, glow);
        rect(261, 20, 10, 3, orange);
        const arm = phase === 2 ? Math.round(t * 5) : 0;
        rect(282 - arm, 26, 1, 8, navy);
        rect(280 - arm, 34, 5, 3, orange);
        rect(255, 70, 33, 9, navy);
        for(let x = 258; x < 286; x += 7)rect(x, 72, 4, 3, mint);
    }
    const fPos = phase === 0 && scene.incoming ? 39 + Math.round(75 * t) : 115;
    forklift(fPos, 75, phase === 0 && scene.incoming && t < .9);
    const movingTruck = phase === 1 && scene.shipping;
    const loading = movingTruck && t < .45;
    for(let i = 0; i < (scene.shipping && phase < 2 ? 3 : 0); i++){
        if (loading && i > 1) continue;
        pallet(171 + i * 12, 76);
    }
    if (loading) pallet(194 + 23 * t / .45, 73);
    if (phase !== 2 || !scene.shipping) truck(movingTruck ? 215 + Math.max(0, t - .42) * 209 : 215, 76, scene.shipping && phase !== 0);
    if (phase === 2 && scene.packing) {
        const offset = Math.floor(t * 5) % 3;
        for(let i = 0; i < 3; i++)rect(43 + i * 9 + offset, 71, 3, 3, mint);
    }
}
export function replayMarkup(scene, mode, reduced) {
    const facts = scene.phases.map((p)=>`<li data-replay-phase="${p.id}"><b>${esc(p.label)}</b><span>${p.lines.map(esc).join('<br>')}</span></li>`).join('');
    return `<div class="qr-head"><div><span class="qr-kicker">SASUNG ELECTONICS</span><h2 id="qr-heading">${quarterLabel(scene.q)} 공장 일지</h2></div><button type="button" data-replay-skip>건너뛰기</button></div>
    <div class="qr-stage"><canvas width="336" height="113" aria-hidden="true"></canvas><span class="qr-caption" aria-hidden="true"></span></div>
    <div class="qr-track" aria-hidden="true"><i></i></div>
    <ol class="qr-facts">${facts}</ol><div class="qr-controls">${replayPreferenceControl()}<button type="button" data-replay-fast ${mode === 'fast' || reduced ? 'disabled' : ''}>이번만 빠르게</button></div>`;
}
export function playQuarterReplay(row, forced = false) {
    const preference = replayPreference();
    if (preference === 'off' && !forced) return Promise.resolve();
    let mode = preference === 'off' ? systemMode() : preference;
    const scene = quarterScenes(row);
    const dialog = document.createElement('dialog');
    dialog.dataset.quarterReplay = '';
    dialog.dataset.q = String(row.q);
    dialog.setAttribute('aria-labelledby', 'qr-heading');
    dialog.innerHTML = replayMarkup(scene, mode, mode === 'reduced');
    const canvas = dialog.querySelector('canvas'), caption = dialog.querySelector('.qr-caption'), entries = [
        ...dialog.querySelectorAll('.qr-facts li')
    ];
    const fast = dialog.querySelector('[data-replay-fast]');
    const bar = dialog.querySelector('.qr-track i');
    return new Promise((resolve)=>{
        let frame = 0, timer = 0, done = false, phase = -1, position = 0, origin = 0;
        function finish() {
            if (done) return;
            done = true;
            window.cancelAnimationFrame(frame);
            window.clearInterval(timer);
            dialog.remove();
            resolve();
        }
        function render() {
            const count = scene.phases.length, step = position * count;
            const p = Math.min(count - 1, Math.floor(step));
            const reduced = mode === 'reduced';
            if (phase === p && reduced) return;
            if (phase !== p) {
                phase = p;
                caption.textContent = `${p + 1} / ${count} · ${scene.phases[p].label}`;
                entries.forEach((el, i)=>el.toggleAttribute('data-current', i === p));
            }
            bar.style.transform = `scaleX(${reduced ? (p + 1) / count : position})`;
            paint(canvas, scene, p, reduced ? 0.5 : step - p);
        }
        function tick() {
            if (done) return;
            position = Math.max(position, (performance.now() - origin) / timings[mode]);
            if (position >= 1) {
                finish();
                return;
            }
            render();
        }
        function animate() {
            tick();
            if (!done && mode !== 'reduced') frame = window.requestAnimationFrame(animate);
        }
        function speed(value) {
            if (value === 'off') {
                finish();
                return;
            }
            tick();
            if (done) return;
            mode = value;
            origin = performance.now() - position * timings[mode];
            fast.disabled = mode !== 'normal';
            window.cancelAnimationFrame(frame);
            phase = -1;
            animate();
        }
        dialog.addEventListener('cancel', (e)=>{
            e.preventDefault();
            finish();
        });
        dialog.querySelector('[data-replay-skip]').addEventListener('click', finish);
        fast.addEventListener('click', ()=>speed('fast'));
        dialog.querySelector('select').addEventListener('change', (e)=>{
            const value = e.target.value;
            if (isMode(value)) {
                setReplayPreference(value);
                speed(value);
            }
        });
        document.body.append(dialog);
        dialog.showModal();
        origin = performance.now();
        timer = window.setInterval(tick, 100);
        animate();
    });
}
