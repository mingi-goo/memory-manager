export const FAB_INSTALLMENTS = [
    0.1,
    0.1,
    0.15,
    0.15,
    0.15,
    0.15,
    0.1,
    0.1
];
export const PACKAGE_INSTALLMENTS = [
    0.25,
    0.25,
    0.3,
    0.2
];
export const FAB_RAMP = [
    0.25,
    0.5,
    0.75,
    1
];
export const DIES_PER_STACK = 8;
export const FACTORY = {
    normalUtil: 0.85,
    assetLifeQuarters: 20,
    frontEndLead: 2,
    packageLead: 1,
    packageYield: 0.91,
    facilitiesCash: 1.24,
    facilitiesDepreciation: 0.56,
    packageFixedCash: 0.9,
    packageDepreciation: 0.45,
    packageVariable: 2.0,
    inventoryCarry: 0.025,
    learningScale: 680,
    yieldLearningHeadroom: 0.055,
    minProcessYield: 0.35,
    maxProcessYield: 0.97
};
export const FAB_COST = 3200;
export const PACKAGE_COST = 640;
export const FAB_UNITS = 38;
export const PACKAGE_UNITS = 9;
export const FRONT_COST = {
    DRAM: 4.4,
    HBM: 8.2,
    NAND: 3.0
};
export const DIES_PER_WAFER = {
    DRAM: 1,
    HBM: 8,
    NAND: 1
};
export const START_YIELDS = {
    DRAM: 0.87,
    HBM: 0.72,
    NAND: 0.84
};
export const RESEARCH_SPECS = {
    yield: {
        title: 'DRAM 공정 미세화',
        cost: 280,
        minQuarters: 4
    },
    stack: {
        title: 'HBM 적층 수율',
        cost: 360,
        minQuarters: 5
    },
    nand: {
        title: 'NAND 셀 신뢰성',
        cost: 230,
        minQuarters: 3
    }
};
export const MAX_TECH = 5;
export const RESEARCH_RISK = {
    linearCost: 0.20,
    quadraticCost: 0.04,
    delayBase: 0.20,
    delayPerLevel: 0.07,
    initialLoss: {
        yield: 0.045,
        stack: 0.035,
        nand: 0.045
    },
    lossPerLevel: 0.005,
    ramp: [
        1,
        0.5
    ],
    qualification: {
        yield: 2,
        stack: 2,
        nand: 2
    }
};
export const TECH_EFFECT = {
    bitsPerLevel: {
        DRAM: 0.04,
        HBM: 0.03,
        NAND: 0.04
    },
    incumbentYieldPerLevel: 0.021,
    entrantYieldPerLevel: 0.071,
    stackYieldPerLevel: 0.014,
    maximumStackYield: 0.985
};
export const INITIAL_LINES = {
    sasung: {
        dram: 100,
        nand: 70,
        packaging: 10,
        stock: [
            40,
            3,
            108
        ],
        mix: 0.2
    },
    kynix: {
        dram: 82,
        nand: 42,
        packaging: 16,
        stock: [
            21,
            4,
            46
        ],
        mix: 0.31
    },
    nanocron: {
        dram: 60,
        nand: 36,
        packaging: 7,
        stock: [
            18,
            3,
            40
        ],
        mix: 0.19
    },
    hioxia: {
        dram: 0,
        nand: 67,
        packaging: 0,
        stock: [
            0,
            0,
            86
        ],
        mix: 0
    },
    hmtc: {
        dram: 0,
        nand: 12,
        packaging: 0,
        stock: [
            0,
            0,
            0
        ],
        mix: 0
    },
    gxmt: {
        dram: 10,
        nand: 0,
        packaging: 0,
        stock: [
            0,
            0,
            0
        ],
        mix: 0
    }
};
