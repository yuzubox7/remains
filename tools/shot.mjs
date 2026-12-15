import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import fs from 'node:fs';
import * as E from '../src/engine.js';
import * as R from '../src/render.js';

const W = 1600, H = 900;
const outDir = new URL('./out/', import.meta.url);
fs.mkdirSync(outDir, { recursive: true });

const view = R.layout(W, H);
const fx = [];

function frame(state, name, hover = null) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  R.draw(ctx, state, view, fx, 4000, hover, 0);
  const buf = canvas.toBuffer('image/png');
  fs.writeFileSync(new URL(name + '.png', outDir), buf);
  console.log('wrote', name + '.png', buf.length);
}

// 1. early game: a few husks, a few enemies
{
  const s = E.newGame(1234);
  s.enemies = [
    { id: 1, type: 'crawler', x: 10, y: 5, hp: 1, maxHp: 1, state: 'idle', dead: false },
    { id: 2, type: 'lancer', x: 4, y: 9, hp: 1, maxHp: 1, state: 'charge', dir: [1, 0], dead: false },
    { id: 3, type: 'spitter', x: 12, y: 10, hp: 1, maxHp: 1, state: 'aim', dead: false },
    { id: 4, type: 'brute', x: 9, y: 11, hp: 1, maxHp: 2, state: 'idle', dead: false },
  ];
  for (const [x, y] of [[6, 6], [6, 7], [8, 8], [9, 7], [5, 9], [11, 8], [7, 9], [6, 10]]) s.grid[E.idx(x, y)] = E.RUBBLE;
  s.wave = 4; s.score = 1875; s.turn = 12;
  R.makeParticles(fx, 8, 8, view, { color: R.PALETTE.bone, count: 10 });
  R.makeRing(fx, 8, 8, view, { color: R.PALETTE.cyan });
  frame(s, 'mid', { x: 10, y: 5 });
  fx.length = 0;
}

// 2. dense late game
{
  const s = E.newGame(99);
  s.enemies = [
    { id: 1, type: 'crawler', x: 10, y: 3, hp: 1, maxHp: 1, state: 'idle', dead: false },
    { id: 2, type: 'crawler', x: 11, y: 4, hp: 1, maxHp: 1, state: 'idle', dead: false },
    { id: 3, type: 'lancer', x: 14, y: 7, hp: 1, maxHp: 1, state: 'charge', dir: [-1, 0], dead: false },
    { id: 4, type: 'spitter', x: 2, y: 2, hp: 1, maxHp: 1, state: 'idle', dead: false },
    { id: 5, type: 'brute', x: 3, y: 11, hp: 2, maxHp: 2, state: 'idle', dead: false },
  ];
  let rng = E.mulberry32(5);
  for (let i = 0; i < 34; i++) {
    const x = Math.floor(rng() * E.COLS), y = Math.floor(rng() * E.ROWS);
    if (Math.abs(x - 7) + Math.abs(y - 7) < 2) continue;
    s.grid[E.idx(x, y)] = E.RUBBLE;
  }
  s.wave = 9; s.score = 5125; s.turn = 40;
  frame(s, 'late', { x: 7, y: 6 });
}

// 3. forced-husk wall pattern near player
{
  const s = E.newGame(7);
  s.enemies = [{ id: 1, type: 'crawler', x: 8, y: 6, hp: 1, maxHp: 1, state: 'idle', dead: false }];
  for (let x = 4; x <= 10; x++) s.grid[E.idx(x, 5)] = E.RUBBLE;
  for (let y = 5; y <= 9; y++) s.grid[E.idx(4, y)] = E.RUBBLE;
  s.wave = 2; s.score = 300;
  frame(s, 'wall', { x: 8, y: 6 });
}
