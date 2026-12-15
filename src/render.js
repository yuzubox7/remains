// REMAINS — presentation. Canvas 2D only; no DOM assumptions beyond a 2D context.
import { COLS, ROWS, FLOOR, RUBBLE, tileAt, LANCER_DASH, SHATTER_RANGE } from './engine.js';

export const PALETTE = {
  bg0: '#080a0f',
  bg1: '#0d1017',
  floor: '#11151d',
  floorEdge: 'rgba(150,180,230,0.055)',
  gridDot: 'rgba(160,190,240,0.10)',
  stone: '#252a35',
  stoneLit: '#333a48',
  bone: '#e6dfcc',
  boneDim: '#9b9382',
  rust: '#c1502e',
  rustDark: '#7d2f1f',
  cyan: '#7fe3d4',
  cyanDim: 'rgba(127,227,212,0.35)',
  magenta: '#d853a0',
  moss: '#8fb06a',
  maroon: '#8c332c',
  ink: '#05070a',
};

export function layout(w, h) {
  const side = Math.min(48, w * 0.045);
  const top = Math.min(68, h * 0.12);
  const bottom = Math.min(62, h * 0.11);
  const tile = Math.floor(Math.min((w - side * 2) / COLS, (h - top - bottom) / ROWS));
  const boardW = tile * COLS, boardH = tile * ROWS;
  return {
    w, h, tile,
    ox: Math.round((w - boardW) / 2),
    oy: Math.round(top + (h - top - bottom - boardH) / 2),
  };
}

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function rgba(hex, a) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) ^ 0x5bf03635;
  h = (h ^ (h >>> 13)) * 1274126177;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function poly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
}

// ---------------------------------------------------------------- background

export function drawBackground(ctx, view, t) {
  const { w, h, ox, oy, tile } = view;
  const g = ctx.createRadialGradient(w / 2, h * 0.42, tile * 2, w / 2, h * 0.5, Math.max(w, h) * 0.78);
  g.addColorStop(0, '#12161f');
  g.addColorStop(0.55, PALETTE.bg1);
  g.addColorStop(1, PALETTE.bg0);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // cold light leaking from the arena floor
  const rg = ctx.createRadialGradient(w / 2, oy + (tile * ROWS) / 2, tile, w / 2, oy + (tile * ROWS) / 2, tile * 9);
  rg.addColorStop(0, 'rgba(120,170,210,0.055)');
  rg.addColorStop(1, 'rgba(120,170,210,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(ox - tile * 2, oy - tile * 2, tile * (COLS + 4), tile * (ROWS + 4));
}


export function drawDust(ctx, view, t) {
  const { w, h } = view;
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const seed = hash(i, 11);
    const seed2 = hash(i, 29);
    const speed = 6 + seed2 * 16;
    const x = ((seed * w + Math.sin(t / 3200 + i) * 22) % (w + 40)) - 20;
    const y = ((seed2 * h - t / 1000 * speed) % (h + 40) + h + 40) % (h + 40) - 20;
    const a = 0.05 + 0.13 * (0.5 + 0.5 * Math.sin(t / 900 + i));
    ctx.fillStyle = `rgba(190,215,255,${a.toFixed(3)})`;
    const r = 0.9 + seed * 1.6;
    ctx.fillRect(x, y, r, r);
  }
  ctx.restore();
}

export function drawBoard(ctx, state, view, t) {
  const { ox, oy, tile } = view;
  const bw = tile * COLS, bh = tile * ROWS;

  // slab
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = tile * 0.7;
  ctx.shadowOffsetY = tile * 0.25;
  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(ox, oy, bw, bh);
  ctx.restore();

  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const px = ox + x * tile, py = oy + y * tile;
      const n = hash(x, y);
      ctx.fillStyle = PALETTE.floor;
      ctx.fillRect(px, py, tile, tile);
      ctx.fillStyle = `rgba(255,255,255,${(0.004 + n * 0.008).toFixed(4)})`;
      ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
      ctx.strokeStyle = PALETTE.floorEdge;
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1);
      if ((x + y) % 2 === 0) {
        ctx.fillStyle = 'rgba(160,190,240,0.055)';
        ctx.fillRect(px + tile / 2 - 1, py + tile / 2 - 1, 2, 2);
      }
    }
  }

  // border
  ctx.strokeStyle = 'rgba(140,175,220,0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox - 1, oy - 1, bw + 2, bh + 2);
}

// ------------------------------------------------------------------- rubble

function shard(ctx, bx, by, ang, len, wid, fill, edge) {
  const dx = Math.cos(ang), dy = Math.sin(ang);
  const px = -dy, py = dx;
  const tipX = bx + dx * len, tipY = by + dy * len;
  ctx.beginPath();
  ctx.moveTo(bx + px * wid, by + py * wid);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(bx - px * wid * 0.9, by - py * wid * 0.9);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1, wid * 0.32); ctx.stroke(); }
  // inner facet
  ctx.beginPath();
  ctx.moveTo(bx + px * wid * 0.15, by + py * wid * 0.15);
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(bx - px * wid * 0.2, by - py * wid * 0.2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.05)';
  ctx.fill();
}

export function drawRubble(ctx, x, y, view, t, seedX, seedY, scale = 1) {
  const { ox, oy, tile } = view;
  const cx = ox + x * tile + tile / 2;
  const cy = oy + y * tile + tile / 2;
  const r = tile * 0.5;
  const n = hash(seedX ?? x, seedY ?? y);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // shadow pooling under the husk
  const sg = ctx.createRadialGradient(0, r * 0.42, 0, 0, r * 0.42, r * 1.05);
  sg.addColorStop(0, 'rgba(0,0,0,0.62)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.42, r * 1.05, r * 0.44, 0, 0, Math.PI * 2);
  ctx.fill();

  // mound of broken body
  ctx.fillStyle = '#1a1e27';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.3, r * 0.92, r * 0.34, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.9)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // rust ember at the base: what is left of it
  const emberA = 0.18 + 0.07 * Math.sin(t / 900 + n * 9);
  ctx.fillStyle = `rgba(193,80,46,${emberA.toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(n * r * 0.2 - r * 0.1, r * 0.24, r * 0.42, r * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();

  // shards: three or four blades of stone and bone
  const count = 3 + (n > 0.45 ? 1 : 0);
  const base = n * 6.28;
  for (let i = 0; i < count; i++) {
    const ang = -Math.PI / 2 + Math.sin(base + i * 1.9) * 1.15;
    const len = r * (0.95 + hash(i + 1, Math.round(n * 70) + i) * 0.62);
    const wid = r * (0.15 + hash(i + 5, 3) * 0.1);
    const bx = Math.cos(base + i * 2.3) * r * 0.34;
    const by = r * 0.3 + Math.sin(base + i * 1.7) * r * 0.1;
    const lit = i % 2 === 0;
    shard(ctx, bx, by, ang, len, wid, lit ? '#2b313d' : '#232833', lit ? 'rgba(240,233,214,0.72)' : 'rgba(150,164,186,0.5)');
  }

  // a bright bone sliver catching the light
  ctx.save();
  ctx.globalAlpha = 0.8;
  shard(ctx, -r * 0.06, r * 0.26, -Math.PI / 2 - 0.35 + n * 0.4, r * (0.46 + n * 0.3), r * 0.055, PALETTE.bone, null);
  ctx.restore();

  ctx.restore();
}

// ------------------------------------------------------------------ pieces

function glow(ctx, color, blur) {
  ctx.shadowColor = color;
  ctx.shadowBlur = blur;
}

export function drawPlayer(ctx, p, view, t, ap) {
  const { ox, oy, tile } = view;
  const ex = p.ex ?? p.x, ey = p.ey ?? p.y;
  const cx = ox + ex * tile + tile / 2;
  const cy = oy + ey * tile + tile / 2;
  const r = tile * 0.375;
  const breathe = 1 + Math.sin(t / 520) * 0.028;

  ctx.save();
  ctx.translate(cx, cy);

  // ground glow
  const g = ctx.createRadialGradient(0, r * 0.5, 0, 0, r * 0.5, r * 2.4);
  g.addColorStop(0, 'rgba(127,227,212,0.22)');
  g.addColorStop(1, 'rgba(127,227,212,0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, r * 0.55, r * 2.3, r * 1.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // AP ring
  const apFrac = Math.max(0, Math.min(1, ap / 3));
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * apFrac);
  ctx.strokeStyle = rgba(PALETTE.cyan, 0.5);
  ctx.lineWidth = Math.max(1.5, tile * 0.035);
  ctx.stroke();

  ctx.scale(breathe, breathe);
  // body: tall sigil
  ctx.save();
  glow(ctx, PALETTE.cyan, tile * 0.5);
  ctx.fillStyle = PALETTE.bone;
  poly(ctx, [[0, -r * 1.25], [r * 0.72, -r * 0.15], [r * 0.42, r * 0.95], [-r * 0.42, r * 0.95], [-r * 0.72, -r * 0.15]]);
  ctx.fill();
  ctx.restore();

  // inner core
  ctx.fillStyle = PALETTE.cyan;
  poly(ctx, [[0, -r * 0.72], [r * 0.34, 0], [0, r * 0.6], [-r * 0.34, 0]]);
  ctx.fill();

  // slit
  ctx.strokeStyle = 'rgba(8,12,16,0.85)';
  ctx.lineWidth = Math.max(1.4, tile * 0.028);
  ctx.beginPath();
  ctx.moveTo(0, -r * 0.55);
  ctx.lineTo(0, r * 0.42);
  ctx.stroke();
  ctx.restore();
}

export function drawEnemy(ctx, e, view, t) {
  const { ox, oy, tile } = view;
  const ex = e.ex ?? e.x, ey = e.ey ?? e.y;
  const cx = ox + ex * tile + tile / 2;
  const cy = oy + ey * tile + tile / 2;
  const r = tile * 0.35;
  const wob = Math.sin(t / 260 + e.id) * 0.035;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, r * 0.78, r * 0.85, r * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.scale(1 + wob, 1 - wob);

  if (e.type === 'crawler') {
    glow(ctx, rgba(PALETTE.rust, 0.7), tile * 0.35);
    ctx.fillStyle = PALETTE.rust;
    poly(ctx, [[0, -r], [r * 0.95, r * 0.55], [0, r * 0.25], [-r * 0.95, r * 0.55]]);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath(); ctx.arc(-r * 0.26, -r * 0.12, r * 0.12, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(r * 0.26, -r * 0.12, r * 0.12, 0, 7); ctx.fill();
  } else if (e.type === 'lancer') {
    const dir = e.dir || [0, -1];
    ctx.rotate(Math.atan2(dir[1], dir[0]) + Math.PI / 2);
    glow(ctx, rgba(PALETTE.magenta, 0.8), tile * 0.45);
    ctx.fillStyle = PALETTE.magenta;
    poly(ctx, [[0, -r * 1.3], [r * 0.6, r * 0.4], [0, r * 0.1], [-r * 0.6, r * 0.4]]);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(10,10,14,0.7)';
    ctx.lineWidth = Math.max(1, tile * 0.025);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.9); ctx.lineTo(0, r * 0.1);
    ctx.stroke();
  } else if (e.type === 'spitter') {
    glow(ctx, rgba(PALETTE.moss, 0.75), tile * 0.4);
    ctx.fillStyle = PALETTE.moss;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.78, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgba(PALETTE.moss, 0.85);
    ctx.lineWidth = Math.max(1, tile * 0.03);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.15, r * 0.42, t / 900, 0, 7);
    ctx.stroke();
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath(); ctx.arc(0, 0, r * 0.24, 0, 7); ctx.fill();
  } else {
    glow(ctx, rgba(PALETTE.maroon, 0.75), tile * 0.5);
    // slab body
    ctx.fillStyle = PALETTE.maroon;
    poly(ctx, [[-r * 1.05, -r * 0.55], [-r * 0.62, -r * 0.95], [r * 0.62, -r * 0.95], [r * 1.05, -r * 0.55], [r * 0.78, r * 0.85], [-r * 0.78, r * 0.85]]);
    ctx.fill();
    ctx.shadowBlur = 0;
    // horns
    ctx.fillStyle = '#c9c0ab';
    poly(ctx, [[-r * 0.62, -r * 0.9], [-r * 1.25, -r * 1.45], [-r * 0.8, -r * 0.62]]);
    ctx.fill();
    poly(ctx, [[r * 0.62, -r * 0.9], [r * 1.25, -r * 1.45], [r * 0.8, -r * 0.62]]);
    ctx.fill();
    // visor
    ctx.fillStyle = 'rgba(10,10,14,0.85)';
    ctx.fillRect(-r * 0.56, -r * 0.42, r * 1.12, r * 0.26);
    ctx.fillStyle = rgba(PALETTE.rust, 0.95);
    ctx.fillRect(-r * 0.34, -r * 0.36, r * 0.68, r * 0.1);
    // wounds
    if (e.hp < e.maxHp) {
      ctx.strokeStyle = 'rgba(232,226,209,0.55)';
      ctx.lineWidth = Math.max(1, tile * 0.03);
      ctx.beginPath(); ctx.moveTo(-r * 0.45, r * 0.05); ctx.lineTo(r * 0.1, r * 0.35); ctx.lineTo(-r * 0.15, r * 0.8); ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawTelegraphs(ctx, state, view, t) {
  const { ox, oy, tile } = view;
  const pulse = 0.45 + Math.sin(t / 150) * 0.28;
  for (const e of state.enemies) {
    if (e.state !== 'charge' && e.state !== 'aim') continue;
    const cx = ox + e.x * tile + tile / 2;
    const cy = oy + e.y * tile + tile / 2;
    ctx.save();
    if (e.state === 'charge' && e.dir) {
      ctx.strokeStyle = rgba(PALETTE.magenta, pulse);
      ctx.lineWidth = Math.max(2, tile * 0.07);
      ctx.setLineDash([tile * 0.22, tile * 0.16]);
      ctx.lineDashOffset = -(t / 30) % (tile * 0.38);
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + e.dir[0] * tile * LANCER_DASH, cy + e.dir[1] * tile * LANCER_DASH);
      ctx.stroke();
    } else if (e.state === 'aim') {
      const px = ox + state.player.x * tile + tile / 2;
      const py = oy + state.player.y * tile + tile / 2;
      ctx.strokeStyle = rgba(PALETTE.moss, pulse);
      ctx.lineWidth = Math.max(1.5, tile * 0.045);
      ctx.setLineDash([tile * 0.1, tile * 0.14]);
      ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(px, py); ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(px, py, tile * 0.34 + Math.sin(t / 180) * tile * 0.04, 0, 7); ctx.stroke();
    }
    ctx.restore();
  }
}

// ------------------------------------------------------------------- cursor

export function drawHover(ctx, state, view, hover, t) {
  if (!hover || hover.x < 0 || hover.x >= COLS || hover.y < 0 || hover.y >= ROWS) return;
  const { ox, oy, tile } = view;
  const px = ox + hover.x * tile, py = oy + hover.y * tile;
  const enemy = state.enemies.find(e => !e.dead && e.x === hover.x && e.y === hover.y);
  const rubble = tileAt(state, hover.x, hover.y) === RUBBLE;
  const dist = Math.abs(state.player.x - hover.x) + Math.abs(state.player.y - hover.y);
  const adjacent = dist === 1;

  let col = 'rgba(160,190,240,0.35)';
  if (enemy && adjacent) col = rgba(PALETTE.rust, 0.85);
  else if (rubble && dist <= SHATTER_RANGE) col = rgba(PALETTE.bone, 0.6);
  else if (!enemy && !rubble && adjacent) col = rgba(PALETTE.cyan, 0.7);

  ctx.save();
  ctx.strokeStyle = col;
  ctx.lineWidth = Math.max(2, tile * 0.05);
  const inset = tile * 0.06;
  ctx.strokeRect(px + inset, py + inset, tile - inset * 2, tile - inset * 2);
  ctx.restore();
}

// ------------------------------------------------------------------ effects

export function makeParticles(list, x, y, view, opts = {}) {
  const { ox, oy, tile } = view;
  const cx = ox + x * tile + tile / 2, cy = oy + y * tile + tile / 2;
  const n = opts.count ?? 12 * (opts.scale ?? 1);
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = (opts.speed ?? tile * 0.9) * (0.35 + Math.random() * 0.9);
    list.push({
      kind: 'p',
      x: cx, y: cy,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - tile * 0.6,
      life: 1, decay: 1.1 + Math.random() * 0.9,
      size: tile * (0.035 + Math.random() * 0.05) * (opts.size ?? 1),
      color: opts.color ?? PALETTE.bone,
    });
  }
}

export function makeRing(list, x, y, view, opts = {}) {
  const { ox, oy, tile } = view;
  const cx = ox + x * tile + tile / 2, cy = oy + y * tile + tile / 2;
  list.push({
    kind: opts.kind ?? 'ring',
    x: cx, y: cy,
    r0: opts.r0 ?? tile * 0.2,
    r1: opts.r1 ?? tile * 1.1,
    life: 1, decay: opts.decay ?? 1.6,
    color: opts.color ?? PALETTE.bone,
    width: opts.width ?? Math.max(2, tile * 0.06),
    to: opts.to ?? null,
  });
}

export function makeText(list, x, y, view, text, opts = {}) {
  const { ox, oy, tile } = view;
  list.push({
    kind: 'text',
    x: ox + x * tile + tile / 2, y: oy + y * tile,
    text, life: 1, decay: opts.decay ?? 0.85,
    color: opts.color ?? PALETTE.bone,
    size: opts.size ?? Math.max(13, tile * 0.3),
  });
}

export function updateEffects(list, dt) {
  for (let i = list.length - 1; i >= 0; i--) {
    const f = list[i];
    f.life -= f.decay * dt;
    if (f.kind === 'p') {
      f.x += f.vx * dt; f.y += f.vy * dt;
      f.vy += 900 * dt;
      f.vx *= 0.99;
    }
    if (f.life <= 0) list.splice(i, 1);
  }
}

export function drawEffects(ctx, list, view) {
  for (const f of list) {
    const a = Math.max(0, Math.min(1, f.life));
    if (f.kind === 'p') {
      ctx.globalAlpha = a;
      ctx.fillStyle = f.color;
      ctx.fillRect(f.x - f.size / 2, f.y - f.size / 2, f.size, f.size * (0.6 + a * 0.8));
    } else if (f.kind === 'ring') {
      const p = 1 - a;
      ctx.globalAlpha = a * 0.9;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = f.width * a + 1;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r0 + (f.r1 - f.r0) * p, 0, 7);
      ctx.stroke();
    } else if (f.kind === 'text') {
      ctx.globalAlpha = Math.min(1, a * 1.6);
      ctx.fillStyle = f.color;
      ctx.font = `600 ${f.size}px ui-monospace, "SF Mono", Menlo, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(f.text, f.x, f.y - (1 - a) * f.size * 1.6);
    }
  }
  ctx.globalAlpha = 1;
}

export function drawVignette(ctx, view, t, hurtFlash) {
  const { w, h } = view;
  if (hurtFlash > 0) {
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.7);
    g.addColorStop(0, 'rgba(180,40,30,0)');
    g.addColorStop(1, `rgba(180,40,30,${0.42 * hurtFlash})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  }
  const v = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.max(w, h) * 0.72);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,0,0,0.62)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, w, h);
}

export function draw(ctx, state, view, fx, t, hover, hurtFlash = 0, huskBirth = null) {
  ctx.save();
  const shake = state.shake || 0;
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }
  drawBackground(ctx, view, t);
  drawDust(ctx, view, t);
  drawBoard(ctx, state, view, t);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (state.grid[y * COLS + x] !== RUBBLE) continue;
      let scale = 1;
      if (huskBirth) {
        const born = huskBirth.get(x + ',' + y);
        if (born !== undefined) {
          const age = Math.min(1, (t - born) / 320);
          scale = 0.55 + 0.45 * age + Math.sin(age * Math.PI) * 0.16;
        }
      }
      drawRubble(ctx, x, y, view, t, x, y, scale);
    }
  }
  drawHover(ctx, state, view, hover, t);
  drawTelegraphs(ctx, state, view, t);
  // enemies behind/above player by y
  const all = state.enemies.filter(e => !e.dead).map(e => ({ kind: 'e', e, y: e.ey ?? e.y })).concat([{ kind: 'p', e: state.player, y: state.player.ey ?? state.player.y }]);
  all.sort((a, b) => a.y - b.y);
  for (const it of all) {
    if (it.kind === 'p') drawPlayer(ctx, state.player, view, t, state.ap ?? state.player.ap);
    else drawEnemy(ctx, it.e, view, t);
  }
  drawEffects(ctx, fx, view);
  drawVignette(ctx, view, t, hurtFlash);
  ctx.restore();
}

export { FLOOR, RUBBLE };
