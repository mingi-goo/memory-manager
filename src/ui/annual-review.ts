import type { Decision, GameState } from '../engine/types.ts';
import { isAnnualQuarter } from '../engine/organization.ts';

// This records the CEO's review of the current proposal. Economic recognition is
// still performed exactly once by the quarterly settlement ledger.
export type AnnualReview = {q:number; wageRaise:number; bonusRate:number};
export function confirmAnnualReview(s:GameState,d:Decision):AnnualReview|null {
  return s.status==='playing' && isAnnualQuarter(s.quarterIndex)
    ? {q:s.quarterIndex, wageRaise:d.wageRaise, bonusRate:d.bonusRate} : null;
}
export function needsAnnualReview(s:GameState,d:Decision,review:AnnualReview|null):boolean {
  const current=confirmAnnualReview(s,d);
  return current!==null && (!review || review.q!==current.q ||
    review.wageRaise!==current.wageRaise || review.bonusRate!==current.bonusRate);
}
