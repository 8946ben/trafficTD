'use strict';

/* ============================================================
   交通参与者（塔防版）
   Vehicle : 从左侧驶向右侧，遇前方人行横道“行人绿灯”停车
   Ped     : 从写字楼出发，走到最近的人行横道过街，再进居民楼
   ============================================================ */

const CAR_COLORS = ['#e6b455', '#6fa8dc', '#df7f7c', '#8fcf9f', '#b3a1d8', '#7fd0cb', '#e8e3da', '#9aa9b8'];

function normalSample() {
  let u = 0, v = 0;
  while (u === 0) u = Math.random();
  while (v === 0) v = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/* 每个个体从截断正态抽一个自由速度系数，±2.2σ 截断 */
function sampleSpeedFactor(sd) {
  if (sd <= 0.001) return 1;
  const lo = Math.max(0.4, 1 - 2.2 * sd);
  const hi = Math.min(1.7, 1 + 2.2 * sd);
  for (let i = 0; i < 4; i++) {
    const f = 1 + normalSample() * sd;
    if (f >= lo && f <= hi) return f;
  }
  return 1;
}

class Vehicle {
  constructor(kind, route, profile, maxPatience) {
    this.kind = kind;
    this.route = route;
    this.laneSide = route.dir === 'W' ? 'north' : 'south';
    this.base = profile.base;
    this.speedFactor = sampleSpeedFactor(profile.sd);
    this.s = 0;
    this.v = 0;
    this.wait = 0;
    this.stopIdx = 0;
    this.len = kind === 'car' ? CFG.CAR_LEN : CFG.BIKE_LEN;
    this.done = false;
    this.color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
    this.aid = 0;
    this._seg = 0;
    this.maxPatience = maxPatience || CFG.TD.patience[kind];
    this.patience = this.maxPatience;
    this.checkedMalls = new Set();
    this.shopping = null;
    this.mallTimer = 0;
    this.shopElapsed = 0;
    this.shopLane = null;
  }

  pos() {
    const r = this.route;
    const s = Math.max(0, Math.min(this.s, r.length));
    let i = Math.min(this._seg, r.cum.length - 2);
    while (i < r.cum.length - 2 && s > r.cum[i + 1]) i++;
    while (i > 0 && s < r.cum[i]) i--;
    this._seg = i;
    const a = r.pts[i], b = r.pts[i + 1];
    const seg = r.cum[i + 1] - r.cum[i] || 1;
    const t = (s - r.cum[i]) / seg;
    return {
      x: a[0] + (b[0] - a[0]) * t,
      y: a[1] + (b[1] - a[1]) * t,
      angle: Math.atan2(b[1] - a[1], b[0] - a[0])
    };
  }

  // 进商场时从车道平滑驶向临街门口，停留后原路驶回
  drawPos() {
    if (!this.shopping) return this.pos();
    const lane = this.shopLane || this.pos();
    const wid = this.kind === 'car' ? CFG.CAR_W : 5;
    const parkY = this.shopping.side === 'south'
      ? Network.roadY + CFG.HALF - wid / 2
      : Network.roadY - CFG.HALF + wid / 2;
    const kIn = Math.min(1, this.shopElapsed / 0.6);
    const kOut = Math.min(1, Math.max(0, this.mallTimer) / 0.6);
    const k = Math.min(kIn, kOut);
    return {
      x: lane.x + (this.shopping.x - lane.x) * k,
      y: lane.y + (parkY - lane.y) * k,
      angle: 0
    };
  }

  update(dt, game) {
    if (this.shopping) {
      this.patience = this.maxPatience;
      this.v = 0;
      this.shopElapsed += dt;
      this.mallTimer -= dt;
      if (this.mallTimer <= 0) {
        const m = this.shopping;
        game.funds += m.pay;
        const p = this.pos();
        game.pushText(p.x, p.y, `+${m.pay}`, '#f2c14e');
        this.patience = this.maxPatience;
        this.shopping = null;
        this.shopLane = null;
        this.shopElapsed = 0;
      }
      return;
    }

    const p = this.pos();
    for (const m of game.malls) {
      if (m.side !== this.laneSide || this.checkedMalls.has(m.id)) continue;
      if (Math.abs(p.x - m.x) > 12) continue;
      this.checkedMalls.add(m.id);
      if (Math.random() < m.vehicleChance) {
        this.shopping = m;
        this.mallTimer = m.dwell;
        this.shopElapsed = 0;
        this.shopLane = { x: p.x, y: p.y, angle: p.angle };
        this.v = 0;
        this.patience = this.maxPatience;
        return;
      }
    }

    const sp = CFG.SPEED[this.kind];
    let target = this.base * this.speedFactor;

    // 跟驰
    const gap = game.leaderGap(this);
    if (gap < Infinity) {
      target = Math.min(target, Math.max(0, (gap - 4) * 1.7));
    }

    // 十字路口：按灯头停车，并礼让仍在冲突方向过街的行人
    const west = this.route.dir === 'W';
    const front = west ? p.x - this.len / 2 : p.x + this.len / 2;
    let brakeAt = Infinity;
    const stop = this.route.stops && this.route.stops[this.stopIdx];
    if (stop) {
      const d = stop.s - (this.s + this.len / 2);
      if (d < 0) {
        this.stopIdx++;
      } else if (d <= 100) {
        const head = game.headForMove(stop.headType);
        const blocked = game.pedInCrossBox(stop.headType);
        if (!head || head.phase(game.time) !== 'green' || blocked) {
          brakeAt = Math.min(brakeAt, d);
        }
      }
    }

    // 动态人行横道：行人绿灯期间在停止线前停车；
    // 即使已转红，只要斑马线上还有人，车辆继续礼让
    for (const h of game.signals) {
      if (h.kind !== 'crossing') continue;
      const d = west
        ? front - (h.x + CFG.XING_STOP)
        : (h.x - CFG.XING_STOP) - front;
      if (d < 0 || d > 90) continue;
      const occupied = game.peds.some(q =>
        q.state === 'cross' && !q.onBridge &&
        Math.abs(q.x - h.x) < CFG.CROSS_W + 4 &&
        q.y > Network.roadY - CFG.ASPHALT &&
        q.y < Network.roadY + CFG.ASPHALT + 2
      );
      if (h.phase(game.time) !== 'red' || occupied) brakeAt = Math.min(brakeAt, d);
    }
    if (brakeAt < Infinity) {
      target = Math.min(target, Math.sqrt(Math.max(0, 2 * sp.plan * (brakeAt - 1))));
    }

    if (target < this.v) this.v = Math.max(target, this.v - sp.dec * dt);
    else this.v = Math.min(target, this.v + sp.acc * dt);
    this.s += this.v * dt;

    if (this.v < 1.2) this.wait += dt;
    this.patience -= dt * (this.v < 1.2 ? CFG.TD.waitDrain : CFG.TD.moveDrain);
    if (this.s >= this.route.length) this.done = true;
  }
}

class Ped {
  constructor(profile, origin, dest, maxPatience) {
    this.origin = origin;
    this.dest = dest;
    this.x = origin.x;
    this.y = origin.y;
    this.state = 'toCurb';   // toCurb | choose | toCross | wait | cross | toTarget | toDoor
    this.crossX = null;
    this.crossKind = null;
    this.onBridge = false;
    this.checkedStores = new Set();
    this.shop = null;
    this.shopTimer = 0;
    this.resumeState = null;
    this.checkedBikes = new Set();
    this.riding = false;
    this.bike = null;
    this.waiting = false;
    this.done = false;
    this.hue = Math.floor(Math.random() * 4);
    this.aid = 0;
    this.base = profile.base;
    this.speedFactor = sampleSpeedFactor(profile.sd);
    this.speed = this.base * this.speedFactor;
    this.maxPatience = maxPatience || CFG.TD.patience.ped;
    this.patience = this.maxPatience;
    this.wait = 0;
  }

  pos() { return { x: this.x, y: this.y }; }

  stepToward(tx, ty, dist) {
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d <= dist) {
      this.x = tx;
      this.y = ty;
      return true;
    }
    this.x += dx / d * dist;
    this.y += dy / d * dist;
    return false;
  }

  update(dt, game) {
    if (this.done) return;

    if (this.state === 'inside') {
      this.waiting = false;
      this.patience = this.maxPatience;
      this.shopTimer -= dt;
      if (this.shopTimer <= 0) {
        if (this.shop) {
          game.funds += this.shop.pay;
          game.pushText(this.shop.x, this.y, `+${this.shop.pay}`, '#f2c14e');
        }
        this.patience = this.maxPatience;
        this.state = this.resumeState || 'choose';
        this.shop = null;
        this.resumeState = null;
      }
      return;
    }

    if (this.waiting) this.wait += dt;
    this.patience -= dt * (this.waiting ? CFG.TD.waitDrain : CFG.TD.moveDrain);
    this.waiting = false;

    const move = this.speed * dt * (this.riding ? CFG.BIKE.speed : 1);
    const walkN = Network.roadY - CFG.WALK_OFF;
    const walkS = Network.roadY + CFG.WALK_OFF;
    const sx = this.origin.x;
    const tx = this.dest.x;
    const ty = this.dest.y;

    if (!this.riding && (this.state === 'toCurb' || this.state === 'toCross' || this.state === 'toTarget')) {
      for (const k of game.bikeStations) {
        if (this.checkedBikes.has(k.id)) continue;
        const line = k.side === 'north' ? walkN : walkS;
        if (Math.abs(this.y - line) > 10) continue;
        if (Math.abs(this.x - k.x) > CFG.BIKE.w / 2 + 5) continue;
        this.checkedBikes.add(k.id);
        this.riding = true;
        this.bike = k;
        break;
      }
    }

    if (!this.riding && !this.shop && (this.state === 'toCurb' || this.state === 'toCross' || this.state === 'toTarget')) {
      const shops = game.stores.concat(game.malls);
      for (const s of shops) {
        if (this.checkedStores.has(s.id)) continue;
        const line = s.side === 'north' ? walkN : walkS;
        if (Math.abs(this.y - line) > 10) continue;
        if (Math.abs(this.x - s.x) > (s.w || CFG.STORE.w) / 2 + 4) continue;
        this.checkedStores.add(s.id);
        if (Math.random() < s.chance) {
          this.resumeState = this.state;
          this.shop = s;
          this.state = 'toStore';
          break;
        }
      }
    }

    switch (this.state) {
      case 'toCurb':
        if (this.stepToward(sx, walkN, move)) {
          this.state = 'choose';
        }
        break;

      case 'toStore': {
        const s = this.shop;
        if (!s || !game.hasShop(s)) {
          this.shop = null;
          this.state = this.resumeState || 'choose';
          break;
        }
        const doorY = s.side === 'north' ? Network.roadY - CFG.HALF : Network.roadY + CFG.HALF;
        if (this.stepToward(s.x, doorY, move)) {
          this.patience = this.maxPatience;
          this.shopTimer = s.dwell;
          this.state = 'inside';
        }
        break;
      }

      case 'choose': {
        const c = game.bestCrossing(this.origin.x, this.dest.x);
        if (!c) {
          this.waiting = true;
          break;
        }
        this.crossX = c.x;
        this.crossKind = c.kind;
        this.state = 'toCross';
        break;
      }

      case 'toCross':
        if (this.crossX == null) { this.state = 'choose'; break; }
        if (this.stepToward(this.crossX, walkN, move)) {
          this.riding = false;
          this.state = 'wait';
        }
        break;

      case 'wait': {
        if (this.crossKind === 'bridge') {
          if (!game.bridgeAtX(this.crossX)) { this.state = 'choose'; break; }
          this.state = 'cross';
          break;
        }
        const head = game.headAtX(this.crossX);
        if (!head) { this.state = 'choose'; break; }
        if (head.phase(game.time) === 'green' && head.remaining(game.time) >= CFG.TD.pedStartGreen) {
          this.state = 'cross';
        } else {
          this.waiting = true;
        }
        break;
      }

      case 'cross': {
        if (this.crossX == null) { this.state = 'choose'; break; }
        this.onBridge = this.crossKind === 'bridge';
        const crossMove = this.onBridge ? move * 0.65 : move;
        if (this.stepToward(this.crossX, walkS, crossMove)) {
          this.onBridge = false;
          this.state = 'toTarget';
        }
        break;
      }

      case 'toTarget':
        if (this.stepToward(tx, walkS, move)) {
          this.riding = false;
          this.state = 'toDoor';
        }
        break;

      case 'toDoor':
        if (this.stepToward(tx, ty, move)) this.done = true;
        break;
    }
  }
}

/* 十字路口行人：按路段行进，过街前等对应行人灯 */
class CrossPed {
  constructor(profile, origin, segments, maxPatience) {
    this.x = origin.x;
    this.y = origin.y;
    this.segs = segments;
    this.idx = 0;
    this.state = 'walk';       // walk | wait | cross
    this.crossing = false;
    this.crossHead = null;
    this.waiting = false;
    this.done = false;
    this.hue = Math.floor(Math.random() * 4);
    this.aid = 0;
    this.base = profile.base;
    this.speedFactor = sampleSpeedFactor(profile.sd);
    this.speed = this.base * this.speedFactor;
    this.maxPatience = maxPatience || CFG.TD.patience.ped;
    this.patience = this.maxPatience;
    this.wait = 0;
    this.checkedStores = new Set();
    this.shop = null;
    this.shopTimer = 0;
  }

  pos() { return { x: this.x, y: this.y }; }

  stepToward(tx, ty, dist) {
    const dx = tx - this.x, dy = ty - this.y;
    const d = Math.hypot(dx, dy);
    if (d <= dist) {
      this.x = tx;
      this.y = ty;
      return true;
    }
    this.x += dx / d * dist;
    this.y += dy / d * dist;
    return false;
  }

  update(dt, game) {
    if (this.done) return;

    if (this.state === 'inside') {
      this.waiting = false;
      this.patience = this.maxPatience;
      this.shopTimer -= dt;
      if (this.shopTimer <= 0) {
        if (this.shop) {
          game.funds += this.shop.pay;
          game.pushText(this.shop.x, this.y, `+${this.shop.pay}`, '#f2c14e');
        }
        this.patience = this.maxPatience;
        this.shop = null;
        this.state = 'walk';
      }
      return;
    }

    if (this.state === 'toStore') {
      this.waiting = false;
      this.patience -= dt * CFG.TD.moveDrain;
      const s = this.shop;
      if (!s || !game.hasShop(s)) {
        this.shop = null;
        this.state = 'walk';
        return;
      }
      const doorY = s.side === 'north' ? Network.roadY - CFG.HALF : Network.roadY + CFG.HALF;
      if (this.stepToward(s.x, doorY, this.speed * dt)) {
        this.state = 'inside';
        this.shopTimer = s.dwell;
        this.patience = this.maxPatience;
      }
      return;
    }

    if (this.waiting) this.wait += dt;
    this.patience -= dt * (this.waiting ? CFG.TD.waitDrain : CFG.TD.moveDrain);
    this.waiting = false;

    const seg = this.segs[this.idx];
    if (!seg) {
      this.done = true;
      return;
    }

    if (seg.type === 'walk' && !this.crossing) {
      const walkN = Network.roadY - CFG.WALK_OFF;
      const walkS = Network.roadY + CFG.WALK_OFF;
      for (const s of game.stores) {
        if (this.checkedStores.has(s.id)) continue;
        const line = s.side === 'north' ? walkN : walkS;
        if (Math.abs(this.y - line) > 10) continue;
        if (Math.abs(this.x - s.x) > (s.w || CFG.STORE.w) / 2 + 4) continue;
        this.checkedStores.add(s.id);
        if (Math.random() < s.chance) {
          this.shop = s;
          this.state = 'toStore';
          return;
        }
      }
    }

    if (seg.type === 'cross' && !this.crossing) {
      const h = game.headForMove(seg.head);
      if (h && h.phase(game.time) === 'green' &&
          h.remaining(game.time) >= CFG.TD.pedStartGreen) {
        this.crossing = true;
        this.crossHead = seg.head;
        this.state = 'cross';
      } else {
        this.waiting = true;
        this.state = 'wait';
        return;
      }
    }

    if (seg.type === 'walk') {
      this.state = 'walk';
      this.crossHead = null;
    }

    if (this.stepToward(seg.x, seg.y, this.speed * dt)) {
      this.idx++;
      this.crossing = false;
      this.crossHead = null;
      this.state = 'walk';
      if (this.idx >= this.segs.length) this.done = true;
    }
  }
}
