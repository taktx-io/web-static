// Shatter: drawing and sound for the game in shatter-core.mjs, on the shared arcade shell.
// Loaded only on `play shatter` (a separate chunk). Phosphor vector lines; glow and afterglow follow
// the display settings. Synthesised sound effects (sfx.mjs); the best score stays in this browser.

import { runArcade } from './arcade.mjs';
import { createGame, step, resize, SHIP, MAINFRAME } from './shatter-core.mjs';

const T = {
  nl: {
    tagline: 'Breek de monoliet. Ontkoppel de services.', keys: '← → draaien · ↑ gas · spatie vuren · H rollout restart · P pauze · M geluid · Esc stoppen',
    keysTouch: '⟲ ⟳ draaien · ▲ gas · ● vuren · ⤧ rollout restart · ♪ geluid · ✕ stoppen',
    score: 'SCORE', decoupled: 'ONTKOPPELD', wave: 'GOLF', best: 'RECORD', extra: 'extra leven', mainframe: 'legacy mainframe nadert',
    label: 'Shatter, een vectorspel. Gebruik de pijltjestoetsen, spatie en H; Esc stopt.', started: 'Shatter gestart.',
  },
  en: {
    tagline: 'Break the monolith. Decouple the services.', keys: '← → turn · ↑ thrust · space fire · H rollout restart · P pause · M sound · Esc quit',
    keysTouch: '⟲ ⟳ turn · ▲ thrust · ● fire · ⤧ rollout restart · ♪ sound · ✕ quit',
    score: 'SCORE', decoupled: 'DECOUPLED', wave: 'WAVE', best: 'BEST', extra: 'extra life', mainframe: 'legacy mainframe approaching',
    label: 'Shatter, a vector game. Use the arrow keys, space and H; Esc quits.', started: 'Shatter started.',
  },
};

/** @returns {Promise<{score, decoupled, wave, best, newBest}>} */
export function runShatter({ container, lang = 'en', settings = {} }) {
  const t = T[lang] ?? T.en;
  let banner = null;

  function draw(api, g, time) {
    const { ctx, C, glow, poly, at, text, W, H } = api;
    /** Draw something at every wrapped position where it is visible. */
    const wrapped = (x, y, r, fn) => {
      for (const dx of [0, -W, W]) for (const dy of [0, -H, H]) {
        const px = x + dx, py = y + dy;
        if (px + r > 0 && px - r < W && py + r > 0 && py - r < H) fn(px, py);
      }
    };
    const drawShip = (sh, scale = 1) => {
      const r = SHIP.r * scale;
      at(sh.x, sh.y, sh.a, () => {
        poly([[0, -r], [r * 0.75, r * 0.85], [0, r * 0.45], [-r * 0.75, r * 0.85]]);
        if (sh.thrusting && Math.random() > 0.25) poly([[-r * 0.35, r * 0.7], [0, r * (1.3 + Math.random() * 0.5)], [r * 0.35, r * 0.7]], false);
      });
    };
    const drawRock = (r) => wrapped(r.x, r.y, r.r * 1.2, (x, y) => at(x, y, r.rot, () => {
      const s = r.r;
      if (r.kind === 'monolith') {
        // a slab of stacked layers
        const w = s * 0.95, h = s * 0.62;
        poly([[-w, -h], [w, -h], [w, h], [-w, h]]);
        for (const f of [-1 / 3, 1 / 3]) poly([[-w, h * f * 2], [w, h * f * 2]], false);
        for (const f of [-0.6, 0, 0.6]) { ctx.beginPath(); ctx.arc(w * 0.78, h * f * 1.1, 1.2, 0, Math.PI * 2); ctx.stroke(); }
      } else if (r.kind === 'service') {
        // a block with two ports
        const w = s * 0.7;
        poly([[-w, -w], [w, -w], [w, w], [-w, w]]);
        poly([[-w, 0], [w, 0]], false);
        poly([[-w * 1.35, -w * 0.4], [-w, -w * 0.4]], false); poly([[w, w * 0.4], [w * 1.35, w * 0.4]], false);
      } else {
        // a function: λ
        poly([[-s * 0.55, -s * 0.95], [s * 0.65, s * 0.95]], false);
        poly([[s * 0.02, -s * 0.05], [-s * 0.65, s * 0.95]], false);
      }
    }));
    const drawMainframe = (m) => {
      const w = MAINFRAME.w / 2, h = MAINFRAME.h / 2;
      at(m.x, m.y, 0, () => {
        poly([[-w, -h], [w, -h], [w, h], [-w, h]]);
        for (const cx of [-w * 0.5, w * 0.5]) {
          ctx.beginPath(); ctx.arc(cx, -h * 0.25, h * 0.42, 0, Math.PI * 2); ctx.stroke();
          at(cx, -h * 0.25, time * 3 * (cx < 0 ? 1 : -1), () => poly([[0, 0], [h * 0.4, 0]], false));
        }
        for (let i = 0; i < 6; i++) if ((Math.floor(time * 6) + i * 3) % 4 !== 0) ctx.fillRect(-w * 0.75 + i * (w * 0.3), h * 0.55, 2, 2);
      });
    };

    glow(true);
    for (const r of g.rocks) drawRock(r);
    if (g.mainframe) drawMainframe(g.mainframe);
    const sh = g.ship;
    if (sh.alive && (sh.invulnerable === 0 || Math.floor(time * 10) % 2 === 0)) wrapped(sh.x, sh.y, SHIP.r * 1.6, (x, y) => drawShip({ ...sh, x, y }));
    for (const b of g.bullets) ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
    ctx.strokeStyle = C.text;
    for (const b of g.enemyBullets) { poly([[b.x - 3, b.y - 3], [b.x + 3, b.y + 3]], false); poly([[b.x + 3, b.y - 3], [b.x - 3, b.y + 3]], false); }
    glow(false);
    for (const p of g.particles) { ctx.globalAlpha = p.life / p.max; ctx.fillRect(p.x - 1, p.y - 1, 2, 2); }
    ctx.globalAlpha = 1;
    for (const tx of g.texts) text(tx.text, tx.x, tx.y - 18, { size: 11, color: C.meta, alpha: tx.life / tx.max });
    // HUD
    const pad = 14;
    text(`${t.score} ${String(g.score).padStart(6, '0')}`, pad, 16, { align: 'left', weight: 600, color: C.phosphor, solid: true });
    text(`${t.decoupled} ${g.decoupled}   ${t.wave} ${g.wave}`, pad + 150, 16, { align: 'left', color: C.meta, solid: true });
    text(`${t.best} ${String(api.best()).padStart(6, '0')}`, W - pad, 16, { align: 'right', color: C.meta });
    ctx.strokeStyle = C.phosphor;
    for (let i = 0; i < Math.min(g.lives, 8); i++) drawShip({ x: pad + 6 + i * 16, y: 38, a: 0, thrusting: false }, 0.6);
    if (banner && banner.until > time) text(banner.text, W / 2, 40, { size: 12, color: C.meta });
  }

  function update(g, input, dt, time, sfx) {
    const events = step(g, input, dt);
    // one rollout restart per key press
    input.restart = input.restart && !events.includes('restart') && !events.some((e) => e.startsWith('death'));
    sfx.thrust(g.ship.alive && g.ship.thrusting);
    sfx.hum(!!g.mainframe);
    for (const e of events) {
      if (e === 'fire') sfx.fire();
      else if (e === 'shatter:monolith') sfx.explode(1.4);
      else if (e === 'shatter:service') sfx.explode(1);
      else if (e === 'shatter:function') sfx.explode(0.6);
      else if (e.startsWith('death')) { sfx.death(); if (e === 'death:restart') sfx.fail(); }
      else if (e === 'restart') sfx.warp();
      else if (e === 'extraLife') { sfx.extra(); banner = { text: t.extra, until: time + 2 }; }
      else if (e === 'mainframe') { banner = { text: t.mainframe, until: time + 2.5 }; sfx.alarm(); }
      else if (e === 'mainframeFire') sfx.hit();
      else if (e === 'mainframeDown') sfx.explode(2);
      else if (e === 'wave') sfx.blip();
    }
  }

  return runArcade({
    container, lang, settings, t, id: 'shatter', title: 'SHATTER',
    buttons: [{ k: 'left', label: '⟲' }, { k: 'right', label: '⟳' }, { k: 'restart', label: '⤧' }, { k: 'thrust', label: '▲' }, { k: 'fire', label: '●' }],
    keys: { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'thrust', w: 'thrust', ' ': 'fire', h: 'restart', arrowdown: 'restart', shift: 'restart' },
    create: (W, H) => { banner = null; return createGame({ width: W, height: H }); },
    resize, update, draw,
    isOver: (g) => g.over,
    score: (g) => g.score,
    overLine: (g) => `${t.score} ${g.score} · ${t.decoupled} ${g.decoupled} · ${t.wave} ${g.wave}`,
    result: (g) => ({ game: 'shatter', score: g?.score ?? 0, decoupled: g?.decoupled ?? 0, wave: g?.wave ?? 0 }),
  });
}
