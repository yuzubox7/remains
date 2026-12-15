import * as E from '../src/engine.js';

// A crude "reasonable player" to check the difficulty curve is not broken.
function adjEnemies(s) { return s.enemies.filter(e => E.manhattan(e, s.player) === 1); }
function threatsAround(s, x, y) {
  let n = 0;
  for (const e of s.enemies) {
    const d = Math.abs(e.x - x) + Math.abs(e.y - y);
    if (d === 1) n += 2;
    else if (e.type === 'spitter' && d <= 6 && E.hasLOS(s, e.x, e.y, x, y)) n += 1;
    else if (e.type === 'lancer' && (e.x === x || e.y === y)) n += 1;
    else if (d <= 3) n += 0.5;
  }
  return n;
}

function bestHusk(s) {
  let best = null, bestScore = 0;
  for (let y = 0; y < E.ROWS; y++) for (let x = 0; x < E.COLS; x++) {
    if (s.grid[E.idx(x, y)] !== E.RUBBLE) continue;
    if (Math.abs(s.player.x - x) + Math.abs(s.player.y - y) > E.SHATTER_RANGE) continue;
    let hits = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const e = E.enemyAt(s, x + dx, y + dy);
      if (e) hits++;
    }
    const value = hits * (e => e)(1) - 0.1;
    if (hits >= 2 && value > bestScore) { best = { x, y }; bestScore = value; }
  }
  return best;
}

function play(seed) {
  const s = E.newGame(seed);
  let guard = 0;
  while (s.phase === 'play' && guard++ < 8000) {
    let acted = false;
    // 1. strike something adjacent
    const adj = adjEnemies(s);
    if (adj.length && s.player.ap >= 2) { E.strike(s, adj[0].id); acted = true; }
    // 2. shatter a husk with two or more neighbours
    if (!acted && s.player.ap >= 1) {
      const h = bestHusk(s);
      if (h) { E.shatter(s, h.x, h.y); acted = true; }
    }
    // 3. reposition to the safest neighbouring tile
    if (!acted && s.player.ap >= 1) {
      const opts = [];
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = s.player.x + dx, ny = s.player.y + dy;
        if (!E.isFree(s, nx, ny)) continue;
        opts.push({ x: nx, y: ny, risk: threatsAround(s, nx, ny) });
      }
      const here = threatsAround(s, s.player.x, s.player.y);
      opts.sort((a, b) => a.risk - b.risk);
      const danger = s.enemies.some(e => Math.abs(e.x - s.player.x) + Math.abs(e.y - s.player.y) <= 2);
      if (danger && opts.length && opts[0].risk < here) { E.movePlayer(s, opts[0].x, opts[0].y); acted = true; }
    }
    if (!acted || s.player.ap <= 0) {
      E.endTurn(s);
      if (s.player.ap >= 3 && !acted) { /* stuck: nothing to do, end turn again */ }
    }
  }
  return { wave: s.wave, score: s.score, kills: s.kills, turns: s.turn };
}

const runs = [];
for (let seed = 1; seed <= 40; seed++) runs.push(play(seed));
runs.sort((a, b) => a.wave - b.wave);
const waves = runs.map(r => r.wave);
const avg = waves.reduce((a, b) => a + b, 0) / waves.length;
console.log('greedy bot over 40 seeds');
console.log('  waves reached: min', waves[0], 'median', waves[Math.floor(waves.length / 2)], 'max', waves[waves.length - 1], 'avg', avg.toFixed(1));
console.log('  score median', runs[Math.floor(runs.length / 2)].score);
console.log('  distribution', JSON.stringify(waves.reduce((acc, w) => { acc[w] = (acc[w] || 0) + 1; return acc; }, {})));
