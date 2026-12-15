import * as E from '../src/engine.js';

// A "decent player" heuristic: kill what is next to you, use husks as shrapnel,
// never stand in a corner, and walk toward the nearest foe when nothing is close.
function openNeighbours(s, x, y) {
  let n = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (E.isFree(s, x + dx, y + dy)) n++;
  return n;
}

function risk(s, x, y) {
  let r = 0;
  for (const e of s.enemies) {
    const d = Math.abs(e.x - x) + Math.abs(e.y - y);
    if (d === 1) r += 4;
    else if (d === 2) r += 1.5;
    if (e.type === 'spitter' && d <= 6 && E.hasLOS(s, e.x, e.y, x, y)) r += 2;
    if (e.type === 'lancer' && (e.x === x || e.y === y)) r += 1.5;
  }
  return r - openNeighbours(s, x, y) * 0.35;
}

function bestHusk(s) {
  let best = null, bestHits = 1;
  for (let y = 0; y < E.ROWS; y++) for (let x = 0; x < E.COLS; x++) {
    if (s.grid[E.idx(x, y)] !== E.RUBBLE) continue;
    if (Math.abs(s.player.x - x) + Math.abs(s.player.y - y) > E.SHATTER_RANGE) continue;
    let hits = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (E.enemyAt(s, x + dx, y + dy)) hits++;
    if (hits > bestHits) { best = { x, y }; bestHits = hits; }
  }
  return best;
}

function play(seed, trace = false) {
  const s = E.newGame(seed);
  let guard = 0;
  while (s.phase === 'play' && guard++ < 4000) {
    let acted = false;
    const adj = s.enemies.filter(e => !e.dead && E.manhattan(e, s.player) === 1);
    if (adj.length && s.player.ap >= 2) {
      const target = adj.sort((a, b) => a.hp - b.hp)[0];
      E.strike(s, target.id);
      acted = true;
    }
    if (!acted && s.player.ap >= 1) {
      const h = bestHusk(s);
      if (h) { E.shatter(s, h.x, h.y); acted = true; }
    }
    if (!acted && s.player.ap >= 1) {
      const target = s.enemies.slice().sort((a, b) => E.manhattan(a, s.player) - E.manhattan(b, s.player))[0];
      if (target) {
        const opts = [];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = s.player.x + dx, ny = s.player.y + dy;
          if (!E.isFree(s, nx, ny)) continue;
          opts.push({ x: nx, y: ny, d: E.manhattan({ x: nx, y: ny }, target), r: risk(s, nx, ny) });
        }
        opts.sort((a, b) => (a.d - b.d) || (a.r - b.r));
        if (opts.length) { E.movePlayer(s, opts[0].x, opts[0].y); acted = true; }
      }
    }
    if (!acted || s.player.ap <= 0) E.endTurn(s);
    if (trace) console.log(' turn', s.turn, 'hp', s.player.hp, 'ap', s.player.ap, 'wave', s.wave, 'enemies', s.enemies.length);
  }
  return { wave: s.wave, score: s.score, kills: s.kills, turns: s.turn };
}

const runs = [];
for (let seed = 1; seed <= 60; seed++) runs.push(play(seed));
const waves = runs.map(r => r.wave).sort((a, b) => a - b);
const avg = waves.reduce((a, b) => a + b, 0) / waves.length;
console.log('decent bot, 60 seeds');
console.log('  waves: min', waves[0], 'p25', waves[Math.floor(waves.length * 0.25)], 'median', waves[Math.floor(waves.length / 2)], 'p75', waves[Math.floor(waves.length * 0.75)], 'max', waves[waves.length - 1], 'avg', avg.toFixed(1));
console.log('  distribution', JSON.stringify(waves.reduce((a, w) => { a[w] = (a[w] || 0) + 1; return a; }, {})));
