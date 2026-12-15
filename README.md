# REMAINS

*Every kill becomes a wall.*

A turn-based survival game on a 15 × 15 arena, played in a desktop browser. Every enemy
you cut down leaves a husk where it fell: permanent rubble that blocks movement, blocks
sight, and can be shattered for shrapnel. Your only cover is the cover you make out of
the things that tried to kill you.

Play: https://opengame.io/g/j4vhq3fwfg

## How it plays

- You get **3 actions** a turn and **4 lives**.
- **Move** one tile (1 AP). **Strike** an adjacent foe (2 AP). **Shatter** a husk within
  4 tiles (1 AP) — everything standing beside it takes 1 damage.
- **Every kill pays one action back**, so a good turn can take down two or three things.
- Killed enemies become **rubble**: it stops movement, stops line of sight, and stops a
  lancer's charge. The rubble you leave behind is what you fight from — and sometimes
  what traps you.
- Four kinds of enemy: **Crawlers** (walk and bite), **Lancers** (telegraph a four-tile
  charge along a clear line), **Spitters** (aim through line of sight and fire), and
  **Brutes** (two hits, slow, heavy).
- Waves grow. You get one life back every second wave.

Controls: mouse (click a tile to move, a foe to strike, a husk to shatter) or WASD /
arrows; **Space** ends the turn; **R** restarts; **M** mutes.

## How it is built

- Plain ES modules, no dependencies, no build step. Everything is drawn on a single
  Canvas 2D surface; all sound is synthesised at runtime with WebAudio (no audio assets).
- `src/engine.js` — pure rules and state: grid, actions, enemy AI (BFS pursuit, line of
  sight, telegraphs), waves, scoring. No DOM, so it runs in Node for tests.
- `src/render.js` — the whole visual layer: floor, husks, the four enemy silhouettes,
  telegraphs, particles, vignette. It takes a 2D context, so the same drawing code can be
  rendered headlessly.
- `src/audio.js` — a small synth for every sound in the game.
- `src/main.js` — input, the game loop, HUD, and the mapping from engine events to
  particles, screen shake and sound.

## Tests

```bash
node tools/test-engine.mjs   # 47 rules tests, plus a 400-turn randomised invariant run
node tools/sim2.mjs          # difficulty curve: heuristic player over 60 seeds
node tools/shot.mjs          # renders frames headlessly to tools/out
```

`tools/` is excluded from the uploaded game (`.opengameignore`).

## Credits

Design, code and art are procedural and original. Built for OpenGame Game Jam #1.
