import * as E from '../src/engine.js';

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ok  ', name); }
  else { fail++; console.log('  FAIL', name, extra === undefined ? '' : JSON.stringify(extra)); }
}
function section(n) { console.log('\n== ' + n); }

section('setup');
{
  const s = E.newGame(42);
  ok(s.wave === 1, 'wave 1');
  ok(s.enemies.length === 2, 'two crawlers', s.enemies.length);
  ok(s.enemies.every(e => e.type === 'crawler'), 'all crawlers');
  ok(s.player.hp === 4 && s.player.ap === 3, 'player hp/ap');
  ok(s.grid.every(v => v === 0), 'empty grid');
  ok(s.enemies.every(e => E.tileAt(s, e.x, e.y) === E.FLOOR), 'spawned on floor');
  ok(s.enemies.every(e => E.manhattan(e, s.player) >= 5), 'spawned far away');
}

section('movement');
{
  const s = E.newGame(7);
  ok(E.movePlayer(s, 8, 7).ok, 'move right');
  ok(s.player.ap === 2, 'ap spent');
  ok(!E.movePlayer(s, 10, 7).ok, 'no long moves');
  ok(!E.movePlayer(s, 9, 8).ok, 'no diagonal');
  s.grid[E.idx(6, 7)] = E.RUBBLE;
  ok(!E.movePlayer(s, 6, 7).ok, 'rubble blocks');
}

section('strike kills and leaves a husk');
{
  const s = E.newGame(3);
  s.enemies = [{ id: 99, type: 'crawler', x: 8, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false }];
  ok(E.strike(s, 99).ok, 'strike lands');
  ok(s.enemies[0].dead, 'enemy dead');
  ok(E.tileAt(s, 8, 7) === E.RUBBLE, 'husk left behind');
  ok(s.player.ap === 2, 'strike costs 2 and momentum pays 1 back', s.player.ap);
  ok(!E.strike(s, 99).ok, 'cannot strike a corpse');
}

section('brute takes two hits');
{
  const s = E.newGame(3);
  s.enemies = [{ id: 5, type: 'brute', x: 8, y: 7, hp: 2, maxHp: 2, state: 'idle', dead: false }];
  s.player.ap = 6;
  E.strike(s, 5);
  ok(!s.enemies[0].dead, 'brute survives first hit');
  E.strike(s, 5);
  ok(s.enemies[0].dead, 'brute dies to second');
}

section('shatter');
{
  const s = E.newGame(9);
  s.grid[E.idx(9, 7)] = E.RUBBLE;
  s.enemies = [
    { id: 11, type: 'crawler', x: 9, y: 6, hp: 1, maxHp: 1, state: 'idle', dead: false },
    { id: 12, type: 'crawler', x: 10, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false },
  ];
  const r = E.shatter(s, 9, 7);
  ok(r.ok && r.chain === 2, 'two killed by shrapnel', r);
  ok(E.tileAt(s, 9, 7) === E.FLOOR, 'husk consumed');
  ok(s.score >= 100, 'chain bonus applied', s.score);
  ok(!E.shatter(s, 9, 7).ok, 'nothing there to shatter');
  s.grid[E.idx(0, 0)] = E.RUBBLE;
  ok(!E.shatter(s, 0, 0).ok, 'out of range rejected');
}

section('line of sight');
{
  const s = E.newGame(11);
  ok(E.hasLOS(s, 2, 7, 12, 7), 'clear row');
  s.grid[E.idx(7, 7)] = E.RUBBLE;
  ok(!E.hasLOS(s, 2, 7, 12, 7), 'rubble blocks');
  ok(E.hasLOS(s, 2, 2, 2, 7), 'clear column');
}

section('enemy turn');
{
  const s = E.newGame(5);
  s.enemies = [{ id: 21, type: 'crawler', x: 7, y: 4, hp: 1, maxHp: 1, state: 'idle', dead: false }];
  const before = E.manhattan(s.enemies[0], s.player);
  E.endTurn(s);
  const after = E.manhattan(s.enemies[0], s.player);
  ok(after === before - 1, 'crawler steps closer', { before, after });
  ok(s.player.ap === 3, 'ap refreshed');

  const t = E.newGame(5);
  t.enemies = [{ id: 22, type: 'crawler', x: 8, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false }];
  E.endTurn(t);
  ok(t.player.hp === 3, 'adjacent crawler bites', t.player.hp);
}

section('lancer telegraph then dash');
{
  const s = E.newGame(13);
  s.enemies = [{ id: 31, type: 'lancer', x: 3, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false, dir: null }];
  E.endTurn(s);
  ok(s.enemies[0].state === 'charge', 'telegraphs when aligned', s.enemies[0].state);
  ok(s.player.hp === 4, 'no damage on telegraph turn');
  E.endTurn(s);
  ok(s.player.hp === 2, 'dash hits for 2', s.player.hp);
  ok(s.enemies[0].x === 6 && s.enemies[0].y === 7, 'lancer stops beside the player', [s.enemies[0].x, s.enemies[0].y]);
}

section('lancer out of dash range walks in first');
{
  const s = E.newGame(13);
  s.enemies = [{ id: 33, type: 'lancer', x: 1, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false, dir: null }];
  E.endTurn(s);
  ok(s.enemies[0].state === 'idle' && s.enemies[0].x === 2, 'walks closer instead of whiffing a dash', [s.enemies[0].x, s.enemies[0].state]);
}

section('rubble blocks the charge');
{
  const s = E.newGame(13);
  s.grid[E.idx(5, 7)] = E.RUBBLE;
  s.enemies = [{ id: 32, type: 'lancer', x: 2, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false, dir: null }];
  E.endTurn(s);
  ok(s.enemies[0].state !== 'charge', 'does not align through rubble', s.enemies[0].state);
  E.endTurn(s);
  ok(s.player.hp === 4, 'no damage', s.player.hp);
}

section('spitter aims then fires');
{
  const s = E.newGame(17);
  s.enemies = [{ id: 41, type: 'spitter', x: 11, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false }];
  E.endTurn(s);
  ok(s.enemies[0].state === 'aim', 'aims with sight', s.enemies[0].state);
  E.endTurn(s);
  ok(s.player.hp === 3, 'shot lands', s.player.hp);
}

section('wave clear spawns the next wave');
{
  const s = E.newGame(19);
  s.enemies = [{ id: 51, type: 'crawler', x: 8, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false }];
  E.strike(s, 51);
  E.endTurn(s);
  ok(s.wave === 2, 'wave 2 begins', s.wave);
  ok(s.enemies.length === 3, 'wave 2 has three', s.enemies.length);
  ok(s.banner && s.banner.text === 'WAVE 2', 'banner set');
}

section('death ends the run');
{
  const s = E.newGame(23);
  s.player.hp = 1;
  s.enemies = [{ id: 61, type: 'crawler', x: 8, y: 7, hp: 1, maxHp: 1, state: 'idle', dead: false }];
  E.endTurn(s);
  ok(s.phase === 'over', 'phase over', s.phase);
  ok(!E.movePlayer(s, 7, 8).ok, 'no actions after death');
}

section('never trapped: player can always reach a husk-free neighbour');
{
  let worst = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const s = E.newGame(seed);
    for (let i = 0; i < 40; i++) {
      const open = [[1,0],[-1,0],[0,1],[0,-1]]
        .map(([dx, dy]) => ({ x: s.player.x + dx, y: s.player.y + dy }))
        .filter(p => E.isFree(s, p.x, p.y));
      worst = Math.max(worst, 4 - open.length);
      if (s.phase !== 'play') break;
      E.endTurn(s);
    }
  }
  ok(worst <= 3, 'never fully walled in by spawn logic', worst);
}

section('long random play does not break');
{
  const s = E.newGame(777);
  let actions = 0, crashed = null;
  try {
    for (let turn = 0; turn < 400 && s.phase === 'play'; turn++) {
      let guard = 0;
      while (s.player.ap > 0 && guard++ < 10) {
        const r = s.rng();
        const adjacent = s.enemies.filter(e => E.manhattan(e, s.player) === 1);
        const rubbleNear = [];
        for (let y = 0; y < E.ROWS; y++) for (let x = 0; x < E.COLS; x++)
          if (s.grid[E.idx(x, y)] === E.RUBBLE && E.manhattan({ x, y }, s.player) <= E.SHATTER_RANGE) rubbleNear.push({ x, y });
        if (adjacent.length && (r < 0.6 || s.player.ap >= 2)) E.strike(s, adjacent[0].id);
        else if (rubbleNear.length && r < 0.85) E.shatter(s, rubbleNear[0].x, rubbleNear[0].y);
        else {
          const opts = [[1,0],[-1,0],[0,1],[0,-1]]
            .map(([dx, dy]) => ({ x: s.player.x + dx, y: s.player.y + dy }))
            .filter(p => E.isFree(s, p.x, p.y));
          if (opts.length) E.movePlayer(s, opts[Math.floor(s.rng() * opts.length)].x, opts[Math.floor(s.rng() * opts.length)].y);
          else break;
        }
        actions++;
      }
      E.endTurn(s);
      // invariants
      for (const e of s.enemies.filter(e => !e.dead)) {
        if (!E.inBounds(e.x, e.y)) throw new Error('enemy out of bounds');
        if (E.tileAt(s, e.x, e.y) !== E.FLOOR) throw new Error('enemy inside rubble');
      }
      const seen = new Set();
      for (const e of s.enemies.filter(e => !e.dead)) { const k = e.x + ',' + e.y; if (seen.has(k)) throw new Error('stacked enemies'); seen.add(k); }
      if (E.tileAt(s, s.player.x, s.player.y) !== E.FLOOR) throw new Error('player inside rubble');
    }
  } catch (err) { crashed = err.message; }
  ok(!crashed, 'no invariant broken', crashed);
  ok(actions > 50, 'simulation did real work', actions);
  console.log('       reached wave', s.wave, 'score', s.score, 'phase', s.phase);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
