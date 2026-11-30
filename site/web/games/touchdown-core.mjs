// Touchdown: the game logic, pure and DOM-free (drawing and input in touchdown.mjs).
// An original lander game: steer a craft down to a pad on a jagged vector landscape, against gravity,
// with limited fuel and, from level 3, wind. Narrow pads score more. Land too fast, tilted or off a
// pad and the deployment fails. Each level: more gravity, more wind, rougher terrain, narrower pads.
//
// The world is 600 units high and as wide as the screen's aspect ratio allows (min 600), so the
// physics are the same on every screen; the renderer scales it. y grows downward; angle 0 = upright.

import { rng } from './rng.mjs';

export const WORLD_H = 600;
export const CRAFT = { r: 9, legX: 8, legY: 10, turn: 2.6, thrust: 92, burn: 50 };
export const SAFE = { vy: 34, vx: 22, angle: 0.2 };
export const START_FUEL = 900;
export const LIVES = 3;
const PADS = [{ mult: 2, w: 78 }, { mult: 3, w: 52 }, { mult: 5, w: 32 }];
const MIN_PAD = CRAFT.legX * 2 + 8;

export function levelParams(level, random) {
  const k = level - 1;
  return {
    gravity: Math.min(70, 36 + 5 * k),
    wind: level >= 3 ? (random() < 0.5 ? -1 : 1) * Math.min(20, 5 + 3 * (level - 3)) * (0.6 + random() * 0.4) : 0,
    roughness: Math.min(1, 0.45 + 0.08 * k),
    padScale: Math.max(0.6, 1 - 0.06 * k),
  };
}

/** A jagged ridge line across the world with flat pads cut into it. */
export function makeTerrain(width, level, random) {
  const p = levelParams(level, random);
  const step = 22;
  const n = Math.ceil(width / step) + 1;
  const pts = [];
  let y = WORLD_H * (0.72 + random() * 0.1);
  for (let i = 0; i < n; i++) {
    y += (random() - 0.5) * 70 * p.roughness;
    y = Math.max(WORLD_H * 0.45, Math.min(WORLD_H * 0.95, y));
    pts.push({ x: Math.min(width, i * step), y });
  }
  // pads at separate places, flattened at the local height
  const pads = [];
  const order = [...PADS].sort(() => random() - 0.5);
  const slots = order.length;
  order.forEach((pd, i) => {
    const w = Math.max(MIN_PAD, pd.w * p.padScale);
    const lo = (width / slots) * i + 30, hi = (width / slots) * (i + 1) - 30 - w;
    const x1 = lo + random() * Math.max(0, hi - lo);
    const x2 = x1 + w;
    const py = heightAt(pts, (x1 + x2) / 2);
    for (const q of pts) if (q.x >= x1 - step && q.x <= x2 + step) q.y = py;
    pads.push({ x1, x2, y: py, mult: pd.mult });
  });
  // make sure pad edges are exact points of the line
  for (const pd of pads) { pts.push({ x: pd.x1, y: pd.y }, { x: pd.x2, y: pd.y }); }
  pts.sort((a, b) => a.x - b.x);
  return { pts, pads };
}

/** Height of the ground line at x (linear between points). */
export function heightAt(pts, x) {
  if (x <= pts[0].x) return pts[0].y;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].x >= x) {
      const a = pts[i - 1], b = pts[i];
      const f = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return a.y + (b.y - a.y) * f;
    }
  }
  return pts[pts.length - 1].y;
}

const worldWidth = (w, h) => Math.max(WORLD_H, (WORLD_H * w) / h);

export function createGame({ width, height, seed } = {}) {
  const g = { random: rng(seed), W: worldWidth(width, height), level: 0, score: 0, lives: LIVES, landings: 0, over: false, events: [], particles: [] };
  nextLevel(g);
  return g;
}

export function nextLevel(g) {
  g.level += 1;
  g.params = levelParams(g.level, g.random);
  g.terrain = makeTerrain(g.W, g.level, g.random);
  launch(g);
}

/** Put a fresh craft at the top, drifting sideways, with a full tank. */
export function launch(g) {
  const fromLeft = g.random() < 0.5;
  g.craft = { x: fromLeft ? g.W * 0.12 : g.W * 0.88, y: 130, vx: (fromLeft ? 1 : -1) * (20 + g.random() * 20), vy: 0, a: 0, fuel: START_FUEL, thrusting: false };
  g.phase = 'flying'; // flying | landed | crashed
  g.phaseTime = 0;
  g.outcome = null;
}

export function resize(g, width, height) {
  const W = worldWidth(width, height);
  if (Math.abs(W - g.W) < 1) return;
  const f = W / g.W;
  g.W = W;
  for (const p of g.terrain.pts) p.x *= f;
  for (const pd of g.terrain.pads) { pd.x1 *= f; pd.x2 *= f; }
  g.craft.x *= f;
}

/** Points of the craft in world space: the two feet and the top of the hull. */
export function craftPoints(c) {
  const s = Math.sin(c.a), co = Math.cos(c.a);
  const tr = (x, y) => ({ x: c.x + x * co - y * s, y: c.y + x * s + y * co });
  return { left: tr(-CRAFT.legX, CRAFT.legY), right: tr(CRAFT.legX, CRAFT.legY), top: tr(0, -CRAFT.r), mid: tr(0, CRAFT.r * 0.6) };
}

function burst(g, x, y, n, speed = 70, life = 1) {
  for (let i = 0; i < n; i++) {
    const a = g.random() * Math.PI * 2; const v = speed * (0.3 + g.random());
    g.particles.push({ x, y, vx: Math.sin(a) * v, vy: -Math.cos(a) * v - 20, life, max: life });
  }
}

/** Judge a touchdown: { ok, reason, pad }. */
export function judge(g) {
  const c = g.craft; const pts = craftPoints(c);
  const pad = g.terrain.pads.find((p) => pts.left.x >= p.x1 - 1 && pts.right.x <= p.x2 + 1);
  if (!pad) return { ok: false, reason: 'terrain' };
  if (Math.abs(c.a) > SAFE.angle) return { ok: false, reason: 'angle', pad };
  if (c.vy > SAFE.vy || Math.abs(c.vx) > SAFE.vx) return { ok: false, reason: 'speed', pad };
  return { ok: true, pad };
}

/** Points for a landing: the pad multiplier times a base plus the fuel left. */
export const landingScore = (fuel, mult) => mult * (50 + Math.round(fuel / 10));

/**
 * Advance the game by dt seconds.
 * @param {{left?: boolean, right?: boolean, thrust?: boolean}} input
 * @returns {string[]} events: thrust, lowFuel, noFuel, landed, crash:<reason>, level, over
 */
export function step(g, input, dt) {
  g.events = [];
  for (const p of g.particles) { p.vy += g.params.gravity * 0.5 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  g.particles = g.particles.filter((p) => p.life > 0);
  if (g.over) return g.events;
  const c = g.craft;
  g.phaseTime += dt;

  if (g.phase === 'landed') { if (g.phaseTime > 2.2) { nextLevel(g); g.events.push('level'); } return g.events; }
  if (g.phase === 'crashed') {
    if (g.phaseTime > 2.2) { if (g.lives <= 0) { g.over = true; g.events.push('over'); } else launch(g); }
    return g.events;
  }

  if (input.left) c.a -= CRAFT.turn * dt;
  if (input.right) c.a += CRAFT.turn * dt;
  c.a = Math.max(-Math.PI * 0.9, Math.min(Math.PI * 0.9, c.a));
  const hadFuel = c.fuel > 0;
  c.thrusting = !!input.thrust && c.fuel > 0;
  if (c.thrusting) {
    c.vx += Math.sin(c.a) * CRAFT.thrust * dt;
    c.vy -= Math.cos(c.a) * CRAFT.thrust * dt;
    const before = c.fuel;
    c.fuel = Math.max(0, c.fuel - CRAFT.burn * dt);
    if (before > START_FUEL * 0.2 && c.fuel <= START_FUEL * 0.2) g.events.push('lowFuel');
  }
  if (hadFuel && c.fuel === 0) g.events.push('noFuel');
  c.vy += g.params.gravity * dt;
  c.vx += g.params.wind * dt * 0.5;
  c.x += c.vx * dt; c.y += c.vy * dt;
  // side walls and a ceiling
  if (c.x < CRAFT.r) { c.x = CRAFT.r; c.vx = Math.abs(c.vx) * 0.3; }
  if (c.x > g.W - CRAFT.r) { c.x = g.W - CRAFT.r; c.vx = -Math.abs(c.vx) * 0.3; }
  if (c.y < -150) { c.y = -150; c.vy = Math.max(0, c.vy); }

  // contact with the ground
  const p = craftPoints(c);
  const pts = g.terrain.pts;
  const touching = [p.left, p.right, p.top, p.mid].some((q) => q.y >= heightAt(pts, q.x));
  if (touching) {
    const verdict = judge(g);
    if (verdict.ok) {
      const pts2 = landingScore(c.fuel, verdict.pad.mult);
      g.score += pts2; g.landings += 1;
      c.y = verdict.pad.y - CRAFT.legY; c.vx = c.vy = 0; c.a = 0; c.thrusting = false;
      g.phase = 'landed'; g.phaseTime = 0; g.outcome = { ok: true, mult: verdict.pad.mult, points: pts2 };
      g.events.push('landed');
    } else {
      burst(g, c.x, c.y, 26, 90, 1.3);
      g.lives -= 1; c.thrusting = false;
      g.phase = 'crashed'; g.phaseTime = 0; g.outcome = { ok: false, reason: verdict.reason };
      g.events.push(`crash:${verdict.reason}`);
    }
  }
  if (c.thrusting) g.events.push('thrust');
  return g.events;
}

/** Height of the craft's feet above the ground straight below it. */
export const altitude = (g) => Math.max(0, heightAt(g.terrain.pts, g.craft.x) - (g.craft.y + CRAFT.legY));
