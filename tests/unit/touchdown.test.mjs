// Touchdown game logic (site/web/games/touchdown-core.mjs): deterministic with a fixed seed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, step, judge, heightAt, makeTerrain, levelParams, landingScore, craftPoints, altitude,
  CRAFT, SAFE, START_FUEL, WORLD_H, LIVES } from '../../site/web/games/touchdown-core.mjs';
import { rng } from '../../site/web/games/rng.mjs';

/** Put the craft just above the middle of a pad with the given velocity and angle. */
function overPad(g, pad, { vx = 0, vy = 10, a = 0 } = {}) {
  Object.assign(g.craft, { x: (pad.x1 + pad.x2) / 2, y: pad.y - CRAFT.legY - 0.5, vx, vy, a });
}

test('terrain: one flat pad per multiplier (2, 3, 5), narrower pads score more, inside the world', () => {
  const { pts, pads } = makeTerrain(1000, 1, rng(1));
  assert.deepEqual(pads.map((p) => p.mult).sort(), [2, 3, 5]);
  const width = Object.fromEntries(pads.map((p) => [p.mult, p.x2 - p.x1]));
  assert.ok(width[5] < width[3] && width[3] < width[2]);
  for (const p of pads) {
    assert.ok(p.x1 >= 0 && p.x2 <= 1000);
    for (const x of [p.x1, (p.x1 + p.x2) / 2, p.x2]) assert.ok(Math.abs(heightAt(pts, x) - p.y) < 1e-9, 'flat');
    assert.ok(p.x2 - p.x1 >= CRAFT.legX * 2 + 8, 'wide enough for both feet');
  }
  assert.ok(pts.every((p) => p.y >= WORLD_H * 0.45 && p.y <= WORLD_H * 0.95));
});

test('levels get harder: more gravity, wind from level 3, narrower pads', () => {
  const r = rng(2);
  const l1 = levelParams(1, r), l3 = levelParams(3, r), l6 = levelParams(6, r);
  assert.ok(l1.gravity < l3.gravity && l3.gravity < l6.gravity);
  assert.equal(l1.wind, 0);
  assert.notEqual(l3.wind, 0);
  assert.ok(l6.padScale < l1.padScale);
});

test('gravity pulls, thrust pushes and burns fuel', () => {
  const g = createGame({ width: 1000, height: 600, seed: 3 });
  g.craft.vx = 0;
  for (let i = 0; i < 30; i++) step(g, {}, 0.016);
  assert.ok(g.craft.vy > 10, 'falling');
  const fuel = g.craft.fuel; const vy = g.craft.vy;
  for (let i = 0; i < 30; i++) step(g, { thrust: true }, 0.016);
  assert.ok(g.craft.vy < vy, 'slowed by thrust');
  assert.ok(g.craft.fuel < fuel);
});

test('a gentle, level touchdown on a pad scores pad multiplier × (50 + fuel/10) and moves to the next level', () => {
  const g = createGame({ width: 1000, height: 600, seed: 4 });
  const pad = g.terrain.pads.find((p) => p.mult === 3);
  overPad(g, pad, { vy: 10 });
  g.craft.fuel = 400;
  const events = step(g, {}, 0.05);
  assert.ok(events.includes('landed'), events.join());
  assert.equal(g.score, landingScore(400, 3));
  assert.equal(landingScore(400, 3), 3 * (50 + 40));
  let next = false;
  for (let i = 0; i < 60 && !next; i++) next = step(g, {}, 0.05).includes('level');
  assert.ok(next);
  assert.equal(g.level, 2);
  assert.equal(g.craft.fuel, START_FUEL);
});

test('too fast, tilted or off a pad is a failed deployment and costs a craft', () => {
  for (const [opts, reason] of [[{ vy: SAFE.vy + 15 }, 'speed'], [{ vx: SAFE.vx + 10 }, 'speed'], [{ a: SAFE.angle + 0.15 }, 'angle']]) {
    const g = createGame({ width: 1000, height: 600, seed: 5 });
    overPad(g, g.terrain.pads[0], opts);
    const events = step(g, {}, 0.05);
    assert.ok(events.includes(`crash:${reason}`), `${reason}: ${events.join()}`);
    assert.equal(g.lives, LIVES - 1);
  }
  const g = createGame({ width: 1000, height: 600, seed: 6 });
  const pad = g.terrain.pads[0];
  const x = pad.x2 + 60 < g.W ? pad.x2 + 60 : pad.x1 - 60;
  Object.assign(g.craft, { x, y: heightAt(g.terrain.pts, x) - CRAFT.legY - 0.2, vx: 0, vy: 5, a: 0 });
  assert.equal(judge({ ...g, craft: { ...g.craft, y: g.craft.y + 1 } }).reason, 'terrain');
});

test('after a crash the craft is relaunched; with no craft left the game is over', () => {
  const g = createGame({ width: 1000, height: 600, seed: 7 });
  for (let n = 0; n < LIVES; n++) {
    overPad(g, g.terrain.pads[0], { vy: 120 });
    step(g, {}, 0.05);
    for (let i = 0; i < 60 && g.phase === 'crashed' && !g.over; i++) step(g, {}, 0.05);
  }
  assert.equal(g.over, true);
  assert.equal(g.lives, 0);
});

test('no thrust without fuel; altitude is measured from the feet to the ground', () => {
  const g = createGame({ width: 1000, height: 600, seed: 8 });
  g.craft.fuel = 0;
  const vy = g.craft.vy;
  step(g, { thrust: true }, 0.05);
  assert.equal(g.craft.thrusting, false);
  assert.ok(g.craft.vy > vy);
  const feet = craftPoints({ ...g.craft, a: 0 }).left.y;
  assert.ok(Math.abs(altitude(g) - (heightAt(g.terrain.pts, g.craft.x) - feet)) < 1e-6);
});
