// All cash values use the same 억원 unit as the company ledger.
export const PEOPLE = {
  baseMorale: 67,
  quarterlyInterest: 0.018,
  staffFloor: 0.72,
  maxRaisePercent: 8,
  maxBonusPercent: 15,
  maximumAnnualBonusInPayrolls: 3,
} as const;

export const MANDATE = {
  openingTrust: 66,
  reserveFloor: 250,
  supportBelow: 600,
  transferAbove: 6000,
  transferMaximum: 500,
  supportMaximum: 950,
  counterCapMultiplier: 1.35,
} as const;

export const STAFF: Record<string, [number, number]> = {
  // Base quarterly salary bill, then the total committed external credit facility.
  sasung: [165, 4600], kynix: [140, 3700], nanocron: [115, 3100],
  hioxia: [62, 1750], hmtc: [35, 1000], gxmt: [35, 1000],
};

