import { isAnnualQuarter } from '../engine/organization.js?v=0.6.1';
export function confirmAnnualReview(s, d) {
    return s.status === 'playing' && isAnnualQuarter(s.quarterIndex) ? {
        q: s.quarterIndex,
        wageRaise: d.wageRaise,
        bonusRate: d.bonusRate
    } : null;
}
export function needsAnnualReview(s, d, review) {
    const current = confirmAnnualReview(s, d);
    return current !== null && (!review || review.q !== current.q || review.wageRaise !== current.wageRaise || review.bonusRate !== current.bonusRate);
}
