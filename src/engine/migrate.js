import { seatExecutives } from './leadership.js?v=0.9.1';
import * as v07 from '../legacy-v070/index.js?v=0.9.1';
import { replayArchivePrefix as through05, validateBoundaries as validateVintage } from '../legacy-v070/migrate.js?v=0.9.1';
import { verifyReplay as verifyVintage } from '../legacy-v070/replay.js?v=0.9.1';
import { ENGINE_VERSION } from './scenario.js?v=0.9.1';
export function validateBoundaries(saved) {
    const end = saved.v07Quarters, prior = saved.v08Quarters;
    if (prior !== undefined && (saved.difficulty !== 'easy' || !Number.isInteger(prior) || prior < (end ?? 0) || prior > saved.history.length)) throw Error('저장된 엔진 전환 분기가 결정 기록에 일치하지 않습니다.');
    if (end === undefined && saved.v05Quarters !== undefined || end !== undefined && (!Number.isInteger(end) || end < 0 || end > saved.history.length || (saved.v05Quarters ?? 0) > end)) {
        throw Error('저장된 엔진 전환 분기가 결정 기록에 일치하지 않습니다.');
    }
    validateVintage(saved);
}
function upgrade(archive) {
    const state = {
        ...archive,
        engineVersion: ENGINE_VERSION,
        difficulty: 'easy',
        v07Quarters: archive.history.length
    };
    if (state.status === 'playing') seatExecutives(state);
    return state;
}
export function restoreArchive(json) {
    const original = JSON.parse(json);
    const archive = v07.restore(json);
    archive.history = original.history;
    return upgrade(archive);
}
export function replayArchivePrefix(saved, boundary) {
    const start = saved.v05Quarters;
    let archive = start === undefined ? v07.createGame(saved.seed, saved.campaignLength) : through05(saved, start);
    for (const decision of saved.decisions.slice(start ?? 0, boundary)){
        archive = v07.advance(archive, decision, archive.quarterIndex);
    }
    const history = saved.history.slice(0, boundary);
    verifyVintage(archive.history, history, false);
    archive.history = history;
    return {
        ...upgrade(archive),
        engineVersion: saved.engineVersion
    };
}
