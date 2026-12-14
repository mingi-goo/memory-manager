import { createGame, defaultDecision, advance, restore, checkedDecision, quarterLabel } from './engine/index.js?v=0.9.1';
import { toggleProject, PRODUCTS } from './engine/types.js?v=0.9.1';
import { resultsBoard } from './ui/results-board.js?v=0.9.1';
import { mountNewsTicker } from './ui/market-news.js?v=0.9.1';
import { rivalWatch } from './ui/rival-watch.js?v=0.9.1';
import { recommendedSales, objectiveNames, priceObjective } from './ui/dashboard-controls.js?v=0.9.1';
import { OPENING_SEED } from './engine/scenario.js?v=0.9.1';
import { DIFFICULTIES, isDifficulty } from './engine/difficulty.js?v=0.9.1';
import { campaignSetup, seedButton, randomSeed, parseSeed } from './ui/campaign-setup.js?v=0.9.1';
import { activeDirectives, isAnnualQuarter } from './engine/organization.js?v=0.9.1';
import { renderPage, investmentDialog } from './ui/pages.js?v=0.9.1';
import { playQuarterReplay, replayPreferenceControl, setReplayPreference } from './ui/quarter-replay.js?v=0.9.1';
import { dashboard } from './ui/dashboard.js?v=0.9.1';
import { annualDialog, refreshAnnualPreview } from './ui/annual.js?v=0.9.1';
import { confirmAnnualReview, needsAnnualReview } from './ui/annual-review.js?v=0.9.1';
import { directiveDialog } from './ui/directives.js?v=0.9.1';
import { updatePreview } from './ui/live-preview.js?v=0.9.1';
import { GUIDE } from './ui/guide.js?v=0.9.1';
import { createTutorial } from './ui/tutorial.js?v=0.9.1';
import { tutorialSteps, savedTutorial } from './ui/tutorial-steps.js?v=0.9.1';
import { getSave, putSave, verifySlot, originalBackups, readBackup } from './ui/storage.js?v=0.9.1';
import { icon } from './ui/icons.js?v=0.9.1';
const app = document.querySelector('#app');
const modal = document.querySelector('#dialog');
const fileInput = document.querySelector('#import-file');
const groups = [
    [
        '경영 데스크',
        [
            [
                'home',
                'home',
                '내 산업단지'
            ],
            [
                'inbox',
                'inbox',
                '본사·장사지원실'
            ]
        ]
    ],
    [
        '경영 의사결정',
        [
            [
                'production',
                'factory',
                '생산·판매'
            ],
            [
                'market',
                'trend',
                '시장 정보'
            ],
            [
                'investment',
                'flask',
                '투자·연구'
            ]
        ]
    ],
    [
        '경영 기록',
        [
            [
                'ledger',
                'book',
                '분기 결산'
            ]
        ]
    ]
];
const names = Object.fromEntries(groups.flatMap(([, list])=>list.map(([id, , title])=>[
            id,
            title
        ])));
names.report = '캠페인 성과표';
let state = createGame(OPENING_SEED), draft = defaultDecision(state);
let facility = 'front';
let tutorialStep = 'welcome';
const tutorial = createTutorial(app, changeTutorial);
let page = 'home', mode = 'supply', mobile = false, locked = false;
let modalKind = 'standard', annualStage = 'plan', directiveId;
let annualAfterResults = false, activeProduct = 'DRAM';
let recovery = null;
let temporary = false;
let annualReview = null, previewFrame = 0;
let saveStatus = '자동 저장 준비 중', timer, queue = Promise.resolve();
const esc = (v)=>String(v).replace(/[&<>"']/g, (c)=>({
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        })[c]);
function toast(v) {
    const el = document.getElementById('feedback');
    el.textContent = v;
    clearTimeout(timer);
    timer = window.setTimeout(()=>el.textContent = '', 3300);
}
function dialog(title, body, foot = '', kind = 'standard') {
    const same = modal.open && modalKind === kind && kind !== 'standard';
    modalKind = kind;
    modal.dataset.kind = kind;
    const markup = `<div class="dialog-head"><h2 id="dialog-title">${title}</h2><button class="icon-btn" data-action="close" aria-label="닫기">${icon('close', 19)}</button></div><div class="dialog-body">${body}</div>${foot ? `<div class="dialog-foot">${foot}</div>` : ''}`;
    if (same) updatePreview(modal, markup);
    else {
        modal.innerHTML = markup;
        modal.scrollTop = 0;
    }
    modal.setAttribute('aria-labelledby', 'dialog-title');
    if (!modal.open) modal.showModal();
}
function close() {
    if (modal.open) modal.close();
    modalKind = 'standard';
}
function dismiss() {
    const annual = modalKind === 'annual', follow = modalKind === 'results' && annualAfterResults;
    annualAfterResults = false;
    close();
    if (recovery) {
        showRecovery();
        return;
    }
    if (annual) render();
    if (follow && needsAnnualReview(state, draft, annualReview)) showAnnual('plan');
}
function showAnnual(stage) {
    if (state.status !== 'playing' || !isAnnualQuarter(state.quarterIndex)) return;
    annualStage = stage;
    const view = annualDialog(state, draft, stage);
    dialog(view.title, view.body, view.foot, 'annual');
}
function showDirectives(id) {
    directiveId = id;
    const view = directiveDialog(state, draft, id);
    dialog(view.title, view.body, view.foot, 'directives');
}
function showInvestment() {
    const view = investmentDialog(state, draft);
    dialog(view.title, view.body, view.foot, 'investment');
}
function envelope(s = state, d = draft, review = annualReview, step = tutorialStep) {
    return JSON.stringify({
        ...s,
        pendingDecision: d,
        annualReview: review,
        tutorialStep: step ?? undefined
    });
}
function unpack(raw) {
    let obj;
    try {
        obj = JSON.parse(raw);
    } catch  {
        throw Error('JSON 형식의 저장 파일을 읽을 수 없습니다.');
    }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw Error('게임 저장 기록을 찾을 수 없습니다.');
    const { pendingDecision, annualReview: storedReview, tutorialStep: storedStep, ...economic } = obj;
    const s = restore(JSON.stringify(economic));
    const d = pendingDecision && s.status === 'playing' ? checkedDecision(s, pendingDecision) : defaultDecision(s);
    const review = needsAnnualReview(s, d, storedReview ?? null) ? null : confirmAnnualReview(s, d);
    return {
        s,
        d,
        review,
        step: savedTutorial(s, d, storedStep),
        upgraded: s.engineVersion !== obj.engineVersion
    };
}
function save() {
    if (recovery || temporary) return queue;
    const payload = envelope();
    saveStatus = '저장 중…';
    queue = queue.then(async ()=>{
        try {
            await putSave(payload);
            saveStatus = '자동 저장 완료';
        } catch (e) {
            saveStatus = '저장 실패 · JSON 백업을 이용하세요';
            toast(e.message || saveStatus);
        }
    });
    return queue;
}
function navigate(p) {
    if (!names[p]) return;
    page = p;
    mobile = false;
    close();
    render();
    window.scrollTo({
        top: 0
    });
    document.getElementById('content')?.focus({
        preventScroll: true
    });
}
function configureFacility(selected, product) {
    facility = selected;
    if (selected === 'nand') activeProduct = 'NAND';
    else if (selected === 'package') activeProduct = 'HBM';
    else if (selected === 'front' && activeProduct === 'NAND') activeProduct = 'DRAM';
    if (product && PRODUCTS.includes(product)) activeProduct = product;
    if (selected === 'market' || selected === 'warehouse') mode = 'price';
    if (selected === 'front' || selected === 'nand' || selected === 'package') mode = 'supply';
}
function selectFacility(selected, product) {
    configureFacility(selected, product);
    if (page !== 'home' || modal.open) navigate('home');
    else render();
    const inspector = document.querySelector('#campus-inspector');
    if (inspector && window.matchMedia('(max-width: 800px)').matches) {
        inspector.focus({
            preventScroll: true
        });
        inspector.scrollIntoView({
            block: 'start'
        });
    } else app.querySelector(`[data-campus-building="${selected}"]`)?.focus({
        preventScroll: true
    });
}
function changeTutorial(id, persist = true) {
    tutorialStep = id;
    if (id) {
        const steps = tutorialSteps(state, draft);
        const step = steps.find((item)=>item.id === id);
        if (step) configureFacility(step.facility, step.product);
        if (modal.open) close();
        page = 'home';
        mobile = false;
        render();
        if (!step) window.scrollTo({
            top: 0
        });
        tutorial.show(id, steps);
    } else {
        tutorial.hide();
        document.getElementById('content')?.focus({
            preventScroll: true
        });
    }
    if (persist) save();
}
function render() {
    const c = state.companies[0], ready = state.status === 'playing', q = state.quarterIndex;
    const nav = groups.map(([name, items])=>`<div class="nav-group"><p class="side-label">${name}</p>${items.map(([id, ico, label])=>`<button data-page="${id}" ${page === id ? 'aria-current="page"' : ''}>${icon(ico, 18)}${label}${id === 'inbox' && activeDirectives(c.org).length ? `<small class="side-count">${activeDirectives(c.org).length}</small>` : ''}</button>`).join('')}</div>`).join('');
    app.innerHTML = `<div class="app-shell ${mobile ? 'menu-open' : ''}"><button class="shade" data-action="menu" aria-label="메뉴 닫기"></button><aside class="sidebar"><button class="wordmark" data-page="home" aria-label="Memory Manager 홈"><img class="mark" src="./assets/favicon.svg" alt=""><span><b>Memory Manager</b><small>메모리 회사 타이쿤</small></span></button><div class="company"><i class="company-logo">${icon('building', 19)}</i><div><b>Sasung Electonics</b><small>최고경영자 · CEO</small></div></div><nav aria-label="경영 메뉴">${nav}${!ready ? `<div class="nav-group"><button data-page="report" ${page === 'report' ? 'aria-current="page"' : ''}>${icon('flag')}성과표</button></div>` : ''}</nav><div class="side-foot"><div class="campaign-label"><span>캠페인 진행률</span><b>${state.history.length} / ${state.campaignLength}</b></div><div class="campaign-track"><i style="width:${100 * state.history.length / state.campaignLength}%"></i></div><button class="guide-button" data-action="guide">${icon('help', 17)} 경영 가이드</button></div></aside>
  <div class="workspace"><header class="topbar"><div class="crumb"><button class="mobile-menu icon-btn" data-action="menu" aria-label="경영 메뉴 열기" aria-expanded="${mobile}">${icon('menu')}</button><span class="optional">${icon('home', 15)}</span><span class="optional">경영실</span><span class="optional">/</span><b>${names[page]}</b></div><div class="bar-actions"><span class="top-quarter">${quarterLabel(q)}</span>${seedButton(state)}<i class="bar-rule"></i><button class="outline" data-action="saves" aria-label="저장 관리" title="저장 관리">${icon('disk', 15)}<span>저장 관리</span></button>${ready ? `<button class="primary" data-action="advance" data-q="${q}">${icon('play', 14)} 분기 확정</button>` : `<button class="primary" data-action="new-game">${icon('new', 15)} 새 게임</button>`}</div></header>
  <div class="content" id="content" tabindex="-1">${page === 'home' ? dashboard(state, draft, mode, activeProduct, facility) : renderPage(page, state, draft, activeProduct)}</div></div></div>`;
    mountNewsTicker(app);
    app.setAttribute('aria-busy', 'false');
}
function showResults(q, scope = 'quarter') {
    if (!Number.isInteger(q) || !state.history[q]) return;
    const view = resultsBoard(state, q, scope);
    dialog(view.title, view.body, view.foot, 'results');
}
function download(raw, name) {
    const url = URL.createObjectURL(new Blob([
        raw
    ], {
        type: 'application/json'
    }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(()=>URL.revokeObjectURL(url), 1500);
}
function showRecovery() {
    if (!recovery) return;
    const haveOriginal = recovery.original !== null;
    dialog('자동 저장 복구', `<p>${esc(recovery.message)}</p><p>${haveOriginal ? '기존 자동 저장을 보호하고 있습니다. 원본을 내려받거나 검증된 게임으로 교체할 수 있습니다. 교체하면 기존 원본도 저장 관리에 보관합니다.' : '자동 저장소를 읽을 수 없습니다. 브라우저의 사이트 저장 권한을 확인한 뒤 다시 시도하거나, 파일로만 저장하는 임시 게임을 시작하세요.'}</p><div class="dialog-rows">
    ${haveOriginal ? `<button class="dialog-row" data-action="export-original">${icon('download')}<span>자동 저장 원본 내려받기<small>읽은 내용을 그대로 JSON 파일로 보관합니다.</small></span></button><button class="dialog-row" data-action="import">${icon('upload')}<span>다른 저장 파일 가져오기</span></button><button class="dialog-row" data-action="new-game">${icon('new')}<span>원본 보관 후 새 캠페인 시작</span></button>` : `<button class="dialog-row" data-action="temporary">${icon('new')}<span>임시 게임 시작<small>저장 관리에서 JSON을 내려받을 수 있습니다.</small></span></button>`}
    <button class="dialog-row" data-action="reload">${icon('disk')}<span>자동 저장 다시 읽기</span></button></div>`);
}
async function showSaves() {
    if (recovery) {
        showRecovery();
        return;
    }
    let backups = '';
    if (!temporary) {
        try {
            const items = await originalBackups();
            if (items.length) backups = '<p>교체 전 자동 저장 원본</p>' + items.map((b)=>`<button class="dialog-row" data-action="download-backup" data-key="${esc(b.key)}">${icon('download')}<span>${esc(new Date(b.time).toLocaleString('ko-KR'))}<small>교체 전 원본 JSON 내려받기</small></span></button>`).join('');
        } catch  {
            backups = '<p>보관한 원본 목록을 읽을 수 없습니다.</p>';
        }
    }
    dialog('저장 관리', `<p>${quarterLabel(state.quarterIndex)} · 시드 ${state.seed} · ${DIFFICULTIES[state.difficulty].label} · ${esc(saveStatus)}</p><div class="dialog-rows">
  <button class="dialog-row" data-action="export">${icon('download')}<span>JSON 내보내기<small>진행 상태와 확정 전 결정까지 파일에 담습니다.</small></span></button>
  <button class="dialog-row" data-action="import">${icon('upload')}<span>JSON 가져오기<small>시드·난이도와 결정 기록을 검증한 후 복원합니다.</small></span></button>
  <button class="dialog-row" data-action="new-game">${icon('new')}<span>새 게임<small>32분기 또는 60분기 캠페인을 시작합니다.</small></span></button>${backups}</div>${replayPreferenceControl()}`);
}
async function replaceCampaign(s, d, review, step) {
    if (locked) return false;
    locked = true;
    try {
        await queue;
        if (!temporary) await putSave(envelope(s, d, review, step), true);
        state = s;
        draft = d;
        annualReview = review;
        recovery = null;
        annualAfterResults = false;
        activeProduct = 'DRAM';
        mode = 'supply';
        facility = 'front';
        if (!temporary) saveStatus = '자동 저장 완료';
        tutorialStep = step;
        if (step) changeTutorial(step, false);
        else navigate(state.status === 'playing' ? 'home' : 'report');
        if (needsAnnualReview(state, draft, annualReview)) showAnnual('plan');
        return true;
    } finally{
        locked = false;
    }
}
function newSetup(editing = false) {
    if (locked) return;
    const view = campaignSetup(state, editing, temporary);
    dialog(view.title, view.body, view.foot);
    if (editing) modal.querySelector('#seed-input').select();
}
function seedError(message = '') {
    const input = modal.querySelector('#seed-input');
    input.setAttribute('aria-invalid', String(!!message));
    modal.querySelector('#seed-error').textContent = message;
    if (message) input.focus();
}
modal.addEventListener('submit', async (event)=>{
    event.preventDefault();
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== 'campaign-setup' || locked) return;
    const seed = parseSeed(form.querySelector('#seed-input').value);
    if (seed === null) {
        seedError('0부터 4294967295까지의 정수를 입력하세요.');
        return;
    }
    const difficulty = new FormData(form).get('difficulty');
    if (!isDifficulty(difficulty)) return;
    const length = form.querySelector('#campaign-length').value === '60' ? 60 : 32;
    try {
        const next = createGame(seed, length, difficulty);
        await replaceCampaign(next, defaultDecision(next), null, 'welcome');
    } catch (error) {
        dialog('새 게임을 시작하지 못했습니다', '<p>' + esc(error.message) + '</p>');
    }
});
function applyPolicy(input) {
    const key = input.dataset.policy, v = Number(input.value);
    if (key === 'wageRaise' || key === 'bonusRate') draft[key] = v;
    else if (key.startsWith('sales.')) draft.policy.sales[key.slice(6)] = v;
    else if (key === 'dramUtil' || key === 'hbmMix' || key === 'nandUtil') draft.policy[key] = v;
}
function refreshContent() {
    const content = document.getElementById('content');
    if (!content) return;
    updatePreview(content, page === 'home' ? dashboard(state, draft, mode, activeProduct, facility) : renderPage(page, state, draft, activeProduct));
    mountNewsTicker(app);
    if (tutorialStep) tutorial.refresh(tutorialSteps(state, draft));
}
function refreshDraftPreview() {
    if (modal.open && modalKind === 'annual') {
        refreshAnnualPreview(modal, state, draft);
        return;
    }
    if (page === 'home' || page === 'production' || page === 'market') refreshContent();
}
function livePreview() {
    if (!previewFrame) previewFrame = requestAnimationFrame(()=>{
        previewFrame = 0;
        refreshDraftPreview();
    });
}
function updateDraftChoice() {
    if (modal.open && modalKind === 'directives') showDirectives(directiveId);
    else if (modal.open && modalKind === 'investment') showInvestment();
    refreshContent();
    save();
}
async function settleQuarter(expected) {
    if (locked || state.status !== 'playing' || expected !== state.quarterIndex) return;
    if (needsAnnualReview(state, draft, annualReview)) {
        showAnnual('settle');
        return;
    }
    locked = true;
    try {
        state = advance(state, draft, expected);
        draft = defaultDecision(state);
        annualReview = null;
        if (tutorialStep) changeTutorial(null, false);
        navigate(state.status === 'playing' ? 'home' : 'report');
        const saved = save();
        annualAfterResults = needsAnnualReview(state, draft, annualReview);
        await playQuarterReplay(state.history[expected]);
        showResults(expected);
        await saved;
    } finally{
        locked = false;
    }
}
document.addEventListener('input', (e)=>{
    const t = e.target;
    if (t.id === 'seed-input') {
        seedError();
        return;
    }
    if (t.matches('[data-policy]') && state.status === 'playing') {
        applyPolicy(t);
        livePreview();
    }
});
document.addEventListener('change', (e)=>{
    const t = e.target;
    if (t.name === 'difficulty' && isDifficulty(t.value)) {
        modal.querySelector('#level-info').textContent = DIFFICULTIES[t.value].description;
        return;
    }
    if (t.matches('[data-replay-mode]')) {
        setReplayPreference(t.value);
        return;
    }
    if (t.matches('[data-results-period]')) {
        const [scope, q] = t.value.split('/');
        showResults(Number(q), scope === 'year' ? 'year' : 'quarter');
        return;
    }
    if (t.matches('[data-policy]') && state.status === 'playing') {
        applyPolicy(t);
        livePreview();
        save();
    }
});
document.addEventListener('click', async (e)=>{
    const button = e.target.closest('button,a[data-action]');
    if (!button || button.matches(':disabled')) return;
    const { action, page: dest, mode: chartMode, select, value, response, id } = button.dataset;
    try {
        if (dest) {
            const pending = modalKind === 'results' && annualAfterResults;
            annualAfterResults = false;
            navigate(dest);
            if (pending && needsAnnualReview(state, draft, annualReview)) showAnnual('plan');
            return;
        }
        if (action === 'replay-quarter') {
            const row = state.history[Number(button.dataset.q)];
            if (!row || locked) return;
            locked = true;
            try {
                await playQuarterReplay(row, true);
            } finally{
                locked = false;
            }
            return;
        }
        if (action === 'directive-work') {
            const route = button.dataset.route;
            if (route === 'annual' && isAnnualQuarter(state.quarterIndex)) {
                showAnnual('plan');
                return;
            }
            if (route === 'projects') {
                showInvestment();
                return;
            }
            if (tutorialStep) changeTutorial(null);
            if (route === 'annual') {
                navigate('inbox');
                return;
            }
            selectFacility(route === 'sales' ? 'market' : 'nand', button.dataset.product);
            return;
        }
        if (button.dataset.campusBuilding) {
            selectFacility(button.dataset.campusBuilding);
            return;
        }
        if (action === 'view-rivals') {
            dialog('경쟁사 동향', `<div class="mm-page">${rivalWatch(state)}</div>`);
            return;
        }
        if (action === 'view-results') {
            showResults(Number(button.dataset.q), button.dataset.scope === 'year' ? 'year' : 'quarter');
            return;
        }
        if (button.dataset.recommend && state.status === 'playing') {
            if (button.getAttribute('aria-disabled') === 'true') return;
            const target = button.dataset.recommend, objective = priceObjective(button.dataset.objective);
            const prices = recommendedSales(state, objective);
            for (const product of PRODUCTS)if (target === 'all' || target === product) draft.policy.sales[product] = prices[product];
            updateDraftChoice();
            toast(`${target === 'all' ? '세 제품' : target} 판매가에 ${objectiveNames[objective]}안을 반영했습니다.`);
            return;
        }
        if (action === 'annual') {
            showAnnual('plan');
            return;
        }
        if (action === 'directives') {
            showDirectives(id);
            return;
        }
        if (action === 'invest-plan' && state.status === 'playing') {
            showInvestment();
            return;
        }
        if (action === 'confirm-annual' && modal.open && modalKind === 'annual' && !locked) {
            annualReview = confirmAnnualReview(state, draft);
            if (!annualReview) return;
            if (annualStage === 'settle') {
                await settleQuarter(annualReview.q);
            } else {
                close();
                render();
                await save();
                toast('연말 보상안을 반영했습니다. 4분기 결산에서 금액이 확정됩니다.');
            }
            return;
        }
        if (button.dataset.focusProduct && PRODUCTS.includes(button.dataset.focusProduct)) {
            activeProduct = button.dataset.focusProduct;
            if (page === 'home' && (facility === 'nand' || facility === 'front' || facility === 'package')) {
                facility = activeProduct === 'NAND' ? 'nand' : activeProduct === 'HBM' ? 'package' : 'front';
            }
            render();
            app.querySelector(`[data-focus-product="${activeProduct}"]`)?.focus({
                preventScroll: true
            });
            return;
        }
        if (chartMode) {
            mode = chartMode;
            if (page === 'home') facility = mode === 'price' ? 'market' : activeProduct === 'NAND' ? 'nand' : activeProduct === 'HBM' ? 'package' : 'front';
            render();
            return;
        }
        if ((select === 'investment' || select === 'research') && state.status === 'playing') {
            if (value) toggleProject(draft, select, value);
            updateDraftChoice();
            return;
        }
        if (response && id && state.status === 'playing') {
            draft.responses[id] = response;
            directiveId = id;
            updateDraftChoice();
            return;
        }
        if (action === 'clear-response' && id && state.status === 'playing') {
            delete draft.responses[id];
            directiveId = id;
            updateDraftChoice();
            return;
        }
        if (action === 'close') {
            dismiss();
            return;
        }
        if (action === 'menu') {
            mobile = !mobile;
            render();
            return;
        }
        if (action === 'restart-tutorial' && state.status === 'playing' && state.quarterIndex === 0) {
            changeTutorial('welcome');
            return;
        }
        if (action === 'guide') {
            const restart = state.status === 'playing' && state.quarterIndex === 0 ? '<button class="dialog-row" data-action="restart-tutorial">첫 분기 튜토리얼 다시 시작</button>' : '';
            dialog('첫 10분기 경영 가이드', restart + '<div class="guide-history">' + GUIDE.map((g, i)=>`<details ${i === Math.min(state.quarterIndex, 9) ? 'open' : ''}><summary>${quarterLabel(i)} · ${g[0]}</summary><p>${g[2]}</p></details>`).join('') + '</div>' + replayPreferenceControl());
            return;
        }
        if (action === 'reload') {
            window.location.reload();
            return;
        }
        if (action === 'export-original' && recovery?.original != null) {
            download(recovery.original, 'memory-manager-original.json');
            return;
        }
        if (action === 'download-backup' && button.dataset.key) {
            download(await readBackup(button.dataset.key), 'memory-manager-original-' + button.dataset.key.split('/')[1] + '.json');
            return;
        }
        if (action === 'temporary' && recovery?.original === null) {
            recovery = null;
            temporary = true;
            saveStatus = '임시 게임 · JSON으로 직접 저장';
            close();
            changeTutorial('welcome', false);
            return;
        }
        if (action === 'saves') {
            await queue;
            await showSaves();
            return;
        }
        if (action === 'new-game') {
            newSetup();
            return;
        }
        if (action === 'change-seed' || action === 'intro-setup') {
            newSetup(true);
            return;
        }
        if (action === 'random-seed') {
            const input = modal.querySelector('#seed-input');
            input.value = String(randomSeed(parseSeed(input.value)));
            seedError();
            return;
        }
        if (action === 'export') {
            download(envelope(), 'memory-manager-' + state.seed + '-q' + (state.quarterIndex + 1) + '.json');
            return;
        }
        if (action === 'import') {
            fileInput.value = '';
            fileInput.click();
            return;
        }
        if (action === 'restore-file' && pendingFile) {
            const value = pendingFile;
            if (await replaceCampaign(value.s, value.d, value.review, value.step)) {
                pendingFile = null;
                toast('게임을 복원했습니다.');
            }
            return;
        }
        if (action === 'advance' && !modal.open) await settleQuarter(Number(button.dataset.q));
    } catch (error) {
        const msg = error.message;
        if (modal.open) dialog('작업을 완료하지 못했습니다.', '<p>' + esc(msg) + '</p>');
        else toast(msg);
    }
});
let pendingFile = null;
fileInput.addEventListener('change', async ()=>{
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
        if (f.size > 16 * 1024 * 1024) throw Error('저장 파일 크기가 16MB를 초과합니다.');
        pendingFile = unpack(await f.text());
        const s = pendingFile.s;
        dialog('저장 게임 복원', `<p>시드 ${s.seed} · ${DIFFICULTIES[s.difficulty].label} · ${quarterLabel(s.quarterIndex)} · ${s.history.length}분기 결산 기록을 검증했습니다. ${temporary ? '임시 게임을 이 진행으로 교체합니다.' : '기존 자동 저장은 원본으로 보관하고 이 게임으로 교체합니다.'}</p>`, `<button class="outline" data-action="close">취소</button><button class="primary" data-action="restore-file">복원하기</button>`);
    } catch (e) {
        pendingFile = null;
        dialog('가져오기 실패', '<p>' + esc(e.message) + '</p><p>선택한 파일과 기존 자동 저장을 그대로 보관했습니다.</p>', `<button class="outline" data-action="import">다른 파일 선택</button><button class="primary" data-action="close">돌아가기</button>`);
    }
});
modal.addEventListener('cancel', (event)=>{
    event.preventDefault();
    dismiss();
});
modal.addEventListener('click', (e)=>{
    if (e.target === modal) {
        const r = modal.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dismiss();
    }
});
let original = null;
try {
    original = await getSave();
    if (original !== null) {
        const value = unpack(original);
        verifySlot(value.upgraded);
        state = value.s;
        draft = value.d;
        annualReview = value.review;
        tutorialStep = value.step;
        saveStatus = '자동 저장 복원 완료';
        if (state.status !== 'playing') page = 'report';
    } else await save();
} catch (e) {
    saveStatus = '자동 저장 복구 대기';
    recovery = {
        message: e.message,
        original
    };
}
if (recovery) {
    render();
    showRecovery();
} else if (tutorialStep) changeTutorial(tutorialStep, false);
else {
    render();
    if (needsAnnualReview(state, draft, annualReview)) showAnnual('plan');
}
