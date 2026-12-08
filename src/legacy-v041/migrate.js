import * as v040 from '../legacy-v040/index.js?v=0.6.1';
import { migrateLegacy, replayLegacy } from '../legacy-v040/migrate.js?v=0.6.1';
import { verifyReplay } from './replay.js?v=0.6.1';
import { ENGINE_VERSION } from './scenario.js?v=0.6.1';
import { initializeMandates } from './organization.js?v=0.6.1';
function previousState(input, boundary) {
    const legacy = input.legacyQuarters;
    let previous = legacy === undefined ? v040.createGame(input.seed, input.campaignLength) : migrateLegacy(replayLegacy(input.seed, input.decisions.slice(0, Math.min(legacy, boundary))));
    for (const order of input.decisions.slice(legacy ?? 0, boundary)){
        previous = v040.advance(previous, order, previous.quarterIndex);
    }
    return previous;
}
function upgrade(old) {
    const state = {
        ...old,
        engineVersion: ENGINE_VERSION,
        v04Quarters: old.decisions.length
    };
    if (state.status !== 'playing') return state;
    const issued = new Map();
    for (const company of state.companies){
        initializeMandates(company, state.campaignLength, (q)=>{
            if (!Number.isInteger(q) || q < 0 || q >= state.quarterIndex) return undefined;
            if (!issued.has(q)) issued.set(q, previousState(old, q));
            return issued.get(q).companies.find((c)=>c.id === company.id);
        });
    }
    return state;
}
export function restoreArchive(json) {
    const archive = v040.restore(json);
    archive.history = JSON.parse(json).history;
    return upgrade(archive);
}
export function replayArchivePrefix(saved, boundary) {
    const archive = previousState(saved, boundary);
    const original = saved.history.slice(0, boundary);
    verifyReplay(archive.history, original, saved.legacyQuarters !== undefined);
    archive.history = original;
    return upgrade(archive);
}
