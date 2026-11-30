// Shared shell for the terminal's games (Shatter, Touchdown): the canvas over the terminal screen,
// keyboard and touch input, pause on blur, title / pause / game-over screens, best score per game,
// sound effects (sfx.mjs), and the phosphor drawing helpers. A game supplies its own logic and drawing.
// Loaded only together with a game (a separate chunk); nothing is fetched.

import { createSfx } from './sfx.mjs';

const rgba = (hex, a) => {
  const h = hex.trim().replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
};

const COMMON = {
  nl: { start: 'Druk op spatie om te starten', startTouch: 'Tik om te starten', paused: 'PAUZE — P om verder te gaan', over: 'GAME OVER',
    again: 'Enter: opnieuw · Esc: stoppen', againTouch: 'Tik: opnieuw', best: 'RECORD', newBest: 'nieuw record!', ended: 'Game over. Score {score}.',
    soundOn: 'M: geluid aan', soundOff: 'M: geluid uit', soundOnTouch: '♪ geluid aan', soundOffTouch: '♪ geluid uit' },
  en: { start: 'Press space to start', startTouch: 'Tap to start', paused: 'PAUSED — P to continue', over: 'GAME OVER',
    again: 'Enter: play again · Esc: quit', againTouch: 'Tap: play again', best: 'BEST', newBest: 'new best!', ended: 'Game over. Score {score}.',
    soundOn: 'M: sound on', soundOff: 'M: sound off', soundOnTouch: '♪ sound on', soundOffTouch: '♪ sound off' },
};

/**
 * @param {object} spec
 * @param {HTMLElement} spec.container   element to draw over (position: relative or fixed)
 * @param {string} spec.lang
 * @param {{glow?: boolean, persistence?: boolean}} spec.settings
 * @param {string} spec.id               storage key part, e.g. 'shatter'
 * @param {string} spec.title            e.g. 'SHATTER'
 * @param {object} spec.t                the game's strings: tagline, keys, keysTouch, label, started
 * @param {Array<{k: string, label: string}>} spec.buttons   touch buttons (k = input flag); ✕ is added
 * @param {Record<string, string>} spec.keys                  keyboard key → input flag
 * @param {(W: number, H: number) => object} spec.create
 * @param {(game: object, W: number, H: number) => void} [spec.resize]
 * @param {(game: object, input: object, dt: number, time: number, sfx: object) => void} spec.update
 * @param {(api: object, game: object, time: number) => void} spec.draw
 * @param {(game: object) => boolean} spec.isOver
 * @param {(game: object) => number} spec.score
 * @param {(game: object) => string} spec.overLine
 * @param {(game: object|null) => object} spec.result
 * @returns {Promise<object>}  spec.result(game) plus { best, newBest }
 */
export function runArcade(spec) {
  const { container, lang = 'en', settings = {}, t } = spec;
  const c = { ...(COMMON[lang] ?? COMMON.en) };
  const touch = matchMedia('(pointer: coarse)').matches;
  const css = getComputedStyle(document.documentElement);
  const C = {
    phosphor: css.getPropertyValue('--phosphor') || '#79FFAA', text: css.getPropertyValue('--text') || '#B9F5C9',
    meta: css.getPropertyValue('--meta') || '#7FA98E', screen: css.getPropertyValue('--screen') || '#0B150E',
  };
  const font = (px, w = 400) => `${w} ${px}px "IBM Plex Mono", monospace`;
  const BEST_KEY = `taktx.${spec.id}.best`;
  const readBest = () => { try { return Number(localStorage.getItem(BEST_KEY)) || 0; } catch { return 0; } };
  const writeBest = (v) => { try { localStorage.setItem(BEST_KEY, String(v)); } catch { /* fine */ } };

  const root = document.createElement('div');
  root.className = 'game';
  const buttons = [...spec.buttons, { k: 'sound', label: '♪' }, { k: 'quit', label: '✕' }];
  const sfx = createSfx();
  root.innerHTML = `<canvas class="game-canvas" role="img"></canvas><p class="game-live" aria-live="polite"></p>${touch
    ? `<div class="game-pad" aria-hidden="true" style="grid-template-columns: repeat(${buttons.length}, 1fr)">${buttons.map((b) => `<button type="button" data-k="${b.k}">${b.label}</button>`).join('')}</div>` : ''}`;
  const canvas = root.querySelector('canvas');
  canvas.setAttribute('aria-label', t.label);
  const live = root.querySelector('.game-live');
  container.append(root);
  const ctx = canvas.getContext('2d');

  let W = 0, H = 0, game = null;
  const fit = () => {
    const r = root.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = Math.max(200, r.width); H = Math.max(160, r.height - (touch ? 64 : 0));
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (game) spec.resize?.(game, W, H);
    ctx.fillStyle = C.screen; ctx.fillRect(0, 0, W, H);
  };
  fit();
  const ro = 'ResizeObserver' in window ? new ResizeObserver(fit) : null;
  ro?.observe(root);

  let state = 'title'; // title | play | paused | over
  let best = readBest(); let newBest = false; let overAt = 0;
  const input = Object.fromEntries(spec.buttons.map((b) => [b.k, false]));
  const release = new Set();
  const start = () => { sfx.unlock(); game = spec.create(W, H); state = 'play'; newBest = false; live.textContent = t.started; sfx.blip(); };
  const silence = () => { sfx.thrust(false); sfx.hum(false); };

  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  const quit = () => { const result = { ...spec.result(game), best, newBest }; cleanup(); resolveDone(result); };

  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key === 'Tab') return;
    const down = e.type === 'keydown';
    e.preventDefault(); e.stopPropagation();
    const flag = spec.keys[e.key] ?? spec.keys[e.key.toLowerCase()];
    // A quick tap can go down and up between two frames: release only after a frame has seen it.
    if (!down) { if (flag) release.add(flag); return; }
    if (flag) release.delete(flag);
    if (e.key === 'Escape') { quit(); return; }
    if (e.key === 'm' || e.key === 'M') { sfx.toggle(); return; }
    sfx.unlock();
    if (state === 'title') { if (e.key === ' ' || e.key === 'Enter') start(); return; }
    if (state === 'over') { if ((e.key === 'Enter' || e.key === ' ') && performance.now() - overAt > 800) start(); return; }
    if (e.key === 'p' || e.key === 'P') { state = state === 'paused' ? 'play' : 'paused'; if (state === 'paused') silence(); return; }
    if (flag) input[flag] = true;
  };
  document.addEventListener('keydown', onKey, true);
  document.addEventListener('keyup', onKey, true);
  const pause = () => { if (state === 'play') state = 'paused'; for (const k in input) input[k] = false; release.clear(); silence(); };
  const onVisibility = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', pause);
  canvas.addEventListener('pointerdown', () => {
    sfx.unlock();
    if (state === 'title') start();
    else if (state === 'over' && performance.now() - overAt > 800) start();
    else if (state === 'paused') state = 'play';
  });
  for (const b of root.querySelectorAll('.game-pad button')) {
    const k = b.dataset.k;
    if (k === 'quit') { b.addEventListener('click', () => quit()); continue; }
    if (k === 'sound') { b.addEventListener('click', () => { sfx.toggle(); b.setAttribute('aria-pressed', String(sfx.on)); }); continue; }
    const set = (v) => (e) => { e.preventDefault(); input[k] = v; if (v && state === 'paused') state = 'play'; };
    b.addEventListener('pointerdown', set(true));
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, set(false));
  }

  // ---------- drawing helpers, also handed to the game ----------
  const glow = (on) => { ctx.shadowBlur = on && settings.glow !== false ? 7 : 0; ctx.shadowColor = C.phosphor; };
  const poly = (pts, close = true) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); if (close) ctx.closePath(); ctx.stroke(); };
  const at = (x, y, a, fn) => { ctx.save(); ctx.translate(x, y); ctx.rotate(a); fn(); ctx.restore(); };
  /** Text; with solid, on a background box so changing numbers do not smear in the afterglow. */
  function text(str, x, y, { size = 13, weight = 400, color = C.text, align = 'center', alpha = 1, solid = false } = {}) {
    ctx.save(); ctx.globalAlpha = alpha; ctx.font = font(size, weight); ctx.textAlign = align; ctx.textBaseline = 'middle';
    if (solid) {
      const w = ctx.measureText(str).width + 6; const x0 = align === 'right' ? x - w + 3 : align === 'center' ? x - w / 2 : x - 3;
      ctx.shadowBlur = 0; ctx.fillStyle = C.screen; ctx.fillRect(x0, y - size * 0.75, w, size * 1.5);
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y); ctx.restore();
  }
  /** Centred lines split at ' · ' so they fit the width; returns the number of lines. */
  function fitted(str, y, opts = {}) {
    ctx.font = font(opts.size ?? 13, opts.weight ?? 400);
    const lines = []; let cur = '';
    for (const p of str.split(' · ')) {
      const next = cur ? `${cur} · ${p}` : p;
      if (cur && ctx.measureText(next).width > W - 24) { lines.push(cur); cur = p; } else cur = next;
    }
    lines.push(cur);
    lines.forEach((l, i) => text(l, W / 2, y + i * (opts.size ?? 13) * 1.5, opts));
    return lines.length;
  }
  const api = { ctx, C, glow, poly, at, text, fitted, touch, get W() { return W; }, get H() { return H; }, best: () => Math.max(best, game ? spec.score(game) : 0), t };

  function draw(time) {
    ctx.shadowBlur = 0;
    ctx.fillStyle = settings.persistence === false ? C.screen : rgba(C.screen, 0.34);
    ctx.fillRect(0, 0, W, H);
    ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = C.phosphor; ctx.fillStyle = C.phosphor;
    if (game) spec.draw(api, game, time);
    if (state === 'title') {
      glow(true);
      text(spec.title, W / 2, H / 2 - 44, { size: Math.min(48, W / 9), weight: 600, color: C.phosphor });
      glow(false);
      const tl = fitted(t.tagline, H / 2 + 4, { size: 14 });
      const kl = fitted(touch ? t.keysTouch : t.keys, H / 2 + 14 + tl * 21, { size: 11, color: C.meta });
      if (Math.floor(time * 1.6) % 2 === 0) text(touch ? c.startTouch : c.start, W / 2, H / 2 + 40 + tl * 21 + kl * 17, { size: 13, weight: 600, color: C.phosphor });
      text(`${c.best} ${String(best).padStart(6, '0')}`, W / 2, H - 22, { size: 11, color: C.meta });
    }
    if (state !== 'play') text(touch ? (sfx.on ? c.soundOnTouch : c.soundOffTouch) : (sfx.on ? c.soundOn : c.soundOff), W - 14, H - 14, { size: 10, color: C.meta, align: 'right' });
    if (state === 'title') {
      // drawn above
    } else if (state === 'paused') {
      text(c.paused, W / 2, H / 2, { size: 14, weight: 600, color: C.phosphor });
    } else if (state === 'over') {
      glow(true);
      text(c.over, W / 2, H / 2 - 30, { size: Math.min(34, W / 12), weight: 600, color: C.phosphor });
      glow(false);
      fitted(spec.overLine(game), H / 2 + 10, { size: 13 });
      if (newBest) text(c.newBest, W / 2, H / 2 + 40, { size: 12, color: C.phosphor });
      text(touch ? c.againTouch : c.again, W / 2, H / 2 + 66, { size: 12, color: C.meta });
    }
  }

  let raf = 0; let last = performance.now();
  const frame = (now) => {
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    const time = now / 1000;
    if (state === 'play' && game) {
      spec.update(game, input, dt, time, sfx);
      for (const f of release) input[f] = false;
      release.clear();
      const s = spec.score(game);
      if (s > best) { best = s; newBest = true; }
      if (spec.isOver(game)) { state = 'over'; overAt = now; writeBest(best); silence(); live.textContent = c.ended.replace('{score}', s); }
    }
    draw(time);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  canvas.tabIndex = 0;
  canvas.focus({ preventScroll: true });

  function cleanup() {
    cancelAnimationFrame(raf);
    sfx.close();
    if (newBest) writeBest(best);
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('keyup', onKey, true);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', pause);
    ro?.disconnect();
    root.remove();
  }
  return done;
}
