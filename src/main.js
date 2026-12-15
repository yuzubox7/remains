import * as E from './engine.js';
import * as R from './render.js';
import { initAudio, play, setMuted, isMuted } from './audio.js';

const canvas = document.getElementById('c');
const ctx = canvas.getContext('2d', { alpha: false });

const el = {
  wave: document.getElementById('wave'),
  score: document.getElementById('score'),
  husks: document.getElementById('husks'),
  hearts: document.getElementById('hearts'),
  pips: document.getElementById('pips'),
  banner: document.getElementById('banner'),
  bannerText: document.getElementById('bannerText'),
  bannerSub: document.getElementById('bannerSub'),
  title: document.getElementById('title'),
  over: document.getElementById('over'),
  overTitle: document.getElementById('overTitle'),
  overSub: document.getElementById('overSub'),
  ovWaves: document.getElementById('ovWaves'),
  ovKills: document.getElementById('ovKills'),
  ovChain: document.getElementById('ovChain'),
  ovScore: document.getElementById('ovScore'),
  muteNote: document.getElementById('muteNote'),
  toast: document.getElementById('toast'),
  board: document.getElementById('board'),
  hud: document.getElementById('hud'),
  endTurn: document.getElementById('endTurn'),
};

function ogClient() {
  const g = window.OpenGame;
  return g && g.og ? g.og : null;
}

let sdkReady = false;
function bootSdk() {
  const og = ogClient();
  if (!og || sdkReady) return;
  sdkReady = true;
  try {
    Promise.resolve(og.init && og.init()).then(() => { try { og.ready && og.ready(); } catch (e) {} }).catch(() => {});
  } catch (e) { /* the game runs without the platform */ }
}

let view = { w: 1600, h: 900, tile: 48, ox: 0, oy: 0 };
let state = E.newGame(Math.floor(Math.random() * 1e6));
let fx = [];
let mode = 'title';
let hover = { x: -1, y: -1 };
let pending = 0;        // seconds until the enemies take their turn
let hurtFlash = 0;
let shake = 0;
let shownBanner = null;
let bannerTimer = 0;
let overTimer = 0;
let hintUsed = false;
const huskBirth = new Map();

// ------------------------------------------------------------------ sizing

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  view = R.layout(w, h);
}
window.addEventListener('resize', resize);

// -------------------------------------------------------------------- state

function resetEntities() {
  for (const e of state.enemies) { e.ex = e.x; e.ey = e.y; }
  state.player.ex = state.player.x;
  state.player.ey = state.player.y;
}

function beginRun() {
  state = E.newGame(Math.floor(Math.random() * 1e6));
  fx = [];
  pending = 0;
  hurtFlash = 0;
  shake = 0;
  shownBanner = null;
  overTimer = 0;
  hintUsed = false;
  resetEntities();
  mode = 'play';
  el.hud.classList.remove('fade');
  el.title.classList.add('hidden');
  el.hud.classList.remove('fade');
  el.over.classList.add('hidden');
  huskBirth.clear();
  consumeEvents();
  syncHud();
}

let toastTimer = null;
function showToast(text, secs = 2.6) {
  el.toast.textContent = text;
  el.toast.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.toast.classList.remove('show'), secs * 1000);
}

async function postScore(waves) {
  const og = ogClient();
  if (!og || !og.leaderboard) return;
  try {
    const board = og.leaderboard('waves');
    const saved = await board.submit(waves);
    const top = await board.top({ limit: 5 });
    if (!top || !top.ok) return;
    const mine = await board.me();
    const myRank = mine && mine.ok && mine.value ? mine.value.rank : undefined;
    const rows = ['<div class="row head"><span>#</span><span>WARDEN</span><span>WAVES</span></div>'];
    for (const e of top.value.entries) {
      const cls = e.rank === myRank ? 'row me' : 'row';
      rows.push(`<div class="${cls}"><span>${e.rank}</span><span>${e.name || 'Guest'}</span><span>${e.score}</span></div>`);
    }
    el.board.innerHTML = rows.join('');
  } catch (e) { /* no board: the run still counts locally */ }
}

function readBest() {
  try { return Number(localStorage.getItem('remains.best') || 0); } catch (e) { return 0; }
}
function writeBest(waves) {
  try {
    const best = readBest();
    if (waves > best) localStorage.setItem('remains.best', String(waves));
    return Math.max(best, waves);
  } catch (e) { return waves; }
}

function showOver() {
  el.board.innerHTML = '';
  const waves = Math.max(0, state.wave - 1);
  const best = writeBest(waves);
  el.ovWaves.textContent = String(waves);
  el.ovKills.textContent = String(state.kills);
  el.ovChain.textContent = state.bestChain ? 'x' + state.bestChain : '—';
  el.ovScore.textContent = String(state.score);
  if (state.wave >= 9) {
    el.overTitle.textContent = 'A GOOD WALL TO DIE ON';
    el.overSub.textContent = 'Wave ' + (state.wave - 1) + '. The arena is mostly yours now.';
  } else if (state.wave >= 5) {
    el.overTitle.textContent = 'THE ARENA KEEPS YOU';
    el.overSub.textContent = 'Your bones join the floor.';
  } else {
    el.overTitle.textContent = 'THE FLOOR TAKES YOU';
    el.overSub.textContent = 'You barely built anything.';
  }
  if (best > waves) el.overSub.textContent = el.overSub.textContent + ' Your best is ' + best + '.';
  el.over.classList.remove('hidden');
  el.hud.classList.add('fade');
  postScore(Math.max(0, state.wave - 1));
}

// ------------------------------------------------------------------ effects

function tileCenter(x, y) { return { x: view.ox + x * view.tile + view.tile / 2, y: view.oy + y * view.tile + view.tile / 2 }; }

function consumeEvents() {
  for (const ev of state.events) {
    switch (ev.type) {
      case 'wave':
        play('wave');
        break;
      case 'spawn':
        R.makeRing(fx, ev.x, ev.y, view, { color: R.PALETTE.rust, r0: view.tile * 0.1, r1: view.tile * 0.6, decay: 2.4, width: view.tile * 0.03 });
        break;
      case 'step':
        play('step');
        R.makeRing(fx, ev.x, ev.y, view, { color: 'rgba(200,220,255,0.5)', r0: view.tile * 0.05, r1: view.tile * 0.3, decay: 3.2, width: view.tile * 0.02 });
        break;
      case 'hit':
        play('strike');
        R.makeParticles(fx, ev.x, ev.y, view, { color: R.PALETTE.bone, count: 6, speed: view.tile * 0.7, size: 0.8 });
        shake = Math.max(shake, view.tile * 0.1);
        break;
      case 'wound':
        R.makeParticles(fx, ev.x, ev.y, view, { color: R.PALETTE.maroon, count: 5, speed: view.tile * 0.6 });
        break;
      case 'kill':
        play('kill');
        if (!hintUsed) { hintUsed = true; showToast('ITS HUSK STAYS — HUSKS BLOCK, AND BUST', 3.4); }
        huskBirth.set(ev.x + ',' + ev.y, performance.now());
        R.makeParticles(fx, ev.x, ev.y, view, { color: R.PALETTE.bone, count: 16, speed: view.tile * 1.5, size: 1 });
        R.makeParticles(fx, ev.x, ev.y, view, { color: R.PALETTE.rust, count: 8, speed: view.tile * 1.1, size: 0.8 });
        R.makeRing(fx, ev.x, ev.y, view, { color: R.PALETTE.bone, r0: view.tile * 0.15, r1: view.tile * 1.15, decay: 1.9, width: view.tile * 0.05 });
        R.makeText(fx, ev.x, ev.y, view, '+25', { color: R.PALETTE.boneDim, size: Math.max(12, view.tile * 0.26), decay: 1.1 });
        shake = Math.max(shake, view.tile * 0.24);
        break;
      case 'shatter':
        play('shatter');
        R.makeParticles(fx, ev.x, ev.y, view, { color: '#8c93a3', count: 18, speed: view.tile * 1.7, size: 1.1 });
        R.makeRing(fx, ev.x, ev.y, view, { color: R.PALETTE.cyan, r0: view.tile * 0.1, r1: view.tile * 1.4, decay: 1.6, width: view.tile * 0.045 });
        shake = Math.max(shake, view.tile * 0.3);
        break;
      case 'chain':
        play('chain');
        R.makeText(fx, ev.x, ev.y - 0.4, view, 'CHAIN x' + ev.count + '  +' + ev.bonus, { color: R.PALETTE.cyan, size: Math.max(13, view.tile * 0.3), decay: 0.7 });
        break;
      case 'hurt':
        play('hurt');
        hurtFlash = 1;
        shake = Math.max(shake, view.tile * 0.5);
        break;
      case 'attack':
        R.makeRing(fx, ev.x, ev.y, view, { color: R.PALETTE.rust, r0: view.tile * 0.1, r1: view.tile * 0.7, decay: 2.6, width: view.tile * 0.03 });
        break;
      case 'telegraph':
        if (ev.kind === 'lancer') R.makeText(fx, ev.x, ev.y - 0.2, view, '!', { color: R.PALETTE.magenta, size: Math.max(14, view.tile * 0.4), decay: 1.4 });
        else R.makeText(fx, ev.x, ev.y - 0.2, view, '·', { color: R.PALETTE.moss, size: Math.max(14, view.tile * 0.4), decay: 1.4 });
        break;
      case 'dash':
        play('dash');
        R.makeRing(fx, ev.x, ev.y, view, { color: R.PALETTE.magenta, r0: view.tile * 0.1, r1: view.tile * 0.9, decay: 2.2, width: view.tile * 0.03 });
        shake = Math.max(shake, view.tile * 0.2);
        break;
      case 'shoot':
        play('shoot');
        break;
      case 'heal':
        play('heal');
        R.makeText(fx, state.player.x, state.player.y - 0.4, view, '+1 LIFE', { color: R.PALETTE.cyan, size: Math.max(12, view.tile * 0.26), decay: 0.8 });
        break;
      case 'wave-clear':
        R.makeText(fx, state.player.x, state.player.y - 0.9, view, 'CLEARED  +' + ev.bonus, { color: R.PALETTE.bone, size: Math.max(13, view.tile * 0.3), decay: 0.7 });
        break;
      case 'death':
        play('death');
        hurtFlash = 1;
        shake = Math.max(shake, view.tile * 0.7);
        mode = 'dying';
        overTimer = 0.85;
        break;
      default:
        break;
    }
  }
  state.events.length = 0;
}

// --------------------------------------------------------------------- input

function screenToTile(px, py) {
  const x = Math.floor((px - view.ox) / view.tile);
  const y = Math.floor((py - view.oy) / view.tile);
  if (x < 0 || y < 0 || x >= E.COLS || y >= E.ROWS) return { x: -1, y: -1 };
  return { x, y };
}

function actOnTile(tx, ty) {
  if (mode !== 'play' || pending > 0) return;
  const enemy = state.enemies.find(e => e.x === tx && e.y === ty && !e.dead);
  let res;
  if (enemy) res = E.strike(state, enemy.id);
  else if (E.tileAt(state, tx, ty) === E.RUBBLE) res = E.shatter(state, tx, ty);
  else res = E.movePlayer(state, tx, ty);

  if (!res.ok) {
    play('deny');
    if (res.why === 'ap') R.makeText(fx, state.player.x, state.player.y - 0.5, view, 'NO AP', { color: R.PALETTE.boneDim, size: Math.max(11, view.tile * 0.22), decay: 1.2 });
    return;
  }
  consumeEvents();
  syncHud();
  if (state.player.ap <= 0 && state.phase === 'play') pending = 0.34;
}

canvas.addEventListener('mousemove', (e) => {
  hover = screenToTile(e.clientX, e.clientY);
});
canvas.addEventListener('mouseleave', () => { hover = { x: -1, y: -1 }; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  initAudio();
  bootSdk();
  if (e.button !== 0) return;
  if (mode === 'title') { beginRun(); return; }
  if (mode === 'over') { beginRun(); return; }
  const t = screenToTile(e.clientX, e.clientY);
  actOnTile(t.x, t.y);
});

window.addEventListener('keydown', (e) => {
  bootSdk();
  if (e.key === ' ' || e.code === 'Space') {
    e.preventDefault();
    initAudio();
    if (mode === 'title') { beginRun(); return; }
    if (mode === 'over') { beginRun(); return; }
    if (mode === 'play' && pending <= 0) { pending = 0.08; }
    return;
  }
  if (e.key === 'r' || e.key === 'R') { beginRun(); return; }
  if (e.key === 'm' || e.key === 'M') {
    setMuted(!isMuted());
    el.muteNote.textContent = isMuted() ? 'SOUND OFF' : 'SOUND ON';
    el.muteNote.classList.add('show');
    setTimeout(() => el.muteNote.classList.remove('show'), 900);
    return;
  }
  if (mode !== 'play' || pending > 0) return;
  let dx = 0, dy = 0;
  if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp') dy = -1;
  else if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown') dy = 1;
  else if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') dx = -1;
  else if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') dx = 1;
  else return;
  e.preventDefault();
  initAudio();
  actOnTile(state.player.x + dx, state.player.y + dy);
});

el.endTurn.addEventListener('click', (e) => {
  e.stopPropagation();
  if (mode !== 'play' || pending > 0) return;
  pending = 0.08;
});
el.endTurn.addEventListener('mousedown', (e) => e.stopPropagation());

document.getElementById('startBtn').addEventListener('click', (e) => { e.stopPropagation(); initAudio(); beginRun(); });
document.getElementById('retryBtn').addEventListener('click', (e) => { e.stopPropagation(); initAudio(); beginRun(); });

// ----------------------------------------------------------------------- hud

let hudCache = {};
function syncHud() {
  const wave = String(state.wave).padStart(2, '0');
  if (hudCache.wave !== wave) { el.wave.textContent = wave; hudCache.wave = wave; }
  const score = state.score.toLocaleString('en-US');
  if (hudCache.score !== score) { el.score.textContent = score; hudCache.score = score; }
  const husks = String(state.grid.reduce((a, b) => a + b, 0));
  if (hudCache.husks !== husks) { el.husks.textContent = husks; hudCache.husks = husks; }
  const hp = state.player.hp;
  if (hudCache.hp !== hp || hudCache.maxHp !== state.player.maxHp) {
    el.hearts.innerHTML = '';
    for (let i = 0; i < E.MAX_HP; i++) {
      const d = document.createElement('div');
      d.className = 'heart' + (i < hp ? '' : ' empty');
      if (i >= state.player.maxHp) d.style.opacity = '0.18';
      el.hearts.appendChild(d);
    }
    hudCache.hp = hp; hudCache.maxHp = state.player.maxHp;
  }
  const canEnd = mode === 'play' && pending <= 0;
  if (hudCache.canEnd !== canEnd) { el.endTurn.disabled = !canEnd; hudCache.canEnd = canEnd; }
  const ap = state.player.ap;
  if (hudCache.ap !== ap) {
    el.pips.innerHTML = '';
    for (let i = 0; i < E.AP_PER_TURN; i++) {
      const d = document.createElement('div');
      d.className = 'pip' + (i < ap ? ' on' : '');
      el.pips.appendChild(d);
    }
    hudCache.ap = ap;
  }
}

// ---------------------------------------------------------------------- loop

function showBannerIfNew() {
  if (mode !== 'play') { shownBanner = state.banner; return; }
  const b = state.banner;
  if (!b || b === shownBanner) return;
  shownBanner = b;
  el.bannerText.textContent = b.text;
  el.bannerSub.textContent = b.sub || '';
  el.banner.classList.add('show');
  bannerTimer = 1.5;
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;

  // tween entity positions
  const k = 1 - Math.exp(-dt * 15);
  const kd = 1 - Math.exp(-dt * 24);
  for (const e of state.enemies) {
    if (e.ex === undefined) { e.ex = e.x; e.ey = e.y; }
    const speed = Math.abs(e.x - e.ex) + Math.abs(e.y - e.ey) > 1.5 ? kd : k;
    e.ex += (e.x - e.ex) * speed;
    e.ey += (e.y - e.ey) * speed;
  }
  if (state.player.ex === undefined) { state.player.ex = state.player.x; state.player.ey = state.player.y; }
  state.player.ex += (state.player.x - state.player.ex) * k;
  state.player.ey += (state.player.y - state.player.ey) * k;

  if (pending > 0 && mode === 'play') {
    pending -= dt;
    if (pending <= 0) {
      pending = 0;
      E.endTurn(state);
      consumeEvents();
      syncHud();
    }
  }

  if (mode === 'dying') {
    overTimer -= dt;
    if (overTimer <= 0) { mode = 'over'; showOver(); }
  }

  if (bannerTimer > 0) {
    bannerTimer -= dt;
    if (bannerTimer <= 0) el.banner.classList.remove('show');
  }
  showBannerIfNew();

  hurtFlash = Math.max(0, hurtFlash - dt * 2.4);
  shake = Math.max(0, shake - dt * 26);
  state.shake = shake;

  R.updateEffects(fx, dt);
  R.draw(ctx, state, view, fx, now, mode === 'play' ? hover : null, hurtFlash, huskBirth);
  syncHud();
  requestAnimationFrame(frame);
}

resize();
resetEntities();
el.hud.classList.add('fade');
bootSdk();
syncHud();
requestAnimationFrame(frame);
