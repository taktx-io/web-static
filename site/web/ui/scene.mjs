// The stage beside an answer (stage plan, phase 3; ADR 0010). It draws catalogue items only:
// assets/stage.<lang>.json, built from the published pages. The model names items by id through cues;
// nothing it writes is ever drawn here. Text goes in with textContent; figures are drawn by the same
// lib/figures.mjs the build uses, which escapes every value.
//
// Effects reuse the phosphor look: a short glow when an item appears, a highlight on the item or part
// being discussed, a fading afterimage when one leaves. CSS turns them off with reduced motion or
// without CRT effects; then items simply appear and go.

import { figureHtml } from '../../lib/figures.mjs';
import { vpathToUrl } from '../../lib/routes.mjs';
import { msg } from '../engine/messages.mjs';
import { createSceneState, createCueQueue } from './scene-core.mjs';

const catalogues = new Map();
/** The catalogue of one language, fetched once per page; an empty one when it cannot be had. */
export function loadCatalogue(lang) {
  if (!catalogues.has(lang)) {
    catalogues.set(lang, fetch(`/assets/stage.${lang}.json`)
      .then((r) => (r.ok ? r.json() : { items: [] }))
      .then((c) => new Map((c.items ?? []).map((i) => [i.id, i])))
      .catch(() => new Map()));
  }
  return catalogues.get(lang);
}

const make = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function link(href, text, external = false) {
  const a = make('a', 'scene-link', text);
  a.href = href;
  if (external) a.rel = 'noopener';
  return a;
}

/** One catalogue item as an element. */
export function renderItem(item, lang) {
  const box = make('div', `scene-item scene-${item.kind}`);
  box.dataset.id = item.id;
  const url = vpathToUrl(item.doc, lang);
  if (item.kind === 'product') {
    box.append(make('p', 'scene-kicker', [msg(lang, 'sceneProduct'), item.status].filter(Boolean).join(' · ')));
    const body = make('div', 'scene-body');
    const img = item.images?.[0];
    if (img) {
      const fig = make('figure', 'scene-image');
      const im = make('img'); im.src = img.src; im.alt = img.alt ?? ''; im.loading = 'lazy'; im.decoding = 'async';
      fig.append(im);
      if (img.concept) fig.append(make('figcaption', 'scene-caption', msg(lang, 'sceneConcept')));
      body.append(fig);
    }
    const text = make('div', 'scene-text');
    text.append(make('p', 'scene-title', item.title), make('p', 'scene-desc', item.description ?? ''));
    const links = make('p', 'scene-links');
    links.append(link(url, `${item.title} →`));
    for (const l of item.links ?? []) if (/^https:\/\//.test(l.href)) links.append(' ', link(l.href, l.label, true));
    text.append(links);
    body.append(text);
    box.append(body);
  } else if (item.kind === 'experience') {
    box.append(make('p', 'scene-kicker', msg(lang, 'sceneExperience')), make('p', 'scene-title', item.title), make('p', 'scene-desc', item.description ?? ''));
    const links = make('p', 'scene-links'); links.append(link(url, `${item.title} →`)); box.append(links);
  } else if (item.kind === 'quote') {
    const q = make('blockquote', 'scene-quote');
    q.append(make('p', null, item.text));
    const by = make('p', 'scene-kicker');
    by.append(link(url, msg(lang, 'sceneView')));
    box.append(q, by);
  } else if (item.kind === 'diagram' || item.kind === 'chart') {
    const t = document.createElement('template');
    t.innerHTML = figureHtml(item.kind, item.spec, { dataLabel: msg(lang, 'figureData'), sourceLabel: msg(lang, 'figureSource'), lang });
    const fig = t.content.firstElementChild;
    // ids must stay unique when the same figure is also on the page or in an earlier answer
    const suffix = `-s${Math.random().toString(36).slice(2, 7)}`;
    for (const el of fig.querySelectorAll('[id]')) el.id += suffix;
    fig.id = '';
    const svg = fig.querySelector('svg');
    svg?.setAttribute('aria-labelledby', (svg.getAttribute('aria-labelledby') ?? '').split(' ').map((x) => x + suffix).join(' '));
    for (const m of fig.querySelectorAll('[marker-end]')) m.setAttribute('marker-end', m.getAttribute('marker-end').replace(/\)$/, `${suffix})`));
    box.append(fig);
  }
  return box;
}

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !document.documentElement.classList.contains('crt');

/**
 * The stage of one answer.
 * @param {{lang: string, onChange?: () => void, still?: string[]}} o
 */
export function createScene({ lang, onChange = () => {}, still = [] }) {
  // still: items carried over from the previous answer appear without the entrance glow, so a follow-up
  // reads as the same composition changing, not a new one.
  const quiet = new Set(still);
  const el = make('section', 'scene');
  el.setAttribute('aria-label', msg(lang, 'sceneLabel'));
  el.hidden = true;
  let catalogue = null;
  const state = createSceneState({ valid: (id) => !catalogue || catalogue.has(id) });
  const queue = createCueQueue();
  const shown = new Map(); // id → element

  function leave(node) {
    node.classList.remove('scene-enter', 'is-focus');
    node.classList.add('scene-leave');
    node.removeAttribute('data-id');
    node.setAttribute('aria-hidden', 'true');
    const gone = () => node.remove();
    if (reducedMotion()) gone();
    else { node.addEventListener('animationend', gone, { once: true }); setTimeout(gone, 700); }
  }

  function sync() {
    if (!catalogue) return;
    const want = state.items.filter((id) => catalogue.has(id));
    for (const [id, node] of shown) if (!want.includes(id)) { shown.delete(id); leave(node); }
    for (const id of want) {
      if (shown.has(id)) continue;
      const node = renderItem(catalogue.get(id), lang);
      if (!reducedMotion() && !quiet.has(id)) node.classList.add('scene-enter');
      quiet.delete(id);
      node.addEventListener('animationend', () => node.classList.remove('scene-enter'), { once: true });
      shown.set(id, node);
      el.append(node);
    }
    const f = state.focus;
    for (const [id, node] of shown) {
      node.classList.toggle('is-focus', f?.id === id);
      for (const p of node.querySelectorAll('.f-focus')) p.classList.remove('f-focus');
      if (f?.id === id && f.part) {
        const kind = catalogue.get(id).kind;
        const sel = kind === 'diagram' ? `[data-node="${CSS.escape(f.part)}"]` : `[data-bar="${Number(f.part) - 1}"]`;
        node.querySelector(sel)?.classList.add('f-focus');
      }
    }
    el.hidden = shown.size === 0;
    el.classList.toggle('scene-many', shown.size > 1);
    // When the stage is a scrolling strip (narrow podium), keep the item being discussed in it in view.
    const target = (f && shown.get(f.id)) || [...shown.values()].at(-1);
    if (target && el.scrollHeight > el.clientHeight + 4) el.scrollTo({ top: el.scrollTop + target.getBoundingClientRect().top - el.getBoundingClientRect().top, behavior: reducedMotion() ? 'auto' : 'smooth' });
    onChange();
  }

  // Nothing is applied before the catalogue is in: an id it does not have must never push a real item
  // off the stage. Until then the start scene and the reveal position are only remembered.
  let start = null; let revealed = 0; let stopped = false;
  function play() {
    if (!catalogue) return;
    if (start) { state.set(start.items, start.focus); start = null; }
    if (!stopped) for (const c of queue.due(revealed)) state.apply(c);
    sync();
  }
  const ready = loadCatalogue(lang).then((c) => { catalogue = c; play(); });

  return {
    el,
    ready,
    /** The server's default scene: shown as soon as the catalogue is in. */
    start(ids) { start = { items: ids, focus: null }; play(); },
    /** A cue from the server: it waits for its position in the answer. */
    cue(c) { queue.add(c); },
    /** The visible answer has reached `n` characters: apply what is due. */
    reveal(n) {
      revealed = Math.max(revealed, n);
      if (!catalogue || stopped) return;
      let changed = false;
      for (const c of queue.due(revealed)) changed = state.apply(c) || changed;
      if (changed) sync();
    },
    /** The answer was stopped: cues that have not taken effect are dropped. */
    stop() { stopped = true; queue.drop(); },
    /** Show a stored scene again (an earlier question from this tab). */
    restore(snap) { start = { items: snap?.items ?? [], focus: snap?.focus ?? null }; play(); },
    snapshot: () => (start ? { items: [...start.items], ...(start.focus ? { focus: start.focus } : {}) } : state.snapshot()),
  };
}
