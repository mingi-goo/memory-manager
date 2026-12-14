// Replay each vintage with its release rules. Never value old decisions with the
// current order book, research or accounting algorithms.
import * as v041 from '../legacy-v041/index.ts';
import { replayArchivePrefix as replayThrough040 } from '../legacy-v041/migrate.ts';
import { initializeMandates } from './organization.ts';
import { ENGINE_VERSION } from './scenario.ts';
import { verifyReplay } from './replay.ts';
import type { GameState } from './types.ts';

function validBoundary(earlier:number|undefined,later:number|undefined) {
  return earlier===undefined || (Number.isInteger(earlier)&&earlier>=0&&later!==undefined&&earlier<=later);
}
export function validateBoundaries(saved:GameState) {
  const {legacyQuarters:q03,v04Quarters:q040,v041Quarters:q041}=saved;
  if(!validBoundary(q041,saved.history.length)||!validBoundary(q040,q041)||
      !validBoundary(q03,q040)||(q03!==undefined&&saved.campaignLength!==60)){
    throw Error('저장된 엔진 전환 분기가 결정 기록에 일치하지 않습니다.');
  }
}
function upgrade(archive:v041.GameState):GameState {
  const state={...archive,engineVersion:ENGINE_VERSION,v041Quarters:archive.decisions.length} as unknown as GameState;
  if(state.status==='playing'){
    for(const company of state.companies)initializeMandates(company,state.campaignLength);
  }
  return state;
}

function replay041(previous:v041.GameState,boundary:number) {
  const start=previous.v04Quarters;
  let archive=start===undefined ? v041.createGame(previous.seed,previous.campaignLength)
    : replayThrough040(previous,start);
  for(const order of previous.decisions.slice(start??0,boundary)){
    archive=v041.advance(archive,order,archive.quarterIndex);
  }
  const original=previous.history.slice(0,boundary);
  // v0.4.1 divided by residual interest as small as 10^-15억. Different JS
  // implementations can agree on all monetary flows but produce different
  // ratios. Recompute this derived field from the actual saved ledger. Every
  // monetary input, period, company and other field still receives full replay
  // validation below. Retain the validated ratio in the closing company too.
  for(const row of archive.history.slice(start??0)){
    for(const [id,expected] of Object.entries(row.accounts)){
      const actual=original[row.q]?.accounts?.[id];
      const report=actual?.liquidity, reference=expected.liquidity;
      if(!actual||!report||!reference||report.interestCoverage===reference.interestCoverage)continue;
      if(!(actual.interest>=0&&actual.interest<1e-8&&expected.interest>=0&&expected.interest<1e-8))continue;
      const ratio=actual.interest===0?null:actual.opCash/actual.interest;
      if(ratio!==report.interestCoverage || (ratio!==null&&!Number.isFinite(ratio)))continue;
      reference.interestCoverage=ratio;
      const company=archive.companies.find(c=>c.id===id);
      if(company && company.org.lastClosed===row.q)company.org.liquidity.interestCoverage=ratio;
    }
  }
  verifyReplay(archive.history,original,false);
  archive.history=original;
  return archive;
}
export function restoreArchive(json:string):GameState {
  const saved:v041.GameState=JSON.parse(json);
  let archive;
  if(saved.engineVersion==='0.4.1'){
    v041.validateState(saved);
    validateBoundaries({...saved,v041Quarters:saved.history.length} as unknown as GameState);
    archive=replay041(saved,saved.history.length);
    verifyReplay(archive,saved,false);
  }else{
    archive=v041.restore(json);
    archive.history=saved.history;
  }
  return upgrade(archive);
}
export function replayArchivePrefix(saved:GameState,boundary:number):GameState {
  return upgrade(replay041(saved as unknown as v041.GameState,boundary));
}
