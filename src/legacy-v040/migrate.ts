// Replay archived decisions with their original economic rules before switching
// to the current rules at the player's next decision. Closed ledgers stay intact.
import * as v03 from '../legacy-v03/index.ts';
import { ENGINE_VERSION } from './scenario.ts';
import { initializePeople } from './organization.ts';
import type { GameState } from './types.ts';
import { verifyReplay } from './replay.ts';

export function replayLegacy(seed:number, orders:v03.Decision[]) {
  let state=v03.createGame(seed);
  for(const order of orders)state=v03.advance(state,order,state.quarterIndex);
  return state;
}
export function migrateLegacy(old:v03.GameState):GameState {
  const state={...old,engineVersion:ENGINE_VERSION,campaignLength:60,legacyQuarters:old.history.length} as unknown as GameState;
  for(const company of state.companies)initializePeople(company,state.history);
  return state;
}
export function restoreLegacy(saved:v03.GameState):GameState {
  v03.validateState(saved);
  const replay=replayLegacy(saved.seed,saved.decisions);
  verifyReplay(replay,saved,true);
  return migrateLegacy(replay);
}
