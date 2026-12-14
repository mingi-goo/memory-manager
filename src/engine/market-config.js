export const PRICE_ADJUSTMENT_LIMIT = 50;
export const GROWTH_RANGE = {
    DRAM: [
        0.001,
        0.021
    ],
    HBM: [
        0.001,
        0.029
    ],
    NAND: [
        0.002,
        0.022
    ]
};
export const PRODUCT_MARKETS = {
    DRAM: {
        price: 15,
        openingQuote: 15,
        openingLoad: 1.02,
        quarterlyGrowth: 0.005,
        elasticity: 0.23
    },
    HBM: {
        price: 34,
        openingQuote: 36.8,
        openingLoad: 1.23,
        quarterlyGrowth: 0.014,
        elasticity: 0.14
    },
    NAND: {
        price: 10,
        openingQuote: 8.8,
        openingLoad: 0.90,
        quarterlyGrowth: 0.006,
        elasticity: 0.30
    }
};
export const BUYER_BUDGETS = {
    DRAM: {
        medianPremium: 15,
        dispersion: 7.8,
        scarcityLift: 28,
        relativeSensitivity: 0.047
    },
    HBM: {
        medianPremium: 21,
        dispersion: 8.2,
        scarcityLift: 34,
        relativeSensitivity: 0.031
    },
    NAND: {
        medianPremium: 12,
        dispersion: 7.4,
        scarcityLift: 23,
        relativeSensitivity: 0.055
    }
};
export const STOCK_OVERHANG_WEIGHT = 0.045;
export const CUSTOMER_RETENTION = {
    history: 0.66,
    preferenceStrength: 1.15,
    minWeight: 0.66,
    maxWeight: 1.46
};
export const EVENT_TEMPLATES = [
    {
        id: 'compute',
        title: 'AI 서버 발주 확대',
        description: '가속기 증설로 HBM 수요가 18%, DRAM 수요가 6% 늘어납니다.',
        minQuarter: 2,
        macroMin: -0.09,
        macroMax: 0.3,
        probability: 0.10,
        duration: 3,
        notice: 1,
        cooldown: 7,
        effects: {
            DRAM: 1.06,
            HBM: 1.18,
            NAND: 1
        }
    },
    {
        id: 'handsets',
        title: '스마트폰 재고 조정',
        description: '모바일 부품 주문 조정으로 DRAM 수요가 12%, NAND 수요가 10% 줄어듭니다.',
        minQuarter: 3,
        macroMin: -0.3,
        macroMax: 0.05,
        probability: 0.11,
        duration: 3,
        notice: 0,
        cooldown: 8,
        effects: {
            DRAM: 0.88,
            HBM: 1,
            NAND: 0.90
        }
    },
    {
        id: 'storage',
        title: '데이터센터 SSD 교체',
        description: '스토리지 교체 수요가 늘어 NAND 수요가 17% 증가합니다.',
        minQuarter: 1,
        macroMin: -0.12,
        macroMax: 0.3,
        probability: 0.12,
        duration: 2,
        notice: 1,
        cooldown: 6,
        effects: {
            DRAM: 1,
            HBM: 1,
            NAND: 1.17
        }
    },
    {
        id: 'accelerator',
        title: '가속기 출시 일정 연기',
        description: '신규 가속기의 납품 지연으로 HBM 구매 수요가 16% 감소합니다.',
        minQuarter: 5,
        macroMin: -0.3,
        macroMax: 0.08,
        probability: 0.09,
        duration: 2,
        notice: 0,
        cooldown: 7,
        effects: {
            DRAM: 1,
            HBM: 0.84,
            NAND: 1
        }
    },
    {
        id: 'clients',
        title: '기업용 PC 교체 발주',
        description: '기업의 PC 교체로 DRAM 수요가 13%, NAND 수요가 7% 늘어납니다.',
        minQuarter: 4,
        macroMin: -0.07,
        macroMax: 0.3,
        probability: 0.09,
        duration: 2,
        notice: 1,
        cooldown: 6,
        effects: {
            DRAM: 1.13,
            HBM: 1,
            NAND: 1.07
        }
    }
];
export const ENTRANT_PROGRAM = {
    hmtc: {
        product: 'NAND',
        entry: 8,
        research: 'nand',
        advancedGrant: 1000
    },
    gxmt: {
        product: 'DRAM',
        entry: 16,
        research: 'yield',
        advancedGrant: 600
    }
};
export const CUSTOMER_SWITCHING = {
    DRAM: {
        newBuyerRate: 0.12,
        repeatRate: 0.73,
        toleratedGap: 4,
        switchSpan: 16,
        technologyValue: 2.2
    },
    HBM: {
        newBuyerRate: 0.08,
        repeatRate: 0.86,
        toleratedGap: 7,
        switchSpan: 19,
        technologyValue: 3.5
    },
    NAND: {
        newBuyerRate: 0.16,
        repeatRate: 0.58,
        toleratedGap: 3,
        switchSpan: 12,
        technologyValue: 1.8
    }
};
