// REMAINS — engine. Pure game state and rules. No DOM, no rendering.
// Every enemy you kill leaves a husk behind: permanent terrain that blocks
// movement and sight. You sculpt the arena out of the things that tried to kill you.

export const COLS = 15;
export const ROWS = 15;
export const FLOOR = 0;
export const RUBBLE = 1;

export const AP_PER_TURN = 3;
export const MOVE_COST = 1;
export const STRIKE_COST = 2;
export const SHATTER_COST = 1;
export const SHATTER_RANGE = 4;
export const LANCER_DASH = 4;
export const START_HP = 4;
export const MAX_HP = 6;
export const HEAL_EVERY = 2;
export const MOMENTUM_AP = 1;

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function idx(x, y) { return y * COLS + x; }
export function inBounds(x, y) { return x >= 0 && y >= 0 && x < COLS && y < ROWS; }
export function tileAt(s, x, y) { return inBounds(x, y) ? s.grid[idx(x, y)] : RUBBLE; }
export function manhattan(a, b) { return Math.abs(a.x - b.x) + Math.abs(a.y - b.y); }

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function enemyAt(s, x, y, ignoreId) {
  for (const e of s.enemies) if (e.id !== ignoreId && e.x === x && e.y === y && !e.dead) return e;
  return null;
}

export function isFree(s, x, y, ignoreId) {
  if (!inBounds(x, y)) return false;
  if (tileAt(s, x, y) !== FLOOR) return false;
  if (s.player.x === x && s.player.y === y) return false;
  return !enemyAt(s, x, y, ignoreId);
}

// Bresenham line of sight; blocked by rubble tiles between the two points.
export function hasLOS(s, x1, y1, x2, y2) {
  let dx = Math.abs(x2 - x1), dy = Math.abs(y2 - y1);
  let sx = x1 < x2 ? 1 : -1, sy = y1 < y2 ? 1 : -1;
  let err = dx - dy, x = x1, y = y1;
  let guard = 0;
  while (guard++ < 200) {
    if (x === x2 && y === y2) return true;
    const e2 = 2 * err;
    if (e2 > -dy) { err -= dy; x += sx; }
    if (e2 < dx) { err += dx; y += sy; }
    if (x === x2 && y === y2) return true;
    if (tileAt(s, x, y) === RUBBLE) return false;
  }
  return false;
}

// Distance field from the player across walkable floor. Enemies are soft
// obstacles: they add cost but do not wall the field off.
function distanceField(s) {
  const dist = new Int16Array(COLS * ROWS).fill(-1);
  const q = [[s.player.x, s.player.y]];
  dist[idx(s.player.x, s.player.y)] = 0;
  for (let head = 0; head < q.length; head++) {
    const [x, y] = q[head];
    const d = dist[idx(x, y)];
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (!inBounds(nx, ny)) continue;
      if (tileAt(s, nx, ny) !== FLOOR) continue;
      if (dist[idx(nx, ny)] !== -1) continue;
      dist[idx(nx, ny)] = d + 1;
      q.push([nx, ny]);
    }
  }
  return dist;
}

function stepTowardPlayer(s, e, field) {
  const here = field[idx(e.x, e.y)];
  if (here < 0) return null;
  let best = null, bestD = here;
  // shuffle direction preference a little so crowds do not stack on one line
  const order = DIRS.slice().sort(() => s.rng() - 0.5);
  for (const [dx, dy] of order) {
    const nx = e.x + dx, ny = e.y + dy;
    if (!inBounds(nx, ny)) continue;
    if (tileAt(s, nx, ny) !== FLOOR) continue;
    const d = field[idx(nx, ny)];
    if (d < 0 || d >= bestD) continue;
    const occupied = enemyAt(s, nx, ny, e.id);
    if (occupied) continue;
    best = [nx, ny]; bestD = d;
  }
  return best;
}

function stepAwayFromPlayer(s, e, field) {
  const here = field[idx(e.x, e.y)];
  if (here < 0) return null;
  let best = null, bestD = here;
  for (const [dx, dy] of DIRS) {
    const nx = e.x + dx, ny = e.y + dy;
    if (!isFree(s, nx, ny, e.id)) continue;
    const d = field[idx(nx, ny)];
    if (d > bestD) { best = [nx, ny]; bestD = d; }
  }
  return best;
}

let nextId = 1;

export function newGame(seed = Date.now() % 100000) {
  const s = {
    seed,
    rng: mulberry32(seed),
    grid: new Uint8Array(COLS * ROWS),
    player: { x: 7, y: 7, hp: START_HP, maxHp: START_HP, ap: AP_PER_TURN },
    enemies: [],
    wave: 0,
    turn: 0,
    score: 0,
    kills: 0,
    shatters: 0,
    bestChain: 0,
    phase: 'play',          // play | over
    banner: null,           // {text, sub, t}
    events: [],             // consumed by the presentation layer
    log: [],
  };
  nextId = 1;
  startWave(s);
  return s;
}

function emit(s, type, data) { s.events.push(Object.assign({ type }, data)); }

export function waveComposition(wave) {
  const total = Math.min(1 + wave, 11);
  let lancers = wave >= 3 ? Math.floor((wave - 1) / 2) : 0;
  let spitters = wave >= 5 ? Math.floor((wave - 3) / 2) : 0;
  let brutes = wave >= 7 ? Math.floor((wave - 5) / 3) : 0;
  lancers = Math.min(lancers, 4);
  spitters = Math.min(spitters, 3);
  brutes = Math.min(brutes, 3);
  const crawlers = Math.max(1, total - lancers - spitters - brutes);
  const list = [];
  for (let i = 0; i < crawlers; i++) list.push('crawler');
  for (let i = 0; i < lancers; i++) list.push('lancer');
  for (let i = 0; i < spitters; i++) list.push('spitter');
  for (let i = 0; i < brutes; i++) list.push('brute');
  return list;
}

function spawnSpots(s, count) {
  const spots = [];
  for (let ring = 0; ring < 3 && spots.length < count; ring++) {
    const cands = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const edgeDist = Math.min(x, y, COLS - 1 - x, ROWS - 1 - y);
        if (edgeDist !== ring) continue;
        if (tileAt(s, x, y) !== FLOOR) continue;
        if (enemyAt(s, x, y)) continue;
        if (Math.abs(x - s.player.x) + Math.abs(y - s.player.y) < 5) continue;
        cands.push({ x, y });
      }
    }
    for (let i = cands.length - 1; i > 0; i--) {
      const j = Math.floor(s.rng() * (i + 1));
      [cands[i], cands[j]] = [cands[j], cands[i]];
    }
    for (const c of cands) {
      if (spots.length >= count) break;
      if (spots.some(p => p.x === c.x && p.y === c.y)) continue;
      spots.push(c);
    }
  }
  return spots;
}

export const ENEMY_STATS = {
  crawler: { hp: 1, name: 'Crawler' },
  lancer:  { hp: 1, name: 'Lancer' },
  spitter: { hp: 1, name: 'Spitter' },
  brute:   { hp: 2, name: 'Brute' },
};

export function startWave(s) {
  s.wave += 1;
  s.turn = 0;
  s.player.ap = AP_PER_TURN;
  const comp = waveComposition(s.wave);
  const spots = spawnSpots(s, comp.length);
  comp.forEach((type, i) => {
    const spot = spots[i % Math.max(1, spots.length)] || { x: 0, y: 0 };
    const st = ENEMY_STATS[type];
    s.enemies.push({
      id: nextId++, type, x: spot.x, y: spot.y,
      hp: st.hp, maxHp: st.hp, state: 'idle', dir: null, dead: false,
      born: 0,
    });
    emit(s, 'spawn', { x: spot.x, y: spot.y, kind: type });
  });
  s.banner = { text: `WAVE ${s.wave}`, sub: `${s.enemies.length} incoming`, t: 0 };
  emit(s, 'wave', { wave: s.wave, count: s.enemies.length });
}

function hurtPlayer(s, dmg, from) {
  s.player.hp -= dmg;
  emit(s, 'hurt', { dmg, x: s.player.x, y: s.player.y, from });
  if (s.player.hp <= 0) {
    s.player.hp = 0;
    s.phase = 'over';
    emit(s, 'death', {});
  }
}

function killEnemy(s, e, cause) {
  if (e.dead) return;
  e.dead = true;
  s.kills += 1;
  s.grid[idx(e.x, e.y)] = RUBBLE;
  s.score += 25;
  emit(s, 'kill', { x: e.x, y: e.y, kind: e.type, cause });
}

export function movePlayer(s, x, y) {
  if (s.phase !== 'play') return { ok: false, why: 'over' };
  if (manhattan(s.player, { x, y }) !== 1) return { ok: false, why: 'range' };
  if (s.player.ap < MOVE_COST) return { ok: false, why: 'ap' };
  if (tileAt(s, x, y) !== FLOOR) return { ok: false, why: 'blocked' };
  if (enemyAt(s, x, y)) return { ok: false, why: 'enemy' };
  s.player.x = x; s.player.y = y;
  s.player.ap -= MOVE_COST;
  emit(s, 'step', { x, y });
  return { ok: true };
}

export function strike(s, enemyId) {
  if (s.phase !== 'play') return { ok: false, why: 'over' };
  const e = s.enemies.find(en => en.id === enemyId && !en.dead);
  if (!e) return { ok: false, why: 'gone' };
  if (manhattan(s.player, e) !== 1) return { ok: false, why: 'range' };
  if (s.player.ap < STRIKE_COST) return { ok: false, why: 'ap' };
  s.player.ap -= STRIKE_COST;
  e.hp -= 1;
  emit(s, 'hit', { x: e.x, y: e.y, id: e.id });
  if (e.hp <= 0) {
    killEnemy(s, e, 'strike');
    s.player.ap = Math.min(AP_PER_TURN, s.player.ap + MOMENTUM_AP);
    emit(s, 'momentum', { x: e.x, y: e.y });
  } else emit(s, 'wound', { x: e.x, y: e.y, id: e.id });
  return { ok: true };
}

export function shatter(s, x, y) {
  if (s.phase !== 'play') return { ok: false, why: 'over' };
  if (tileAt(s, x, y) !== RUBBLE) return { ok: false, why: 'not-rubble' };
  if (Math.abs(s.player.x - x) + Math.abs(s.player.y - y) > SHATTER_RANGE) return { ok: false, why: 'range' };
  if (s.player.ap < SHATTER_COST) return { ok: false, why: 'ap' };
  s.player.ap -= SHATTER_COST;
  s.grid[idx(x, y)] = FLOOR;
  s.shatters += 1;
  emit(s, 'shatter', { x, y });
  let chain = 0;
  for (const [dx, dy] of DIRS) {
    const e = enemyAt(s, x + dx, y + dy);
    if (!e) continue;
    e.hp -= 1;
    emit(s, 'hit', { x: e.x, y: e.y, id: e.id });
    if (e.hp <= 0) { chain += 1; killEnemy(s, e, 'shrapnel'); s.player.ap = Math.min(AP_PER_TURN + 1, s.player.ap + MOMENTUM_AP); }
  }
  if (chain >= 2) {
    const bonus = 50 * (chain - 1);
    s.score += bonus;
    s.bestChain = Math.max(s.bestChain, chain);
    emit(s, 'chain', { count: chain, bonus, x, y });
  }
  return { ok: true, chain };
}

export function canAct(s) { return s.phase === 'play' && s.enemies.length > 0; }

export function enemyTurn(s) {
  if (s.phase !== 'play') return;
  const field = distanceField(s);
  const order = s.enemies.filter(e => !e.dead);
  // chargers resolve after repositioners so a dodge on the same turn reads fairly
  order.sort((a, b) => (a.state === 'charge' || a.state === 'aim' ? 1 : 0) - (b.state === 'charge' || b.state === 'aim' ? 1 : 0));

  for (const e of order) {
    if (s.phase !== 'play') break;
    if (e.dead) continue;
    const dist = manhattan(s.player, e);

    if (e.type === 'crawler' || e.type === 'brute') {
      if (dist === 1) {
        hurtPlayer(s, 1, e.type);
        emit(s, 'attack', { x: e.x, y: e.y, kind: e.type });
        continue;
      }
      if (e.type === 'brute' && s.turn % 2 === 1) continue; // brutes are slow
      const step = stepTowardPlayer(s, e, field);
      if (step) { e.x = step[0]; e.y = step[1]; emit(s, 'enemy-move', { id: e.id, x: e.x, y: e.y, kind: e.type }); }
      continue;
    }

    if (e.type === 'lancer') {
      if (e.state === 'charge' && e.dir) {
        let { x, y } = e;
        let hitPlayer = false;
        for (let i = 0; i < LANCER_DASH; i++) {
          const nx = x + e.dir[0], ny = y + e.dir[1];
          if (!inBounds(nx, ny) || tileAt(s, nx, ny) !== FLOOR) break;
          if (s.player.x === nx && s.player.y === ny) { hitPlayer = true; break; }
          const blocker = enemyAt(s, nx, ny, e.id);
          if (blocker) break;
          x = nx; y = ny;
        }
        e.x = x; e.y = y; e.state = 'idle'; e.dir = null;
        emit(s, 'dash', { id: e.id, x, y, hitPlayer });
        if (hitPlayer) hurtPlayer(s, 2, 'lancer');
        continue;
      }
      const aligned = (e.x === s.player.x || e.y === s.player.y) && hasLOS(s, e.x, e.y, s.player.x, s.player.y) && dist <= LANCER_DASH;
      if (aligned) {
        e.dir = [Math.sign(s.player.x - e.x), Math.sign(s.player.y - e.y)];
        e.state = 'charge';
        emit(s, 'telegraph', { id: e.id, x: e.x, y: e.y, dir: e.dir, kind: 'lancer' });
        continue;
      }
      const step = stepTowardPlayer(s, e, field);
      if (step) { e.x = step[0]; e.y = step[1]; emit(s, 'enemy-move', { id: e.id, x: e.x, y: e.y, kind: e.type }); }
      continue;
    }

    if (e.type === 'spitter') {
      const los = hasLOS(s, e.x, e.y, s.player.x, s.player.y);
      if (e.state === 'aim') {
        e.state = 'idle';
        if (los && dist <= 6) { emit(s, 'shoot', { id: e.id, x: e.x, y: e.y }); hurtPlayer(s, 1, 'spitter'); }
        else emit(s, 'fizzle', { id: e.id, x: e.x, y: e.y });
        continue;
      }
      if (los && dist <= 6) {
        e.state = 'aim';
        emit(s, 'telegraph', { id: e.id, x: e.x, y: e.y, kind: 'spitter' });
        continue;
      }
      const step = dist > 5 ? stepTowardPlayer(s, e, field) : (dist < 3 ? stepAwayFromPlayer(s, e, field) : null);
      if (step) { e.x = step[0]; e.y = step[1]; emit(s, 'enemy-move', { id: e.id, x: e.x, y: e.y, kind: e.type }); }
      continue;
    }
  }

  if (s.phase === 'over') return;
  s.enemies = s.enemies.filter(e => !e.dead);
  s.turn += 1;
  s.player.ap = AP_PER_TURN;
  if (s.enemies.length === 0) {
    const cleared = s.wave;
    const bonus = 100 * cleared;
    s.score += bonus;
    emit(s, 'wave-clear', { wave: cleared, bonus });
    if (cleared % HEAL_EVERY === 0 && s.player.hp < MAX_HP) {
      s.player.hp += 1;
      emit(s, 'heal', {});
    }
    startWave(s);
  }
}

export function endTurn(s) {
  if (s.phase !== 'play') return;
  enemyTurn(s);
}

// Convenience for tests and the UI: full tile info.
export function describe(s) {
  return {
    wave: s.wave, turn: s.turn, hp: s.player.hp, ap: s.player.ap,
    enemies: s.enemies.length, rubble: s.grid.reduce((a, b) => a + b, 0),
    score: s.score, phase: s.phase,
  };
}
