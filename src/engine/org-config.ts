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
  lossReviewQuarters: 4,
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
  hioxia: [62, 1750], hmtc: [19, 1000], gxmt: [33, 1000],
};

export const LABOR = {
  // Employees per 억원 of base quarter payroll, shared pay unit for comparing offers.
  staffPerPayroll: 8, initialSkilledShare: 0.92, baselineAttrition: 0.012,
  initialQuarterlyTraining: 0.19, campusHireLimit: 0.045, expansionStaffWeight: 0.55,
  bonusEarnedWeight: 0.25, bonusPaidWeight: 0.75,
  arrearsPenalty: 0.04, stressLimit: 4,
  tensionPerDispute: 18, tensionPerArrears: 6, tensionRecovery: 4,
  slowdownThreshold: 35, maximumSlowdown: 0.15,
} as const;

// Optional experiments and operating requests share the single non-budget inbox slot.
export const OFFICE = {
  firstOperatingOrder: 3, firstExperiment: 12, typeCooldown: 7,
  replaceRoutine: 0.76, annualWindow: 0.26,
  largeTransferCash: 11000, largeTransferMaximum: 2200,
} as const;

export const OFFICE_VOICE = {
  budget: [
    '“내게는 안을 두 개 올려. 깎는 안하고, 더 깎는 안. 증설을 더 하겠다면 첫 납부 자금부터 보여 줘.”',
    '“품의서의 절감액은 좋은데 통장에서 덜 나간 돈은 얼마죠? 기존 공사비 옆에 신규 착공액을 따로 적어 주세요.”',
    '“공장 두 동을 다 지을 돈이 없으면 먼저 지을 공장부터 정하세요. 두 번째 공장을 적어 놓는다고 한도가 늘지는 않습니다.”',
  ],
  package: [
    '“HBM 주문을 더 받겠다며? 발표 자료 대신 패키징 공사비 납부 내역을 가져와.”',
    '“패키징 증설 날짜를 세 번 들었네. 이번엔 시공사에 실제로 준 공사비나 가동 기록을 한 줄로 보고하게.”',
  ],
  research: [
    '“연구가 잘된다는 말은 지난번에도 들었어. 이번에는 돈을 어디에 썼고 얼마나 진척됐는지 적어.”',
    '“개발비 항목을 남겨 두겠습니다. 다음 결재 때는 지난 결재일 이후 달라진 수치를 보여 주세요.”',
  ],
  support: [
    '“급여일을 넘길 수는 없지. 그룹 통장에서 옮길 수 있는 금액을 확인했네.”',
    '“이번 지급일은 넘겨야지요. 그룹 유보금을 남겨 놓고 지원 가능한 금액만 올렸습니다.”',
  ],
  transfer: [
    '“사업부 통장에 돈이 놀고 있군. 이번 그룹 결제일에 쓸 몫을 보내 줘.”',
    '“그룹 자금표에 빈칸이 하나 있습니다. 다음 급여와 공사비를 남긴 뒤 얼마를 넘길 수 있는지 확인해 주세요.”',
    '“현금이 많다는 보고는 받았습니다. 그룹 계좌에 들어온 금액으로 보고를 마치지요.”',
  ],
  wageCap: [
    '“인건비 표에 두 줄만 써. 깎는 안하고 더 깎는 안. 합의서가 없으면 절감액으로 치지 않겠어.”',
    '“이번 분기만 버티는 숫자 말고, 다음 해 네 번 지급할 기본급을 보고 서명해 주세요. 결렬은 절감 실적에 넣지 않겠습니다.”',
  ],
  bonusCap: [
    '“호황이라고 분기 이익만 네 배 하지 말고, 손실 난 분기까지 더해. 그 돈에서 보너스를 얼마 줄지 보겠어.”',
    '“이익이 늘었으면 배분율을 낮춰도 총액은 늘 수 있지요. 올해 네 분기를 마친 뒤 확정한 금액을 보내 주세요.”',
    '“상여금 지급률 한 줄로 결재받을 생각은 말게. 올해 확정할 총액을 내 통장 단위로 써 줘.”',
  ],
  waferCut: [
    '“창고에 남은 NAND부터 팔아. 이번 웨이퍼 발주에서 몇 장을 덜 넣었는지 보겠어.”',
    '“재고 천장을 조금 낮추는 안과 아주 많이 낮추는 안을 부탁합니다. 이미 투입한 웨이퍼는 계속 들어오니 신규 발주부터 보시죠.”',
  ],
  stockSale: [
    '“창고 파렛트 뒤 바닥이 무슨 색인지 기억이 안 나. 소량을 골라 가격표를 바꾸고 이번 분기에 실제로 팔아 봐.”',
    '“창고 맨 안쪽 선반 사진을 받아 봤습니다. 재고 한 줄만 시범 할인해 주세요. 결과가 영 시원찮으면 다음번엔 안 해도 됩니다.”',
  ],
  researchFocus: [
    '“연구 보고서 세 권보다는 돈을 쓴 과제 하나의 전후 수치가 낫네. 그 숫자를 가져와.”',
    '“연구비 영수증은 충분합니다. 한 과제를 골라 첫 측정치와 다음 측정치를 같은 단위로 써 주세요.”',
  ],
} as const;
