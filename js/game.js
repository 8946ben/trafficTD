'use strict';

/* ============================================================
   塔防式交通游戏主程序
   - 居民（车辆 / 行人）带耐心出发
   - 移动耗耐心，等待 3 倍；到达时剩余耐心 → 建造资金
   - 耐心为负持续扣满意度；满意度归零 → 关卡失败
   - 用资金在过街口建造红绿灯（第一关唯一可建物）
   ============================================================ */

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = CFG.W * DPR;
canvas.height = CFG.H * DPR;
ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

const $ = (id) => document.getElementById(id);

const CROSS_HEAD_MOVES = ['ew', 'ns', 'turn', 'pedew', 'pedns'];
const CROSS_HEAD_LABEL = { ew: '东西', ns: '南北', turn: '转向', pedew: '人东', pedns: '人南' };

const els = {
  stage: $('stage'),
  levelName: $('levelName'),
  timeFill: $('timeFill'),
  timeLeft: $('timeLeft'),
  btnPause: $('btnPause'),
  stagePause: $('stagePause'),
  speedRange: $('speedRange'),
  speedVal: $('speedVal'),
  btnRestart: $('btnRestart'),

  fundsValue: $('fundsValue'),
  repValue: $('repValue'),
  repFill: $('repFill'),
  repTag: $('repTag'),
  arrivedVal: $('arrivedVal'),
  lostVal: $('lostVal'),
  hudFunds: $('hudFunds'),
  hudRep: $('hudRep'),
  hudRepFill: $('hudRepFill'),
  buildList: $('buildList'),
  buildNote: $('buildNote'),
  levelTabs: $('levelTabs'),

  carNow: $('carNow'), carArr: $('carArr'),
  bikeNow: $('bikeNow'), bikeArr: $('bikeArr'),
  pedNow: $('pedNow'), pedArr: $('pedArr'), negVal: $('negVal'),

  speedTabs: $('speedTabs'), speedChart: $('speedChart'),
  speedMeanTxt: $('speedMeanTxt'), speedUnit: $('speedUnit'), speedSdTxt: $('speedSdTxt'),
  speedActiveTxt: $('speedActiveTxt'), speedMeanVal: $('speedMeanVal'),
  speedMeanUnit: $('speedMeanUnit'), speedSdVal: $('speedSdVal'),
  tipList: $('tipList'),
  hint: $('hint'),
  toast: $('toast'),
  modal: $('modal'),
  modalCard: $('modalCard'),

  buildPop: $('buildPop'),
  bpTitle: $('bpTitle'),
  bpGrid: $('bpGrid'),
  bpNote: $('bpNote'),
  bpClose: $('bpClose'),

  headPanel: $('headPanel'),
  hpTitle: $('hpTitle'),
  hpPhase: $('hpPhase'),
  hpCycle: $('hpCycle'),
  hpBar: $('hpBar'),
  hpGreen: $('hpGreen'),
  hpStart: $('hpStart'),
  hpNote: $('hpNote'),
  hpRemove: $('hpRemove'),
  hpClose: $('hpClose')
};

const game = {
  time: 0,
  state: 'menu',          // menu | countdown | playing | paused | ended
  countdownT: 0,
  pausedFrom: null,
  levelIndex: 0,
  speed: 1,
  signals: [],
  bridges: [],
  stores: [],
  malls: [],
  bikeStations: [],
  selectedHead: null,
  hoverHead: null,
  hoverSlot: null,
  buildSite: null,

  vehicles: [],
  peds: [],
  spawn: { car: 0.8, bike: 2.2, ped: 1.6 },
  agentSeq: 0,
  headSeq: 0,

  funds: 0,
  reputation: 0,
  arrived: { car: 0, bike: 0, ped: 0 },
  lost: { car: 0, bike: 0, ped: 0 },
  texts: [],

  staticMap: null,
  uiAcc: 0,
  speedTab: 'car',
  speedProfile: null,

  get level() { return LEVELS[this.levelIndex]; },

  /* ---------------- 信号 ---------------- */
  crossSlotPos(move) {
    if (!Network.cross) return null;
    const x = Network.cross.x, y = Network.cross.y, C = CFG.HALF;
    const pos = {
      ew:    [x - 82, y - C - 58],
      ns:    [x + 58, y - C - 58],
      turn:  [x,      y - C - 100],
      pedew: [x - C - 80, y + 18],
      pedns: [x + C + 32, y + 18]
    }[move];
    return pos ? { x: pos[0], y: pos[1] } : null;
  },

  layoutHeads() {
    for (const h of this.signals) {
      if (h.kind === 'crossing') {
        h.badgeX = h.x + 12;
        h.badgeY = Network.roadY - CFG.HALF - 56;
      } else if (h.kind === 'intersection') {
        const pos = this.crossSlotPos(h.move);
        if (!pos) continue;
        h.badgeX = pos.x;
        h.badgeY = pos.y;
      } else {
        continue;
      }
      h.hitX = h.badgeX + 12;
      h.hitY = h.badgeY + 17;
      h.hitR = 16;
    }
  },

  headForMove(move) {
    return this.signals.find(h => h.move === move) || null;
  },

  crossConflicts() {
    if (!Network.cross) return 0;
    const on = m => {
      const h = this.headForMove(m);
      return !!h && h.phase(this.time) === 'green';
    };
    const pairs = [
      ['ew', 'ns'], ['ew', 'pedns'], ['ns', 'pedew'],
      ['turn', 'ew'], ['turn', 'ns'], ['turn', 'pedew'], ['turn', 'pedns']
    ];
    let n = 0;
    for (const [a, b] of pairs) if (on(a) && on(b)) n++;
    return n;
  },

  pedInCrossBox(headType) {
    const cx = Network.cross.x, cy = Network.cross.y;
    for (const p of this.peds) {
      if (p.state !== 'cross' || !p.crossHead) continue;
      if (p.x < cx - CFG.HALF || p.x > cx + CFG.HALF) continue;
      if (p.y < cy - CFG.HALF || p.y > cy + CFG.HALF) continue;
      if (headType === 'ew' && p.crossHead === 'pedns') return true;
      if (headType === 'ns' && p.crossHead === 'pedew') return true;
      if (headType === 'turn') return true;
    }
    return false;
  },

  nearestCrossing(fromX) {
    let best = null;
    for (const h of this.signals) {
      if (h.kind !== 'crossing') continue;
      const d = Math.abs(h.x - fromX);
      if (!best || d < best.d) best = { x: h.x, d, id: h.id, head: h };
    }
    return best;
  },

  headAtX(x) {
    return this.signals.find(h => h.kind === 'crossing' && Math.abs(h.x - x) < 0.6) || null;
  },

  nearestBridge(fromX) {
    let best = null;
    for (const b of this.bridges) {
      const d = Math.abs(b.x - fromX);
      if (!best || d < best.d) best = { x: b.x, d, id: b.id, bridge: b };
    }
    return best;
  },

  bridgeAtX(x) {
    return this.bridges.find(b => Math.abs(b.x - x) < 0.6) || null;
  },

  bestCrossing(ox, dx) {
    let best = null;
    for (const h of this.signals) {
      if (h.kind !== 'crossing') continue;
      const walk = Math.abs(ox - h.x) + Math.abs(dx - h.x);
      const go = h.phase(this.time) === 'green' && h.remaining(this.time) >= CFG.TD.pedStartGreen;
      const score = walk + (go ? 0 : 70);
      if (!best || score < best.score) best = { kind: 'light', x: h.x, score };
    }
    for (const b of this.bridges) {
      const walk = Math.abs(ox - b.x) + Math.abs(dx - b.x);
      const score = walk + 35;
      if (!best || score < best.score) best = { kind: 'bridge', x: b.x, score };
    }
    return best;
  },

  buildCrossing(x) {
    const cost = CFG.BUILD.crossing.cost;
    const cx = Math.max(Network.crossMinX, Math.min(Network.crossMaxX, x));
    const near = this.nearestCrossing(cx);
    if (near && near.d < 34) {
      showToast('这里已经有人行横道了', 2200);
      this.selectedHead = near.id;
      return near.head;
    }
    const nearB = this.nearestBridge(cx);
    if (nearB && nearB.d < 34) {
      showToast('这里已经有天桥了', 2200);
      return null;
    }
    if (this.funds < cost) {
      showToast(`资金不足：需要 ${cost} 资金`, 2600);
      return null;
    }
    this.funds -= cost;

    const d = CFG.HEAD_DEFAULT.crossing;
    const head = new SignalHead({
      id: 'h' + (++this.headSeq),
      kind: 'crossing',
      move: 'crossing',
      loc: { type: 'c', x: cx },
      x: cx,
      anchorX: cx, anchorY: Network.roadY,
      green: this.level.lightGreen !== undefined ? this.level.lightGreen : d.green,
      start: 0,
      label: '人'
    });
    head.start = Math.round(this.time) % head.cycle;
    this.signals.push(head);
    this.layoutHeads();
    showToast(`建成人行横道 · −${cost} 资金`, 2200);
    return head;
  },

  buildBridge(x) {
    const cost = CFG.BUILD.bridge.cost;
    const cap = this.level.bridgeCap;
    if (cap !== undefined && this.bridges.length >= cap) {
      showToast(`本关最多建造 ${cap} 座天桥`, 2400);
      return null;
    }
    const cx = Math.max(Network.crossMinX, Math.min(Network.crossMaxX, x));
    const near = this.nearestBridge(cx);
    if (near && near.d < 34) {
      showToast('这里已经有天桥了', 2200);
      return null;
    }
    const nearX = this.nearestCrossing(cx);
    if (nearX && nearX.d < 34) {
      showToast('这里已经有过街设施了', 2200);
      return null;
    }
    if (this.funds < cost) {
      showToast(`资金不足：需要 ${cost} 资金`, 2600);
      return null;
    }
    this.funds -= cost;
    const b = { id: 'b' + (++this.headSeq), x: cx };
    this.bridges.push(b);
    showToast(`建成过街天桥 · −${cost} 资金`, 2200);
    return b;
  },

  removeBridge(id) {
    const idx = this.bridges.findIndex(b => b.id === id);
    if (idx < 0) return;
    this.bridges.splice(idx, 1);
    this.funds += CFG.BUILD.bridge.refund;
    showToast(`拆除天桥返还 ${CFG.BUILD.bridge.refund} 资金`, 2200);
  },

  storeRect(s) {
    const w = s.w || CFG.STORE.w, h = s.h || CFG.STORE.h;
    const y = s.side === 'north'
      ? Network.roadY - CFG.HALF - h
      : Network.roadY + CFG.HALF;
    return { x: s.x - w / 2, y, w, h };
  },

  hasShop(s) {
    return this.stores.includes(s) || this.malls.includes(s);
  },

  buildStore(x, side) {
    const cost = CFG.BUILD.store.cost;
    const cx = Math.max(Network.crossMinX, Math.min(Network.crossMaxX, x));
    const sd = side === 'south' ? 'south' : 'north';
    if (this.level.layout === 'cross' && Network.cross &&
        Math.abs(cx - Network.cross.x) < CFG.HALF + CFG.STORE.w / 2 + 8) {
      showToast('离路口太近，换个位置', 2200);
      return null;
    }
    if (this.stores.some(s => s.side === sd && Math.abs(s.x - cx) < 36)) {
      showToast('这里已经有便利店了', 2200);
      return null;
    }
    if (this.malls.some(m => m.side === sd && Math.abs(m.x - cx) < 46)) {
      showToast('离商场太近，换个位置', 2200);
      return null;
    }
    if (this.bridges.some(b => Math.abs(b.x - cx) < 30)) {
      showToast('离天桥太近，换个位置', 2200);
      return null;
    }
    if (this.funds < cost) {
      showToast(`资金不足：需要 ${cost} 资金`, 2600);
      return null;
    }
    this.funds -= cost;
    const data = CFG.STORE.levels[0];
    const s = {
      id: 's' + (++this.headSeq),
      kind: 'store',
      x: cx,
      side: sd,
      w: CFG.STORE.w,
      h: CFG.STORE.h,
      level: 1,
      dwell: data.dwell,
      pay: data.pay,
      chance: CFG.STORE.enterChance
    };
    this.stores.push(s);
    showToast(`建成便利店 · −${cost} 资金`, 2200);
    return s;
  },

  removeStore(id) {
    const idx = this.stores.findIndex(s => s.id === id);
    if (idx < 0) return;
    this.stores.splice(idx, 1);
    this.funds += CFG.BUILD.store.refund;
    showToast(`拆除便利店返还 ${CFG.BUILD.store.refund} 资金`, 2200);
  },

  buildMall(x, side) {
    const cost = CFG.BUILD.mall.cost;
    const cx = Math.max(Network.crossMinX, Math.min(Network.crossMaxX, x));
    const sd = side === 'south' ? 'south' : 'north';
    if (this.malls.some(m => m.side === sd && Math.abs(m.x - cx) < 54)) {
      showToast('这里已经有商场了', 2200);
      return null;
    }
    if (this.stores.some(s => s.side === sd && Math.abs(s.x - cx) < 46)) {
      showToast('离便利店太近，换个位置', 2200);
      return null;
    }
    if (this.bridges.some(b => Math.abs(b.x - cx) < 30)) {
      showToast('离天桥太近，换个位置', 2200);
      return null;
    }
    if (this.funds < cost) {
      showToast(`资金不足：需要 ${cost} 资金`, 2600);
      return null;
    }
    this.funds -= cost;
    const data = CFG.MALL.levels[0];
    const m = {
      id: 'm' + (++this.headSeq),
      kind: 'mall',
      x: cx,
      side: sd,
      w: CFG.MALL.w,
      h: CFG.MALL.h,
      level: 1,
      dwell: data.dwell,
      pay: data.pay,
      chance: CFG.MALL.pedChance,
      vehicleChance: CFG.MALL.vehicleChance,
      acceptsCars: sd === 'south' || !!this.level.twoWay
    };
    this.malls.push(m);
    showToast(`建成商场 · −${cost} 资金`, 2200);
    return m;
  },

  removeMall(id) {
    const idx = this.malls.findIndex(m => m.id === id);
    if (idx < 0) return;
    this.malls.splice(idx, 1);
    this.funds += CFG.BUILD.mall.refund;
    showToast(`拆除商场返还 ${CFG.BUILD.mall.refund} 资金`, 2200);
  },

  bikeRect(k) {
    const w = CFG.BIKE.w, h = CFG.BIKE.h;
    const y = k.side === 'north'
      ? Network.roadY - CFG.HALF - h
      : Network.roadY + CFG.HALF;
    return { x: k.x - w / 2, y, w, h };
  },

  buildBike(x, side) {
    const cost = CFG.BUILD.bikeshare.cost;
    const cx = Math.max(Network.crossMinX, Math.min(Network.crossMaxX, x));
    const sd = side === 'south' ? 'south' : 'north';
    if (this.bikeStations.some(k => k.side === sd && Math.abs(k.x - cx) < 36)) {
      showToast('这里已经有投放点了', 2200);
      return null;
    }
    if (this.bridges.some(b => Math.abs(b.x - cx) < 24)) {
      showToast('离天桥太近，换个位置', 2200);
      return null;
    }
    if (this.funds < cost) {
      showToast(`资金不足：需要 ${cost} 资金`, 2600);
      return null;
    }
    this.funds -= cost;
    const k = {
      id: 'k' + (++this.headSeq),
      x: cx,
      side: sd,
      speed: CFG.BIKE.speed
    };
    this.bikeStations.push(k);
    showToast(`建成共享单车投放点 · −${cost} 资金`, 2200);
    return k;
  },

  removeBike(id) {
    const idx = this.bikeStations.findIndex(k => k.id === id);
    if (idx < 0) return;
    this.bikeStations.splice(idx, 1);
    this.funds += CFG.BUILD.bikeshare.refund;
    showToast(`拆除投放点返还 ${CFG.BUILD.bikeshare.refund} 资金`, 2200);
  },

  buildHead(move) {
    const lv = this.level;
    if (!CROSS_HEAD_MOVES.includes(move) || !Network.cross) return null;
    if (this.headForMove(move)) {
      showToast('这个流向已经有灯头了', 2200);
      return null;
    }
    const cost = lv.headCost || 0;
    if (this.funds < cost) {
      showToast(`资金不足：需要 ${cost} 资金`, 2600);
      return null;
    }
    const d = (lv.heads && lv.heads[move]) || { green: 10, start: 0 };
    this.funds -= cost;
    const h = new SignalHead({
      id: 'h' + (++this.headSeq),
      kind: 'intersection',
      move,
      loc: { type: 'i', ix: 0, iy: 0 },
      x: Network.cross.x,
      y: Network.cross.y,
      anchorX: Network.cross.x,
      anchorY: Network.cross.y,
      green: d.green,
      start: d.start,
      label: CROSS_HEAD_LABEL[move]
    });
    this.signals.push(h);
    this.layoutHeads();
    renderBuildList();
    showToast(`建成${HEAD_NAME[move]}灯 · −${cost} 资金`, 2200);
    return h;
  },

  removeHead(id) {
    const idx = this.signals.findIndex(h => h.id === id);
    if (idx < 0) return;
    const h = this.signals[idx];
    const refund = h.kind === 'intersection'
      ? (this.level.headCost || 0)
      : CFG.BUILD.crossing.refund;
    this.signals.splice(idx, 1);
    this.funds += refund;
    if (this.selectedHead === id) this.selectedHead = null;
    this.layoutHeads();
    renderBuildList();
    showToast(`拆除${h.kind === 'intersection' ? '路口灯头' : ''}返还 ${refund} 资金`, 2200);
  },

  headForStop() { return null; },

  /* ---------------- 关卡 ---------------- */
  reset(i, state) {
    const lv = LEVELS[i];
    this.levelIndex = i;
    this.time = 0;
    this.state = state || 'playing';
    this.countdownT = this.state === 'countdown' ? 3 : 0;
    this.pausedFrom = null;
    this.vehicles = [];
    this.peds = [];
    this.signals = [];
    this.bridges = [];
    this.stores = [];
    this.malls = [];
    this.bikeStations = [];
    this.conflicts = 0;
    this.selectedHead = null;
    this.hoverHead = null;
    this.hoverSlot = null;
    this.buildSite = null;
    this.spawn = { car: 0.8, bike: 2.2, ped: 1.6 };
    this.agentSeq = 0;
    this.headSeq = 0;
    this.funds = lv.startFunds !== undefined ? lv.startFunds : CFG.TD.startFunds;
    this.reputation = CFG.TD.reputation;
    this.arrived = { car: 0, bike: 0, ped: 0 };
    this.lost = { car: 0, bike: 0, ped: 0 };
    this.texts = [];
    this.speedProfile = {
      car: { base: CFG.SPEED.car.max, sd: CFG.SPEED_DIST.car.sd },
      bike: { base: CFG.SPEED.bike.max, sd: CFG.SPEED_DIST.bike.sd },
      ped: { base: CFG.SPEED.ped.max, sd: CFG.SPEED_DIST.ped.sd }
    };

    Network.init(lv);
    if (lv.layout === 'cross' && lv.heads && !lv.buildHeads) {
      for (const move of CROSS_HEAD_MOVES) {
        const d = lv.heads[move];
        if (!d) continue;
        this.signals.push(new SignalHead({
          id: 'h' + (++this.headSeq),
          kind: 'intersection',
          move,
          loc: { type: 'i', ix: 0, iy: 0 },
          x: Network.cross.x,
          y: Network.cross.y,
          anchorX: Network.cross.x,
          anchorY: Network.cross.y,
          green: d.green,
          start: d.start,
          label: CROSS_HEAD_LABEL[move]
        }));
      }
    }
    this.staticMap = buildStaticMap();
    this.layoutHeads();

    els.levelName.textContent = `第 ${i + 1} 关 · ${lv.name}`;
    els.buildPop.classList.add('hidden');
    els.headPanel.classList.add('hidden');
    els.btnPause.textContent = '暂停';
    renderBuildList();
    updateLevelTabs();
    updateUI(true);
  },

  /* ---------------- 生成 ---------------- */
  countActive(kind) {
    if (kind === 'ped') return this.peds.length;
    let n = 0;
    for (const v of this.vehicles) if (v.kind === kind) n++;
    return n;
  },

  trySpawnVehicle(kind) {
    const lv = this.level;
    if (this.countActive(kind) >= lv.caps[kind]) return false;
    const route = Network.makeRoute(kind, lv);
    const p0 = route.pts[0];
    for (const v of this.vehicles) {
      const q = v.pos();
      if (Math.hypot(q.x - p0[0], q.y - p0[1]) < 34) return false;
    }
    const v = new Vehicle(kind, route, this.speedProfile[kind],
      this.level.patience && this.level.patience[kind]);
    v.aid = ++this.agentSeq;
    this.vehicles.push(v);
    return true;
  },

  trySpawnPed() {
    const lv = this.level;
    if (this.peds.length >= lv.caps.ped) return false;
    if (lv.layout === 'cross') {
      const origin = Network.offices[0];
      for (const p of this.peds) {
        if (Math.hypot(p.x - origin.x, p.y - origin.y) < 26) return false;
      }
      const hi = Math.floor(Math.random() * Network.homes.length);
      const p = new CrossPed(this.speedProfile.ped, origin,
        Network.crossPedSegments(lv, hi), lv.patience.ped);
      p.aid = ++this.agentSeq;
      this.peds.push(p);
      return true;
    }
    const office = Network.offices[Math.floor(Math.random() * Network.offices.length)];
    const home = Network.homes[office.home] || Network.homes[0];
    for (const p of this.peds) {
      if (Math.hypot(p.x - office.x, p.y - office.y) < 26) return false;
    }
    const p = new Ped(this.speedProfile.ped, office, home, this.level.patience && this.level.patience.ped);
    p.aid = ++this.agentSeq;
    this.peds.push(p);
    return true;
  },

  leaderGap(v) {
    const p = v.pos();
    const fx = Math.cos(p.angle), fy = Math.sin(p.angle);
    let best = Infinity;
    for (const o of this.vehicles) {
      if (o === v || o.shopping) continue;
      const q = o.pos();
      const dx = q.x - p.x, dy = q.y - p.y;
      const along = dx * fx + dy * fy;
      if (along <= 0 || along > 72) continue;
      const lat = Math.abs(-dx * fy + dy * fx);
      if (lat > 8.5) continue;
      const da = Math.atan2(Math.sin(q.angle - p.angle), Math.cos(q.angle - p.angle));
      if (Math.abs(da) > 0.6) continue;
      const g = along - (v.len + o.len) / 2;
      if (g < best) best = g;
    }
    return best;
  },

  applySpeed(kind) {
    const prof = this.speedProfile[kind];
    if (kind === 'ped') {
      for (const p of this.peds) {
        p.base = prof.base;
        p.speedFactor = sampleSpeedFactor(prof.sd);
        p.speed = p.base * p.speedFactor;
      }
      return;
    }
    for (const v of this.vehicles) {
      if (v.kind !== kind) continue;
      v.base = prof.base;
      v.speedFactor = sampleSpeedFactor(prof.sd);
    }
  },

  /* ---------------- 结算 ---------------- */
  pushText(x, y, txt, color) {
    this.texts.push({ x, y, txt, color, age: 0 });
  },

  arrive(a, kind) {
    const p = a.pos();
    if (a.patience >= 0) {
      const scale = this.level.incomeScale !== undefined ? this.level.incomeScale : 1;
      const gain = Math.round(a.patience * scale);
      this.funds += gain;
      this.arrived[kind]++;
      this.pushText(p.x, p.y, `+${gain}`, '#57dfa6');
    } else {
      this.lost[kind]++;
      this.pushText(p.x, p.y, '耐心耗尽', '#ff8b7a');
    }
  },

  step(dt) {
    if (this.state !== 'playing') return;
    this.time += dt;

    if (this.level.layout === 'cross') {
      this.conflicts = this.crossConflicts();
      if (this.conflicts > 0) {
        this.reputation -= this.conflicts * (this.level.conflictDrain || 2) * dt;
      }
    }

    for (const kind of ['car', 'bike', 'ped']) {
      this.spawn[kind] -= dt;
      if (this.spawn[kind] <= 0) {
        const ok = kind === 'ped' ? this.trySpawnPed() : this.trySpawnVehicle(kind);
        this.spawn[kind] = ok ? this.level.rates[kind] * (0.7 + Math.random() * 0.6) : 0.3;
      }
    }

    for (const v of this.vehicles) v.update(dt, this);
    for (const p of this.peds) p.update(dt, this);

    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (!v.done) continue;
      this.arrive(v, v.kind);
      this.vehicles.splice(i, 1);
    }
    for (let i = this.peds.length - 1; i >= 0; i--) {
      const p = this.peds[i];
      if (!p.done) continue;
      this.arrive(p, 'ped');
      this.peds.splice(i, 1);
    }

    let neg = 0;
    for (const v of this.vehicles) if (v.patience < 0) neg++;
    for (const p of this.peds) if (p.patience < 0) neg++;
    if (neg > 0) this.reputation -= neg * CFG.TD.negRepDrain * dt;

    for (const t of this.texts) t.age += dt;
    this.texts = this.texts.filter(t => t.age < 1.4);

    if (this.reputation <= 0) {
      this.reputation = 0;
      this.endLevel(false);
      return;
    }
    if (this.time >= this.level.duration) {
      this.time = this.level.duration;
      this.endLevel(true);
    }
  },

  endLevel(win) {
    // 结算时把仍然卡在负耐心的居民计入流失
    for (const v of this.vehicles) if (v.patience < 0) this.lost[v.kind]++;
    for (const p of this.peds) if (p.patience < 0) this.lost.ped++;
    this.state = 'ended';
    this.selectedHead = null;
    els.headPanel.classList.add('hidden');
    els.buildPop.classList.add('hidden');
    showResult(win);
  }
};

/* ============================================================
   界面
   ============================================================ */

function fmtTime(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function gradeOf(rep) {
  if (rep >= 80) return 'S';
  if (rep >= 60) return 'A';
  if (rep >= 30) return 'B';
  return 'C';
}

function renderBuildList() {
  const lv = game.level;
  if (lv.layout === 'cross') {
    const built = game.signals.filter(h => h.kind === 'intersection').length;
    els.buildList.innerHTML = lv.buildables.map(k => {
      const b = CFG.BUILD[k];
      return `<div class="build-item" data-cost="${b.cost}">
        <span class="bi-icon ${b.icon}"></span>
        <div class="bi-main"><b>${b.name}</b><small>${b.desc}</small></div>
        <span class="bi-cost">${b.cost}</span>
      </div>`;
    }).join('');
    els.buildNote.textContent = lv.buildHeads
      ? `点击路口虚线空位建造灯头（每个 ${lv.headCost} 资金），已建 ${built}/5；便利店点击横向街道建造。冲突流向同时放绿会持续扣满意度。`
      : `第 ${game.levelIndex + 1} 关信号灯已预置：点击路口灯头分别调时；冲突流向同时绿会扣满意度。`;
    return;
  }
  if (!lv.buildables.length) {
    els.buildList.innerHTML = '';
    els.buildNote.textContent =
      `第 ${game.levelIndex + 1} 关信号灯已预置：点击路口灯头分别调时；冲突流向同时绿会扣满意度。`;
    return;
  }
  els.buildList.innerHTML = lv.buildables.map(k => {
    const b = CFG.BUILD[k];
    const desc = k === 'bridge' && lv.bridgeCap !== undefined
      ? `${b.desc} · 本关上限 ${lv.bridgeCap} 座`
      : b.desc;
    return `<div class="build-item" data-cost="${b.cost}">
      <span class="bi-icon ${b.icon}"></span>
      <div class="bi-main"><b>${b.name}</b><small>${desc}</small></div>
      <span class="bi-cost">${b.cost}</span>
    </div>`;
  }).join('');
  els.buildNote.textContent =
    `第 ${game.levelIndex + 1} 关开放：${lv.buildables.map(k => CFG.BUILD[k].name).join('、')}。`;
}

function updateLevelTabs() {
  els.levelTabs.querySelectorAll('button').forEach(b => {
    b.classList.toggle('on', +b.dataset.level === game.levelIndex);
  });
}

function updateUI(force) {
  const lv = game.level;
  const remain = Math.max(0, lv.duration - game.time);
  els.timeLeft.textContent = fmtTime(remain);
  els.timeFill.style.width = Math.min(100, (game.time / lv.duration) * 100) + '%';

  const funds = Math.floor(game.funds);
  const rep = Math.max(0, Math.round(game.reputation));
  els.fundsValue.textContent = funds;
  els.hudFunds.textContent = funds;
  els.repValue.textContent = rep;
  els.hudRep.textContent = rep;
  els.repFill.style.width = Math.max(0, Math.min(100, rep)) + '%';
  els.hudRepFill.style.width = Math.max(0, Math.min(100, rep)) + '%';
  els.repFill.className = rep > 60 ? '' : rep > 30 ? 'warn' : 'danger';
  els.hudRepFill.className = rep > 60 ? '' : rep > 30 ? 'warn' : 'danger';
  els.repTag.textContent = `满意度 ${rep}`;

  const totalArr = game.arrived.car + game.arrived.bike + game.arrived.ped;
  const totalLost = game.lost.car + game.lost.bike + game.lost.ped;
  els.arrivedVal.textContent = totalArr;
  els.lostVal.textContent = totalLost;

  els.carNow.textContent = game.countActive('car');
  els.bikeNow.textContent = game.countActive('bike');
  els.pedNow.textContent = game.peds.length;
  els.carArr.textContent = game.arrived.car;
  els.bikeArr.textContent = game.arrived.bike;
  els.pedArr.textContent = game.arrived.ped;
  let negNow = 0;
  for (const v of game.vehicles) if (v.patience < 0) negNow++;
  for (const p of game.peds) if (p.patience < 0) negNow++;
  els.negVal.textContent = negNow;

  for (const item of els.buildList.querySelectorAll('.build-item')) {
    const afford = game.funds >= (+item.dataset.cost);
    item.classList.toggle('ready', afford);
    item.classList.toggle('insufficient', !afford);
  }

  refreshBuildPop();
  const paused = game.state === 'paused';
  const pauseLabel = paused ? '继续' : '暂停';
  els.btnPause.textContent = pauseLabel;
  if (els.stagePause) {
    els.stagePause.textContent = pauseLabel;
    els.stagePause.setAttribute('aria-label', pauseLabel);
    els.stagePause.classList.toggle('is-paused', paused);
  }

  renderSpeedUI();
  updateHeadPanel();

  if (force) {
    els.levelName.textContent = `第 ${game.levelIndex + 1} 关 · ${lv.name}`;
    const pedMax = (lv.patience && lv.patience.ped) || CFG.TD.patience.ped;
    const startFunds = lv.startFunds !== undefined ? lv.startFunds : CFG.TD.startFunds;
    const tight = lv.buildables.includes('bridge') && startFunds < 3 * CFG.BUILD.bridge.cost;
    const scale = lv.incomeScale !== undefined ? lv.incomeScale : 1;
    const tips = [
      lv.layout === 'cross'
        ? '左上写字楼的居民要去右上、左下、右下三个居民区；车辆从四个方向直行、右转或左转。'
        : lv.offices.length > 1
          ? `下班居民分布在上方 ${lv.offices.length} 栋写字楼，目的地是下方 ${lv.homes.length} 栋居民楼。`
          : '行人从上方写字楼出发、前往下方居民楼；车辆从左侧驶向右侧。',
      `移动消耗耐心，等待时按 3 倍消耗；本关行人耐心上限 ${pedMax}。` +
        (scale < 1 ? ` 到达资金按 ${Math.round(scale * 100)}% 计入。` : ''),
      lv.layout === 'cross'
        ? (lv.buildHeads
          ? `用资金在路口 5 个虚线空位建造灯头（每个 ${lv.headCost}）：东西直行+东西行人一组、南北直行+南北行人一组、左右转单独相位；冲突同绿会扣满意度。` +
            (lv.buildables.includes('store') ? `横向街道可建便利店（${CFG.BUILD.store.cost}），行人进店回满耐心并付费。` : '')
          : '预置 5 个灯头：东西直行+东西行人一组、南北直行+南北行人一组、左右转单独相位；冲突同绿会扣满意度。')
        : lv.buildables.includes('bikeshare')
        ? `共享单车只服务同侧行人：北侧投放点加速去路口，南侧投放点加速回家；骑行时移动速度 ×${CFG.BIKE.speed}。` +
          (lv.buildables.includes('store') ? ' 便利店也建在同侧人行道，行人进店回满耐心并付费。' : '')
        : lv.buildables.includes('mall')
        ? (lv.twoWay
          ? `本关双向车流：南北两侧商场各自接待同向车流，行人与车辆进店都会回满耐心并支付 ${CFG.MALL.levels[0].pay} 资金。`
          : `商场两侧可建，车辆只进南侧（车流一侧）；行人与车辆进店都会回满耐心并支付 ${CFG.MALL.levels[0].pay} 资金。`)
        : lv.buildables.includes('store')
          ? `便利店只服务同侧人行道：行人进店回满耐心并支付 ${CFG.STORE.levels[0].pay} 资金` +
            (lv.bridgeCap !== undefined ? `；本关最多建 ${lv.bridgeCap} 座天桥。` : '。')
          : lv.buildables.includes('bridge')
          ? (tight
              ? `开局预算只够一座桥 + 两盏灯，且最多建 ${lv.bridgeCap} 座桥；纯桥会漏流，纯灯会堵车。`
              : '本关过街点要能覆盖左、中、右三股通勤流；天桥不占车道，红绿灯会让车辆排队。')
          : '点击街道任意位置建人行横道；没有灯，行人只能一直等。'
    ];
    els.tipList.innerHTML = tips.map(t => `<li>${t}</li>`).join('');
  }
}

/* ---------------- 速度面板 ---------------- */
const SPEED_COLORS = { car: '#6fa8dc', bike: '#35b9a6', ped: '#f08a3c' };

function drawSpeedChart() {
  const cv = els.speedChart;
  if (!cv || !game.speedProfile) return;
  const g = cv.getContext('2d');
  const W = 316, H = 74;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.clearRect(0, 0, W, H);

  const kind = game.speedTab;
  const prof = game.speedProfile[kind];
  const ui = CFG.SPEED_UI[kind];
  const color = SPEED_COLORS[kind];
  const mean = prof.base * ui.k;
  const sigma = mean * prof.sd;
  const span = prof.sd > 0.001 ? 2.2 * prof.sd : 0.12;
  const lo = mean * Math.max(0.4, 1 - span);
  const hi = mean * Math.min(1.7, 1 + span);

  const padL = 8, padR = 8, top = 10, baseY = H - 18;
  const plotW = W - padL - padR;
  const n = 18, bw = plotW / n;

  g.strokeStyle = 'rgba(120,145,160,.22)';
  g.beginPath();
  g.moveTo(padL, baseY + 0.5);
  g.lineTo(W - padR, baseY + 0.5);
  g.stroke();

  const barH = baseY - top;
  let maxP = 0;
  const vals = [];
  for (let i = 0; i < n; i++) {
    const x = lo + (i + 0.5) * (hi - lo) / n;
    const p = sigma > 1e-6 ? Math.exp(-0.5 * ((x - mean) / sigma) ** 2) : 0;
    vals.push(p);
    if (p > maxP) maxP = p;
  }

  if (maxP < 1e-9) {
    g.fillStyle = color;
    g.fillRect(W / 2 - 5, top, 10, barH);
  } else {
    for (let i = 0; i < n; i++) {
      const h = (vals[i] / maxP) * barH;
      g.fillStyle = color;
      g.globalAlpha = 0.5 + 0.5 * (vals[i] / maxP);
      g.fillRect(padL + i * bw + 1.5, baseY - h, Math.max(2, bw - 3), h);
    }
    g.globalAlpha = 1;
  }

  const mx = padL + ((mean - lo) / (hi - lo)) * plotW;
  g.strokeStyle = 'rgba(255,255,255,.5)';
  g.setLineDash([3, 3]);
  g.beginPath();
  g.moveTo(mx, top - 2);
  g.lineTo(mx, baseY);
  g.stroke();
  g.setLineDash([]);

  const dec = ui.unit === 'm/s' ? 1 : 0;
  g.font = '9px "Segoe UI", sans-serif';
  g.fillStyle = '#6f8492';
  g.textAlign = 'left';
  g.fillText(lo.toFixed(dec), padL, H - 5);
  g.textAlign = 'right';
  g.fillText(hi.toFixed(dec), W - padR, H - 5);
  g.textAlign = 'center';
  g.fillStyle = '#a9bcc9';
  g.fillText(mean.toFixed(dec), mx, H - 5);
  g.textAlign = 'start';
}

function renderSpeedUI() {
  if (!game.speedProfile || !els.speedTabs) return;
  const kind = game.speedTab;
  const prof = game.speedProfile[kind];
  const ui = CFG.SPEED_UI[kind];
  const disp = prof.base * ui.k;
  const active = kind === 'ped'
    ? game.peds.length
    : game.vehicles.filter(v => v.kind === kind).length;

  els.speedMeanVal.textContent = disp.toFixed(1);
  els.speedMeanUnit.textContent = ui.unit;
  els.speedMeanTxt.textContent = disp.toFixed(1);
  els.speedUnit.textContent = ui.unit;
  els.speedSdVal.textContent = Math.round(prof.sd * 100);
  els.speedSdTxt.textContent = Math.round(prof.sd * 100);
  els.speedActiveTxt.textContent = active;
  els.speedTabs.querySelectorAll('button')
    .forEach(b => b.classList.toggle('on', b.dataset.type === kind));
  drawSpeedChart();
}

/* ---------------- 灯头浮窗 ---------------- */
const HEAD_NAME = {
  ew: '东西直行', ns: '南北直行', turn: '左右转',
  pedew: '东西行人', pedns: '南北行人', crossing: '行人过街灯'
};

function phaseText(h) {
  const tl = h.timeLeft(game.time);
  const rem = Math.ceil(tl.sec);
  if (h.kind === 'intersection') {
    const ped = h.move === 'pedew' || h.move === 'pedns';
    const who = ped ? '行人' : (h.move === 'turn' ? '转向' : '车流');
    if (tl.phase === 'green') return `${who}通行 ${rem}s`;
    if (tl.phase === 'yellow') return `${who}清空 ${rem}s`;
    return `${who}禁行 ${rem}s`;
  }
  if (tl.phase === 'green') return `行人通行 ${rem}s`;
  if (tl.phase === 'yellow') return `行人清空 ${rem}s`;
  return `车辆通行 ${rem}s`;
}

function drawHpBar(h) {
  const cv = els.hpBar;
  if (!cv) return;
  const g = cv.getContext('2d');
  const W = 236, H = 18;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.clearRect(0, 0, W, H);
  g.fillStyle = '#101820';
  g.fillRect(0, 0, W, H);

  const C = h.cycle;
  const seg = (a, b, color) => {
    a = ((a % C) + C) % C;
    b = ((b % C) + C) % C;
    g.fillStyle = color;
    if (b <= a) {
      g.fillRect(a / C * W, 0, W - a / C * W, H);
      g.fillRect(0, 0, b / C * W, H);
    } else {
      g.fillRect(a / C * W, 0, (b - a) / C * W, H);
    }
  };

  seg(h.start, h.start + h.green, LIGHT.green);
  seg(h.start + h.green, h.start + h.green + h.yellow, LIGHT.yellow);

  const now = ((game.time % C) + C) % C;
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.fillRect(now / C * W - 1, 0, 2, H);
}

function positionHeadPanel(h) {
  const rect = canvas.getBoundingClientRect();
  const stage = els.stage.getBoundingClientRect();
  if (!rect.width) return;
  const x = rect.left - stage.left + (h.badgeX / CFG.W) * rect.width;
  const y = rect.top - stage.top + (h.badgeY / CFG.H) * rect.height;
  const pw = els.headPanel.offsetWidth || 250;
  const ph = els.headPanel.offsetHeight || 210;

  let left = x + 28;
  if (left + pw > stage.width - 10) left = x - pw - 28;
  let top = y + 34;
  top = Math.max(10, Math.min(stage.height - ph - 10, top));

  els.headPanel.style.left = Math.max(8, left) + 'px';
  els.headPanel.style.top = top + 'px';
}

function updateHeadPanel() {
  const h = game.signals.find(x => x.id === game.selectedHead);
  if (!h || game.state === 'menu' || game.state === 'ended') {
    els.headPanel.classList.add('hidden');
    return;
  }
  els.headPanel.classList.remove('hidden');
  els.hpTitle.textContent = h.kind === 'intersection'
    ? `${HEAD_NAME[h.move] || '路口灯'} · 中央路口`
    : '人行横道 · 行人过街灯';
  const canRemove = h.kind !== 'intersection' || !!game.level.buildHeads;
  els.hpRemove.style.display = canRemove ? '' : 'none';
  if (canRemove) {
    const refund = h.kind === 'intersection'
      ? (game.level.headCost || 0)
      : CFG.BUILD.crossing.refund;
    els.hpRemove.textContent = `拆除返还 ${refund}`;
  }
  els.hpPhase.textContent = phaseText(h);
  els.hpCycle.textContent = `周期 ${Math.round(h.cycle)}s`;
  if (document.activeElement !== els.hpGreen) els.hpGreen.value = h.green;
  els.hpStart.max = Math.round(h.cycle) - 1;
  if (document.activeElement !== els.hpStart) els.hpStart.value = h.start;
  els.hpNote.textContent = h.kind === 'intersection'
    ? '绿灯期间该流向通行，黄灯 3 秒；与冲突流向同时放绿会持续扣满意度。行人灯按绿灯剩余 ≥5 秒起步。'
    : '绿灯还剩 5s 行人也会起步；行人还没离开斑马线时车辆会继续礼让。拆除返还 12 资金。';
  drawHpBar(h);
  positionHeadPanel(h);
}

/* ---------------- 建造浮窗 ---------------- */
function refreshBuildPop() {
  if (!game.buildSite || els.buildPop.classList.contains('hidden')) return;
  for (const btn of els.bpGrid.querySelectorAll('button[data-move]')) {
    const move = btn.dataset.move;
    const info = CFG.BUILD[move];
    if (!info) continue;
    const capped = move === 'bridge' && game.level.bridgeCap !== undefined &&
      game.bridges.length >= game.level.bridgeCap;
    const afford = game.funds >= info.cost && !capped;
    btn.disabled = !afford;
    const small = btn.querySelector('small');
    if (small) small.textContent = capped ? '已达上限' : afford ? `${info.desc} · ${info.cost}` : '资金不足';
  }
}

function closeBuildPop() {
  game.buildSite = null;
  els.buildPop.classList.add('hidden');
}

function placeBuildPop(clientX, clientY) {
  const stage = els.stage.getBoundingClientRect();
  els.buildPop.classList.remove('hidden');
  const pw = els.buildPop.offsetWidth || 230;
  let left = clientX - stage.left + 14;
  if (left + pw > stage.width - 12) left = clientX - stage.left - pw - 14;
  const top = Math.max(10, Math.min(stage.height - 220, clientY - stage.top + 10));
  els.buildPop.style.left = Math.max(8, left) + 'px';
  els.buildPop.style.top = top + 'px';
}

function openBuildPop(x, side, clientX, clientY) {
  const lv = game.level;
  if (!lv.buildables.length) {
    showToast(lv.layout === 'cross' && lv.buildHeads
      ? '先点击路口虚线空位建造灯头，再点灯头配时'
      : '本关信号灯已预置，点击路口灯头调时', 2600);
    return;
  }
  game.buildSite = { x, side };
  game.selectedHead = null;
  els.headPanel.classList.add('hidden');
  els.bpTitle.textContent = '建造街道设施';

  els.bpGrid.innerHTML = lv.buildables.map(k => {
    const b = CFG.BUILD[k];
    const capped = k === 'bridge' && lv.bridgeCap !== undefined && game.bridges.length >= lv.bridgeCap;
    const afford = game.funds >= b.cost && !capped;
    const desc = capped ? '已达上限' : afford ? `${b.desc} · ${b.cost}` : '资金不足';
    return `<button data-move="${k}" ${afford ? '' : 'disabled'}>${b.name}<br><small>${desc}</small></button>`;
  }).join('');
  els.bpNote.textContent =
    `点击街道空地可再次打开；第 ${game.levelIndex + 1} 关开放${lv.buildables.map(k => CFG.BUILD[k].name).join('、')}。` +
    (lv.buildables.includes('store') ? ' 便利店建在点击位置对应的上/下半幅人行道。' : '') +
    (lv.buildables.includes('mall')
      ? (lv.twoWay
        ? ' 本关双向车流：两侧商场都能接待同向车辆（标“商场·车”）。'
        : ' 车流在南侧车道：南侧商场车辆可进（标“商场·车”），北侧只服务行人。')
      : '') +
    (lv.buildables.includes('bikeshare') ? ' 共享单车投放点建在同侧人行道，行人经过就会骑车。' : '');

  els.bpGrid.querySelectorAll('button[data-move]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.disabled || !game.buildSite) return;
      const kind = btn.dataset.move;
      let built = null;
      if (kind === 'mall') built = game.buildMall(game.buildSite.x, game.buildSite.side);
      else if (kind === 'bikeshare') built = game.buildBike(game.buildSite.x, game.buildSite.side);
      else if (kind === 'store') built = game.buildStore(game.buildSite.x, game.buildSite.side);
      else if (kind === 'bridge') built = game.buildBridge(game.buildSite.x);
      else built = game.buildCrossing(game.buildSite.x);
      closeBuildPop();
      if (built && kind === 'crossing') game.selectedHead = built.id;
      updateUI();
    });
  });

  placeBuildPop(clientX, clientY);
}

function openHeadBuildPop(move, clientX, clientY) {
  const lv = game.level;
  const cost = lv.headCost || 0;
  const afford = game.funds >= cost;
  game.buildSite = null;
  game.selectedHead = null;
  els.headPanel.classList.add('hidden');
  els.bpTitle.textContent = `中央路口 · ${HEAD_NAME[move]}灯`;
  els.bpGrid.innerHTML = `<button data-move="buildHead" ${afford ? '' : 'disabled'}>` +
    `建造${HEAD_NAME[move]}灯<br><small>${afford ? `${cost} 资金 · 占用该流向` : '资金不足'}</small></button>`;
  els.bpNote.textContent =
    '每种流向只能建一个灯头；建成后点击灯头调整绿灯与起始时刻，拆除全额返还。';
  els.bpGrid.querySelector('button').addEventListener('click', () => {
    if (!afford) return;
    const h = game.buildHead(move);
    if (h) {
      closeBuildPop();
      game.selectedHead = h.id;
      updateUI();
    }
  });
  placeBuildPop(clientX, clientY);
}

function openStorePop(s, clientX, clientY) {
  game.selectedHead = null;
  els.headPanel.classList.add('hidden');
  game.buildSite = { x: s.x, side: s.side };
  els.bpTitle.textContent = `便利店 · Lv.${s.level}`;
  els.bpGrid.innerHTML =
    `<button data-move="removeStore">拆除便利店<br><small>返还 ${CFG.BUILD.store.refund} 资金</small></button>`;
  els.bpNote.textContent =
    `行人经过有 ${Math.round(s.chance * 100)}% 概率进店，停留 ${s.dwell} 秒，回满耐心并支付 ${s.pay} 资金。`;
  els.bpGrid.querySelector('button').addEventListener('click', () => {
    game.removeStore(s.id);
    closeBuildPop();
    updateUI();
  });
  placeBuildPop(clientX, clientY);
}

function openBikePop(k, clientX, clientY) {
  game.selectedHead = null;
  els.headPanel.classList.add('hidden');
  game.buildSite = { x: k.x, side: k.side };
  els.bpTitle.textContent = '共享单车投放点';
  els.bpGrid.innerHTML =
    `<button data-move="removeBike">拆除投放点<br><small>返还 ${CFG.BUILD.bikeshare.refund} 资金</small></button>`;
  els.bpNote.textContent =
    `行人经过同侧投放点会骑车，移动速度 ×${CFG.BIKE.speed}，过街或到达时自动下车。`;
  els.bpGrid.querySelector('button').addEventListener('click', () => {
    game.removeBike(k.id);
    closeBuildPop();
    updateUI();
  });
  placeBuildPop(clientX, clientY);
}

function openMallPop(m, clientX, clientY) {
  game.selectedHead = null;
  els.headPanel.classList.add('hidden');
  game.buildSite = { x: m.x, side: m.side };
  els.bpTitle.textContent = `商场 · Lv.${m.level}`;
  els.bpGrid.innerHTML =
    `<button data-move="removeMall">拆除商场<br><small>返还 ${CFG.BUILD.mall.refund} 资金</small></button>`;
  els.bpNote.textContent =
    `行人 ${Math.round(m.chance * 100)}% / 车辆 ${Math.round(m.vehicleChance * 100)}% 概率进店；` +
    `停留 ${m.dwell} 秒，回满耐心并支付 ${m.pay} 资金。` +
    (m.acceptsCars
      ? '这侧有同向车流：车辆会驶到门口停靠。'
      : '这一侧没有同向车流，车辆不会进店，只服务行人。');
  els.bpGrid.querySelector('button').addEventListener('click', () => {
    game.removeMall(m.id);
    closeBuildPop();
    updateUI();
  });
  placeBuildPop(clientX, clientY);
}

function openBridgePop(b, clientX, clientY) {
  game.selectedHead = null;
  els.headPanel.classList.add('hidden');
  game.buildSite = { x: b.x };
  els.bpTitle.textContent = '过街天桥';
  els.bpGrid.innerHTML =
    `<button data-move="removeBridge">拆除天桥<br><small>返还 ${CFG.BUILD.bridge.refund} 资金</small></button>`;
  els.bpNote.textContent = '行人从桥上过街，不占用车辆通行时间。';
  els.bpGrid.querySelector('button').addEventListener('click', () => {
    game.removeBridge(b.id);
    closeBuildPop();
    updateUI();
  });
  placeBuildPop(clientX, clientY);
}

/* ---------------- 交互 ---------------- */
function toMap(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (e.clientX - r.left) * (CFG.W / r.width),
    y: (e.clientY - r.top) * (CFG.H / r.height)
  };
}

function hitHead(x, y) {
  for (const h of game.signals) {
    if (Math.hypot(x - h.hitX, y - h.hitY) <= h.hitR) return h;
  }
  return null;
}

function hitSlot(x, y) {
  if (!game.level.buildHeads) return null;
  for (const move of CROSS_HEAD_MOVES) {
    if (game.headForMove(move)) continue;
    const s = game.crossSlotPos(move);
    if (!s) continue;
    if (Math.hypot(x - (s.x + 12), y - (s.y + 17)) <= 16) return move;
  }
  return null;
}

function hitBridge(x, y) {
  if (Math.abs(y - Network.roadY) > CFG.HALF + 8) return null;
  for (const b of game.bridges) {
    if (Math.abs(x - b.x) < 26) return b;
  }
  return null;
}

function hitStore(x, y) {
  for (const s of game.stores) {
    const r = game.storeRect(s);
    if (x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4) return s;
  }
  return null;
}

function hitMall(x, y) {
  for (const m of game.malls) {
    const r = game.storeRect(m);
    if (x >= r.x - 4 && x <= r.x + r.w + 4 && y >= r.y - 4 && y <= r.y + r.h + 4) return m;
  }
  return null;
}

function hitBike(x, y) {
  for (const k of game.bikeStations) {
    const r = game.bikeRect(k);
    if (x >= r.x - 3 && x <= r.x + r.w + 3 && y >= r.y - 3 && y <= r.y + r.h + 3) return k;
  }
  return null;
}

function onStreet(x, y) {
  return Math.abs(y - Network.roadY) <= CFG.HALF + 10 && x > 18 && x < CFG.W - 18;
}

function hideHint() {
  els.hint.classList.add('hide');
}

let toastTimer = null;
let hintTimer = null;

function showToast(html, ms) {
  els.toast.innerHTML = html;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), ms || 3600);
}

function startLevelUI() {
  els.hint.classList.remove('hide');
  const lv = game.level;
  const startFunds = lv.startFunds !== undefined ? lv.startFunds : CFG.TD.startFunds;
  const tight = lv.buildables.includes('bridge') && startFunds < 3 * CFG.BUILD.bridge.cost;
  els.hint.textContent = lv.layout === 'cross'
    ? (lv.buildHeads
      ? `先点击路口 5 个虚线空位建灯头（每个 ${lv.headCost} 资金），再点灯头调时` +
        (lv.buildables.includes('store') ? '；横向街道也可建便利店补给耐心' : '')
      : '点击中央路口的灯头配时：东西 → 转向 → 南北，避免冲突同绿')
    : lv.buildables.includes('bikeshare')
    ? '点击街道建共享单车投放点与过街设施：单车只服务同侧行人' +
      (lv.buildables.includes('store') ? '；也可建便利店补给耐心' : '')
    : lv.buildables.includes('mall')
    ? (lv.twoWay
      ? '点击街道建商场与过街设施：双向车流，两侧商场各自接待同向车辆'
      : '点击街道建商场与过街设施：商场南侧才能吸引车辆')
    : lv.buildables.includes('store')
    ? '点击街道建便利店与过街设施：便利店只服务同侧人行道'
    : lv.buildables.includes('bridge')
      ? (tight
          ? '预算有限：先决定哪股人流走天桥，再用红绿灯补位'
          : '点击街道铺开过街天桥，或建红绿灯后调时')
      : '点击街道放置人行横道，再点灯头调时';
  clearTimeout(hintTimer);
  hintTimer = setTimeout(hideHint, 12000);
  showToast(`<b>第 ${game.levelIndex + 1} 关 · ${lv.name}</b><br><span>${lv.brief}</span>`);
}

canvas.addEventListener('pointermove', (e) => {
  if (game.state === 'menu' || game.state === 'ended') return;
  const p = toMap(e);
  const h = hitHead(p.x, p.y);
  const slot = hitSlot(p.x, p.y);
  game.hoverHead = h ? h.id : null;
  game.hoverSlot = slot;
  const over = h || slot || hitBridge(p.x, p.y) || hitStore(p.x, p.y) || hitMall(p.x, p.y) || hitBike(p.x, p.y) || onStreet(p.x, p.y);
  canvas.style.cursor = over ? 'pointer' : 'default';
});
canvas.addEventListener('pointerleave', () => { game.hoverHead = null; game.hoverSlot = null; });

canvas.addEventListener('pointerdown', (e) => {
  if (game.state === 'menu' || game.state === 'ended') return;
  const p = toMap(e);

  const h = hitHead(p.x, p.y);
  if (h) {
    game.selectedHead = h.id;
    closeBuildPop();
    hideHint();
    updateUI();
    return;
  }

  const slot = hitSlot(p.x, p.y);
  if (slot) {
    openHeadBuildPop(slot, e.clientX, e.clientY);
    return;
  }

  const bridge = hitBridge(p.x, p.y);
  if (bridge) {
    openBridgePop(bridge, e.clientX, e.clientY);
    return;
  }

  const store = hitStore(p.x, p.y);
  if (store) {
    openStorePop(store, e.clientX, e.clientY);
    return;
  }

  const mall = hitMall(p.x, p.y);
  if (mall) {
    openMallPop(mall, e.clientX, e.clientY);
    return;
  }

  const bike = hitBike(p.x, p.y);
  if (bike) {
    openBikePop(bike, e.clientX, e.clientY);
    return;
  }

  if (onStreet(p.x, p.y)) {
    const x = Math.max(Network.crossMinX, Math.min(Network.crossMaxX, p.x));
    const near = game.nearestCrossing(x);
    if (near && near.d < 34) {
      game.selectedHead = near.id;
      closeBuildPop();
      updateUI();
      return;
    }
    openBuildPop(x, p.y < Network.roadY ? 'north' : 'south', e.clientX, e.clientY);
    return;
  }

  game.selectedHead = null;
  closeBuildPop();
  updateUI();
});

document.querySelectorAll('.hp-step').forEach(btn => {
  btn.addEventListener('click', () => {
    const h = game.signals.find(x => x.id === game.selectedHead);
    if (!h) return;
    const dir = parseInt(btn.dataset.dir, 10);
    if (btn.dataset.hp === 'green') {
      h.green = Math.max(CFG.GREEN_MIN, Math.min(CFG.GREEN_MAX, h.green + dir));
      h.start = ((h.start % h.cycle) + h.cycle) % h.cycle;
    } else {
      h.start = ((h.start + dir) % h.cycle + h.cycle) % h.cycle;
    }
    updateUI();
  });
});

els.hpGreen.addEventListener('change', () => {
  const h = game.signals.find(x => x.id === game.selectedHead);
  if (!h) return;
  const v = Math.round(parseFloat(els.hpGreen.value));
  h.green = Number.isFinite(v)
    ? Math.max(CFG.GREEN_MIN, Math.min(CFG.GREEN_MAX, v))
    : h.green;
  h.start = ((h.start % h.cycle) + h.cycle) % h.cycle;
  els.hpGreen.value = h.green;
  updateUI();
});

els.hpStart.addEventListener('change', () => {
  const h = game.signals.find(x => x.id === game.selectedHead);
  if (!h) return;
  const v = Math.round(parseFloat(els.hpStart.value));
  h.start = Number.isFinite(v)
    ? ((v % h.cycle) + h.cycle) % h.cycle
    : h.start;
  els.hpStart.value = h.start;
  updateUI();
});

els.hpRemove.addEventListener('click', () => {
  if (!game.selectedHead) return;
  game.removeHead(game.selectedHead);
  els.headPanel.classList.add('hidden');
  updateUI();
});

els.hpClose.addEventListener('click', () => {
  game.selectedHead = null;
  els.headPanel.classList.add('hidden');
});

els.bpClose.addEventListener('click', closeBuildPop);

els.speedTabs.querySelectorAll('button').forEach((b) => {
  b.addEventListener('click', () => {
    game.speedTab = b.dataset.type;
    renderSpeedUI();
  });
});

document.querySelectorAll('.step[data-spd]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!game.speedProfile) return;
    const kind = game.speedTab;
    const prof = game.speedProfile[kind];
    const ui = CFG.SPEED_UI[kind];
    const dir = parseInt(btn.dataset.dir, 10);

    if (btn.dataset.spd === 'mean') {
      const disp = prof.base * ui.k + dir * ui.step;
      prof.base = Math.max(ui.min, Math.min(ui.max, disp)) / ui.k;
    } else {
      prof.sd = Math.max(0, Math.min(0.3, +(prof.sd + dir * 0.02).toFixed(2)));
    }
    game.applySpeed(kind);
    renderSpeedUI();
  });
});

function beginCountdown() {
  game.state = 'countdown';
  game.countdownT = 3;
  game.pausedFrom = null;
}

function togglePause() {
  if (game.state === 'playing' || game.state === 'countdown') {
    game.pausedFrom = game.state;
    game.state = 'paused';
  } else if (game.state === 'paused') {
    game.state = game.pausedFrom || 'playing';
    game.pausedFrom = null;
  } else {
    return;
  }
  updateUI();
}

els.btnPause.addEventListener('click', togglePause);
if (els.stagePause) els.stagePause.addEventListener('click', togglePause);

els.btnRestart.addEventListener('click', () => {
  els.modal.classList.add('hidden');
  game.reset(game.levelIndex, 'countdown');
  startLevelUI();
});

els.levelTabs.querySelectorAll('button').forEach(btn => {
  btn.addEventListener('click', () => {
    const i = +btn.dataset.level;
    if (i === game.levelIndex) return;
    els.modal.classList.add('hidden');
    game.reset(i, 'menu');
    showIntro();
  });
});

els.speedRange.addEventListener('input', () => {
  game.speed = Math.max(1, Math.min(10, parseInt(els.speedRange.value, 10) || 1));
  els.speedVal.textContent = game.speed + '×';
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    els.btnPause.click();
  }
});

window.addEventListener('resize', () => updateHeadPanel());

/* ---------------- 弹窗 ---------------- */
function showIntro() {
  const lv = game.level;
  const n = game.levelIndex + 1;
  const pedMax = (lv.patience && lv.patience.ped) || CFG.TD.patience.ped;
  const startFunds = lv.startFunds !== undefined ? lv.startFunds : CFG.TD.startFunds;
  const scale = lv.incomeScale !== undefined ? lv.incomeScale : 1;
  const tight = lv.buildables.includes('bridge') && startFunds < 3 * CFG.BUILD.bridge.cost;
  const isCross = lv.layout === 'cross';
  const builds = lv.buildables.map(k => CFG.BUILD[k].name).join('、');
  const budgetNote = tight
    ? ` 本关开局只有 <b>${startFunds}</b> 资金，建不出三座天桥，到达资金仅按 <b>${Math.round(scale * 100)}%</b> 计入。`
    : '';
  const shopNotes = [];
  if (lv.buildables.includes('store') || lv.buildables.includes('mall')) {
    shopNotes.push(` 本关开局 <b>${startFunds}</b> 资金` +
      (lv.bridgeCap !== undefined ? `、天桥最多 <b>${lv.bridgeCap}</b> 座` : '') + '。');
    if (lv.buildables.includes('store')) {
      shopNotes.push(`便利店 Lv.1：同侧行人 <b>${Math.round(CFG.STORE.enterChance * 100)}%</b> 概率进店，` +
        `停留 <b>${CFG.STORE.levels[0].dwell}</b> 秒，回满耐心并支付 <b>${CFG.STORE.levels[0].pay}</b> 资金。`);
    }
    if (lv.buildables.includes('mall')) {
      shopNotes.push(`商场 Lv.1：行人/车辆 <b>${Math.round(CFG.MALL.pedChance * 100)}%/${Math.round(CFG.MALL.vehicleChance * 100)}%</b> 概率进店` +
        (lv.twoWay
          ? `（双向车流，两侧商场各接同向车辆）`
          : `（车辆只进南侧，即车流一侧）`) +
        `，停留 <b>${CFG.MALL.levels[0].dwell}</b> 秒，回满耐心并支付 <b>${CFG.MALL.levels[0].pay}</b> 资金。`);
    }
  }
  const storeNote = shopNotes.length ? ' ' + shopNotes.join(' ') : '';
  const bikeNote = lv.buildables.includes('bikeshare')
    ? ` 共享单车投放点：行人经过同侧投放点会骑车，移动速度 ×${CFG.BIKE.speed}，过街或到达时自动下车。`
    : '';
  const lead = isCross
    ? `左上角写字楼的居民要前往右上、左下、右下三个居民区，需要跨过横向和纵向道路。
       车辆从四个方向驶来，有直行、右转和左转。中央路口有 5 个空位，需要你先用资金建造灯头：东西直行、南北直行、左右转、东西行人、南北行人各一个。
       冲突流向同时放绿会持续扣 <b>满意度</b>；建成后点击灯头分别配时。` +
       (lv.buildables.includes('store')
         ? ` 横向街道还可建便利店（${CFG.BUILD.store.cost} 资金），行人进店回满耐心并付费。`
         : '')
    : lv.offices.length > 1
      ? `下班了：上方 ${lv.offices.length} 栋写字楼的居民分别回下方 ${lv.homes.length} 栋居民楼。
       本关步行居民耐心上限只有 <b>${pedMax}</b> 秒，过街点必须铺开到街道各处。${budgetNote}${storeNote}${bikeNote}
       移动会消耗 <b>耐心值</b>，等待时按 <b>3 倍</b> 消耗；抵达时剩余耐心会变成 <b>建造资金</b>。
       耐心为负会持续扣除 <b>满意度</b>，满意度归零即挑战失败。`
      : `行人从上方写字楼出发、前往下方居民楼；车辆从左侧驶向右侧。
       移动会消耗 <b>耐心值</b>，等待时按 <b>3 倍</b> 消耗；抵达时剩余耐心会变成 <b>建造资金</b>。
       耐心为负会持续扣除 <b>满意度</b>，满意度归零即挑战失败。`;
  const priceTags = lv.buildables.map(k => `${CFG.BUILD[k].name} ${CFG.BUILD[k].cost}`).join(' / ');
  const buildTip = lv.buildables.includes('mall')
    ? (lv.twoWay
      ? '本关双向车流：南北两侧商场都能接待同向车辆；便利店/商场都会回满耐心并付费。'
      : '商场两侧可建，车辆只进南侧（车流一侧）；便利店/商场都会回满耐心并付费。')
    : lv.buildables.includes('store') && lv.buildables.includes('bikeshare')
      ? `便利店与共享单车都只服务同侧人行道：便利店进店回满耐心并付费，单车让行人骑行 ×${CFG.BIKE.speed} 覆盖长距离。`
    : lv.buildables.includes('store')
      ? `便利店只服务同侧人行道，行人进店回满耐心并付费` +
        (lv.bridgeCap !== undefined ? `；本关最多 ${lv.bridgeCap} 座天桥。` : '。')
      : lv.buildables.includes('bikeshare')
        ? `共享单车投放点建在同侧人行道，行人经过即骑车；覆盖写字楼到过街口、过街口到居民区的长路。`
        : lv.buildables.includes('bridge')
        ? (tight
            ? `预算只够一座桥 + 两盏灯，本关最多 ${lv.bridgeCap} 座桥；红绿灯默认绿灯 ${lv.lightGreen} 秒。`
            : `天桥更稳；红绿灯默认绿灯 ${lv.lightGreen} 秒，可按需调整。`)
        : '';

  els.modalCard.innerHTML = `
    <div class="eyebrow">第 ${n} 关 · ${lv.name}</div>
    <h2>交通塔防 · ${lv.name}</h2>
    <p class="sub">${isCross ? '先建灯头，再给中央路口配时，守住居民的满意度' : `用${builds}守住居民的满意度`}</p>
    <p class="intro-lead">${lead}</p>
    <div class="intro-grid">
      <div class="intro-item"><h4>① 攒资金</h4><p>${isCross
        ? `本关开局 ${startFunds} 资金，5 个灯头各 ${lv.headCost}` +
          (lv.buildables.includes('store') ? `、便利店 ${CFG.BUILD.store.cost}` : '') +
          `；没建的流向会一直红灯，先建齐再配时。`
        : lv.buildables.includes('store') || lv.buildables.includes('mall')
          ? `本关到达资金按 ${Math.round(scale * 100)}% 计入；便利店/商场付款全额计入。`
          : tight
            ? `本关到达资金按 ${Math.round(scale * 100)}% 计入，主要靠开局 ${startFunds} 资金做取舍。`
            : '车辆一路通行会带来耐心资金，但行人没有过街设施就只能一直等。'}</p></div>
      <div class="intro-item">${isCross
        ? `<h4>② 建灯头</h4><p>点击路口 5 个虚线空位建造灯头（每个 ${lv.headCost}，拆除全额返还），再点灯头配时。参考相位：东西直行 + 东西行人 0–23s；左右转 26–32s；南北直行 + 南北行人 35–58s。` +
          (lv.buildables.includes('store') ? ` 横向街道可建便利店（${CFG.BUILD.store.cost}）补给耐心。` : '') + '</p>'
        : `<h4>② 建${builds}</h4><p>点击街道空地建造：${priceTags} 资金。${buildTip}</p>`}</div>
      <div class="intro-item"><h4>③ 撑过 ${lv.duration} 秒</h4><p>满意度保持在 0 以上即通关；耐心为负的居民会持续扣满意度。</p></div>
    </div>
    <button class="primary" id="btnStart">开始运营</button>
  `;
  $('btnStart').addEventListener('click', () => {
    els.modal.classList.add('hidden');
    beginCountdown();
    updateUI(true);
    startLevelUI();
  });
  els.modal.classList.remove('hidden');
}

function showResult(win) {
  const rep = Math.max(0, Math.round(game.reputation));
  const grade = win ? gradeOf(rep) : 'F';
  const totalArr = game.arrived.car + game.arrived.bike + game.arrived.ped;
  const totalLost = game.lost.car + game.lost.bike + game.lost.ped;
  const next = game.levelIndex + 1 < LEVELS.length ? game.levelIndex + 1 : null;
  const pedMax = (game.level.patience && game.level.patience.ped) || CFG.TD.patience.ped;
  const lv = game.level;
  const startFunds = lv.startFunds !== undefined ? lv.startFunds : CFG.TD.startFunds;
  const tight = lv.buildables.includes('bridge') && startFunds < 3 * CFG.BUILD.bridge.cost;
  const failTip = lv.layout === 'cross'
    ? (lv.buildHeads
      ? '提示：没建的流向会一直红灯；冲突流向同时放绿会持续扣满意度。先建齐 5 个灯头，再参考相位：东西+人东 0–23s、转向 26–32s、南北+人南 35–58s。' +
        (lv.buildables.includes('store') ? `横向街道的便利店（${CFG.BUILD.store.cost}）能给行人补耐心。` : '')
      : '提示：同时放行冲突流向会持续扣满意度；参考相位：东西+人东 0–23s、转向 26–32s、南北+人南 35–58s。')
    : lv.buildables.includes('bikeshare')
    ? '提示：只建过街设施，长距离步行会耗尽耐心；写字楼到路口、路口到居民区两段各放共享单车投放点。' +
      (lv.buildables.includes('store') ? ' 便利店也能在路边回满行人耐心。' : '')
    : lv.buildables.includes('mall')
    ? (lv.twoWay
      ? '提示：只建过街设施，行人会被长路线拖垮；南北两侧商场都要铺在同侧人流上，才能同时接待行人与同向车辆。'
      : '提示：只建过街设施，行人会被长路线拖垮；商场要铺在同侧人流上，南侧商场还能接待车辆。')
    : lv.buildables.includes('store')
    ? '提示：只建便利店过不了街，只建过街设施行人会被耐心拖垮；店沿同侧人流，过街覆盖三股通勤流。'
    : lv.buildables.includes('bridge')
      ? (tight
          ? '提示：纯天桥会漏掉一股人流，纯红绿灯会拖垮车流；用一座天桥补中段，两股短流用红绿灯。'
          : `提示：行人耐心只有 ${pedMax} 秒，单点过街救不了三股通勤流；把天桥铺到街道左、中、右。`)
      : '提示：尽早建第一盏灯；行人会抢绿灯最后 5 秒起步，车辆礼让会拖慢车流。';

  els.modalCard.innerHTML = `
    <div class="eyebrow">第 ${game.levelIndex + 1} 关 · ${game.level.name} · ${win ? '完成' : '失败'}</div>
    <div class="result-top">
      <div class="grade-big ${grade.toLowerCase()}">${grade}</div>
      <div>
        <div class="result-score">${rep}<span>满意度剩余</span></div>
        <div class="result-meta">${win ? '居民通勤秩序守住了' : '满意度归零：耐心为负的居民拖垮了运营'}</div>
      </div>
    </div>
    <div class="result-list">
      <div class="result-row"><span class="dot car"></span><span class="rk">到达居民</span>
        <span class="rv">${totalArr} 位</span><span class="rc">车辆 ${game.arrived.car + game.arrived.bike}</span></div>
      <div class="result-row"><span class="dot ped"></span><span class="rk">流失居民</span>
        <span class="rv">${totalLost} 位</span><span class="rc">耐心耗尽</span></div>
      <div class="result-row"><span class="dot bike"></span><span class="rk">剩余资金</span>
        <span class="rv">${Math.floor(game.funds)}</span><span class="rc">未花完的建造资金</span></div>
    </div>
    <p class="score-note">${win
      ? '结算看剩余满意度：80 以上 S，60 以上 A，30 以上 B。'
      : failTip}</p>
    <div class="result-actions">
      <button class="ghost" id="btnAgain">重玩本关</button>
      ${win && next !== null ? `<button class="primary" id="btnNext">下一关 · ${LEVELS[next].name}</button>` : ''}
    </div>
  `;

  $('btnAgain').addEventListener('click', () => {
    els.modal.classList.add('hidden');
    game.reset(game.levelIndex, 'countdown');
    startLevelUI();
  });
  const btnNext = $('btnNext');
  if (btnNext) {
    btnNext.addEventListener('click', () => {
      els.modal.classList.add('hidden');
      game.reset(next, 'menu');
      showIntro();
    });
  }

  els.modal.classList.remove('hidden');
}

/* ============================================================
   主循环
   ============================================================ */
function drawPausedOverlay() {
  ctx.fillStyle = 'rgba(8,12,16,.42)';
  ctx.fillRect(0, 0, CFG.W, CFG.H);
  ctx.fillStyle = 'rgba(238,246,251,.95)';
  ctx.font = '600 26px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('已暂停', CFG.W / 2, CFG.H / 2);
  ctx.font = '400 12px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillStyle = 'rgba(190,210,222,.8)';
  ctx.fillText(
    game.pausedFrom === 'countdown' ? '点击“继续”恢复倒计时' : '按空格或点击“继续”恢复推演',
    CFG.W / 2, CFG.H / 2 + 24
  );
  ctx.textAlign = 'start';
}

function drawCountdownOverlay() {
  const t = game.countdownT;
  const n = Math.max(1, Math.ceil(t));
  const remain = t - (n - 1);              // 1 → 0 within the current second
  const pop = 1 + 0.18 * Math.min(1, (1 - remain) * 4);
  const cx = CFG.W / 2, cy = CFG.H / 2;

  ctx.save();
  ctx.fillStyle = 'rgba(8,12,16,.18)';
  ctx.fillRect(0, 0, CFG.W, CFG.H);

  ctx.beginPath();
  ctx.arc(cx, cy, 60, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(10,17,22,.86)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(242,193,78,.85)';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, 70, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (t / 3));
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(90,214,255,.55)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#f6edcf';
  ctx.font = `700 ${Math.round(72 * pop)}px "Segoe UI","Microsoft YaHei",sans-serif`;
  ctx.fillText(String(n), cx, cy - 1);

  ctx.beginPath();
  ctx.roundRect(cx - 42, cy + 76, 84, 24, 12);
  ctx.fillStyle = 'rgba(10,17,22,.78)';
  ctx.fill();
  ctx.font = '500 13px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.fillStyle = 'rgba(214,228,238,.95)';
  ctx.fillText('准备开始', cx, cy + 88);
  ctx.restore();
}

let last = performance.now();

function frame(now) {
  const raw = Math.min(0.05, (now - last) / 1000);
  last = now;

  if (game.state === 'countdown') {
    game.countdownT = Math.max(0, game.countdownT - raw);
    if (game.countdownT <= 0) game.state = 'playing';
  }

  if (game.state === 'playing') {
    for (let i = 0; i < game.speed; i++) game.step(raw);
  }

  drawScene(ctx, game);
  if (game.state === 'paused') drawPausedOverlay();
  else if (game.state === 'countdown') drawCountdownOverlay();

  game.uiAcc += raw;
  if (game.uiAcc >= 0.12) {
    game.uiAcc = 0;
    updateUI();
  }

  requestAnimationFrame(frame);
}

/* ---------------- 启动 ---------------- */
game.reset(0, 'menu');
updateUI(true);
showIntro();
requestAnimationFrame(frame);

window.__game = game;
