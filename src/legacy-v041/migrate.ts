// Each archived engine owns its rule set and its original 0.3 → 0.4 bridge.
// A transition changes the open quarter only. Closed ledgers are never backfilled.
import * as v040 from '../legacy-v040/index.ts';
import { migrateLegacy, replayLegacy } from '../legacy-v040/migrate.ts';
import { verifyReplay } from './replay.ts';
import { ENGINE_VERSION } from './scenario.ts';
import { initializeMandates } from './organization.ts';
import type { Company, GameState } from './types.ts';

type ArchiveInputs=Pick<v040.GameState,'seed'|'campaignLength'|'legacyQuarters'|'decisions'>;
function previousState(input:ArchiveInputs,boundary:number) {
  const legacy=input.legacyQuarters;
  let previous=legacy===undefined ? v040.createGame(input.seed,input.campaignLength)
    : migrateLegacy(replayLegacy(input.seed,input.decisions.slice(0,Math.min(legacy,boundary))));
  for(const order of input.decisions.slice(legacy??0,boundary)){
    previous=v040.advance(previous,order,previous.quarterIndex);
  }
  return previous;
}
function upgrade(old:v040.GameState):GameState {
  const state={...old,engineVersion:ENGINE_VERSION,v04Quarters:old.decisions.length} as unknown as GameState;
  if(state.status!=='playing')return state;
  const issued=new Map<number,v040.GameState>();
  for(const company of state.companies){
    initializeMandates(company,state.campaignLength,q=>{
      if(!Number.isInteger(q)||q<0||q>=state.quarterIndex)return undefined;
      if(!issued.has(q))issued.set(q,previousState(old,q));
      return issued.get(q)!.companies.find(c=>c.id===company.id) as Company|undefined;
    });
  }
  return state;
}
export function restoreArchive(json:string):GameState {
  const archive=v040.restore(json);
  // A verified original ledger can differ from replay by machine rounding or a
  // zero-amount credit notice. Keep the player's closed reports exactly as read.
  archive.history=JSON.parse(json).history;
  return upgrade(archive);
}
export function replayArchivePrefix(saved:GameState,boundary:number):GameState {
  const archive=previousState(saved,boundary);
  const original=saved.history.slice(0,boundary);
  verifyReplay(archive.history,original,saved.legacyQuarters!==undefined);
  archive.history=original as v040.GameState['history'];
  return upgrade(archive);
}
