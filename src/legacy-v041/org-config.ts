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

export const LABOR = {
  // Employees per 억원 of base quarter payroll, shared pay unit for comparing offers.
  staffPerPayroll: 8, initialSkilledShare: 0.92, baselineAttrition: 0.012,
  initialQuarterlyTraining: 0.19, campusHireLimit: 0.045, expansionStaffWeight: 0.55,
  bonusEarnedWeight: 0.25, bonusPaidWeight: 0.75,
  arrearsPenalty: 0.04, stressLimit: 4,
} as const;
