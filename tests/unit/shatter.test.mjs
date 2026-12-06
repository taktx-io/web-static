// Shatter game logic (site/web/games/shatter-core.mjs): deterministic with a fixed seed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, shatter, dist, safeSpot, SIZES, RESTART, MAINFRAME, EXTRA_LIFE_EVERY } from '../../site/web/games/shatter-core.mjs';

const idle = {};
const quiet = (g) => { g.rocks = []; g.mainframe = null; g.ship.invulnerable = 0; };

test('a new game: wave 1 with four monoliths, none on top of the ship', () => {
  const g = createGame({ width: 800, height: 600, seed: 1 });
  assert.equal(g.wave, 1);
  assert.equal(g.rocks.length, 4);
  assert.ok(g.rocks.every((r) => r.kind === 'monolith' && dist(r, g.ship, g.w, g.h) > 100));
  assert.equal(g.lives, 3);
});

test('monoliths split into services, services into functions, functions disappear', () => {
  const g = createGame({ width: 800, height: 600, seed: 2 });
  g.rocks = [{ kind: 'monolith', x: 100, y: 100, vx: 0, vy: 0, r: SIZES.monolith.r, rot: 0, spin: 0 }];
  shatter(g, 0);
  assert.deepEqual(g.rocks.map((r) => r.kind), ['service', 'service']);
  assert.equal(g.score, SIZES.monolith.score);
  shatter(g, 0);
  assert.deepEqual(g.rocks.map((r) => r.kind).sort(), ['function', 'function', 'function', 'service']);
  const fi = g.rocks.findIndex((r) => r.kind === 'function');
  shatter(g, fi);
  assert.equal(g.rocks.length, 3);
  assert.equal(g.decoupled, 3);
  assert.equal(g.score, SIZES.monolith.score + SIZES.service.score + SIZES.function.score);
});

test('a bullet fired at a rock shatters it', () => {
  const g = createGame({ width: 800, height: 600, seed: 3 });
  quiet(g);
  g.rocks = [{ kind: 'function', x: 400, y: 240, vx: 0, vy: 0, r: SIZES.function.r, rot: 0, spin: 0 }, { kind: 'monolith', x: 50, y: 50, vx: 0, vy: 0, r: 44, rot: 0, spin: 0 }];
  step(g, { fire: true }, 0.016);
  const events = [];
  for (let i = 0; i < 30; i++) events.push(...step(g, idle, 0.016));
  assert.ok(events.includes('shatter:function'));
  assert.equal(g.rocks.length, 1);
});

test('thrust gives inertia; the world wraps at the edges', () => {
  const g = createGame({ width: 800, height: 600, seed: 4 });
  quiet(g); g.rocks = [{ kind: 'monolith', x: 50, y: 50, vx: 0, vy: 0, r: 44, rot: 0, spin: 0 }];
  for (let i = 0; i < 30; i++) step(g, { thrust: true }, 0.016);
  const vy = g.ship.vy;
  assert.ok(vy < -50);
  step(g, idle, 0.016);
  assert.ok(g.ship.vy < 0 && g.ship.vy > vy, 'keeps moving, slowly losing speed');
  g.ship.y = 1; g.ship.vy = -200; step(g, idle, 0.02);
  assert.ok(g.ship.y > 590, 'wrapped to the bottom');
});

test('hitting a rock costs a life; three lives and the game is over', () => {
  const g = createGame({ width: 800, height: 600, seed: 5 });
  for (let n = 0; n < 3; n++) {
    quiet(g);
    g.ship.alive = true;
    g.rocks = [{ kind: 'monolith', x: g.ship.x, y: g.ship.y, vx: 0, vy: 0, r: 44, rot: 0, spin: 0 }];
    step(g, idle, 0.016);
  }
  assert.equal(g.lives, 0);
  assert.equal(g.over, true);
});

test('an extra life every 10000 points', () => {
  const g = createGame({ width: 800, height: 600, seed: 6 });
  g.score = EXTRA_LIFE_EVERY - 10;
  g.rocks = [{ kind: 'function', x: 10, y: 10, vx: 0, vy: 0, r: 12, rot: 0, spin: 0 }, ...g.rocks];
  g.events = [];
  shatter(g, 0);
  assert.equal(g.lives, 4);
  assert.ok(g.events.includes('extraLife'));
});

test('rollout restart jumps the ship, and sometimes ends in CrashLoopBackOff', () => {
  const saved = RESTART.failChance;
  try {
    RESTART.failChance = 0;
    const g = createGame({ width: 800, height: 600, seed: 7 });
    quiet(g); g.rocks = [{ kind: 'monolith', x: 50, y: 50, vx: 0, vy: 0, r: 44, rot: 0, spin: 0 }];
    const before = { x: g.ship.x, y: g.ship.y };
    assert.ok(step(g, { restart: true }, 0.016).includes('restart'));
    assert.notDeepEqual({ x: g.ship.x, y: g.ship.y }, before);
    RESTART.failChance = 1;
    g.restartCooldown = 0;
    assert.ok(step(g, { restart: true }, 0.016).includes('death:restart'));
    assert.ok(g.texts.some((t) => t.text === 'CrashLoopBackOff'));
  } finally { RESTART.failChance = saved; }
});

test('the legacy mainframe appears during a wave and takes three hits', () => {
  const g = createGame({ width: 800, height: 600, seed: 8 });
  g.rocks = [{ kind: 'monolith', x: 50, y: 50, vx: 0, vy: 0, r: 44, rot: 0, spin: 0 }];
  g.ship.invulnerable = 1e9;
  let seen = false;
  for (let i = 0; i < (MAINFRAME.firstAfter + 1) / 0.05 && !seen; i++) seen = step(g, idle, 0.05).includes('mainframe');
  assert.ok(seen);
  const mf = g.mainframe;
  mf.x = 400; // it enters from outside the screen; move it into view for the shot
  for (let k = 0; k < MAINFRAME.hp; k++) g.bullets.push({ x: mf.x, y: mf.y, vx: 0, vy: 0, life: 1 });
  const before = g.score;
  assert.ok(step(g, idle, 0.001).includes('mainframeDown'));
  assert.equal(g.score, before + MAINFRAME.score);
});

test('clearing all rocks starts the next, larger wave', () => {
  const g = createGame({ width: 800, height: 600, seed: 9 });
  quiet(g);
  assert.ok(step(g, idle, 0.016).includes('wave'));
  assert.equal(g.wave, 2);
  assert.equal(g.rocks.length, 5);
});

test('after a death the ship always comes back, even with a busy centre and a mainframe on screen', () => {
  const g = createGame({ width: 800, height: 600, seed: 10 });
  quiet(g);
  // a rock parked on the centre and a mainframe crossing: the old rule waited for both to go away
  g.rocks = [{ kind: 'monolith', x: 400, y: 300, vx: 0, vy: 0, r: 44, rot: 0, spin: 0 }];
  g.mainframe = { x: 200, y: 150, dir: 1, hp: 3, fire: 99, t: 0, baseY: 150 };
  g.ship.x = 400; g.ship.y = 300;
  step(g, idle, 0.016);
  assert.equal(g.ship.alive, false);
  assert.equal(g.lives, 2);
  let back = false;
  for (let i = 0; i < 120 && !back; i++) back = step(g, idle, 0.016).includes('respawn');
  assert.ok(back, 'respawned within about two seconds');
  assert.ok(g.ship.alive && g.ship.invulnerable > 0);
  assert.ok(dist(g.ship, g.rocks[0] ?? { x: -1e9, y: -1e9 }, g.w, g.h) > 100, 'not on top of the rock');
});

test('safeSpot prefers the centre and otherwise the point furthest from danger', () => {
  const g = createGame({ width: 800, height: 600, seed: 11 });
  quiet(g);
  assert.deepEqual(safeSpot(g), { x: 400, y: 300 });
  g.rocks = [{ kind: 'monolith', x: 400, y: 300, vx: 0, vy: 0, r: 44, rot: 0, spin: 0 }];
  const p = safeSpot(g);
  assert.ok(dist(p, g.rocks[0], g.w, g.h) > 200);
});
