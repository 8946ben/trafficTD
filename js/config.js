'use strict';

/* ============================================================
   全局配置：地图尺寸、道路断面、速度分布、塔防数值
   单位约定：坐标与长度均为屏幕像素；1 像素 ≈ 0.34 米
   ============================================================ */

const CFG = {
  W: 1000,
  H: 760,

  COLS: 3,
  ROWS: 3,
  SX: 300,
  SY: 240,
  MX: 200,
  MY: 140,

  CAR_W: 15,
  BIKE_W: 10,
  CURB: 2,
  WALK_W: 8,
  CROSS_W: 10,
  STOP_EXTRA: 3,

  CAR_LEN: 17,
  CAR_BODY_W: 9,
  BIKE_LEN: 11,

  SPEED: {
    car:  { max: 34, acc: 55, dec: 110, plan: 42 },
    bike: { max: 21, acc: 50, dec: 100, plan: 34 },
    ped:  { max: 7.2 }
  },

  // 个体自由速度的离散程度（截断正态，均值 1，±2.2σ 截断）
  SPEED_DIST: {
    car:  { sd: 0.10 },
    bike: { sd: 0.13 },
    ped:  { sd: 0.18 }
  },

  SPEED_UI: {
    car:  { unit: 'km/h', step: 1,   min: 24,  max: 54, k: 1.2 },
    bike: { unit: 'km/h', step: 1,   min: 12,  max: 36, k: 1.2 },
    ped:  { unit: 'm/s',  step: 0.1, min: 1.2, max: 3.4, k: 1 / 3 }
  },

  GREEN_MIN: 1,
  GREEN_MAX: 999,
  YELLOW: 3,
  SIGNAL_CYCLE: 60,

  HEAD_DEFAULT: {
    crossing: { green: 16, start: 0 },
    ns: { green: 20, start: 0 },
    ew: { green: 20, start: 26 },
    turn: { green: 8, start: 49 },
    pedns: { green: 18, start: 0 },
    pedew: { green: 18, start: 26 }
  },

  /* ---------------- 塔防规则 ---------------- */
  TD: {
    startFunds: 45,        // 初始建造资金（关卡可覆盖）
    reputation: 100,       // 初始满意度
    moveDrain: 0.3,        // 移动时每秒消耗耐心
    waitDrain: 0.9,        // 等待时每秒消耗耐心（3 倍）
    negRepDrain: 2.5,      // 每位“耐心为负”的居民每秒扣的满意度
    pedStartGreen: 5,      // 行人起步只看绿灯是否还剩这么多秒，不估算全程
    patience: { car: 60, bike: 55, ped: 80 }
  }
};

// 道路断面
CFG.HALF     = CFG.CAR_W + CFG.BIKE_W + CFG.CURB + CFG.WALK_W;      // 35
CFG.ASPHALT  = CFG.CAR_W + CFG.BIKE_W;                              // 25
CFG.CAR_OFF  = CFG.CAR_W / 2;                                       // 7.5
CFG.BIKE_OFF = CFG.CAR_W + CFG.BIKE_W / 2;                          // 20
CFG.WALK_OFF = CFG.CAR_W + CFG.BIKE_W + CFG.CURB + CFG.WALK_W / 2;  // 31
CFG.CROSS_OFF = CFG.HALF + CFG.CROSS_W / 2;                         // 40
CFG.STOP_OFF  = CFG.HALF + CFG.CROSS_W + CFG.STOP_EXTRA;            // 48
CFG.XING_STOP = 14;

CFG.IX = Array.from({ length: CFG.COLS }, (_, i) => CFG.MX + i * CFG.SX);
CFG.IY = Array.from({ length: CFG.ROWS }, (_, j) => CFG.MY + j * CFG.SY);

const COL_NAMES = ['A', 'B', 'C'];

// 固定楼体尺寸（相对刷新点 / 目标点）
CFG.MARKERS = {
  office: { dx: -45, dy: -85, w: 90, h: 100 },
  home:   { dx: -45, dy: 0,   w: 90, h: 96 }
};

// 可建造的过街设施
CFG.BUILD = {
  crossing: { name: '过街红绿灯', desc: '行人绿灯放行，车辆礼让', cost: 25, refund: 12, icon: 'light' },
  bridge:   { name: '过街天桥',   desc: '桥上过街，不占车道',     cost: 50, refund: 25, icon: 'bridge' },
  store:    { name: '便利店',     desc: '行人进店回满耐心并付费', cost: 30, refund: 15, icon: 'store' },
  mall:     { name: '商场',       desc: '行人与车辆进店回满耐心并付费', cost: 70, refund: 35, icon: 'mall' },
  bikeshare:{ name: '共享单车投放点', desc: '居民骑车，移动速度 ×2.2', cost: 30, refund: 15, icon: 'bike' }
};

// 便利店（第四关只有一级）
CFG.STORE = {
  w: 34,
  h: 14,
  enterChance: 0.85,
  levels: [{ dwell: 6, pay: 15 }]
};

// 商场（第五关只有一级；车辆只进南侧商场）
CFG.MALL = {
  w: 50,
  h: 14,
  pedChance: 0.95,
  vehicleChance: 0.4,
  levels: [{ dwell: 10, pay: 30 }]
};

// 共享单车投放点（第六关）：行人经过同侧投放点即可骑车
CFG.BIKE = {
  w: 30,
  h: 12,
  speed: 2.2
};

const LEVELS = [
  {
    layout: 'single',
    name: '居民通勤',
    brief: '撑过 120 秒：让居民从写字楼抵达居民楼，满意度归零则失败。',
    duration: 120,
    roadY: 400,

    // 人行横道可建造范围
    crossMinX: 70,
    crossMaxX: 930,

    // 行人刷新（上方写字楼）/ 目标（下方居民楼）
    offices: [{ x: 563, y: 335, home: 0 }],
    homes: [{ x: 563, y: 450 }],
    buildables: ['crossing'],

    rates: { car: 3.2, bike: 6.5, ped: 4.2 },
    caps: { car: 28, bike: 14, ped: 24 },
    seed: 20260101
  },
  {
    layout: 'single',
    name: '晚高峰',
    brief: '撑过 150 秒：三栋写字楼同时下班，低耐心的居民要回到各自的居民楼。',
    duration: 150,
    roadY: 400,

    crossMinX: 70,
    crossMaxX: 930,

    offices: [
      { x: 188, y: 335, home: 0 },
      { x: 563, y: 335, home: 1 },
      { x: 813, y: 335, home: 2 }
    ],
    homes: [{ x: 63, y: 450 }, { x: 313, y: 450 }, { x: 688, y: 450 }],
    buildables: ['crossing', 'bridge'],
    startFunds: 150,
    lightGreen: 45,
    patience: { ped: 27 },

    rates: { car: 3.2, bike: 6.5, ped: 3.6 },
    caps: { car: 28, bike: 14, ped: 30 },
    seed: 20260101
  },
  {
    layout: 'single',
    name: '加班夜归',
    brief: '撑过 150 秒：开局只有 100 资金，建不出三座天桥，得决定哪股人流走天桥、哪股等红绿灯。',
    duration: 150,
    roadY: 400,

    crossMinX: 70,
    crossMaxX: 930,

    offices: [
      { x: 188, y: 335, home: 0 },
      { x: 563, y: 335, home: 1 },
      { x: 813, y: 335, home: 2 }
    ],
    homes: [{ x: 63, y: 450 }, { x: 313, y: 450 }, { x: 688, y: 450 }],
    buildables: ['crossing', 'bridge'],
    startFunds: 100,
    lightGreen: 45,
    patience: { ped: 26, car: 90, bike: 85 },
    incomeScale: 0.35,
    bridgeCap: 2,

    rates: { car: 3.2, bike: 6.5, ped: 3.6 },
    caps: { car: 28, bike: 14, ped: 30 },
    seed: 20260101
  },
  {
    layout: 'single',
    name: '深夜补给',
    brief: '撑过 150 秒：便利店能让行人回满耐心并带来收入，但过街设施仍不可少。',
    duration: 150,
    roadY: 400,

    crossMinX: 70,
    crossMaxX: 930,

    offices: [
      { x: 188, y: 335, home: 0 },
      { x: 563, y: 335, home: 1 },
      { x: 813, y: 335, home: 2 }
    ],
    homes: [{ x: 63, y: 450 }, { x: 313, y: 450 }, { x: 688, y: 450 }],
    buildables: ['crossing', 'bridge', 'store'],
    startFunds: 170,
    lightGreen: 45,
    patience: { ped: 26, car: 90, bike: 85 },
    incomeScale: 0.35,
    bridgeCap: 2,

    rates: { car: 3.2, bike: 6.5, ped: 3.6 },
    caps: { car: 28, bike: 14, ped: 30 },
    seed: 20260101
  },
  {
    layout: 'single',
    name: '商圈周末',
    brief: '撑过 150 秒：双向车流穿过商圈，两侧商场分别接待同向车辆与行人，过街设施仍不可少。',
    duration: 150,
    roadY: 400,
    twoWay: true,

    crossMinX: 70,
    crossMaxX: 930,

    offices: [
      { x: 188, y: 335, home: 0 },
      { x: 563, y: 335, home: 1 },
      { x: 813, y: 335, home: 2 }
    ],
    homes: [{ x: 63, y: 450 }, { x: 313, y: 450 }, { x: 688, y: 450 }],
    buildables: ['crossing', 'bridge', 'store', 'mall'],
    startFunds: 200,
    lightGreen: 45,
    patience: { ped: 26, car: 90, bike: 85 },
    incomeScale: 0.35,
    bridgeCap: 2,

    rates: { car: 3.2, bike: 6.5, ped: 3.6 },
    caps: { car: 32, bike: 14, ped: 30 },
    seed: 20260101
  },
  {
    layout: 'single',
    name: '跨区骑行',
    brief: '撑过 150 秒：写字楼在右上、居民区在左下，步行太慢；用共享单车投放点让居民骑起来。',
    duration: 150,
    roadY: 400,

    crossMinX: 70,
    crossMaxX: 930,

    offices: [
      { x: 688, y: 335, home: 0 },
      { x: 813, y: 335, home: 1 }
    ],
    homes: [{ x: 63, y: 450 }, { x: 313, y: 450 }],
    buildables: ['crossing', 'bridge', 'bikeshare', 'store'],
    startFunds: 120,
    lightGreen: 45,
    patience: { ped: 30, car: 90, bike: 85 },
    incomeScale: 0.35,

    rates: { car: 3.2, bike: 6.5, ped: 3.6 },
    caps: { car: 28, bike: 14, ped: 24 },
    seed: 20260101
  },
  {
    layout: 'cross',
    name: '中央路口',
    brief: '撑过 150 秒：先建造 5 个路口灯头，再给直行、转弯、行人分相位；横向街道可建便利店补给耐心。',
    duration: 150,
    roadY: 400,
    crossX: 500,

    offices: [{ x: 188, y: 335 }],
    homes: [{ x: 813, y: 250 }, { x: 313, y: 450 }, { x: 813, y: 450 }],
    buildables: ['store'],
    startFunds: 180,
    buildHeads: true,
    headCost: 25,

    patience: { ped: 70, car: 90, bike: 85 },
    incomeScale: 0.35,
    conflictDrain: 2,
    turnProb: 0.25,

    // 建成后的初始配时（南北直行提前，和东西/东西行人冲突，需要玩家自行调整）
    heads: {
      ew:    { green: 10, start: 0 },
      pedew: { green: 16, start: 0 },
      turn:  { green: 6,  start: 18 },
      ns:    { green: 10, start: 6 },
      pedns: { green: 16, start: 28 }
    },

    rates: { car: 3.2, bike: 6.5, ped: 4.8 },
    caps: { car: 28, bike: 14, ped: 24 },
    seed: 20260101
  }
];
