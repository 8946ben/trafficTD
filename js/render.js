'use strict';

/* ============================================================
   渲染层
   ============================================================ */

const DPR = Math.min(2, window.devicePixelRatio || 1);

const PAL = {
  ground: '#dfe7ec',
  block: '#e9eff3',
  park: '#d4e6cf',
  tree: '#a8c9a1',
  treeDark: '#8fb98c',
  sidewalk: '#c5cfd6',
  curb: '#a9b4bb',
  asphalt: '#4b545c',
  box: '#545e66',
  bike: '#3e6f65',
  center: '#f6cf64',
  edge: 'rgba(255,255,255,.55)',
  cross: '#f1f6f9',
  bldShadow: 'rgba(52,74,88,.16)',
  bldWin: 'rgba(86,110,126,.22)'
};

const LIGHT = {
  green: '#3ddc97',
  yellow: '#ffd166',
  red: '#ef5b5b',
  off: '#2a343d'
};

const MOVE_LABEL = { ns: '纵', ew: '横', turn: '转', pedns: '人纵', pedew: '人横', crossing: '人' };

function rr(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

/* ---------------- 静态底图 ---------------- */
function drawBlock(g, b) {
  g.fillStyle = PAL.block;
  rr(g, b.x + 3, b.y + 3, b.w - 6, b.h - 6, 5);
  g.fill();

  if (b.park) {
    g.fillStyle = PAL.park;
    rr(g, b.x + 3, b.y + 3, b.w - 6, b.h - 6, 5);
    g.fill();
    for (const t of b.trees) {
      g.fillStyle = PAL.treeDark;
      g.beginPath(); g.arc(t.x + 1.5, t.y + 2, t.r, 0, Math.PI * 2); g.fill();
      g.fillStyle = PAL.tree;
      g.beginPath(); g.arc(t.x, t.y, t.r, 0, Math.PI * 2); g.fill();
    }
    return;
  }

  for (const bl of b.buildings) {
    g.fillStyle = PAL.bldShadow;
    rr(g, bl.x + 3, bl.y + 4, bl.w, bl.h, 4);
    g.fill();
    g.fillStyle = bl.color;
    rr(g, bl.x, bl.y, bl.w, bl.h, 4);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.lineWidth = 1;
    rr(g, bl.x + 0.5, bl.y + 0.5, bl.w - 1, bl.h - 1, 4);
    g.stroke();

    if (bl.win && bl.w > 26 && bl.h > 22) {
      g.fillStyle = PAL.bldWin;
      const cols = Math.min(3, Math.max(1, Math.floor(bl.w / 20)));
      const rows = Math.min(2, Math.max(1, Math.floor(bl.h / 20)));
      const cw = (bl.w - 12) / cols;
      const ch = (bl.h - 12) / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          g.fillRect(bl.x + 6 + c * cw + cw * 0.18, bl.y + 6 + r * ch + ch * 0.2,
            Math.min(7, cw * 0.5), Math.min(6, ch * 0.4));
        }
      }
    }
  }
}

function drawRoad(g, axis, coord) {
  g.fillStyle = PAL.sidewalk;
  if (axis === 'H') g.fillRect(0, coord - CFG.HALF, CFG.W, CFG.HALF * 2);
  else g.fillRect(coord - CFG.HALF, 0, CFG.HALF * 2, CFG.H);

  g.fillStyle = PAL.curb;
  if (axis === 'H') {
    g.fillRect(0, coord - CFG.HALF, CFG.W, 1.2);
    g.fillRect(0, coord + CFG.HALF - 1.2, CFG.W, 1.2);
  } else {
    g.fillRect(coord - CFG.HALF, 0, 1.2, CFG.H);
    g.fillRect(coord + CFG.HALF - 1.2, 0, 1.2, CFG.H);
  }

  g.fillStyle = PAL.asphalt;
  if (axis === 'H') g.fillRect(0, coord - CFG.ASPHALT, CFG.W, CFG.ASPHALT * 2);
  else g.fillRect(coord - CFG.ASPHALT, 0, CFG.ASPHALT * 2, CFG.H);

  g.fillStyle = PAL.bike;
  if (axis === 'H') {
    g.fillRect(0, coord - CFG.ASPHALT, CFG.W, CFG.BIKE_W);
    g.fillRect(0, coord + CFG.ASPHALT - CFG.BIKE_W, CFG.W, CFG.BIKE_W);
  } else {
    g.fillRect(coord - CFG.ASPHALT, 0, CFG.BIKE_W, CFG.H);
    g.fillRect(coord + CFG.ASPHALT - CFG.BIKE_W, 0, CFG.BIKE_W, CFG.H);
  }
}

function drawZebra(g, x0, y0, x1, y1, verticalBars) {
  g.fillStyle = PAL.cross;
  g.globalAlpha = 0.88;
  if (verticalBars) {
    for (let x = x0; x < x1; x += 8) g.fillRect(x, y0, 4.4, y1 - y0);
  } else {
    for (let y = y0; y < y1; y += 8) g.fillRect(x0, y, x1 - x0, 4.4);
  }
  g.globalAlpha = 1;
}

function buildStaticMap() {
  const cv = document.createElement('canvas');
  cv.width = CFG.W * DPR;
  cv.height = CFG.H * DPR;
  const g = cv.getContext('2d');
  g.setTransform(DPR, 0, 0, DPR, 0, 0);

  g.fillStyle = PAL.ground;
  g.fillRect(0, 0, CFG.W, CFG.H);
  for (const b of Network.blocks) drawBlock(g, b);

  if (Network.layout === 'single') {
    const y = Network.roadY;
    drawRoad(g, 'H', y);

    g.strokeStyle = PAL.center;
    g.lineWidth = 1.5;
    g.setLineDash([10, 10]);
    g.beginPath(); g.moveTo(0, y); g.lineTo(CFG.W, y); g.stroke();
    g.setLineDash([]);

    g.strokeStyle = PAL.edge;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, y - CFG.CAR_W); g.lineTo(CFG.W, y - CFG.CAR_W); g.stroke();
    g.beginPath(); g.moveTo(0, y + CFG.CAR_W); g.lineTo(CFG.W, y + CFG.CAR_W); g.stroke();

  } else if (Network.layout === 'cross') {
    const y = Network.roadY, x = Network.cross.x;
    drawRoad(g, 'H', y);
    drawRoad(g, 'V', x);

    g.strokeStyle = PAL.center;
    g.lineWidth = 1.5;
    g.setLineDash([10, 10]);
    g.beginPath(); g.moveTo(0, y); g.lineTo(CFG.W, y); g.stroke();
    g.beginPath(); g.moveTo(x, 0); g.lineTo(x, CFG.H); g.stroke();
    g.setLineDash([]);

    g.strokeStyle = PAL.edge;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, y - CFG.CAR_W); g.lineTo(CFG.W, y - CFG.CAR_W); g.stroke();
    g.beginPath(); g.moveTo(0, y + CFG.CAR_W); g.lineTo(CFG.W, y + CFG.CAR_W); g.stroke();
    g.beginPath(); g.moveTo(x - CFG.CAR_W, 0); g.lineTo(x - CFG.CAR_W, CFG.H); g.stroke();
    g.beginPath(); g.moveTo(x + CFG.CAR_W, 0); g.lineTo(x + CFG.CAR_W, CFG.H); g.stroke();

    g.fillStyle = PAL.box;
    g.fillRect(x - CFG.HALF, y - CFG.HALF, CFG.HALF * 2, CFG.HALF * 2);

    const northY = y - CFG.HALF + 4;
    const southY = y + CFG.HALF - 4;
    const westX = x - CFG.HALF + 4;
    const eastX = x + CFG.HALF - 4;
    drawZebra(g, westX, northY - 5, eastX, northY + 5, true);
    drawZebra(g, westX, southY - 5, eastX, southY + 5, true);
    drawZebra(g, westX - 5, northY, westX + 5, southY, false);
    drawZebra(g, eastX - 5, northY, eastX + 5, southY, false);

  } else {
    for (const y of CFG.IY) drawRoad(g, 'H', y);
    for (const x of CFG.IX) drawRoad(g, 'V', x);

    g.strokeStyle = PAL.center;
    g.lineWidth = 1.5;
    g.setLineDash([10, 10]);
    for (const y of CFG.IY) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(CFG.W, y); g.stroke();
    }
    for (const x of CFG.IX) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, CFG.H); g.stroke();
    }
    g.setLineDash([]);

    g.strokeStyle = PAL.edge;
    g.lineWidth = 1;
    for (const y of CFG.IY) {
      g.beginPath(); g.moveTo(0, y - CFG.CAR_W); g.lineTo(CFG.W, y - CFG.CAR_W); g.stroke();
      g.beginPath(); g.moveTo(0, y + CFG.CAR_W); g.lineTo(CFG.W, y + CFG.CAR_W); g.stroke();
    }
    for (const x of CFG.IX) {
      g.beginPath(); g.moveTo(x - CFG.CAR_W, 0); g.lineTo(x - CFG.CAR_W, CFG.H); g.stroke();
      g.beginPath(); g.moveTo(x + CFG.CAR_W, 0); g.lineTo(x + CFG.CAR_W, CFG.H); g.stroke();
    }

    for (const y of CFG.IY) {
      for (const x of CFG.IX) {
        g.fillStyle = PAL.box;
        g.fillRect(x - CFG.HALF, y - CFG.HALF, CFG.HALF * 2, CFG.HALF * 2);
      }
    }

    for (const y of CFG.IY) {
      for (const x of CFG.IX) {
        const a = CFG.ASPHALT;
        drawZebra(g, x - a, y - CFG.CROSS_OFF - CFG.CROSS_W / 2, x + a, y - CFG.CROSS_OFF + CFG.CROSS_W / 2, true);
        drawZebra(g, x - a, y + CFG.CROSS_OFF - CFG.CROSS_W / 2, x + a, y + CFG.CROSS_OFF + CFG.CROSS_W / 2, true);
        drawZebra(g, x + CFG.CROSS_OFF - CFG.CROSS_W / 2, y - a, x + CFG.CROSS_OFF + CFG.CROSS_W / 2, y + a, false);
        drawZebra(g, x - CFG.CROSS_OFF - CFG.CROSS_W / 2, y - a, x - CFG.CROSS_OFF + CFG.CROSS_W / 2, y + a, false);
      }
    }
  }

  const edgeGrad = g.createLinearGradient(0, 0, 0, CFG.H);
  edgeGrad.addColorStop(0, 'rgba(12,17,22,.10)');
  edgeGrad.addColorStop(0.12, 'rgba(12,17,22,0)');
  edgeGrad.addColorStop(0.88, 'rgba(12,17,22,0)');
  edgeGrad.addColorStop(1, 'rgba(12,17,22,.10)');
  g.fillStyle = edgeGrad;
  g.fillRect(0, 0, CFG.W, CFG.H);

  return cv;
}

/* ---------------- 信号 ---------------- */
function drawStopLine(ctx, x1, y1, x2, y2, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width || 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.lineCap = 'butt';
}

const phaseColor = (c) => c === 'green' ? LIGHT.green : c === 'yellow' ? LIGHT.yellow : LIGHT.red;

function drawHeadBadge(ctx, head, selected, hovered) {
  const bx = head.badgeX, by = head.badgeY;
  const ph = head.phase(gameTime);
  const color = phaseColor(ph);

  ctx.fillStyle = selected ? 'rgba(26,36,44,.98)' : 'rgba(20,28,35,.92)';
  rr(ctx, bx, by, 24, 34, 7);
  ctx.fill();
  ctx.strokeStyle = selected ? 'rgba(242,193,78,.95)' : hovered ? 'rgba(255,255,255,.5)' : 'rgba(255,255,255,.14)';
  ctx.lineWidth = selected ? 1.8 : 1;
  ctx.stroke();

  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 7;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(bx + 12, by + 11, 6.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = 'rgba(214,230,240,.92)';
  ctx.font = '600 9px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(head.label || MOVE_LABEL[head.move] || '', bx + 12, by + 29);
  ctx.textAlign = 'start';

  // 灯头旁的相位倒计时
  const tl = head.timeLeft(gameTime);
  const mark = tl.phase === 'red' ? '红' : tl.phase === 'yellow' ? '黄' : '绿';
  const txt = `${mark} ${Math.max(0, Math.ceil(tl.sec))}s`;
  const cy = by + 17;
  ctx.save();
  ctx.font = '700 13px "Segoe UI","Microsoft YaHei",sans-serif';
  const tw = ctx.measureText(txt).width;
  ctx.fillStyle = 'rgba(8,13,18,.76)';
  rr(ctx, bx - 13 - tw, cy - 9, tw + 12, 18, 6);
  ctx.fill();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = phaseColor(tl.phase);
  ctx.fillText(txt, bx - 7, cy);
  ctx.restore();
  ctx.textAlign = 'start';
}

function drawIntersectionSignals(ctx, game, site) {
  const heads = game.headsAt(site.ix, site.iy);
  const ns = heads.find(h => h.move === 'ns');
  const ew = heads.find(h => h.move === 'ew');
  const x = site.x, y = site.y;

  const neutral = 'rgba(240,246,250,.55)';
  const cEW = ew ? phaseColor(ew.phase(game.time)) : neutral;
  const cNS = ns ? phaseColor(ns.phase(game.time)) : neutral;

  drawStopLine(ctx, x - CFG.STOP_OFF, y + 1, x - CFG.STOP_OFF, y + CFG.ASPHALT, cEW);
  drawStopLine(ctx, x + CFG.STOP_OFF, y - 1, x + CFG.STOP_OFF, y - CFG.ASPHALT, cEW);
  drawStopLine(ctx, x + 1, y + CFG.STOP_OFF, x + CFG.ASPHALT, y + CFG.STOP_OFF, cNS);
  drawStopLine(ctx, x - 1, y - CFG.STOP_OFF, x - CFG.ASPHALT, y - CFG.STOP_OFF, cNS);

  for (const h of heads) {
    drawHeadBadge(ctx, h, game.selectedHead === h.id, game.hoverHead === h.id);
  }
}

function drawCrossSignals(ctx, game) {
  const x = Network.cross.x, y = Network.cross.y;
  const ew = game.headForMove('ew');
  const ns = game.headForMove('ns');
  const cEW = ew ? phaseColor(ew.phase(game.time)) : 'rgba(240,246,250,.55)';
  const cNS = ns ? phaseColor(ns.phase(game.time)) : 'rgba(240,246,250,.55)';

  drawStopLine(ctx, x - CFG.STOP_OFF, y + 1, x - CFG.STOP_OFF, y + CFG.ASPHALT, cEW);
  drawStopLine(ctx, x + CFG.STOP_OFF, y - 1, x + CFG.STOP_OFF, y - CFG.ASPHALT, cEW);
  drawStopLine(ctx, x + 1, y + CFG.STOP_OFF, x + CFG.ASPHALT, y + CFG.STOP_OFF, cNS);
  drawStopLine(ctx, x - 1, y - CFG.STOP_OFF, x - CFG.ASPHALT, y - CFG.STOP_OFF, cNS);

  for (const h of game.signals) {
    if (h.kind === 'intersection') {
      drawHeadBadge(ctx, h, game.selectedHead === h.id, game.hoverHead === h.id);
    }
  }

  if (game.level.buildHeads) {
    for (const move of CROSS_HEAD_MOVES) {
      if (game.headForMove(move)) continue;
      const s = game.crossSlotPos(move);
      if (!s) continue;
      const hov = game.hoverSlot === move;
      ctx.save();
      ctx.fillStyle = 'rgba(20,28,35,.32)';
      rr(ctx, s.x, s.y, 24, 34, 7);
      ctx.fill();
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = hov ? 1.8 : 1.2;
      ctx.strokeStyle = hov ? 'rgba(242,193,78,.95)' : 'rgba(255,255,255,.45)';
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.textAlign = 'center';
      ctx.fillStyle = hov ? '#f6edcf' : 'rgba(214,230,240,.82)';
      ctx.font = '700 14px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.fillText('+', s.x + 12, s.y + 16);
      ctx.font = '600 8px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.fillText(CROSS_HEAD_LABEL[move] || '', s.x + 12, s.y + 28);
      ctx.fillStyle = 'rgba(242,193,78,.9)';
      ctx.fillText(String(game.level.headCost || 0), s.x + 12, s.y + 44);
      ctx.restore();
    }
  }

  if (game.conflicts > 0) {
    ctx.strokeStyle = 'rgba(240,104,107,.9)';
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 5]);
    rr(ctx, x - CFG.HALF - 10, y - CFG.HALF - 10, CFG.HALF * 2 + 20, CFG.HALF * 2 + 20, 8);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(240,104,107,.95)';
    ctx.font = '700 11px "Segoe UI","Microsoft YaHei",sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('信号冲突', x, y - CFG.HALF - 20);
    ctx.textAlign = 'start';
  }
}

function drawCrossing(ctx, game, head) {
  const x = head.x;
  const y = Network.roadY;

  // 建造后才出现的人行横道
  ctx.fillStyle = PAL.cross;
  ctx.globalAlpha = 0.9;
  for (let yy = y - CFG.ASPHALT; yy < y + CFG.ASPHALT; yy += 8) {
    ctx.fillRect(x - CFG.CROSS_W / 2, yy, CFG.CROSS_W, 4.4);
  }
  ctx.globalAlpha = 1;

  const ph = head.phase(game.time);
  const carGo = ph === 'red';
  const c = carGo ? LIGHT.green : ph === 'yellow' ? LIGHT.yellow : LIGHT.red;
  drawStopLine(ctx, x - CFG.XING_STOP, y + 1, x - CFG.XING_STOP, y + CFG.ASPHALT, c);
  drawStopLine(ctx, x + CFG.XING_STOP, y - 1, x + CFG.XING_STOP, y - CFG.ASPHALT, c);

  ctx.strokeStyle = 'rgba(48,60,68,.55)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(head.badgeX + 12, head.badgeY + 34);
  ctx.lineTo(head.badgeX + 12, y - CFG.HALF + 2);
  ctx.stroke();
  ctx.lineCap = 'butt';

  drawHeadBadge(ctx, head, game.selectedHead === head.id, game.hoverHead === head.id);
}

/* ---------------- 交通参与者 ---------------- */
function drawVehicle(ctx, v, at) {
  const p = at || v.pos();
  const len = v.kind === 'car' ? CFG.CAR_LEN : CFG.BIKE_LEN;
  const wid = v.kind === 'car' ? CFG.CAR_BODY_W : 5;

  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.angle);
  ctx.translate(-len / 2, 0);

  if (v.kind === 'car') {
    ctx.fillStyle = 'rgba(20,32,40,.22)';
    rr(ctx, -len / 2 + 1, -wid / 2 + 2, len, wid, 3);
    ctx.fill();
    ctx.fillStyle = v.color;
    rr(ctx, -len / 2, -wid / 2, len, wid, 3);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.30)';
    rr(ctx, -len * 0.16, -wid / 2 + 1.2, len * 0.38, wid - 2.4, 1.6);
    ctx.fill();
    ctx.fillStyle = 'rgba(18,30,40,.42)';
    rr(ctx, len * 0.18, -wid / 2 + 1.4, len * 0.16, wid - 2.8, 1.2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,245,200,.85)';
    ctx.fillRect(len / 2 - 1.2, -wid / 2 + 0.8, 1.2, 2);
    ctx.fillRect(len / 2 - 1.2, wid / 2 - 2.8, 1.2, 2);
  } else {
    ctx.fillStyle = 'rgba(20,32,40,.18)';
    rr(ctx, -len / 2 + 1, -wid / 2 + 1.5, len, wid, 2);
    ctx.fill();
    ctx.fillStyle = '#35b9a6';
    rr(ctx, -len / 2, -wid / 2, len, wid, 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.beginPath();
    ctx.arc(len * 0.12, 0, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPed(ctx, ped, t) {
  const p = ped.pos();

  if (ped.waiting) {
    const pulse = 0.5 + 0.5 * Math.sin(t * 5 + p.x * 0.1);
    ctx.strokeStyle = `rgba(240,160,70,${0.18 + pulse * 0.3})`;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6 + pulse * 1.6, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (ped.riding) {
    ctx.strokeStyle = '#2f8f86';
    ctx.fillStyle = '#2f8f86';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(p.x - 3.8, p.y + 3.4, 2.3, 0, Math.PI * 2);
    ctx.arc(p.x + 3.8, p.y + 3.4, 2.3, 0, Math.PI * 2);
    ctx.stroke();
    rr(ctx, p.x - 4.6, p.y + 1.6, 9.2, 1.8, 0.9);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(p.x - 3.8, p.y + 3.4);
    ctx.lineTo(p.x, p.y + 0.6);
    ctx.lineTo(p.x + 3.8, p.y + 3.4);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(30,42,50,.3)';
  ctx.beginPath();
  ctx.arc(p.x + 0.8, p.y + 1.2, 3.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = ped.hue % 2 ? '#f08a3c' : '#e8792f';
  ctx.beginPath();
  ctx.arc(p.x, p.y, 3.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.92)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/* ---------------- 主渲染 ---------------- */
let gameTime = 0;

/* ---------------- 塔防标记 / 耐心条 / 飘字 ---------------- */
function drawOffice(ctx, r, label) {
  ctx.fillStyle = 'rgba(60,80,95,.22)';
  rr(ctx, r.x + 3, r.y + 4, r.w, r.h, 8);
  ctx.fill();
  ctx.fillStyle = '#cfdde7';
  rr(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(86,118,140,.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#5b7d92';
  rr(ctx, r.x + 37, r.y + 70, 16, 30, 3);
  ctx.fill();
  ctx.fillStyle = '#3f5d70';
  ctx.font = '600 10.5px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, r.x + r.w / 2, r.y + 17);
  ctx.textAlign = 'start';
}

function drawHome(ctx, r) {
  ctx.fillStyle = 'rgba(60,80,95,.22)';
  rr(ctx, r.x + 3, r.y + 4, r.w, r.h, 8);
  ctx.fill();
  ctx.fillStyle = '#e9cba7';
  rr(ctx, r.x, r.y, r.w, r.h, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(160,116,66,.7)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = '#8a5c2f';
  rr(ctx, r.x + 37, r.y, 16, 30, 3);
  ctx.fill();
  if (r.y < Network.roadY) {
    rr(ctx, r.x + 37, r.y + r.h - 30, 16, 30, 3);
    ctx.fill();
  }
  ctx.fillStyle = '#6b4a25';
  ctx.font = '600 10.5px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('居民楼', r.x + r.w / 2, r.y + 52);
  ctx.textAlign = 'start';
}

function drawMarkers(ctx, game) {
  const officeLabel = Network.offices.length > 1 ? '写字楼' : '写字楼 · 行人刷新';
  Network.offices.forEach((_, i) => drawOffice(ctx, Network.markerRect('office', i), officeLabel));
  Network.homes.forEach((_, i) => drawHome(ctx, Network.markerRect('home', i)));
}

function drawStore(ctx, s) {
  const r = game.storeRect(s);
  const north = s.side === 'north';

  ctx.fillStyle = 'rgba(30,40,48,.18)';
  rr(ctx, r.x + 2, r.y + 3, r.w, r.h, 3);
  ctx.fill();

  ctx.fillStyle = '#f4e7c9';
  rr(ctx, r.x, r.y, r.w, r.h, 3);
  ctx.fill();
  ctx.strokeStyle = '#b08a55';
  ctx.lineWidth = 1;
  ctx.stroke();

  const n = 6, sw = r.w / n;
  const ay = north ? r.y + r.h - 4 : r.y;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? '#e2793a' : '#f7f3e9';
    ctx.fillRect(r.x + i * sw, ay, sw, 4);
  }

  ctx.fillStyle = 'rgba(120,96,60,.55)';
  rr(ctx, r.x + r.w / 2 - 2.5, north ? r.y + 3 : r.y + 7, 5, 5, 1);
  ctx.fill();

  ctx.fillStyle = '#6b5436';
  ctx.font = '600 7.5px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('便利店', r.x + r.w / 2, north ? r.y + 8 : r.y + 12);
  ctx.textAlign = 'start';
}

function drawBikeStation(ctx, k) {
  const r = game.bikeRect(k);
  const north = k.side === 'north';

  ctx.fillStyle = 'rgba(30,40,48,.16)';
  rr(ctx, r.x + 2, r.y + 2, r.w, r.h, 3);
  ctx.fill();

  ctx.fillStyle = '#d8ece7';
  rr(ctx, r.x, r.y, r.w, r.h, 3);
  ctx.fill();
  ctx.strokeStyle = '#4f8f86';
  ctx.lineWidth = 1;
  ctx.stroke();

  for (let i = 0; i < 3; i++) {
    const cx = r.x + 6 + i * 9;
    const cy = r.y + (north ? 6 : 6);
    ctx.strokeStyle = '#2f8f86';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(cx - 2, cy + 2, 2, 0, Math.PI * 2);
    ctx.arc(cx + 2, cy + 2, 2, 0, Math.PI * 2);
    ctx.moveTo(cx - 2, cy + 2);
    ctx.lineTo(cx, cy - 1);
    ctx.lineTo(cx + 2, cy + 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#2f8f86';
  ctx.font = '600 7px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('单车', r.x + r.w / 2, r.y + (north ? 12 : 12));
  ctx.textAlign = 'start';
}

function drawMall(ctx, m) {
  const r = game.storeRect(m);
  const north = m.side === 'north';

  ctx.fillStyle = 'rgba(30,40,48,.20)';
  rr(ctx, r.x + 2, r.y + 3, r.w, r.h, 3);
  ctx.fill();

  ctx.fillStyle = '#e9ecf2';
  rr(ctx, r.x, r.y, r.w, r.h, 4);
  ctx.fill();
  ctx.strokeStyle = '#6d7d99';
  ctx.lineWidth = 1;
  ctx.stroke();

  const n = 8, sw = r.w / n;
  const ay = north ? r.y + r.h - 4 : r.y;
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = i % 2 ? '#4f76b8' : '#f6f8fb';
    ctx.fillRect(r.x + i * sw, ay, sw, 4);
  }

  ctx.fillStyle = 'rgba(74,96,126,.65)';
  rr(ctx, r.x + 8, north ? r.y + 4 : r.y + 7, 6, 5, 1);
  ctx.fill();
  rr(ctx, r.x + r.w - 14, north ? r.y + 4 : r.y + 7, 6, 5, 1);
  ctx.fill();

  ctx.fillStyle = m.acceptsCars ? '#2f5f9e' : '#3f5477';
  ctx.font = '700 8px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(m.acceptsCars ? '商场·车' : '商场', r.x + r.w / 2, north ? r.y + 8 : r.y + 12);
  ctx.textAlign = 'start';

  if (m.acceptsCars) {
    ctx.fillStyle = '#3b6fb0';
    ctx.fillRect(r.x + r.w / 2 - 5, north ? r.y + r.h - 0.5 : r.y - 1.5, 10, 2);
  }
}

function drawBridge(ctx, b) {
  const x = b.x, y = Network.roadY;
  const top = y - CFG.HALF - 6;
  const bot = y + CFG.HALF + 6;

  ctx.fillStyle = 'rgba(18,28,36,.20)';
  rr(ctx, x - 8 + 3, top + 4, 16, bot - top, 4);
  ctx.fill();

  ctx.fillStyle = '#d7d4c6';
  rr(ctx, x - 8, top, 16, bot - top, 4);
  ctx.fill();
  ctx.strokeStyle = '#8b9489';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.strokeStyle = '#7f8a80';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(x - 5.5, top + 4);
  ctx.lineTo(x - 5.5, bot - 4);
  ctx.moveTo(x + 5.5, top + 4);
  ctx.lineTo(x + 5.5, bot - 4);
  ctx.stroke();

  ctx.fillStyle = '#c3c2b4';
  rr(ctx, x - 12, top - 4, 24, 14, 3);
  ctx.fill();
  rr(ctx, x - 12, bot - 10, 24, 14, 3);
  ctx.fill();

  ctx.strokeStyle = 'rgba(90,100,92,.55)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(x - 10, top - 1 + i * 3);
    ctx.lineTo(x + 10, top - 1 + i * 3);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 10, bot - 9 + i * 3);
    ctx.lineTo(x + 10, bot - 9 + i * 3);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(40,52,44,.8)';
  ctx.font = '600 9px "Segoe UI","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('天桥', x, top - 8);
  ctx.textAlign = 'start';
}

function drawPatienceBar(ctx, a, yOff, at) {
  if (!a.maxPatience) return;
  const p = at || a.pos();
  const ratio = Math.max(0, Math.min(1, a.patience / a.maxPatience));
  const w = 16, h = 2.6;
  const x = p.x - w / 2, y = p.y - yOff;
  ctx.fillStyle = 'rgba(10,16,22,.55)';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = ratio > 0.55 ? '#57dfa6' : ratio > 0.25 ? '#f2c14e' : '#f0686b';
  ctx.fillRect(x, y, w * ratio, h);
}

function drawTexts(ctx, game) {
  ctx.textAlign = 'center';
  ctx.font = '700 12px "Segoe UI","Microsoft YaHei",sans-serif';
  for (const t of game.texts) {
    ctx.globalAlpha = Math.max(0, 1 - t.age / 1.4);
    ctx.fillStyle = t.color;
    ctx.fillText(t.txt, t.x, t.y - 10 - t.age * 22);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
}

function drawScene(ctx, game) {
  gameTime = game.time;
  game.layoutHeads();

  ctx.clearRect(0, 0, CFG.W, CFG.H);
  if (game.staticMap) {
    ctx.drawImage(game.staticMap, 0, 0, CFG.W, CFG.H);
  } else {
    ctx.fillStyle = PAL.ground;
    ctx.fillRect(0, 0, CFG.W, CFG.H);
  }

  drawMarkers(ctx, game);
  for (const s of game.stores) drawStore(ctx, s);
  for (const m of game.malls) drawMall(ctx, m);
  for (const k of game.bikeStations) drawBikeStation(ctx, k);
  if (Network.layout === 'cross') {
    drawCrossSignals(ctx, game);
  } else {
    for (const h of game.signals) {
      if (h.kind === 'crossing') drawCrossing(ctx, game, h);
    }
  }

  for (const ped of game.peds) {
    if (ped.onBridge || ped.state === 'inside') continue;
    drawPed(ctx, ped, game.time);
    drawPatienceBar(ctx, ped, 8);
  }
  for (const v of game.vehicles) {
    const dp = v.drawPos();
    drawVehicle(ctx, v, dp);
    drawPatienceBar(ctx, v, 13, dp);
  }
  for (const b of game.bridges) drawBridge(ctx, b);
  for (const ped of game.peds) {
    if (!ped.onBridge || ped.state === 'inside') continue;
    drawPed(ctx, ped, game.time);
    drawPatienceBar(ctx, ped, 8);
  }

  drawTexts(ctx, game);

  // 选中灯头的金色指示环
  const sel = game.signals.find(h => h.id === game.selectedHead);
  if (sel) {
    ctx.strokeStyle = 'rgba(242,193,78,.95)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    rr(ctx, sel.badgeX - 5, sel.badgeY - 5, 34, 44, 9);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
