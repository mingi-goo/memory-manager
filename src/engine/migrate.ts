// A vintage keeps all closed quarters under the rules that produced them.
// The first unconfirmed quarter is the only point at which the engine switches.
import { seatExecutives } from './leadership.ts';
import * as v07 from '../legacy-v070/index.ts';
import { replayArchivePrefix as through05, validateBoundaries as validateVintage } from '../legacy-v070/migrate.ts';
import { verifyReplay as verifyVintage } from '../legacy-v070/replay.ts';
import { ENGINE_VERSION } from './scenario.ts';
import type { GameState } from './types.ts';

export function validateBoundaries(saved:GameState) {
  const end=saved.v07Quarters, prior=saved.v08Quarters;
  if(prior!==undefined && (saved.difficulty!=='easy' || !Number.isInteger(prior) ||
      prior<(end??0) || prior>saved.history.length))throw Error('저장된 엔진 전환 분기가 결정 기록에 일치하지 않습니다.');
  if ((end===undefined && saved.v05Quarters!==undefined) ||
      (end!==undefined && (!Number.isInteger(end) || end<0 || end>saved.history.length ||
        (saved.v05Quarters??0)>end))) {
    throw Error('저장된 엔진 전환 분기가 결정 기록에 일치하지 않습니다.');
  }
  validateVintage(saved as v07.GameState);
}
function upgrade(archive:v07.GameState):GameState {
  const state={...archive,engineVersion:ENGINE_VERSION,difficulty:'easy',v07Quarters:archive.history.length} as GameState;
  if(state.status==='playing')seatExecutives(state);
  return state;
}
export function restoreArchive(json:string):GameState {
  const original=JSON.parse(json);
  const archive=v07.restore(json);
  archive.history=original.history;
  return upgrade(archive);
}
export function replayArchivePrefix(saved:GameState,boundary:number):GameState {
  const start=saved.v05Quarters;
  let archive=start===undefined ? v07.createGame(saved.seed,saved.campaignLength)
    : through05(saved as v07.GameState,start);
  for(const decision of saved.decisions.slice(start??0,boundary)){
    archive=v07.advance(archive,decision,archive.quarterIndex);
  }
  const history=saved.history.slice(0,boundary) as v07.GameState['history'];
  verifyVintage(archive.history,history,false);
  archive.history=history;
  return {...upgrade(archive),engineVersion:saved.engineVersion};
}
