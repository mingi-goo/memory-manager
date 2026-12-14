import { DEFAULT_DIFFICULTY, DIFFICULTIES } from '../engine/difficulty.js?v=0.9.1';
import { icon } from './icons.js?v=0.9.1';
export function parseSeed(input) {
    const value = input.trim();
    if (!/^[0-9]+$/.test(value) || Number(value) > 0xffffffff) return null;
    return Number(value);
}
export function randomSeed(previous) {
    const value = crypto.getRandomValues(new Uint32Array(1))[0];
    return value === previous ? value + 1 >>> 0 : value;
}
export function seedButton(s) {
    const level = DIFFICULTIES[s.difficulty].label;
    return `<button class="campaign-seed" type="button" data-action="change-seed" aria-haspopup="dialog"
    title="시드와 난이도 변경" aria-label="시드 ${s.seed} · ${level} · 시드와 난이도 변경">
    <span class="seed-level">${level}</span><span class="seed-number">시드 <b>${s.seed}</b></span>${icon('settings', 15)}</button>`;
}
export function campaignSetup(s, editing, temporary) {
    const seed = editing ? s.seed : randomSeed(s.seed);
    const difficulty = editing ? s.difficulty : DEFAULT_DIFFICULTY;
    const length = editing ? s.campaignLength : 32;
    const choices = Object.entries(DIFFICULTIES).map(([value, item])=>`<label><input type="radio" name="difficulty" value="${value}" ${difficulty === value ? 'checked' : ''}>
      <span>${item.label}</span></label>`).join('');
    const notice = temporary ? '임시 게임은 자동 보관되지 않습니다. 진행을 보관하려면 먼저 JSON으로 내보내세요.' : '현재 진행은 저장 관리에 원본으로 보관합니다.';
    const body = `<form id="campaign-setup" novalidate>
    <div class="setup-fields"><div><label for="seed-input">게임 시드</label>
      <div class="setup-seed"><input id="seed-input" type="text" inputmode="numeric" pattern="[0-9]+" autocomplete="off" spellcheck="false" required value="${seed}" aria-describedby="seed-info seed-error">
      <button class="outline" type="button" data-action="random-seed">${icon('dice', 17)} 무작위</button></div></div>
      <div><label for="campaign-length">캠페인 길이</label><select id="campaign-length">
        ${[
        32,
        60
    ].map((n)=>`<option value="${n}" ${n === length ? 'selected' : ''}>${n}분기 · ${n / 4}년</option>`).join('')}
      </select></div></div>
    <div class="dialog-error" id="seed-error" role="alert"></div>
    <p id="seed-info">같은 시드와 난이도, 기간으로 시작하면 같은 선택의 결과를 재현할 수 있습니다.</p>
    <fieldset><legend>난이도</legend><div class="setup-levels">${choices}</div>
      <div class="setup-effects" aria-live="polite"><b id="level-info">${DIFFICULTIES[difficulty].description}</b>
      <div class="specialties"><span>Kynix · HBM 적층</span><span>Nanocron · DRAM</span><span>Hioxia · NAND</span></div></div>
    </fieldset>
    <p class="setup-notice">${icon('info', 17)}<span><b>+0년 1분기부터 새로 시작합니다.</b> ${notice}</span></p>
  </form>`;
    const foot = `<button type="button" class="outline" data-action="close">취소</button>
    <button type="submit" form="campaign-setup" class="primary" data-action="start">새 캠페인 시작</button>`;
    return {
        title: editing ? '시드와 난이도 변경' : '새 게임',
        body,
        foot
    };
}
