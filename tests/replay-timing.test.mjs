import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, createGame, defaultDecision, serialize } from '../src/engine/index.ts';
import { playQuarterReplay, replayPreference, setReplayPreference } from '../src/ui/quarter-replay.ts';

const opening = createGame(42);
const game = advance(opening, defaultDecision(opening), 0);

// Model a desktop compositor independently of the page's monotonic clock.
function desktop(t) {
  let now = 500, frame, timer, removed = 0;
  t.mock.method(performance, 'now', () => now);
  const caption = {}, bar = {style:{}}, select = new EventTarget();
  const nodes = {'canvas':{getContext:()=>null}, '.qr-caption':caption, '.qr-track i':bar,
    '[data-replay-fast]':new EventTarget(), '[data-replay-skip]':new EventTarget(), select};
  const dialog = Object.assign(new EventTarget(), {
    dataset:{}, setAttribute(){}, showModal(){}, remove(){ removed++; },
    querySelector:key=>nodes[key], querySelectorAll:()=>[],
  });
  globalThis.document = {createElement:()=>dialog, body:{append(){}}};
  globalThis.window = {
    matchMedia:()=>({matches:true}),
    requestAnimationFrame(fn){frame=fn;return 1}, cancelAnimationFrame(){frame=undefined},
    setInterval(fn){timer=fn;return 2}, clearInterval(){timer=undefined},
  };
  t.after(()=>{delete globalThis.document;delete globalThis.window});
  return {
    caption, bar,
    hasFrame:()=>!!frame,
    next(ms, stamp){now+=ms;const cb=frame;frame=undefined;cb(stamp??now)},
    pulse(ms){now+=ms;timer()},
    click(key){nodes['[data-replay-'+key+']'].dispatchEvent(new Event('click'))},
    choose(mode){select.value=mode;select.dispatchEvent(new Event('change'))},
    checkEnded(){assert.equal(removed,1);assert.ok(!timer&&!frame)},
  };
}

test('동작 줄이기 기본값도 세 단계를 지나며 표준을 직접 선택하면 즉시 움직인다', async t=>{
  const ui=desktop(t);
  assert.equal(replayPreference(),'reduced');
  const done=playQuarterReplay(game.history[0]);
  assert.equal(ui.hasFrame(),false);
  assert.match(ui.caption.textContent,/기존 로트 입고/);
  ui.pulse(1200);
  assert.match(ui.caption.textContent,/주문 출하/);
  ui.pulse(1200);
  assert.match(ui.caption.textContent,/설비·병목/);
  ui.choose('normal');
  assert.equal(ui.hasFrame(),true);
  ui.next(1200);
  await done;
  ui.checkEnded();
});

test('첫 프레임이 시작 시각보다 18ms 빨라도 계속 재생하고 프레임 중단 시 타이머로 마친다', async t=>{
  const ui=desktop(t), before=serialize(game);
  setReplayPreference('normal');
  const done=playQuarterReplay(game.history[0]);
  ui.next(12,482);
  assert.match(ui.caption.textContent,/1 \/ 3 · 기존 로트 입고/);
  const first=ui.bar.style.transform;
  ui.next(200);
  assert.notEqual(ui.bar.style.transform,first);
  ui.pulse(1200);
  assert.match(ui.caption.textContent,/주문 출하/);
  ui.pulse(1200);
  assert.match(ui.caption.textContent,/설비·병목/);
  ui.pulse(1000);
  await done;
  ui.checkEnded();
  assert.equal(serialize(game),before);
});

test('이번만 빠르게는 재생 위치와 기본 속도를 유지하고 건너뛰기는 한 번만 종료한다', async t=>{
  const ui=desktop(t);
  setReplayPreference('normal');
  const done=playQuarterReplay(game.history[0]);
  ui.next(900);
  ui.click('fast');
  assert.equal(ui.bar.style.transform,'scaleX(0.25)');
  ui.next(600);
  assert.match(ui.caption.textContent,/설비·병목/);
  assert.equal(replayPreference(),'normal');
  ui.click('skip');
  ui.click('skip');
  await done;
  ui.checkEnded();
});
