// Touchdown: drawing and sound for the lander game in touchdown-core.mjs, on the shared arcade shell.
// Loaded only on `play touchdown` (a separate chunk). The world is scaled to the screen; the HUD is
// drawn in screen space.

import { runArcade } from './arcade.mjs';
import { createGame, step, resize, altitude, WORLD_H, SAFE, START_FUEL } from './touchdown-core.mjs';

const T = {
  nl: {
    tagline: 'Zet hem neer. Hoe smaller het platform, hoe hoger de score.', keys: '← → draaien · ↑ of spatie gas · P pauze · M geluid · Esc stoppen',
    keysTouch: '⟲ ⟳ draaien · ▲ gas · ♪ geluid · ✕ stoppen',
    score: 'SCORE', best: 'RECORD', level: 'LEVEL', fuel: 'BRANDSTOF', alt: 'HOOGTE', hs: 'H-SNELH', vs: 'V-SNELH', wind: 'WIND', lowFuel: 'BRANDSTOF LAAG',
    landed: 'GEDEPLOYED', crashed: 'DEPLOYMENT MISLUKT', speed: 'te snel', angle: 'niet recht', terrain: 'niet op een platform',
    landings: 'landingen', label: 'Touchdown, een landingsspel. Pijltjes links en rechts draaien, pijl omhoog of spatie geeft gas; Esc stopt.', started: 'Touchdown gestart.',
  },
  en: {
    tagline: 'Put it down. The narrower the pad, the higher the score.', keys: '← → turn · ↑ or space thrust · P pause · M sound · Esc quit',
    keysTouch: '⟲ ⟳ turn · ▲ thrust · ♪ sound · ✕ quit',
    score: 'SCORE', best: 'BEST', level: 'LEVEL', fuel: 'FUEL', alt: 'ALT', hs: 'H-SPEED', vs: 'V-SPEED', wind: 'WIND', lowFuel: 'LOW FUEL',
    landed: 'DEPLOYED', crashed: 'DEPLOYMENT FAILED', speed: 'too fast', angle: 'not level', terrain: 'not on a pad',
    landings: 'landings', label: 'Touchdown, a landing game. Left and right arrows turn, up arrow or space thrusts; Esc quits.', started: 'Touchdown started.',
  },
};

/** @returns {Promise<{score, level, landings, best, newBest}>} */
export function runTouchdown({ container, lang = 'en', settings = {} }) {
  const t = T[lang] ?? T.en;
  let stars = null;
  let lowBeep = 0;

  function draw(api, g, time) {
    const { ctx, C, glow, poly, at, text, W, H } = api;
    const s = Math.min(H / WORLD_H, W / g.W);
    const offY = H - WORLD_H * s;
    const offX = (W - g.W * s) / 2;
    if (!stars || stars.w !== g.W) {
      stars = { w: g.W, pts: Array.from({ length: 40 }, () => ({ x: Math.random() * g.W, y: Math.random() * WORLD_H * 0.4 })) };
    }
    ctx.save();
    ctx.translate(offX, offY); ctx.scale(s, s);
    ctx.lineWidth = 1.4 / s;
    // sky
    ctx.fillStyle = C.meta;
    for (const st of stars.pts) ctx.fillRect(st.x, st.y, 1.4 / s, 1.4 / s);
    ctx.fillStyle = C.phosphor;
    // ground
    glow(true);
    poly(g.terrain.pts.map((p) => [p.x, p.y]), false);
    ctx.lineWidth = 3.2 / s;
    for (const pd of g.terrain.pads) poly([[pd.x1, pd.y], [pd.x2, pd.y]], false);
    ctx.lineWidth = 1.4 / s;
    // craft
    const c = g.craft;
    if (g.phase !== 'crashed') {
      at(c.x, c.y, c.a, () => {
        poly([[-6, -9], [6, -9], [8, -3], [8, 4], [-8, 4], [-8, -3]]);
        poly([[-3, -5], [3, -5], [3, -1], [-3, -1]]);
        poly([[-5, 4], [-8, 10]], false); poly([[5, 4], [8, 10]], false);
        poly([[-10.5, 10], [-5.5, 10]], false); poly([[5.5, 10], [10.5, 10]], false);
        if (c.thrusting && Math.random() > 0.2) poly([[-3, 5], [0, 12 + Math.random() * 9], [3, 5]], false);
      });
    }
    glow(false);
    for (const p of g.particles) { ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillRect(p.x - 1, p.y - 1, 2.2 / s, 2.2 / s); }
    ctx.globalAlpha = 1;
    ctx.restore();
    // pad labels, in screen space
    for (const pd of g.terrain.pads) text(`×${pd.mult}`, offX + ((pd.x1 + pd.x2) / 2) * s, offY + pd.y * s + 14, { size: 11, color: C.meta });

    // HUD
    const pad = 14;
    text(`${t.score} ${String(g.score).padStart(6, '0')}`, pad, 16, { align: 'left', weight: 600, color: C.phosphor, solid: true });
    text(`${t.level} ${g.level}`, pad + 150, 16, { align: 'left', color: C.meta });
    text(`${t.best} ${String(api.best()).padStart(6, '0')}`, W - pad, 16, { align: 'right', color: C.meta });
    // lives as small craft
    ctx.strokeStyle = C.phosphor;
    for (let i = 0; i < g.lives; i++) at(pad + 8 + i * 18, 40, 0, () => { ctx.save(); ctx.scale(0.6, 0.6); poly([[-6, -9], [6, -9], [8, -3], [8, 4], [-8, 4], [-8, -3]]); poly([[-5, 4], [-8, 10]], false); poly([[5, 4], [8, 10]], false); ctx.restore(); });
    // fuel bar
    const fx = pad, fy = 60, fw = 120;
    text(t.fuel, fx, fy, { align: 'left', size: 11, color: C.meta });
    ctx.strokeStyle = C.meta; ctx.strokeRect(fx + 80, fy - 5, fw, 10);
    const low = c.fuel <= START_FUEL * 0.2;
    ctx.fillStyle = low ? C.text : C.phosphor; ctx.fillRect(fx + 80, fy - 5, (fw * c.fuel) / START_FUEL, 10);
    if (low && g.phase === 'flying' && Math.floor(time * 2.5) % 2 === 0) text(c.fuel > 0 ? t.lowFuel : `${t.fuel} 0`, fx + 80 + fw + 10, fy, { align: 'left', size: 11, weight: 600, color: C.phosphor });
    // instruments: green when within landing limits
    const ok = (v, lim) => Math.abs(v) <= lim;
    const rows = [
      [t.alt, `${Math.round(altitude(g))}`, true],
      [t.hs, `${c.vx >= 0 ? '→' : '←'} ${Math.abs(Math.round(c.vx))}`, ok(c.vx, SAFE.vx)],
      [t.vs, `${c.vy >= 0 ? '↓' : '↑'} ${Math.abs(Math.round(c.vy))}`, c.vy <= SAFE.vy],
    ];
    if (g.params.wind) rows.push([t.wind, `${g.params.wind > 0 ? '→' : '←'} ${Math.abs(Math.round(g.params.wind))}`, true]);
    rows.forEach(([label, value, good], i) => {
      text(label, W - pad - 70, 40 + i * 18, { align: 'right', size: 11, color: C.meta });
      text(value, W - pad, 40 + i * 18, { align: 'right', size: 12, weight: 600, color: good ? C.phosphor : C.text, solid: true });
    });
    // outcome
    if (g.phase === 'landed') {
      glow(true); text(`${t.landed} ×${g.outcome.mult}  +${g.outcome.points}`, W / 2, H * 0.32, { size: 20, weight: 600, color: C.phosphor }); glow(false);
    } else if (g.phase === 'crashed' && !g.over) {
      glow(true); text(t.crashed, W / 2, H * 0.32, { size: 20, weight: 600, color: C.phosphor }); glow(false);
      text(t[g.outcome.reason], W / 2, H * 0.32 + 26, { size: 13, color: C.text });
    }
  }

  function update(g, input, dt, time, sfx) {
    const events = step(g, input, dt);
    sfx.thrust(g.craft.thrusting && g.phase === 'flying');
    for (const e of events) {
      if (e === 'landed') sfx.success();
      else if (e.startsWith('crash')) sfx.death();
      else if (e === 'lowFuel') sfx.alarm();
      else if (e === 'noFuel') sfx.fail();
      else if (e === 'level') sfx.blip();
    }
    // a soft beep once a second while fuel is low and the engine runs
    if (g.craft.thrusting && g.craft.fuel <= START_FUEL * 0.2 && time - lowBeep > 1) { lowBeep = time; sfx.alarm(); }
  }

  return runArcade({
    container, lang, settings, t, id: 'touchdown', title: 'TOUCHDOWN',
    buttons: [{ k: 'left', label: '⟲' }, { k: 'right', label: '⟳' }, { k: 'thrust', label: '▲' }],
    keys: { arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right', arrowup: 'thrust', w: 'thrust', ' ': 'thrust' },
    create: (W, H) => { stars = null; return createGame({ width: W, height: H }); },
    resize, update, draw,
    isOver: (g) => g.over,
    score: (g) => g.score,
    overLine: (g) => `${t.score} ${g.score} · ${t.level} ${g.level} · ${g.landings} ${t.landings}`,
    result: (g) => ({ game: 'touchdown', score: g?.score ?? 0, level: g?.level ?? 0, landings: g?.landings ?? 0 }),
  });
}

