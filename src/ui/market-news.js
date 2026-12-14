import { PRODUCTS, quarterLabel } from '../engine/types.js?v=0.9.1';
import { icon } from './icons.js?v=0.9.1';
import { strategyNames, styleNames } from '../engine/leadership.js?v=0.9.1';
const cache = new WeakMap();
const fmt = new Intl.NumberFormat('ko-KR', {
    maximumFractionDigits: 1
});
let activeFeed;
let node = null;
let timer = null;
let paused;
let reduce;
function noMotion() {
    return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
const playbackPaused = ()=>paused ?? noMotion();
function preferenceChanged() {
    paused = undefined;
    refresh();
}
const esc = (v)=>v.replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
export function headlines(s) {
    const q = s.quarterIndex, articles = [], c = s.companies[0];
    const add = (section, text)=>{
        if (text && !articles.some((a)=>a.text === text)) articles.push({
            section,
            text
        });
    };
    for (const closing of s.history.slice(-4).reverse()){
        for (const company of s.companies.filter((c)=>c.id !== 'sasung')){
            const account = closing.accounts[company.id];
            if (!account) continue;
            const failed = account.liquidity?.defaultQ === closing.q || !account.liquidity && account.notes.some((note)=>note.includes('신용한도') && note.includes('필수 지출 부족액'));
            if (failed) add('기업 동향', `${quarterLabel(closing.q)} ${company.name} 지급불능 확정 · 영업 종료. 다음 분기부터 신규 판매 주문을 받지 않습니다.`);
            const hire = account.management?.replacement;
            if (hire) add('CEO 교체', `${quarterLabel(closing.q)} ${company.name} · ${hire.reason} 이후 ${styleNames[hire.style]} CEO 선임.`);
        }
    }
    const published = s.world.events.filter((e)=>e.announced <= q && e.end >= q).slice().reverse();
    for (const e of published){
        const period = e.start > q ? `${quarterLabel(e.start)} 시행 예정` : `${quarterLabel(e.end)}까지 적용`;
        add('시장 사건', `${e.title} · ${period}. ${e.description}`);
    }
    for (const text of s.world.notes){
        if (!published.some((e)=>text.startsWith(e.title))) add('산업 소식', text);
    }
    const row = s.history.at(-1), prev = s.history.at(-2);
    if (row) {
        for (const c of s.companies){
            const report = row.accounts[c.id]?.management;
            if (c.active && report?.changed && !report.replacement) add('전략 변경', `${c.name} · ${strategyNames[report.strategy]}. ${report.reason}`);
        }
        const m = row.market;
        for (const p of PRODUCTS){
            if (m.sold[p] > 0 && prev && prev.market.sold[p] > 0 && prev.market.prices[p] > 0) {
                const change = (m.prices[p] / prev.market.prices[p] - 1) * 100;
                add('가격 동향', `${quarterLabel(m.q)} ${p} 평균 판매가 ${m.prices[p].toFixed(2)}억 원/천 단위 · 전 분기 대비 ${change > 0 ? '+' : ''}${fmt.format(change)}%.`);
            }
            const unmet = Math.max(0, m.demand[p] - m.sold[p]);
            if (unmet > .05) add('수급 동향', `${quarterLabel(m.q)} ${p} 수요 ${fmt.format(m.demand[p])}천 중 ${fmt.format(unmet)}천 단위가 미충족되었습니다.`);
        }
        if (articles.length < 2) {
            for (const p of [
                'NAND',
                'HBM'
            ])add('수급 동향', `${quarterLabel(m.q)} ${p} 판매 가능 물량 ${fmt.format(m.offered[p])}천 · 실제 판매 ${fmt.format(m.sold[p])}천 · 기말 재고 ${fmt.format(m.inventory[p])}천 단위.`);
        }
        add('결산', `${quarterLabel(row.q)} 당사 매출 ${fmt.format(row.accounts.sasung.revenue)}억 원 · 영업이익 ${fmt.format(row.accounts.sasung.operatingProfit)}억 원.`);
    }
    for (const company of s.companies){
        for (const p of company.ops.projects.filter((x)=>x.ready === q || q > 0 && x.started === q - 1 && x.paidStages > 0)){
            const happened = p.ready === q ? '가동 개시' : '착공';
            add('설비 투자', `${company.name} · ${quarterLabel(p.ready === q ? q : p.started)} ${p.kind === 'fab' ? '신규 팹' : '패키징 라인'} ${happened}.`);
        }
    }
    if (!row) {
        add('취임 보고', `당사 NAND 판매 가능 재고 ${fmt.format(c.ops.inventory.NAND)}천 단위. 이번 분기 투입량과 판매가를 조정할 수 있습니다.`);
        add('생산 현황', `당사 HBM 패키징 한도 ${fmt.format(c.ops.capacity.packaging)}천 스택 · 패키징 대기 다이 ${fmt.format(c.ops.dieBank)}천 개.`);
        const project = c.ops.projects.find((p)=>p.ready === null);
        if (project) add('투자 현황', `승계한 ${project.kind === 'fab' ? '팹 신설' : '패키징 증설'} 공사에 ${fmt.format(project.total - project.paid)}억 원의 납부 약정이 남았습니다.`);
    }
    return articles;
}
function content(feed) {
    const item = feed.items[feed.index];
    return `<b class="mm-news-section">${esc(item.section)}</b><span class="mm-news-copy">${esc(item.text)}</span>`;
}
export function renderNewsTicker(s) {
    let feed = cache.get(s);
    if (!feed) {
        feed = {
            items: headlines(s),
            index: 0
        };
        cache.set(s, feed);
    }
    activeFeed = feed;
    if (!feed.items.length) return '';
    const disabled = feed.items.length < 2;
    const isPaused = playbackPaused();
    return `<section class="mm-news" data-market-news aria-label="분기 뉴스"><div class="mm-news-mark">${icon('bell', 16)}<b>경영 뉴스</b></div>
    <div class="mm-news-story" aria-live="off" aria-atomic="true">${content(feed)}</div>
    <div class="mm-news-controls"><button type="button" data-news="prev" aria-label="이전 뉴스" ${disabled ? 'disabled' : ''}>‹</button><small class="mm-news-count">${feed.index + 1}/${feed.items.length}</small><button type="button" data-news="next" aria-label="다음 뉴스" ${disabled ? 'disabled' : ''}>›</button>
    <button type="button" data-news="pause" aria-label="${isPaused ? '뉴스 자동 넘김 시작' : '뉴스 자동 넘김 일시정지'}" aria-pressed="${isPaused}" ${disabled ? 'disabled' : ''}>${isPaused ? '재생' : '정지'}</button></div></section>`;
}
function refresh() {
    if (!node || !activeFeed) return;
    const story = node.querySelector('.mm-news-story');
    story.innerHTML = content(activeFeed);
    node.querySelector('.mm-news-count').textContent = `${activeFeed.index + 1}/${activeFeed.items.length}`;
    const button = node.querySelector('[data-news=pause]');
    const isPaused = playbackPaused();
    button.disabled = activeFeed.items.length < 2;
    button.setAttribute('aria-pressed', String(isPaused));
    button.textContent = isPaused ? '재생' : '정지';
    button.setAttribute('aria-label', isPaused ? '뉴스 자동 넘김 시작' : '뉴스 자동 넘김 일시정지');
}
function move(step) {
    if (!activeFeed || !activeFeed.items.length) return;
    activeFeed.index = (activeFeed.index + step + activeFeed.items.length) % activeFeed.items.length;
    refresh();
}
function click(e) {
    const button = e.target.closest('[data-news]');
    if (!button || button.disabled || !node?.contains(button)) return;
    if (button.dataset.news === 'pause') {
        paused = !playbackPaused();
        refresh();
    } else {
        node.querySelector('.mm-news-story').setAttribute('aria-live', 'polite');
        move(button.dataset.news === 'prev' ? -1 : 1);
    }
}
function tick() {
    if (!node || !activeFeed || playbackPaused() || document.hidden || document.querySelector('dialog[open]') || node.matches(':focus-within,:hover')) return;
    node.querySelector('.mm-news-story')?.setAttribute('aria-live', 'off');
    move(1);
}
export function mountNewsTicker(container) {
    const current = container.querySelector('[data-market-news]');
    if (current === node) return;
    node?.removeEventListener('click', click);
    if (timer !== null) {
        clearInterval(timer);
        timer = null;
    }
    reduce?.removeEventListener('change', preferenceChanged);
    node = current;
    if (!node || !activeFeed) return;
    node.addEventListener('click', click);
    reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    reduce.addEventListener('change', preferenceChanged);
    if (activeFeed.items.length > 1) timer = setInterval(tick, 7000);
    refresh();
}
