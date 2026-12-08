import * as v03 from '../legacy-v03/index.js?v=0.6.1';
import { ENGINE_VERSION } from './scenario.js?v=0.6.1';
import { initializePeople } from './organization.js?v=0.6.1';
import { verifyReplay } from './replay.js?v=0.6.1';
export function replayLegacy(seed, orders) {
    let state = v03.createGame(seed);
    for (const order of orders)state = v03.advance(state, order, state.quarterIndex);
    return state;
}
export function migrateLegacy(old) {
    const state = {
        ...old,
        engineVersion: ENGINE_VERSION,
        campaignLength: 60,
        legacyQuarters: old.history.length
    };
    for (const company of state.companies)initializePeople(company, state.history);
    return state;
}
export function restoreLegacy(saved) {
    v03.validateState(saved);
    const replay = replayLegacy(saved.seed, saved.decisions);
    verifyReplay(replay, saved, true);
    return migrateLegacy(replay);
}
