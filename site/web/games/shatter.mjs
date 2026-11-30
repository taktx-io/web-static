// Shatter: canvas renderer, keyboard and touch input for the game in shatter-core.mjs.
// Loaded only when someone types `play` (a separate chunk). It draws inside the terminal screen in
// phosphor vector lines: glow when the glow setting is on, a short afterglow when persistence is on.
// No network, no sound; the best score is kept in this browser only.

import { createGame, step, resize, SIZES, SHIP, MAINFRAME } from './shatter-core.mjs';

const BEST_KEY = 'taktx.shatter.best';
const T = {
  nl: {
    tagline: 'Breek de monoliet. Ontkoppel de services.', keys: '← → draaien · ↑ gas · spatie vuren · H rollout restart · P pauze · Esc stoppen',
    keysTouch: '⟲ ⟳ draaien · ▲ gas · ● vuren · ⤧ rollout restart · ✕ stoppen',
    start: 'Druk op spatie om te starten', startTouch: 'Tik om te starten', paused: 'PAUZE — P om verder te gaan', over: 'GAME OVER',
    again: 'Enter: opnieuw · Esc: stoppen', againTouch: 'Tik: opnieuw', score: 'SCORE', decoupled: 'ONTKOPPELD', wave: 'GOLF', best: 'RECORD',
    newBest: 'nieuw record!', extra: 'extra leven', mainframe: 'legacy mainframe nadert', label: 'Shatter, een vectorspel. Gebruik de pijltjestoetsen, spatie en H; Esc stopt.',
    started: 'Shatter gestart.', ended: 'Game over. Score {score}.',
  },
  en: {
    tagline: 'Break the monolith. Decouple the services.', keys: '← → turn · ↑ thrust · space fire · H rollout restart · P pause · Esc quit',
    keysTouch: '⟲ ⟳ turn · ▲ thrust · ● fire · ⤧ rollout restart · ✕ quit',
    start: 'Press space to start', startTouch: 'Tap to start', paused: 'PAUSED — P to continue', over: 'GAME OVER',
    again: 'Enter: play again · Esc: quit', againTouch: 'Tap: play again', score: 'SCORE', decoupled: 'DECOUPLED', wave: 'WAVE', best: 'BEST',
    newBest: 'new best!', extra: 'extra life', mainframe: 'legacy mainframe approaching', label: 'Shatter, a vector game. Use the arrow keys, space and H; Esc quits.',
    started: 'Shatter started.', ended: 'Game over. Score {score}.',
  },
};

const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
const writeBest = (v) => { try { localStorage.setItem(BEST_KEY, String(v)); } catch { /* fine */ } };
const rgba = (hex, a) => {
  const h = hex.trim().replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

/**
 * @param {{ container: HTMLElement, lang?: string, settings?: { glow?: boolean, persistence?: boolean } }} opts
 * @returns {Promise<{ score: number, decoupled: number, wave: number, best: number, newBest: boolean }>}
 */
export function runShatter({ container, lang = 'en', settings = {} }) {
  const t = T[lang] ?? T.en;
  const touch = matchMedia('(pointer: coarse)').matches;
  const css = getComputedStyle(document.documentElement);
  const C = {
    phosphor: css.getPropertyValue('--phosphor') || '#79FFAA', text: css.getPropertyValue('--text') || '#B9F5C9',
    meta: css.getPropertyValue('--meta') || '#7FA98E', screen: css.getPropertyValue('--screen') || '#0B150E',
  };
  const font = (px, w = 400) => `${w} ${px}px "IBM Plex Mono", monospace`;

  const root = document.createElement('div');
  root.className = 'game';
  root.innerHTML = `<canvas class="game-canvas" role="img"></canvas><p class="game-live" aria-live="polite"></p>${touch ? `
    <div class="game-pad" aria-hidden="true">
      <button type="button" data-k="left">⟲</button><button type="button" data-k="right">⟳</button>
      <button type="button" data-k="restart">⤧</button><button type="button" data-k="thrust">▲</button><button type="button" data-k="fire">●</button><button type="button" data-k="quit">✕</button>
    </div>` : ''}`;
  const canvas = root.querySelector('canvas');
  canvas.setAttribute('aria-label', t.label);
  const live = root.querySelector('.game-live');
  container.append(root);
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0;
  const fit = () => {
    const r = root.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(200, r.width); H = Math.max(160, r.height - (touch ? 64 : 0));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (game) resize(game, W, H);
    ctx.fillStyle = C.screen; ctx.fillRect(0, 0, W, H);
  };
  let game = null;
  fit();
  const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null;
  ro?.observe(root);

  let state = 'title'; // title | play | paused | over
  let best = readBest(); let newBest = false; let overAt = 0; let banner = null;
  const input = { left: false, right: false, thrust: false, fire: false, restart: false };

  const start = () => { game = createGame({ width: W, height: H }); state = 'play'; newBest = false; live.textContent = t.started; };

  // ---------- input ----------
  const KEYS = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'thrust', w: 'thrust', W: 'thrust',
    ' ': 'fire', h: 'restart', H: 'restart', ArrowDown: 'restart', Shift: 'restart' };
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  const quit = () => {
    const result = { score: game?.score ?? 0, decoupled: game?.decoupled ?? 0, wave: game?.wave ?? 0, best, newBest };
    cleanup(); resolveDone(result);
  };
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab') return;
    const down = e.type === 'keydown';
    e.preventDefault(); e.stopPropagation();
    if (!down) { if (KEYS[e.key]) input[KEYS[e.key]] = false; return; }
    if (e.key === 'Escape') { quit(); return; }
    if (state === 'title') { if (e.key === ' ' || e.key === 'Enter') start(); return; }
    if (state === 'over') { if ((e.key === 'Enter' || e.key === ' ') && performance.now() - overAt > 800) start(); return; }
    if (e.key === 'p' || e.key === 'P') { state = state === 'paused' ? 'play' : 'paused'; return; }
    if (KEYS[e.key]) input[KEYS[e.key]] = true;
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKey, true);
  const pause = () => { if (state === 'play') state = 'paused'; for (const k in input) input[k] = false; };
  const onVisibility = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', pause);
  canvas.addEventListener('pointerdown', () => {
    if (state === 'title') start();
    else if (state === 'over' && performance.now() - overAt > 800) start();
    else if (state === 'paused') state = 'play';
  });
  for (const b of root.querySelectorAll('.game-pad button')) {
    const k = b.dataset.k;
    if (k === 'quit') { b.addEventListener('click', () => quit()); continue; }
    const set = (v) => (e) => { e.preventDefault(); input[k] = v; if (v && state === 'paused') state = 'play'; };
    b.addEventListener('pointerdown', set(true));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, set(false));
  }

  // ---------- drawing ----------
  const glow = (on) => { ctx.shadowBlur = on && settings.glow !== false ? 7 : 0; ctx.shadowColor = C.phosphor; };
  const poly = (pts, close = true) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath(); ctx.stroke(); };
  const at = (x, y, a, fn) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); fn(); ctx.restore(); };
  /** Draw something at every wrapped position where it is visible. */
  const wrapped = (x, y, r, fn) => {
    for (const dx of [0, -W, W]) for (const dy of [0, -H, H]) {
      const px = x + dx, py = y + dy;
      if (px + r > 0 && px - r < W && py + r > 0 && py - r < H) fn(px, py);
    }
  };

  function drawShip(sh, scale = 1, a = sh.a) {
    const r = SHIP.r * scale;
    at(sh.x, sh.y, a, () => {
      poly([[0, -r], [r * 0.75, r * 0.85], [0, r * 0.45], [-r * 0.75, r * 0.85]]);
      if (sh.thrusting && Math.random() > 0.25) poly([[-r * 0.35, r * 0.7], [0, r * (1.3 + Math.random() * 0.5)], [r * 0.35, r * 0.7]], false);
    });
  }
  function drawRock(r) {
    wrapped(r.x, r.y, r.r * 1.2, (x, y) => at(x, y, r.rot, () => {
      const s = r.r;
      if (r.kind === 'monolith') {
        const w = s * 0.95, h = s * 0.62;
        poly([[-w, -h], [w, -h], [w, h], [-w, h]]);
        for (const f of [-1 / 3, 1 / 3]) poly([[-w, h * f * 2 - h * 0], [w, h * f * 2]], false);
        for (const f of [-0.6, 0, 0.6]) { ctx.beginPath(); ctx.arc(w * 0.78, h * f * 1.1, 1.2, 0, Math.PI * 2); ctx.stroke(); }
      } else if (r.kind === 'service') {
        const w = s * 0.7;
        poly([[-w, -w], [w, -w], [w, w], [-w, w]]);
        poly([[-w, 0], [w, 0]], false);
        poly([[-w * 1.35, -w * 0.4], [-w, -w * 0.4]], false); poly([[w, w * 0.4], [w * 1.35, w * 0.4]], false);
      } else {
        poly([[-s * 0.55, -s * 0.95], [s * 0.65, s * 0.95]], false);
        poly([[s * 0.02, -s * 0.05], [-s * 0.65, s * 0.95]], false);
      }
    }));
  }
  function drawMainframe(m, time) {
    const w = MAINFRAME.w / 2, h = MAINFRAME.h / 2;
    at(m.x, m.y, 0, () => {
      poly([[-w, -h], [w, -h], [w, h], [-w, h]]);
      for (const cx of [-w * 0.5, w * 0.5]) {
        ctx.beginPath(); ctx.arc(cx, -h * 0.25, h * 0.42, 0, Math.PI * 2); ctx.stroke();
        at(cx, -h * 0.25, time * 3 * (cx < 0 ? 1 : -1), () => poly([[0, 0], [h * 0.4, 0]], false));
      }
      for (let i = 0; i < 6; i++) if ((Math.floor(time * 6) + i * 3) % 4 !== 0) ctx.fillRect(-w * 0.75 + i * (w * 0.3), h * 0.55, 2, 2);
    });
  }
  function text(str, x, y, { size = 13, weight = 400, color = C.text, align = 'center', alpha = 1 } = {}) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.font = font(size, weight); ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
    ctx.fillText(str, x, y); ctx.restore();
  }

  /** Centred lines split at ' · ' so they fit the width; returns the number of lines drawn. */
  function fitted(str, y, opts) {
    ctx.font = font(opts.size ?? 13, opts.weight ?? 400);
    const parts = str.split(' · '); const lines = []; let cur = '';
    for (const p of parts) {
      const next = cur ? `${cur} · ${p}` : p;
      if (cur && ctx.measureText(next).width > W - 24) { lines.push(cur); cur = p; } else cur = next;
    }
    lines.push(cur);
    lines.forEach((l, i) => text(l, W / 2, y + i * (opts.size ?? 13) * 1.5, opts));
    return lines.length;
  }

  function draw(time) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = settings.persistence === false ? C.screen : rgba(C.screen, 0.34);
    ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = C.phosphor; ctx.fillStyle = C.phosphor;
    const g = game;
    if (g) {
      glow(true);
      for (const r of g.rocks) drawRock(r);
      if (g.mainframe) drawMainframe(g.mainframe, time);
      const sh = g.ship;
      if (sh.alive && (sh.invulnerable === 0 || Math.floor(time * 10) % 2 === 0)) wrapped(sh.x, sh.y, SHIP.r * 1.6, (x, y) => drawShip({ ...sh, x, y }));
      for (const b of g.bullets) ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
      ctx.strokeStyle = C.text;
      for (const b of g.enemyBullets) poly([[b.x - 3, b.y - 3], [b.x + 3, b.y + 3]], false), poly([[b.x + 3, b.y - 3], [b.x - 3, b.y + 3]], false);
      glow(false);
      for (const p of g.particles) { ctx.globalAlpha = p.life / p.max; ctx.fillRect(p.x - 1, p.y - 1, 2, 2); }
      ctx.globalAlpha = 1;
      for (const tx of g.texts) text(tx.text, tx.x, tx.y - 18, { size: 11, color: C.meta, alpha: tx.life / tx.max });
      // HUD
      const pad = 14;
      text(`${t.score} ${String(g.score).padStart(6, '0')}`, pad, 16, { align: 'left', weight: 600, color: C.phosphor });
      text(`${t.decoupled} ${g.decoupled}   ${t.wave} ${g.wave}`, pad + 150, 16, { align: 'left', color: C.meta });
      text(`${t.best} ${String(Math.max(best, g.score)).padStart(6, '0')}`, W - pad, 16, { align: 'right', color: C.meta });
      ctx.strokeStyle = C.phosphor;
      for (let i = 0; i < Math.min(g.lives, 8); i++) drawShip({ x: pad + 6 + i * 16, y: 38, a: 0, thrusting: false }, 0.6);
      if (banner && banner.until > time) text(banner.text, W / 2, 40, { size: 12, color: C.meta });
    }
    if (state === 'title') {
      glow(true);
      text('SHATTER', W / 2, H / 2 - 44, { size: Math.min(48, W / 9), weight: 600, color: C.phosphor });
      glow(false);
      const tl = fitted(t.tagline, H / 2 + 4, { size: 14 });
      const kl = fitted(touch ? t.keysTouch : t.keys, H / 2 + 14 + tl * 21, { size: 11, color: C.meta });
      if (Math.floor(time * 1.6) % 2 === 0) text(touch ? t.startTouch : t.start, W / 2, H / 2 + 40 + tl * 21 + kl * 17, { size: 13, weight: 600, color: C.phosphor });
      text(`${t.best} ${String(best).padStart(6, '0')}`, W / 2, H - 22, { size: 11, color: C.meta });
    } else if (state === 'paused') {
      text(t.paused, W / 2, H / 2, { size: 14, weight: 600, color: C.phosphor });
    } else if (state === 'over') {
      glow(true);
      text(t.over, W / 2, H / 2 - 30, { size: Math.min(34, W / 12), weight: 600, color: C.phosphor });
      glow(false);
      text(`${t.score} ${game.score} · ${t.decoupled} ${game.decoupled} · ${t.wave} ${game.wave}`, W / 2, H / 2 + 10, { size: 13 });
      if (newBest) text(t.newBest, W / 2, H / 2 + 34, { size: 12, color: C.phosphor });
      text(touch ? t.againTouch : t.again, W / 2, H / 2 + 62, { size: 12, color: C.meta });
    }
  }

  // ---------- loop ----------
  let raf = 0; let last = performance.now();
  if (!game) game = null;
  const frame = (now) => {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    const time = now / 1000;
    if (state === 'play' && game) {
      const events = step(game, input, dt);
      input.restart = input.restart && !events.includes('restart') && !events.some((e) => e.startsWith('death'));
      if (events.includes('extraLife')) banner = { text: t.extra, until: time + 2 };
      if (events.includes('mainframe')) banner = { text: t.mainframe, until: time + 2.5 };
      if (game.score > best) { best = game.score; newBest = true; }
      if (game.over) { state = 'over'; overAt = now; writeBest(best); live.textContent = t.ended.replace('{score}', game.score); }
    }
    draw(time);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  canvas.tabIndex = 0;
  canvas.focus({ preventScroll: true });

  function cleanup() {
    cancelAnimationFrame(raf);
    if (game && game.score >= best) writeBest(best);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKey, true);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', pause);
    ro?.disconnect();
    root.remove();
  }
  return done;
}

export { SIZES };
