// A vintage keeps all closed quarters under the rules that produced them.
// The first unconfirmed quarter is the only point at which the engine switches.
import * as v05 from '../legacy-v050/index.ts';
import { replayArchivePrefix as through041, validateBoundaries as validateVintage } from '../legacy-v050/migrate.ts';
import { verifyReplay as verifyVintage } from '../legacy-v050/replay.ts';
import { ENGINE_VERSION } from './scenario.ts';
import type { GameState } from './types.ts';

export function validateBoundaries(saved:GameState) {
  const end=saved.v05Quarters;
  if ((end===undefined && saved.v041Quarters!==undefined) ||
      (end!==undefined && (!Number.isInteger(end) || end<0 || end>saved.history.length ||
        (saved.v041Quarters??0)>end))) {
    throw Error('저장된 엔진 전환 분기가 결정 기록에 일치하지 않습니다.');
  }
  validateVintage(saved as v05.GameState);
}
function upgrade(archive:v05.GameState):GameState {
  return {...archive,engineVersion:ENGINE_VERSION,v05Quarters:archive.history.length} as GameState;
}
export function restoreArchive(json:string):GameState {
  const original=JSON.parse(json);
  const archive=v05.restore(json);
  archive.history=original.history;
  return upgrade(archive);
}
export function replayArchivePrefix(saved:GameState,boundary:number):GameState {
  const start=saved.v041Quarters;
  let archive=start===undefined ? v05.createGame(saved.seed,saved.campaignLength)
    : through041(saved as v05.GameState,start);
  for(const decision of saved.decisions.slice(start??0,boundary)){
    archive=v05.replayDecision(archive,decision,saved.history[archive.quarterIndex] as v05.GameState['history'][number]);
  }
  const history=saved.history.slice(0,boundary) as v05.GameState['history'];
  verifyVintage(archive.history,history,false);
  archive.history=history;
  return upgrade(archive);
}
