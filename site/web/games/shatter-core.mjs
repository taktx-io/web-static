// Shatter: the game logic, pure and DOM-free (rendering and input live in shatter.mjs).
// An original vector shooter: a ship with rotation, thrust and inertia breaks drifting monoliths into
// services and services into functions. Now and then a legacy mainframe crawls across and fires
// back. The hyperspace jump is a "rollout restart", which sometimes ends in CrashLoopBackOff.
//
// Units: the world is the canvas in CSS pixels; time in seconds; angles in radians (0 = up).

export const SIZES = {
  monolith: { r: 44, speed: [26, 52], score: 20, next: 'service', pieces: 2 },
  service: { r: 25, speed: [55, 95], score: 50, next: 'function', pieces: 3 },
  function: { r: 12, speed: [85, 140], score: 100, next: null, pieces: 0 },
};
export const SHIP = { r: 11, turn: 4.4, thrust: 280, drag: 0.55, max: 430 };
export const BULLET = { speed: 560, life: 0.85, max: 5, cooldown: 0.16 };
export const MAINFRAME = { w: 46, h: 30, hp: 3, speed: 46, fireEvery: 1.7, score: 500, firstAfter: 18, every: 26 };
export const EXTRA_LIFE_EVERY = 10000;
export const RESTART = { cooldown: 1.2, failChance: 1 / 8 };
const RESPAWN_DELAY = 1.6, INVULNERABLE = 2.2, SAFE_RADIUS = 110;

/** Small seeded random generator (mulberry32), so tests are deterministic. */
export function rng(seed = Date.now()) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const wrap = (v, max) => ((v % max) + max) % max;
/** Shortest distance between two points on a wrapping (toroidal) world. */
export function dist(a, b, w, h) {
  let dx = Math.abs(a.x - b.x); let dy = Math.abs(a.y - b.y);
  dx = Math.min(dx, w - dx); dy = Math.min(dy, h - dy);
  return Math.hypot(dx, dy);
}

function rock(g, kind, x, y) {
  const s = SIZES[kind];
  const a = g.random() * Math.PI * 2;
  const v = s.speed[0] + g.random() * (s.speed[1] - s.speed[0]);
  return { kind, x, y, vx: Math.sin(a) * v, vy: -Math.cos(a) * v, r: s.r, rot: g.random() * Math.PI * 2, spin: (g.random() - 0.5) * 1.2 };
}

export function spawnWave(g) {
  g.wave += 1;
  const n = Math.min(3 + g.wave, 10);
  for (let i = 0; i < n; i++) {
    let x, y, tries = 0;
    do { x = g.random() * g.w; y = g.random() * g.h; tries++; } while (dist({ x, y }, g.ship, g.w, g.h) < SAFE_RADIUS * 1.6 && tries < 30);
    g.rocks.push(rock(g, 'monolith', x, y));
  }
  g.waveTime = 0;
  g.nextMainframe = MAINFRAME.firstAfter;
}

export function createGame({ width, height, seed } = {}) {
  const g = {
    w: width, h: height, random: rng(seed),
    ship: { x: width / 2, y: height / 2, vx: 0, vy: 0, a: 0, alive: true, invulnerable: INVULNERABLE, respawn: 0, thrusting: false },
    rocks: [], bullets: [], enemyBullets: [], particles: [], texts: [], mainframe: null,
    score: 0, decoupled: 0, lives: 3, wave: 0, waveTime: 0, nextMainframe: MAINFRAME.firstAfter,
    nextLife: EXTRA_LIFE_EVERY, fireCooldown: 0, restartCooldown: 0, over: false, time: 0, events: [],
  };
  spawnWave(g);
  return g;
}

export function resize(g, width, height) {
  const sx = width / g.w, sy = height / g.h;
  for (const o of [g.ship, ...g.rocks, ...g.bullets, ...g.enemyBullets]) { o.x *= sx; o.y *= sy; }
  if (g.mainframe) { g.mainframe.x *= sx; g.mainframe.y *= sy; }
  g.w = width; g.h = height;
}

function burst(g, x, y, n, speed = 120, life = 0.7) {
  for (let i = 0; i < n; i++) {
    const a = g.random() * Math.PI * 2; const v = speed * (0.3 + g.random());
    g.particles.push({ x, y, vx: Math.sin(a) * v, vy: -Math.cos(a) * v, life, max: life });
  }
}
const say = (g, text, x, y) => g.texts.push({ text, x, y, life: 1.4, max: 1.4 });

function addScore(g, points) {
  g.score += points;
  while (g.score >= g.nextLife) { g.lives += 1; g.nextLife += EXTRA_LIFE_EVERY; g.events.push('extraLife'); }
}

/** Break a rock: score, pieces of the next size, debris. */
export function shatter(g, i) {
  const r = g.rocks[i];
  const s = SIZES[r.kind];
  g.rocks.splice(i, 1);
  addScore(g, s.score);
  g.decoupled += 1;
  burst(g, r.x, r.y, r.kind === 'function' ? 6 : 10);
  if (s.next) for (let k = 0; k < s.pieces; k++) g.rocks.push(rock(g, s.next, r.x, r.y));
  g.events.push(`shatter:${r.kind}`);
}

/** The centre if nothing is near it, else the point on a grid furthest from every danger. */
export function safeSpot(g) {
  const dangers = [...g.rocks.map((r) => ({ x: r.x, y: r.y, r: r.r })), ...g.enemyBullets.map((b) => ({ x: b.x, y: b.y, r: 4 })),
    ...(g.mainframe ? [{ x: g.mainframe.x, y: g.mainframe.y, r: MAINFRAME.w }] : [])];
  const clearance = (p) => Math.min(Infinity, ...dangers.map((d) => dist(d, p, g.w, g.h) - d.r));
  const centre = { x: g.w / 2, y: g.h / 2 };
  if (clearance(centre) > SAFE_RADIUS) return centre;
  let best = centre; let bestC = clearance(centre);
  for (let i = 1; i < 8; i++) for (let j = 1; j < 6; j++) {
    const p = { x: (g.w * i) / 8, y: (g.h * j) / 6 };
    const c = clearance(p);
    if (c > bestC) { best = p; bestC = c; }
  }
  return best;
}

function killShip(g, why = 'crash') {
  const sh = g.ship;
  if (!sh.alive) return;
  sh.alive = false; sh.respawn = RESPAWN_DELAY; sh.vx = sh.vy = 0;
  burst(g, sh.x, sh.y, 18, 160, 1.1);
  g.lives -= 1;
  g.events.push(`death:${why}`);
  if (g.lives <= 0) { g.over = true; g.events.push('over'); }
}

/**
 * Advance the game by dt seconds.
 * @param {{left?: boolean, right?: boolean, thrust?: boolean, fire?: boolean, restart?: boolean}} input
 * @returns {string[]} events of this step (for sound-free feedback, tests and the status line)
 */
export function step(g, input, dt) {
  g.events = [];
  if (g.over) return g.events;
  g.time += dt; g.waveTime += dt;
  const sh = g.ship;
  g.fireCooldown = Math.max(0, g.fireCooldown - dt);
  g.restartCooldown = Math.max(0, g.restartCooldown - dt);

  // ship
  if (sh.alive) {
    if (input.left) sh.a -= SHIP.turn * dt;
    if (input.right) sh.a += SHIP.turn * dt;
    sh.thrusting = !!input.thrust;
    if (input.thrust) { sh.vx += Math.sin(sh.a) * SHIP.thrust * dt; sh.vy -= Math.cos(sh.a) * SHIP.thrust * dt; }
    const drag = Math.exp(-SHIP.drag * dt); sh.vx *= drag; sh.vy *= drag;
    const sp = Math.hypot(sh.vx, sh.vy); if (sp > SHIP.max) { sh.vx *= SHIP.max / sp; sh.vy *= SHIP.max / sp; }
    sh.x = wrap(sh.x + sh.vx * dt, g.w); sh.y = wrap(sh.y + sh.vy * dt, g.h);
    sh.invulnerable = Math.max(0, sh.invulnerable - dt);
    if (input.fire && g.fireCooldown === 0 && g.bullets.length < BULLET.max) {
      g.fireCooldown = BULLET.cooldown;
      g.bullets.push({ x: sh.x + Math.sin(sh.a) * SHIP.r, y: sh.y - Math.cos(sh.a) * SHIP.r,
        vx: sh.vx + Math.sin(sh.a) * BULLET.speed, vy: sh.vy - Math.cos(sh.a) * BULLET.speed, life: BULLET.life });
      g.events.push('fire');
    }
    if (input.restart && g.restartCooldown === 0) {
      g.restartCooldown = RESTART.cooldown;
      burst(g, sh.x, sh.y, 8, 90, 0.5);
      if (g.random() < RESTART.failChance) { say(g, 'CrashLoopBackOff', sh.x, sh.y); killShip(g, 'restart'); }
      else {
        sh.x = g.random() * g.w; sh.y = g.random() * g.h; sh.vx = sh.vy = 0;
        say(g, 'rollout restart', sh.x, sh.y);
        g.events.push('restart');
      }
    }
  } else if (!g.over) {
    // Back after a fixed delay, always: at the centre if it is clear, otherwise at the safest spot.
    // (Waiting for a clear centre could take very long in busy waves or while a mainframe crosses.)
    sh.respawn -= dt;
    if (sh.respawn <= 0) {
      const spot = safeSpot(g);
      Object.assign(sh, { x: spot.x, y: spot.y, vx: 0, vy: 0, a: 0, alive: true, invulnerable: INVULNERABLE });
      g.events.push('respawn');
    }
  }

  // movement
  for (const r of g.rocks) { r.x = wrap(r.x + r.vx * dt, g.w); r.y = wrap(r.y + r.vy * dt, g.h); r.rot += r.spin * dt; }
  for (const list of [g.bullets, g.enemyBullets]) {
    for (const b of list) { b.x = wrap(b.x + b.vx * dt, g.w); b.y = wrap(b.y + b.vy * dt, g.h); b.life -= dt; }
  }
  g.bullets = g.bullets.filter((b) => b.life > 0);
  g.enemyBullets = g.enemyBullets.filter((b) => b.life > 0);

  // the legacy mainframe
  if (!g.mainframe && g.waveTime >= g.nextMainframe && g.rocks.length) {
    const fromLeft = g.random() < 0.5;
    g.mainframe = { x: fromLeft ? -MAINFRAME.w : g.w + MAINFRAME.w, y: g.h * (0.2 + g.random() * 0.6), dir: fromLeft ? 1 : -1, hp: MAINFRAME.hp, fire: MAINFRAME.fireEvery, t: 0, baseY: 0 };
    g.mainframe.baseY = g.mainframe.y;
    g.nextMainframe = g.waveTime + MAINFRAME.every;
    g.events.push('mainframe');
  }
  const mf = g.mainframe;
  if (mf) {
    mf.t += dt;
    mf.x += mf.dir * MAINFRAME.speed * dt;
    mf.y = wrap(mf.baseY + Math.sin(mf.t * 0.9) * 40, g.h);
    mf.fire -= dt;
    if (mf.fire <= 0 && sh.alive) {
      mf.fire = MAINFRAME.fireEvery;
      const aim = Math.atan2(sh.x - mf.x, -(sh.y - mf.y)) + (g.random() - 0.5) * 0.5;
      g.enemyBullets.push({ x: mf.x, y: mf.y, vx: Math.sin(aim) * 230, vy: -Math.cos(aim) * 230, life: 2.2 });
      g.events.push('mainframeFire');
    }
    if ((mf.dir > 0 && mf.x > g.w + MAINFRAME.w * 2) || (mf.dir < 0 && mf.x < -MAINFRAME.w * 2)) g.mainframe = null;
  }

  // collisions: bullets with rocks and the mainframe
  for (let b = g.bullets.length - 1; b >= 0; b--) {
    const bl = g.bullets[b];
    const hit = g.rocks.findIndex((r) => dist(r, bl, g.w, g.h) < r.r);
    if (hit >= 0) { g.bullets.splice(b, 1); shatter(g, hit); continue; }
    if (g.mainframe && Math.abs(bl.x - g.mainframe.x) < MAINFRAME.w / 2 && Math.abs(bl.y - g.mainframe.y) < MAINFRAME.h / 2) {
      g.bullets.splice(b, 1);
      g.mainframe.hp -= 1;
      burst(g, bl.x, bl.y, 4, 80, 0.4);
      if (g.mainframe.hp <= 0) {
        burst(g, g.mainframe.x, g.mainframe.y, 24, 150, 1.2);
        say(g, 'decommissioned', g.mainframe.x, g.mainframe.y);
        addScore(g, MAINFRAME.score); g.decoupled += 1;
        g.mainframe = null; g.events.push('mainframeDown');
      }
    }
  }
  // collisions: ship with rocks, enemy bullets and the mainframe
  if (sh.alive && sh.invulnerable === 0) {
    const crash = g.rocks.findIndex((r) => dist(r, sh, g.w, g.h) < r.r + SHIP.r * 0.75);
    if (crash >= 0) { shatter(g, crash); killShip(g, 'rock'); }
    else if (g.enemyBullets.some((b) => dist(b, sh, g.w, g.h) < SHIP.r)) { g.enemyBullets = g.enemyBullets.filter((b) => dist(b, sh, g.w, g.h) >= SHIP.r); killShip(g, 'mainframe'); }
    else if (g.mainframe && Math.abs(sh.x - g.mainframe.x) < MAINFRAME.w / 2 + SHIP.r && Math.abs(sh.y - g.mainframe.y) < MAINFRAME.h / 2 + SHIP.r) killShip(g, 'mainframe');
  }

  // effects
  for (const p of g.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  g.particles = g.particles.filter((p) => p.life > 0);
  for (const t of g.texts) { t.life -= dt; t.y -= 14 * dt; }
  g.texts = g.texts.filter((t) => t.life > 0);

  // next wave
  if (!g.rocks.length && !g.mainframe && !g.over) { spawnWave(g); g.events.push('wave'); }
  return g.events;
}
