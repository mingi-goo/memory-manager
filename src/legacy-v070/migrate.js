import * as v05 from '../legacy-v050/index.js?v=0.9.1';
import { replayArchivePrefix as through041, validateBoundaries as validateVintage } from '../legacy-v050/migrate.js?v=0.9.1';
import { verifyReplay as verifyVintage } from '../legacy-v050/replay.js?v=0.9.1';
import { ENGINE_VERSION } from './scenario.js?v=0.9.1';
export function validateBoundaries(saved) {
    const end = saved.v05Quarters;
    if (end === undefined && saved.v041Quarters !== undefined || end !== undefined && (!Number.isInteger(end) || end < 0 || end > saved.history.length || (saved.v041Quarters ?? 0) > end)) {
        throw Error('저장된 엔진 전환 분기가 결정 기록에 일치하지 않습니다.');
    }
    validateVintage(saved);
}
function upgrade(archive) {
    return {
        ...archive,
        engineVersion: ENGINE_VERSION,
        v05Quarters: archive.history.length
    };
}
export function restoreArchive(json) {
    const original = JSON.parse(json);
    const archive = v05.restore(json);
    archive.history = original.history;
    return upgrade(archive);
}
export function replayArchivePrefix(saved, boundary) {
    const start = saved.v041Quarters;
    let archive = start === undefined ? v05.createGame(saved.seed, saved.campaignLength) : through041(saved, start);
    for (const decision of saved.decisions.slice(start ?? 0, boundary)){
        archive = v05.replayDecision(archive, decision, saved.history[archive.quarterIndex]);
    }
    const history = saved.history.slice(0, boundary);
    verifyVintage(archive.history, history, false);
    archive.history = history;
    return upgrade(archive);
}
