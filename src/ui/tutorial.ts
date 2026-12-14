import { names } from './campus.ts';
import type { Facility } from './campus.ts';
import type { TutorialStep } from './tutorial-steps.ts';
import { icon } from './icons.ts';

const destinations: Record<Facility, string> = {
  warehouse: 'stock', market: 'demand', nand: 'nand', front: 'dram',
  package: 'packaging', construction: 'construction', research: 'research', hq: 'hq',
};

function location(step: TutorialStep) {
  if (step.id === 'resources') return '내 산업단지 · 경영 자원';
  if (step.id === 'map') return '내 산업단지 · 시설 지도';
  if (step.id === 'advance') return '경영실 · 분기 확정';
  if (['hq', 'research', 'construction', 'package'].includes(step.facility)) return names[step.facility];
  return names[step.facility] + ' · ' + step.product;
}

function practiceAction(step: TutorialStep) {
  if (step.id === 'construction' || step.id === 'research') {
    return '<button data-action="invest-plan" class="tour-try">투자·연구안 열기</button>';
  }
  if (step.id === 'hq') return '<button data-action="directives" class="tour-try">지시 확인</button>';
  return '';
}

export function createTutorial(app: HTMLElement, move: (id: string | null) => void) {
  const root = document.createElement('section');
  root.id = 'first-quarter-tour';
  root.hidden = true;
  root.setAttribute('aria-labelledby', 'tour-title');
  root.innerHTML = `
    <div class="tour-focus" aria-hidden="true"></div>
    <div class="tour-card">
      <header class="tour-header">
        <img width="36" height="36" alt="">
        <div><b>첫 분기 튜토리얼</b><span class="tour-count"></span></div>
        <button data-tour-action="skip">건너뛰기</button>
      </header>
      <div class="tour-track" aria-hidden="true"><i></i></div>
      <div class="tour-copy">
        <button data-tour-action="locate" title="화면에서 다시 보기"></button>
        <h2 tabindex="-1" id="tour-title" aria-describedby="tour-body tour-hint"></h2>
        <p id="tour-body"></p>
        <p id="tour-hint" aria-live="polite" aria-atomic="true"></p>
      </div>
      <footer class="tour-footer"></footer>
    </div>`;
  document.body.append(root);
  const card = root.querySelector<HTMLElement>('.tour-card')!;
  const focus = root.querySelector<HTMLElement>('.tour-focus')!;
  const title = root.querySelector<HTMLElement>('#tour-title')!;
  const body = root.querySelector<HTMLElement>('#tour-body')!;
  const hint = root.querySelector<HTMLElement>('#tour-hint')!;
  const locate = root.querySelector<HTMLButtonElement>('[data-tour-action="locate"]')!;
  const footer = root.querySelector<HTMLElement>('footer')!;
  let target: HTMLElement | null = null;
  let steps: TutorialStep[] = [];
  let index = -1;
  let frame = 0;
  const isolated = new Set<HTMLElement>();

  // Keep the real highlighted controls interactive, including native range dragging.
  function isolate() {
    if (!target) {
      app.inert = true;
      return;
    }
    for (let node = target; node !== app; node = node.parentElement!) {
      for (const sibling of node.parentElement!.children) {
        if (sibling instanceof HTMLElement && sibling !== node && !sibling.inert) {
          sibling.inert = true;
          isolated.add(sibling);
        }
      }
    }
  }

  function position(center = false) {
    if (!target || root.hidden) return;
    const width = root.clientWidth;
    const height = root.clientHeight;
    let rect = target.getBoundingClientRect();
    const rightSpace = width - rect.right;
    const side = Math.max(rect.left, rightSpace);
    const beside = side >= 380 && width >= 760;
    const cardWidth = Math.min(410, beside ? side - 35 : width - 24);
    card.style.width = cardWidth + 'px';
    root.classList.toggle('tour-beside', beside);
    const cardHeight = card.offsetHeight;
    const bottom = beside ? height : height - cardHeight - 26;
    const pad = beside ? 16 : cardHeight + 44;
    app.style.paddingBottom = pad + 'px';
    if (center) {
      // Keep the target above the coach on phones. Tall tables can still be scrolled.
      const centered = rect.top - Math.max(14, (bottom - rect.height) / 2);
      // On short screens keep both recommendation buttons above the tutorial card.
      const options = target.querySelector('.price-options')?.getBoundingClientRect();
      const shift = options ? Math.max(centered, options.bottom - bottom) : centered;
      window.scrollBy({top: shift, behavior: 'instant'});
      rect = target.getBoundingClientRect();
    }
    const left = beside
      ? rightSpace > rect.left ? rect.right + 18 : rect.left - cardWidth - 18
      : Math.max(12, Math.min(width - cardWidth - 12, rect.left + (rect.width - cardWidth) / 2));
    const top = beside
      ? Math.max(12, Math.min(height - cardHeight - 12, rect.top + (rect.height - cardHeight) / 2))
      : height - cardHeight - 12;
    card.style.left = Math.round(left) + 'px';
    card.style.top = Math.round(top) + 'px';
    focus.style.left = rect.left - 4 + 'px';
    focus.style.top = rect.top - 4 + 'px';
    focus.style.width = rect.width + 8 + 'px';
    focus.style.height = rect.height + 8 + 'px';
  }
  function scroll() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; position(); });
  }
  const resize = new ResizeObserver(() => position(true));

  function hide() {
    root.hidden = true;
    resize.disconnect();
    window.removeEventListener('scroll', scroll);
    window.removeEventListener('resize', recenter);
    cancelAnimationFrame(frame);
    frame = 0;
    app.style.removeProperty('padding-bottom');
    app.inert = false;
    for (const sibling of isolated) sibling.inert = false;
    isolated.clear();
    target = null;
    delete root.dataset.step;
  }

  function recenter() { position(true); }

  function show(id: string, items: TutorialStep[]) {
    hide();
    steps = items;
    index = steps.findIndex(item => item.id === id);
    const current = steps[index];
    const last = index === steps.length - 1;
    root.dataset.step = current?.id ?? 'welcome';
    root.className = current ? '' : 'tour-intro';
    root.hidden = false;
    target = current ? app.querySelector<HTMLElement>(current.target) : null;
    if (current && !target) {
      // A missing anchor must never strand the player behind a dimmed screen.
      move(null);
      return;
    }
    const portrait = current && target
      ? app.querySelector<HTMLImageElement>('.camp-advisor img')?.getAttribute('src')
      : null;
    root.querySelector('img')!.src = portrait ?? './assets/campus/portrait-make.png';
    root.querySelector('.tour-count')!.textContent = current
      ? `${index + 1} / ${steps.length}`
      : `${steps.length}단계`;
    root.querySelector<HTMLElement>('.tour-track i')!.style.width = (index + 1) / steps.length * 100 + '%';
    locate.hidden = !current;
    locate.textContent = current ? location(current) + ' ↗' : '';
    title.textContent = current?.title ?? '첫 분기, 무엇부터 바꿔 볼까요?';
    body.textContent = current?.body ?? '창고에 NAND가 쌓여 있습니다. 가격을 낮춰 더 팔까요, 공장 가동률을 줄일까요? 캠퍼스를 돌며 직접 결정해 보세요.';
    hint.textContent = current?.hint ?? '조정한 값은 이번 경영안에 남습니다. ‘분기 확정’을 누르기 전까지 다시 바꿀 수 있어요.';
    footer.innerHTML = current
      ? `<button data-tour-action="back">이전</button>${practiceAction(current)}
         <button class="tour-primary" data-tour-action="${last ? 'finish' : 'next'}">${last ? '안내 마치기' : '다음'}${icon(last ? 'check' : 'chevron', 16)}</button>`
      : `<button type="button" data-action="intro-setup" aria-haspopup="dialog">시드·난이도</button>
         <button class="tour-primary" data-tour-action="next">튜토리얼 시작 ${icon('chevron', 17)}</button>`;
    card.style.cssText = '';
    root.querySelector('.tour-copy')!.scrollTop = 0;
    isolate();
    if (target) {
      window.addEventListener('scroll', scroll, {passive: true});
      window.addEventListener('resize', recenter);
      position(true);
      resize.observe(target);
      resize.observe(card);
    }
    title.focus({preventScroll: true});
  }

  function refresh(items: TutorialStep[]) {
    if (!target || root.hidden) return;
    const step = items[index];
    if (!step) return;
    // Live DOM patching can replace the selected block or clear inert attributes.
    const replacement = app.querySelector<HTMLElement>(step.target);
    if (!replacement) { move(null); return; }
    if (replacement !== target) {
      resize.unobserve(target);
      target = replacement;
      resize.observe(target);
    }
    isolate();
    if (hint.textContent !== step.hint) hint.textContent = step.hint;
    if (body.textContent !== step.body) body.textContent = step.body;
    position();
  }

  root.addEventListener('click', event => {
    const action = (event.target as Element).closest<HTMLElement>('[data-tour-action]')?.dataset.tourAction;
    if (action === 'locate') position(true);
    if (action === 'skip' || action === 'finish') move(null);
    if (action === 'back') move(steps[index - 1]?.id ?? 'welcome');
    if (action === 'next') move(steps[index + 1]?.id ?? null);
  });
  app.addEventListener('click', event => {
    if (root.dataset.step !== 'map') return;
    const facility = (event.target as Element).closest<HTMLElement>('[data-campus-building]')?.dataset.campusBuilding;
    if (facility) {
      event.stopPropagation();
      move(destinations[facility as Facility]);
    }
  });
  document.addEventListener('keydown', event => {
    if (root.hidden || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      move(null);
    }
  });
  return {show, hide, refresh};
}
