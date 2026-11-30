'use strict';

/* ============================================================
   信号灯头（SignalHead）
   - 每个灯头只控制一种流向：纵向直行 / 横向直行 / 转向 / 行人
   - 独立配时：绿灯 1–999s，可设起始时刻
   - 周期 = max(60s, 绿灯 + 黄灯 + 1s)，绿灯窗口末 3 秒为黄灯
   ============================================================ */

class SignalHead {
  constructor(def) {
    this.id = def.id;
    this.kind = def.kind;          // 'vehicle' | 'ped' | 'crossing'
    this.move = def.move;          // 'ns' | 'ew' | 'turn' | 'ped' | 'crossing'
    this.loc = def.loc;            // {type:'c',x}
    this.x = def.x !== undefined ? def.x : def.anchorX;
    this.anchorX = def.anchorX;
    this.anchorY = def.anchorY;
    this.badgeX = def.badgeX || 0;
    this.badgeY = def.badgeY || 0;
    this.hitX = def.hitX || 0;
    this.hitY = def.hitY || 0;
    this.hitR = def.hitR || 16;
    this.green = def.green;
    this.start = def.start;
    this.label = def.label;
    this.yellow = 3;
  }

  get cycle() {
    return Math.max(CFG.SIGNAL_CYCLE, this.green + this.yellow + 1);
  }

  local(t) {
    return (((t - this.start) % this.cycle) + this.cycle) % this.cycle;
  }

  phase(t) {
    const l = this.local(t);
    if (l < this.green) return 'green';
    if (l < this.green + this.yellow) return 'yellow';
    return 'red';
  }

  remaining(t) {
    const l = this.local(t);
    if (l < this.green) return this.green - l;
    if (l < this.green + this.yellow) return this.green + this.yellow - l;
    return 0;
  }

  timeLeft(t) {
    const l = this.local(t);
    if (l < this.green) return { phase: 'green', sec: this.green - l };
    if (l < this.green + this.yellow) return { phase: 'yellow', sec: this.green + this.yellow - l };
    return { phase: 'red', sec: this.cycle - l };
  }
}
