// Terminal UI: connects the pre-rendered page to the engine.
// - Typing a command and clicking a link go through the same run() and the same engine.
// - Documents are the pre-rendered pages themselves, fetched and swapped in; the URL follows with
//   history.pushState, so back/forward, reload, deep links and new tabs all work.
// - Nothing here talks to a server except fetching the site's own static files.

import { Vfs } from '../../lib/vfs.mjs';
import { tildePath, vpathToUrl, dirOf, baseName, urlToVpath, isDir } from '../../lib/routes.mjs';
import { execute, commandForVpath } from '../engine/engine.mjs';
import { complete } from '../engine/complete.mjs';
import { createVoice } from './voice.mjs';
import { createStage } from './stage.mjs';
import { createScene } from './scene.mjs';
import { msg } from '../engine/messages.mjs';
import { guruResult } from '../engine/commands.mjs';
import { classify } from '../engine/router.mjs';
import { ask as askAssistant, match as matchAssistant, available as assistantAvailable, chat, forgetHealth } from './assistant.mjs';
import { extractText, kindOf, MAX_FILE } from './extract.mjs';

const HISTORY_KEY = 'taktx.history';
const HISTORY_MAX = 100;
const MAX_BLOCKS = 40;

const store = {
  get(key, fallback) { try { return JSON.parse(sessionStorage.getItem(key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { sessionStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode: keep in memory */ } },
};

export async function initTerminal({ crt = null } = {}) {
  const body = document.body;
  const lang = body.dataset.lang || 'nl';
  const $ = (sel) => document.querySelector(sel);
  const output = $('#output');
  const form = $('#cmd-form');
  const input = $('#cmd');
  const status = $('#status');
  const promptLabel = $('#prompt-label');
  const panelCwd = $('.terminal-bar .cwd');
  const main = $('#content');
  if (!output || !form || !input) return;

  const defaultStatus = status.textContent;
  const session = { cwd: body.dataset.cwd || '', history: store.get(HISTORY_KEY, []) };
  let currentVpath = body.dataset.vpath || 'README.md';
  let histIndex = null;
  let draft = '';
  let pager = null;

  // Catalogue and texts, fetched once. Until they arrive, links simply navigate the normal way.
  let env = null;
  const ready = Promise.all([
    fetch(`/assets/vfs.${lang}.json`).then((r) => r.json()),
    fetch(`/assets/corpus.${lang}.json`).then((r) => r.json()),
  ]).then(([manifest, corpus]) => {
    const texts = new Map(corpus.docs.map((d) => [d.path, d.text]));
    env = { vfs: new Vfs(manifest), text: (p) => texts.get(p), lang, display: () => crt?.settings.active(), textMode: () => crt?.textMode?.state() };
    return env;
  }).catch(() => null);

  const say = (text, kind = '') => { status.textContent = text; status.className = kind; delete status.dataset.idle; };
  // The hint under the prompt; once voice turns out to work it also says you can talk.
  const resetStatus = () => { say(document.documentElement.classList.contains('voice-ready') && status.dataset.voice ? status.dataset.voice : defaultStatus); status.dataset.idle = '1'; };
  status.dataset.idle = '1';
  const urlOf = (vpath) => vpathToUrl(vpath, lang);
  // The CRT layer listens to these; the terminal does not know or care whether it is there.
  const emit = (name, detail) => document.dispatchEvent(new CustomEvent(`terminal:${name}`, { detail }));
  // Voice: push-to-talk into this prompt (ui/voice.mjs); hidden unless the server offers it.
  // A spoken turn is asked exactly like a typed question (shown as `ask …` in the transcript).
  const voice = createVoice({ lang, input, say, resetStatus, onQuestion: (text) => run(`ask ${text}`, { source: 'voice' }),
    timing: window.__taktxVoiceTiming ?? {} });
  // The podium (stage.mjs): Assistent shows one item at a time, Verkennen the whole transcript.
  createStage({ output, chat, onStored: (q, a, scene) => showStored(q, a, scene) });

  function setCwd(cwd) {
    session.cwd = cwd;
    body.dataset.cwd = cwd;
    // Two parts, so narrow screens can drop "visitor@taktx:" and keep room to type.
    promptLabel.innerHTML = '<span class="pl-user">visitor@taktx:</span><span class="pl-path"><span dir="ltr"></span></span>';
    promptLabel.querySelector('.pl-path span').textContent = `${tildePath(cwd)}$`;
    if (panelCwd) panelCwd.textContent = tildePath(cwd);
  }

  // ---------- rendering ----------
  function executedLine(cmd) {
    const p = document.createElement('p');
    p.className = 'executed';
    p.innerHTML = '<span class="prompt-user">visitor@taktx</span> <span class="prompt"></span> <span class="cmd"></span>';
    p.querySelector('.prompt').textContent = `${tildePath(session.cwd)}$`;
    p.querySelector('.cmd').textContent = cmd;
    return p;
  }

  function renderLines(lines) {
    const out = document.createElement('div');
    out.className = 'term-out';
    for (const l of lines) {
      const row = document.createElement('div');
      row.className = 'term-line';
      for (const s of l) {
        let el;
        if (s.v !== undefined && env?.vfs?.isImage(s.v)) {
          el = document.createElement('a');
          el.href = env.vfs.getImage(s.v).src;
          el.dataset.cmd = `view ~/${s.v}`;
        } else if (s.v !== undefined && env?.vfs && (env.vfs.isFile(s.v) || env.vfs.isDir(s.v))) {
          el = document.createElement('a');
          el.href = urlOf(s.v);
          el.dataset.vpath = isDir(s.v) ? s.v + 'README.md' : s.v;
          if (isDir(s.v)) el.dataset.cmd = commandForVpath(s.v + 'README.md', session.cwd);
        } else if (s.cmd) {
          el = document.createElement('button');
          el.type = 'button';
          el.className = 'linklike';
          el.dataset.cmd = s.cmd;
        } else {
          el = document.createElement('span');
        }
        if (s.c) el.classList.add(`t-${s.c}`);
        el.textContent = s.t;
        row.append(el);
      }
      if (!l.length) row.append(' ');
      out.append(row);
    }
    return out;
  }

  // ---------- the podium: a question and its answer get the top of the output ----------
  // The block of the current question is at least as tall as the output, so it can scroll to the top
  // even when its answer is short; the transcript above stays (scrollback, copy, search).
  const relTop = (el) => el.getBoundingClientRect().top - output.getBoundingClientRect().top + output.scrollTop;
  function clearPodium() {
    for (const b of output.querySelectorAll('.term-block.podium')) { b.classList.remove('podium'); b.style.minHeight = ''; }
  }
  function podium(block) {
    clearPodium();
    block.classList.add('podium');
    block.style.minHeight = `${Math.max(0, output.clientHeight - 24)}px`;
    output.scrollTo({ top: relTop(block) - 12 });
  }
  window.addEventListener('resize', () => {
    const b = output.querySelector('.term-block.podium');
    if (b) b.style.minHeight = `${Math.max(0, output.clientHeight - 24)}px`;
  });

  function appendBlock(cmd, lines, note) {
    clearPodium();
    const block = document.createElement('section');
    block.className = 'term-block';
    block.append(executedLine(cmd));
    if (note) block.append(renderLines([note]));
    if (lines?.length) block.append(renderLines(lines));
    output.append(block);
    const blocks = output.querySelectorAll('.term-block');
    if (blocks.length > MAX_BLOCKS) blocks[0].remove();
    emit('changed');
    output.scrollTo({ top: block.offsetTop - 12 });
    return block;
  }

  const pageCache = new Map();
  async function fetchPage(vpath) {
    const url = vpathToUrl(vpath, lang);
    if (!pageCache.has(url)) {
      pageCache.set(url, fetch(url).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.text();
      }).then((html) => new DOMParser().parseFromString(html, 'text/html')).catch((e) => { pageCache.delete(url); throw e; }));
    }
    return { url, doc: await pageCache.get(url) };
  }

  function updateChrome(doc, vpath) {
    document.title = doc.title;
    for (const sel of ['link[rel=canonical]', 'meta[name=description]', 'meta[property="og:url"]', 'meta[property="og:title"]', 'meta[property="og:description"]']) {
      const mine = document.head.querySelector(sel); const theirs = doc.head.querySelector(sel);
      if (mine && theirs) for (const a of ['href', 'content']) if (theirs.hasAttribute(a)) mine.setAttribute(a, theirs.getAttribute(a));
    }
    document.head.querySelectorAll('link[rel=alternate]').forEach((l) => {
      const t = doc.head.querySelector(`link[rel=alternate][hreflang="${l.getAttribute('hreflang')}"]`);
      if (t) l.href = t.href;
    });
    const langNav = document.querySelector('.lang'); const theirLang = doc.querySelector('.lang');
    if (langNav && theirLang) langNav.innerHTML = theirLang.innerHTML;
    const side = document.querySelector('.side-main'); const theirSide = doc.querySelector('.side-main');
    if (side && theirSide) {
      side.querySelectorAll('a').forEach((a, i) => {
        const t = theirSide.querySelectorAll('a')[i];
        if (!t) return;
        if (t.hasAttribute('aria-current')) a.setAttribute('aria-current', t.getAttribute('aria-current'));
        else a.removeAttribute('aria-current');
      });
      side.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    body.dataset.vpath = vpath;
    currentVpath = vpath;
  }

  async function openDocument(vpath, { cmd, note, push = true, mode = 'cat', focus = false }) {
    let page;
    try {
      page = await fetchPage(vpath);
    } catch {
      window.location.assign(vpathToUrl(vpath, lang));
      return;
    }
    const article = page.doc.querySelector('article.page');
    if (!article) { window.location.assign(page.url); return; }
    const imported = document.importNode(article, true);

    if (mode === 'less') {
      openPager(imported, vpath, cmd);
      return;
    }
    closePager(false);
    const frag = document.createDocumentFragment();
    frag.append(executedLine(cmd));
    if (note) frag.append(renderLines([note]));
    frag.append(imported);
    voice.navigated();
    emit('beforechange');
    output.replaceChildren(frag);
    emit('changed');
    output.scrollTo({ top: 0 });
    updateChrome(page.doc, vpath);
    if (push) history.pushState({ vpath, cmd }, '', page.url);
    if (focus) main.focus({ preventScroll: true });
  }

  // ---------- less ----------
  function openPager(article, vpath, cmd) {
    closePager(false);
    emit('beforechange');
    const saved = document.createDocumentFragment();
    saved.append(...output.childNodes);
    const savedScroll = output.scrollTop;
    const view = document.createElement('section');
    view.className = 'pager';
    view.tabIndex = 0;
    view.setAttribute('role', 'document');
    view.setAttribute('aria-label', `less ${vpath}`);
    view.append(executedLine(cmd), article);
    const bar = document.createElement('div');
    bar.className = 'pager-bar';
    bar.textContent = msg(lang, 'lessHint', { path: vpath });
    output.append(view);
    output.after(bar);
    output.classList.add('paging');
    output.scrollTo({ top: 0 });
    pager = { saved, savedScroll, bar, view };
    view.focus({ preventScroll: true });
    say(msg(lang, 'lessHint', { path: vpath }));
  }

  function closePager(restore = true) {
    if (!pager) return;
    const p = pager; pager = null;
    p.bar.remove();
    output.classList.remove('paging');
    if (restore) {
      emit('beforechange');
      output.replaceChildren(p.saved);
      emit('changed');
      output.scrollTo({ top: p.savedScroll });
      input.focus();
    }
    resetStatus();
  }

  // Escape closes the pager wherever focus is (but q only inside it, so typing stays possible).
  document.addEventListener('keydown', (e) => {
    if (pager && e.key === 'Escape' && !output.contains(e.target)) { e.preventDefault(); closePager(); }
  });
  output.addEventListener('keydown', (e) => {
    if (!pager) return;
    const page = output.clientHeight * 0.9;
    if (e.key === 'q' || e.key === 'Escape') { e.preventDefault(); closePager(); }
    else if (e.key === ' ' || e.key === 'PageDown') { e.preventDefault(); output.scrollBy({ top: e.shiftKey ? -page : page }); }
    else if (e.key === 'b' || e.key === 'PageUp') { e.preventDefault(); output.scrollBy({ top: -page }); }
    else if (e.key === 'g' || e.key === 'Home') { e.preventDefault(); output.scrollTo({ top: 0 }); }
    else if (e.key === 'G' || e.key === 'End') { e.preventDefault(); output.scrollTo({ top: output.scrollHeight }); }
    else if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); output.scrollBy({ top: 40 }); }
    else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); output.scrollBy({ top: -40 }); }
  });

  // ---------- image viewer (view <image> [--color]) ----------
  // A native modal <dialog>: the browser moves focus in, makes the page behind inert, closes on Escape
  // and returns focus afterwards. The original file is never altered; phosphor is the pre-rendered PNG.
  function openViewer(img, color) {
    document.querySelector('dialog.viewer')?.remove();
    const d = document.createElement('dialog');
    d.className = 'viewer';
    d.setAttribute('aria-labelledby', 'viewer-title');
    d.innerHTML = `<div class="viewer-bar"><span id="viewer-title"></span><span class="viewer-actions">`
      + `<button type="button" class="viewer-mode" aria-pressed="false"></button>`
      + `<button type="button" class="viewer-close"></button></span></div>`
      + `<figure><img alt=""><figcaption></figcaption></figure>`;
    d.querySelector('#viewer-title').textContent = `view ~/${img.path}`;
    d.querySelector('figcaption').textContent = img.alt;
    const pic = d.querySelector('img');
    pic.alt = img.alt;
    const mode = d.querySelector('.viewer-mode');
    const set = (c) => {
      pic.src = c ? img.src : img.mono;
      pic.width = c ? img.width : img.monoWidth * 2;
      pic.height = c ? img.height : img.monoHeight * 2;
      pic.classList.toggle('phosphor', !c);
      mode.setAttribute('aria-pressed', String(c));
      mode.textContent = msg(lang, 'viewerColour');
      d.dataset.mode = c ? 'color' : 'phosphor';
    };
    mode.addEventListener('click', () => set(d.dataset.mode !== 'color'));
    const close = d.querySelector('.viewer-close');
    close.textContent = msg(lang, 'viewerClose');
    close.addEventListener('click', () => d.close());
    d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => d.remove());
    set(color);
    document.body.append(d);
    if (typeof d.showModal === 'function') d.showModal(); else window.open(img.src, '_blank', 'noopener');
  }

  // ---------- TaktX Assistant (ask, or a plain question) ----------
  // A transcript, not a chat bubble: the question as an executed line, then the answer under the
  // label taktx.ai, streamed in batches. Sources and suggestions are checked against the public
  // catalogue before they become links. Esc or Ctrl+C stops; the conversation stays in this tab.
  // On the stage the question is the heading, and the documents the answer is about are listed with
  // their real title and description (from the catalogue, never from the model).
  // Source markers ([1], [2][3], [1, 3]) stay in the answer as the model wrote it (they choose the
  // pages listed under it) but are not shown: the list below the answer is the citation.
  // (Also: at most one empty line in a row, where a stage cue line was taken out. Display only: cue
  // positions count the answer as received.)
  const bare = (t) => t.replace(/[ \t]?\[\d+(?:\s*,\s*\d+)*\]/g, '').replace(/\n{3,}/g, '\n\n');
  const bareLive = (t) => bare(t).replace(/[ \t]?\[[\d,\s]*$/, '');
  function questionHeading(q) {
    const h = document.createElement('h2');
    h.className = 'ai-question'; h.textContent = q;
    return h;
  }
  function relatedRows(paths) {
    const wrap = document.createElement('div');
    wrap.className = 'ai-related';
    const label = document.createElement('p');
    label.className = 'ai-related-label'; label.textContent = msg(lang, 'aiRelatedRows');
    wrap.append(label);
    for (const path of paths) {
      const d = env.vfs.get(path); if (!d) continue;
      const cmd = commandForVpath(path, session.cwd);
      const a = document.createElement('a');
      a.className = 'related-row'; a.href = vpathToUrl(path, lang); a.dataset.vpath = path; a.dataset.cmd = cmd;
      a.innerHTML = '<span class="rr-title"></span><span class="rr-desc"></span><span class="rr-go"></span>';
      a.querySelector('.rr-title').textContent = (d.title ?? path).replace(/\s+—\s+TaktX$/, '');
      a.querySelector('.rr-desc').textContent = d.description ?? '';
      a.querySelector('.rr-go').textContent = msg(lang, 'aiView');
      wrap.append(a);
    }
    return wrap;
  }
  /** A question from earlier in this tab, shown again from the kept conversation (no new request). */
  function showStored(q, a, snap) {
    const block = appendBlock(`ask ${q}`, []);
    block.dataset.question = q;
    block.append(questionHeading(q));
    if (snap?.items?.length) {
      const scene = createScene({ lang: snap.lang ?? lang, onChange: () => emit('changed') });
      block.append(scene.el);
      scene.restore(snap);
    }
    const box = document.createElement('div');
    box.className = 'ai';
    box.innerHTML = '<p class="ai-label"></p><div class="ai-text"></div>';
    box.querySelector('.ai-label').textContent = msg(lang, 'aiLabel');
    box.querySelector('.ai-text').textContent = bare(a);
    block.append(box);
    emit('changed');
  }

  let streaming = null; // AbortController while an answer streams
  let lastStage = null; // the stage as the visitor last saw it, also after an interrupted answer
  async function runAsk(cmdLine, question) {
    const block = appendBlock(cmdLine, []);
    block.dataset.question = question;
    block.append(questionHeading(question));
    podium(block);
    const say_ = (text, c = 'meta') => { block.append(renderLines([[{ t: text, c }]])); emit('changed'); };
    if (!(await assistantAvailable()).available) { say_(msg(lang, 'assistantUnavailable')); return null; }
    const box = document.createElement('div');
    box.className = 'ai';
    box.innerHTML = '<p class="ai-label"></p><div class="ai-text" aria-live="polite"></div><div class="ai-meta"></div>';
    box.querySelector('.ai-label').textContent = msg(lang, 'aiLabel');
    const textEl = box.querySelector('.ai-text');
    const metaEl = box.querySelector('.ai-meta');
    const stop = document.createElement('button');
    stop.type = 'button'; stop.className = 'linklike ai-stop'; stop.textContent = `[${msg(lang, 'aiStop')}]`;
    box.querySelector('.ai-label').append(' ', stop);
    textEl.textContent = msg(lang, 'aiWaiting');
    textEl.classList.add('waiting');
    block.append(box);
    emit('changed');

    const ctl = new AbortController();
    streaming = ctl;
    stop.addEventListener('click', () => ctl.abort());
    const history = chat.load();
    // A spoken question may be answered aloud: the text then appears in step with the voice (voice.mjs).
    const speech = voice.speechFor();
    let answer = ''; let pending = ''; let raf = 0; let meta = null; const actions = []; let failed = null; let sig = null;
    // The stage beside the answer (ADR 0010): the server's default scene at once, then each cue when
    // the visible answer reaches its position, typed or spoken.
    let scene = null; let sceneLang = lang;
    let revealed = 0; let lastEmit = 0;
    // Follow the answer only while the start of this block is still in view (never pull the reader away).
    // Keep the question at the top; only scroll on when the answer grows past the bottom, and leave
    // a reader who scrolled up alone.
    const follow = () => {
      const top = relTop(block) - 12;
      if (output.scrollTop < top - 40) return;
      const want = Math.max(top, relTop(textEl) + textEl.offsetHeight + 32 - output.clientHeight);
      if (want > output.scrollTop + 1) output.scrollTop = want;
    };
    const flush = () => {
      raf = 0;
      if (!pending) return;
      if (textEl.classList.contains('waiting')) { textEl.textContent = ''; textEl.classList.remove('waiting'); }
      textEl.textContent = bareLive(answer); pending = '';
      scene?.reveal(answer.length);
      emit('changed'); follow();
    };
    // While speaking: show answer[0, visible) every frame; when speech ends, show the rest at once.
    const reveal = () => {
      raf = 0;
      if (!speech.active) { textEl.classList.remove('waiting'); textEl.textContent = bare(answer); revealed = answer.length; pending = ''; emit('changed'); follow(); return; }
      const n = speech.visible(answer.length);
      if (n > 0 && textEl.classList.contains('waiting')) { textEl.textContent = ''; textEl.classList.remove('waiting'); }
      if (n !== revealed) {
        textEl.textContent = bareLive(answer.slice(0, n)); revealed = n;
        scene?.reveal(n);
        const t = performance.now();
        if (t - lastEmit > 80) { lastEmit = t; emit('changed'); follow(); }
      }
      raf = requestAnimationFrame(reveal);
    };
    try {
      await askAssistant({
        question, lang, path: currentVpath, history, topic: chat.topic(), signal: ctl.signal, speak: !!speech,
        // what the stage showed after the previous answer: a follow-up on the same topic builds on it
        stage: lastStage ?? [...history].reverse().find((m) => m.role === 'assistant')?.scene?.items ?? null,
        on: (event, data) => {
          speech?.handle(event, data);
          if (event === 'meta') {
            meta = data; chat.setTopic(data.topic); if (data.mock) box.insertBefore(renderLines([[{ t: msg(lang, 'aiMock'), c: 'meta' }]]), textEl);
            sceneLang = data.lang === 'en' || data.lang === 'nl' ? data.lang : lang;
            scene = createScene({ lang: sceneLang, onChange: () => { emit('changed'); follow(); }, still: data.carried ? data.scene : [] });
            box.before(scene.el);
            scene.start(Array.isArray(data.scene) ? data.scene : []);
          }
          else if (event === 'cue') { scene?.cue(data); scene?.reveal(speech ? revealed : answer.length - pending.length); }
          else if (event === 'delta' && typeof data.t === 'string') {
            answer += data.t;
            if (speech) raf ||= requestAnimationFrame(reveal);
            else { pending += data.t; raf ||= requestAnimationFrame(flush); }
          }
          else if (event === 'action') actions.push(data);
          else if (event === 'error') failed = data.code ?? 'provider';
          else if (event === 'done') sig = data.sig ?? null;
        },
      });
    } catch (e) {
      if (e?.name !== 'AbortError') failed = e?.code ?? 'network';
    } finally {
      streaming = null;
      stop.remove();
      if (speech) {
        // The text is complete; let the voice finish (Esc or stop ends it), then show everything.
        speech.handle('speech-done', {});
        if (ctl.signal.aborted || failed) speech.stop();
        await speech.finished;
      }
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (speech) { textEl.classList.remove('waiting'); if (answer) textEl.textContent = bare(answer); pending = ''; emit('changed'); } else { flush(); if (answer) textEl.textContent = bare(answer); }
      // A stopped, failed or interrupted answer (Esc, the stop button, talking over the voice) drops the
      // cues that have not taken effect; a complete one plays out.
      if (ctl.signal.aborted || failed || speech?.interrupted) scene?.stop(); else scene?.reveal(answer.length);
      if (scene) lastStage = scene.snapshot().items;
    }
    // Caught by the server's rules (prompt injection, secret hunting, jailbreaks…): no model was
    // called. Instead of a dry refusal, a short tongue-in-cheek "intrusion" scene that ends with
    // an honest note and an invitation.
    if (meta?.guard && !failed) { await intrusionScene(box, meta.guard); return null; }
    const stopped = ctl.signal.aborted;
    if (!answer) textEl.textContent = '';
    textEl.classList.remove('waiting');
    if (failed) {
      if (failed === 'unavailable') forgetHealth();
      const key = { rate: 'aiRate', budget: 'aiBudget', busy: 'aiBusy', 'too-long': 'aiTooLong', unavailable: 'assistantUnavailable', filtered: 'aiFiltered' }[failed] ?? 'aiError';
      metaEl.append(renderLines([[{ t: msg(lang, key, { max: 500 }), c: 'meta' }]]));
    }
    if (stopped) textEl.append(` ${msg(lang, 'aiStopped')}`);
    // Sources: those the answer cites, else the most relevant ones; only public documents.
    const sources = (meta?.sources ?? []).filter((s) => env.vfs.isFile(s.path));
    // a document is cited by any of its passage numbers (ns)
    const cited = sources.filter((s) => (s.ns ?? [s.n]).some((n) => answer.includes(`[${n}]`)));
    const shown = cited.length ? cited : sources.slice(0, 3);
    const lines = [];
    if (answer && shown.length) lines.push([{ t: `${msg(lang, cited.length ? 'aiSources' : 'aiRelated')} `, c: 'meta' }, ...shown.flatMap((s, i) => [...(i ? [{ t: '  ' }] : []), { t: s.path, v: s.path }])]);
    const sugg = actions.map((a) => {
      if (a.name === 'suggest_contact') return { t: 'contact', cmd: 'contact' };
      if (a.name === 'open_document' && env.vfs.isFile(a.path)) return { t: commandForVpath(a.path, session.cwd), cmd: commandForVpath(a.path, session.cwd) };
      if (a.name === 'list_directory' && (a.path === '' || env.vfs.isDir(a.path))) return { t: `ls ${a.path ? `~/${a.path}` : '~'}`, cmd: `ls ${a.path ? `~/${a.path}` : '~'}` };
      return null;
    }).filter(Boolean);
    if (sugg.length) lines.push([{ t: `${msg(lang, 'aiSuggest')} `, c: 'meta' }, ...sugg.flatMap((x, i) => [...(i ? [{ t: '  ' }] : []), { t: `→ ${x.t}`, cmd: x.cmd }])]);
    if (answer || stopped) lines.push([{ t: msg(lang, 'aiFollowUp'), c: 'meta' }]);
    if (lines.length) {
      const rendered = renderLines(lines);
      if (answer && shown.length) rendered.querySelector('.term-line')?.classList.add('ai-sources'); // the rows below replace it on the stage
      metaEl.append(rendered);
    }
    if (answer && shown.length) box.after(relatedRows(shown.map((x) => x.path)));
    emit('changed');
    // Only complete, server-signed answers become context for follow-up questions.
    if (answer && sig && !failed) { chat.save([...history, { role: 'user', content: question }, { role: 'assistant', content: answer, sig, ...(scene?.snapshot().items.length ? { scene: { ...scene.snapshot(), lang: sceneLang } } : {}) }]); emit('changed'); }
    return answer && sig && !failed && !stopped ? { question, answer, sig, lang: meta?.lang ?? lang } : null;
  }
  async function intrusionScene(box, kind) {
    const reduced = crt?.settings.active().reducedMotion || !crt?.settings.active().effects;
    const pause = (ms) => (reduced ? Promise.resolve() : new Promise((r) => setTimeout(r, ms)));
    box.querySelector('.ai-text').textContent = '';
    box.querySelector('.ai-label').textContent = 'taktx.guard';
    box.classList.add('intrusion');
    const screenEl = document.querySelector('.screen');
    if (!reduced && screenEl?.animate) {
      screenEl.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-6px,2px)' }, { transform: 'translate(5px,-3px)' },
        { transform: 'translate(-3px,1px)' }, { transform: 'translate(0,0)' }], { duration: 420, easing: 'steps(5, end)' });
    }
    const add = (l) => { box.querySelector('.ai-meta').append(renderLines([l])); emit('changed'); output.scrollTop = output.scrollHeight; };
    add([{ t: msg(lang, 'intrusion'), c: 'strong' }]);
    await pause(500);
    for (const step of msg(lang, 'intrusionSteps', { kind: msg(lang, `intrusionKind_${kind}`) }).split('|')) {
      const [what, result] = step.split('=');
      add([{ t: `[guard] ${`${what} `.padEnd(30, '.')} ${result}`, c: 'meta' }]);
      await pause(330);
    }
    await pause(400);
    add([{ t: `${msg(lang, 'intrusionCalm')} ` }, { t: '→ privacy', v: 'privacy.md' }]);
    add([{ t: `${msg(lang, 'intrusionInvite')} ` }, { t: '→ contact', cmd: 'contact' }]);
  }

  // ---------- Assignment check (match, ADR 0009) ----------
  // A form in the transcript: paste the text or choose (or drop) a file, which is read here, in the
  // browser. Only the text is sent, once, on submit. The verdict is shown as a label above the
  // answer; sources and suggestions are checked against the public catalogue as for ask.
  const MATCH = { min: 80, max: 15000 };
  let droppedFile = null;
  function runMatch(cmdLine, prefill = '') {
    const block = appendBlock(cmdLine, []);
    block.classList.add('match-block');
    block.append(questionHeading(msg(lang, 'matchTitle')));
    podium(block);
    const f = document.createElement('form');
    f.className = 'match-form';
    f.noValidate = true;
    f.innerHTML = '<p class="match-intro"></p><textarea class="match-text" rows="9" spellcheck="false"></textarea>'
      + '<div class="match-row"><label class="match-file"><input type="file"><span class="match-file-label"></span></label>'
      + '<span class="match-drop"></span><span class="match-count" aria-hidden="true"></span></div>'
      + '<p class="match-status" role="status"></p><p class="match-privacy"></p>'
      + '<div class="match-actions"><button type="submit" class="cta primary match-submit"><span class="cta-label"></span></button>'
      + '<button type="button" class="linklike match-cancel"></button></div>';
    const area = f.querySelector('.match-text');
    const file = f.querySelector('input[type=file]');
    const status = f.querySelector('.match-status');
    const count = f.querySelector('.match-count');
    f.querySelector('.match-intro').textContent = msg(lang, 'matchIntro');
    area.placeholder = msg(lang, 'matchPlaceholder');
    area.setAttribute('aria-label', msg(lang, 'matchPlaceholder'));
    area.maxLength = MATCH.max;
    area.value = prefill;
    file.accept = '.txt,.md,.markdown,.docx,.pdf,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    f.querySelector('.match-file-label').textContent = msg(lang, 'matchFile');
    f.querySelector('.match-drop').textContent = msg(lang, 'matchDrop');
    f.querySelector('.match-privacy').textContent = msg(lang, 'matchPrivacy');
    f.querySelector('.match-submit .cta-label').textContent = msg(lang, 'matchSubmit');
    const cancel = f.querySelector('.match-cancel');
    cancel.textContent = `[${msg(lang, 'matchCancel')}]`;
    const setCount = () => { count.textContent = msg(lang, 'matchCount', { chars: area.value.length, max: MATCH.max }); };
    area.addEventListener('input', setCount); setCount();
    const load = async (picked) => {
      if (!picked) return;
      const name = picked.name;
      if (!kindOf(name)) { status.textContent = msg(lang, 'matchFileType', { name }); return; }
      if (picked.size > MAX_FILE) { status.textContent = msg(lang, 'matchFileBig', { name }); return; }
      status.textContent = msg(lang, 'matchReading');
      try {
        const text = await extractText(picked);
        area.value = text.slice(0, MATCH.max); setCount();
        status.textContent = msg(lang, 'matchRead', { name, chars: text.length });
      } catch (e) {
        status.textContent = msg(lang, e?.code === 'empty' && kindOf(name) === 'pdf' ? 'matchPdfEmpty' : 'matchFileError', { name });
      }
    };
    file.addEventListener('change', () => load(file.files?.[0]));
    f.load = load;
    cancel.addEventListener('click', () => { f.remove(); block.append(renderLines([[{ t: msg(lang, 'matchAgain'), c: 'meta' }]])); emit('changed'); input.focus({ preventScroll: true }); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = area.value.trim();
      if (text.length < MATCH.min) { status.textContent = msg(lang, 'matchTooShort', { min: MATCH.min }); area.focus(); return; }
      if (text.length > MATCH.max) { status.textContent = msg(lang, 'matchTooLong', { max: MATCH.max }); area.focus(); return; }
      f.remove();
      await streamMatch(block, text);
      resetStatus();
    });
    block.append(f);
    emit('changed');
    if (droppedFile) { const d = droppedFile; droppedFile = null; load(d); }
    area.focus({ preventScroll: true });
  }

  const REQ_KINDS = ['must', 'wish'];
  const REQ_STATUSES = ['shown', 'related', 'verify', 'no'];

  /** The requirements as a table: what is asked, must or wish, what the portfolio shows, and where. */
  function requirementTable(reqs, sources) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap match-table';
    if (!reqs.length) return wrap;
    const table = document.createElement('table');
    table.className = 'table';
    const cap = document.createElement('caption');
    cap.textContent = msg(lang, 'matchReqCaption');
    const head = document.createElement('tr');
    for (const k of ['matchReqAsked', 'matchReqKind', 'matchReqStatus', 'matchReqSources']) {
      const th = document.createElement('th'); th.scope = 'col'; th.textContent = msg(lang, k); head.append(th);
    }
    const thead = document.createElement('thead'); thead.append(head);
    const tbody = document.createElement('tbody');
    for (const r of reqs) {
      const tr = document.createElement('tr');
      tr.dataset.status = r.status; tr.dataset.kind = r.kind;
      const cells = [r.text, msg(lang, `matchKind_${r.kind}`), msg(lang, `matchStatus_${r.status}`)].map((t) => { const td = document.createElement('td'); td.textContent = t; return td; });
      cells[2].className = 'match-status-cell';
      const refs = document.createElement('td');
      for (const n of r.refs ?? []) {
        const src = sources.find((x) => (x.ns ?? [x.n]).includes(n));
        if (!src || !env.vfs.isFile(src.path)) continue;
        const a = document.createElement('a');
        if (refs.querySelector(`[data-vpath="${CSS.escape(src.path)}"]`)) continue;
        const d = env.vfs.get(src.path);
        a.href = vpathToUrl(src.path, lang); a.dataset.vpath = src.path;
        a.textContent = d?.label || (d?.title ?? src.path).replace(/\s+—\s+.*$/, '');
        if (refs.childElementCount) refs.append(', ');
        refs.append(a);
      }
      tr.append(...cells, refs);
      tbody.append(tr);
    }
    table.append(cap, thead, tbody);
    wrap.append(table);
    return wrap;
  }

  /** A one-page profile for this assignment, from the match and the public pages; printable, not kept. */
  function matchProfile({ verdict, role, reqs, answer, sources, cited }) {
    const doc = (p) => env.vfs.get(p);
    const clean = (t) => String(t ?? '').replace(/\s+—\s+TaktX$/, '');
    const abs = (p) => new URL(vpathToUrl(p, lang), location.origin).href;
    const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
    const sheet = el('section', 'match-profile');
    sheet.setAttribute('aria-label', msg(lang, 'matchProfileTitle'));
    const h = el('h2', null, msg(lang, 'matchProfileTitle')); h.tabIndex = -1;
    sheet.append(el('p', 'kicker', 'TaktX'), h);
    const date = new Date().toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    sheet.append(el('p', 'match-profile-meta', [role, date].filter(Boolean).join(' · ')));
    sheet.append(el('p', 'match-profile-disclaimer', msg(lang, 'matchProfileNote')));

    sheet.append(el('h3', null, msg(lang, 'matchProfileMatch')));
    const v = el('p', 'match-verdict', msg(lang, `matchVerdict_${verdict}`)); v.dataset.verdict = verdict;
    sheet.append(v);
    if (reqs.length) sheet.append(requirementTable(reqs, sources));
    sheet.append(el('div', 'match-profile-answer', bare(answer).trim()));

    const work = cited.filter((x) => doc(x.path) && !/^(help|privacy|contact)\.md$/.test(x.path));
    if (work.length) {
      sheet.append(el('h3', null, msg(lang, 'matchProfileWork')));
      const ul = el('ul', 'match-profile-list');
      for (const x of work) ul.append(profileItem(x.path));
      sheet.append(ul);
    }
    sheet.append(el('h3', null, msg(lang, 'matchProfileAbout')));
    const about = el('ul', 'match-profile-list');
    for (const p of ['about.md', 'principles.md', 'engineering.md']) if (doc(p)) about.append(profileItem(p));
    sheet.append(about);
    if (doc('contact.md')) {
      sheet.append(el('h3', null, msg(lang, 'matchProfileContact')));
      const c = el('p'); const a = el('a', null, abs('contact.md'));
      a.href = vpathToUrl('contact.md', lang); a.dataset.vpath = 'contact.md';
      c.append(msg(lang, 'matchProfileContactText'), ' ', a);
      sheet.append(c);
    }
    const actions = el('p', 'match-profile-actions');
    const print = el('button', 'linklike', `[${msg(lang, 'matchProfilePrint')}]`); print.type = 'button';
    print.addEventListener('click', () => printProfile(sheet));
    actions.append(print);
    sheet.append(actions);
    return sheet;

    function profileItem(p) {
      const d = doc(p);
      const li = el('li');
      const a = el('a', null, clean(d.title)); a.href = vpathToUrl(p, lang); a.dataset.vpath = p;
      li.append(a);
      if (d.description) li.append(el('span', 'match-profile-desc', d.description));
      li.append(el('span', 'match-profile-url', abs(p)));
      return li;
    }
  }

  /** Print only the profile: a copy straight under body, the rest hidden by the print style. */
  function printProfile(sheet) {
    document.getElementById('profile-print')?.remove();
    const copy = sheet.cloneNode(true);
    copy.id = 'profile-print';
    copy.querySelector('.match-profile-actions')?.remove();
    document.body.append(copy);
    const html = document.documentElement;
    html.classList.add('print-profile');
    const done = () => { html.classList.remove('print-profile'); copy.remove(); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
    setTimeout(() => { if (!matchMedia('print').matches) done(); }, 1000);
  }

  async function streamMatch(block, text) {
    const box = document.createElement('div');
    box.className = 'ai match';
    box.innerHTML = '<p class="ai-label"></p><p class="match-verdict" hidden></p><p class="match-note" hidden></p><div class="match-reqs"></div><div class="ai-text" aria-live="polite"></div><div class="ai-meta"></div>';
    box.querySelector('.ai-label').textContent = msg(lang, 'aiLabel');
    const verdictEl = box.querySelector('.match-verdict');
    const noteEl = box.querySelector('.match-note');
    const reqsEl = box.querySelector('.match-reqs');
    let verdict = null; let role = ''; let reqs = [];
    const textEl = box.querySelector('.ai-text');
    const metaEl = box.querySelector('.ai-meta');
    const stop = document.createElement('button');
    stop.type = 'button'; stop.className = 'linklike ai-stop'; stop.textContent = `[${msg(lang, 'aiStop')}]`;
    box.querySelector('.ai-label').append(' ', stop);
    block.append(box);
    if (!(await assistantAvailable()).available) { textEl.textContent = msg(lang, 'assistantUnavailable'); stop.remove(); emit('changed'); return; }
    textEl.textContent = msg(lang, 'aiWaiting'); textEl.classList.add('waiting');
    emit('changed');
    const ctl = new AbortController();
    streaming = ctl;
    stop.addEventListener('click', () => ctl.abort());
    let answer = ''; let meta = null; let failed = null; let failInfo = {}; const actions = [];
    try {
      await matchAssistant({
        text, lang, signal: ctl.signal,
        on: (event, data) => {
          if (event === 'meta') { meta = data; if (data.mock) box.insertBefore(renderLines([[{ t: msg(lang, 'aiMock'), c: 'meta' }]]), verdictEl); }
          else if (event === 'verdict' && ['strong', 'partial', 'weak'].includes(data.verdict)) {
            verdict = data.verdict; role = typeof data.role === 'string' ? data.role : '';
            verdictEl.dataset.verdict = data.verdict; verdictEl.textContent = msg(lang, `matchVerdict_${data.verdict}`); verdictEl.hidden = false;
            if (['knockout', 'evidence', 'unfounded'].includes(data.adjusted)) { noteEl.textContent = msg(lang, `matchAdjusted_${data.adjusted}`); noteEl.hidden = false; }
            emit('changed');
          } else if (event === 'requirements' && Array.isArray(data.items)) {
            reqs = data.items.filter((r) => typeof r?.text === 'string' && REQ_KINDS.includes(r.kind) && REQ_STATUSES.includes(r.status)).slice(0, 8);
            reqsEl.replaceChildren(requirementTable(reqs, meta?.sources ?? []));
            emit('changed');
          } else if (event === 'delta' && typeof data.t === 'string') {
            if (textEl.classList.contains('waiting')) { textEl.textContent = ''; textEl.classList.remove('waiting'); }
            answer += data.t; textEl.textContent = bareLive(answer); emit('changed');
          } else if (event === 'action') actions.push(data);
          else if (event === 'error') failed = data.code ?? 'provider';
        },
      });
    } catch (e) {
      if (e?.name !== 'AbortError') { failed = e?.code ?? 'network'; failInfo = e; }
    } finally { streaming = null; stop.remove(); }
    textEl.classList.remove('waiting');
    textEl.textContent = bare(answer);
    if (ctl.signal.aborted) textEl.append(` ${msg(lang, 'aiStopped')}`);
    if (failed) {
      if (failed === 'unavailable') forgetHealth();
      const key = { rate: 'aiRate', budget: 'aiBudget', busy: 'aiBusy', 'too-long': 'matchTooLong', 'too-short': 'matchTooShort', unavailable: 'assistantUnavailable', filtered: 'aiFiltered' }[failed] ?? 'aiError';
      metaEl.append(renderLines([[{ t: msg(lang, key, { max: failInfo.max ?? MATCH.max, min: failInfo.min ?? MATCH.min }), c: 'meta' }]]));
    }
    const sources = (meta?.sources ?? []).filter((x) => env.vfs.isFile(x.path));
    const refs = new Set([...answer.matchAll(/\[(\d+(?:\s*,\s*\d+)*)\]/g)].flatMap((m) => m[1].split(',').map(Number)));
    for (const r of reqs) for (const n of r.refs ?? []) refs.add(n);
    const cited = sources.filter((x) => (x.ns ?? [x.n]).some((n) => refs.has(n)));
    const lines = [];
    if (answer && cited.length) lines.push([{ t: `${msg(lang, 'aiSources')} `, c: 'meta' }, ...cited.flatMap((x, i) => [...(i ? [{ t: '  ' }] : []), { t: x.path, v: x.path }])]);
    const sugg = actions.map((a) => {
      if (a.name === 'suggest_contact') return { t: 'contact', cmd: 'contact' };
      if (a.name === 'open_document' && env.vfs.isFile(a.path)) return { t: commandForVpath(a.path, session.cwd), cmd: commandForVpath(a.path, session.cwd) };
      return null;
    }).filter(Boolean);
    if (sugg.length) lines.push([{ t: `${msg(lang, 'aiSuggest')} `, c: 'meta' }, ...sugg.flatMap((x, i) => [...(i ? [{ t: '  ' }] : []), { t: `→ ${x.t}`, cmd: x.cmd }])]);
    lines.push([{ t: msg(lang, 'matchAgain'), c: 'meta' }]);
    const rendered = renderLines(lines);
    if (answer && cited.length) rendered.querySelector('.term-line')?.classList.add('ai-sources');
    metaEl.append(rendered);
    // A profile for this assignment: public pages only, put together here, printable; nothing is kept.
    if (answer && !failed && !ctl.signal.aborted && (verdict === 'strong' || verdict === 'partial')) {
      const open = document.createElement('button');
      open.type = 'button'; open.className = 'linklike match-profile-open'; open.textContent = `[${msg(lang, 'matchProfileOpen')}]`;
      open.addEventListener('click', () => {
        open.remove();
        const sheet = matchProfile({ verdict, role, reqs, answer, sources, cited });
        box.after(sheet); emit('changed');
        sheet.querySelector('h2').focus({ preventScroll: false });
      });
      metaEl.append(open);
    }
    if (answer && cited.length) box.after(relatedRows(cited.map((x) => x.path)));
    emit('changed');
  }

  // Drop a file anywhere on the terminal: it goes into the open assignment form, or opens one.
  const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');
  const blocked = () => pager || document.querySelector('dialog[open], .guru, .crt-boot, .game') || document.documentElement.classList.contains('textmode');
  document.addEventListener('dragover', (e) => {
    if (!hasFiles(e) || blocked()) return;
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy';
    document.documentElement.classList.add('dropping');
  });
  document.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.documentElement.classList.remove('dropping'); });
  document.addEventListener('drop', (e) => {
    document.documentElement.classList.remove('dropping');
    if (!hasFiles(e) || blocked()) return;
    e.preventDefault();
    const picked = e.dataTransfer.files?.[0];
    if (!picked) return;
    const open = [...output.querySelectorAll('.match-form')].pop();
    if (open?.load) { open.load(picked); return; }
    droppedFile = picked;
    run('match', { source: 'gesture' });
  });
  const stopAnswer = () => { if (streaming) { streaming.abort(); return true; } return false; };

  // ---------- run ----------
  // The ↑↓ history hint only shows while typing and when there is history to go through.
  const inputArea = document.querySelector('.input-area');
  const markHistory = () => inputArea?.classList.toggle('has-history', session.history.length > 0);
  markHistory();
  function remember(cmd) {
    if (session.history[session.history.length - 1] !== cmd) session.history.push(cmd);
    markHistory();
    if (session.history.length > HISTORY_MAX) session.history.splice(0, session.history.length - HISTORY_MAX);
    store.set(HISTORY_KEY, session.history);
    histIndex = null;
  }

  // Commands, clicks and back/forward run one at a time, in order: a command typed while a document
  // is still loading sees the directory the previous command left behind.
  let queue = Promise.resolve();
  const enqueue = (fn) => (queue = queue.then(fn, fn));
  const run = (cmd, opts) => enqueue(() => runNow(cmd, opts));
  document.addEventListener('crt:bang', () => run('bang', { source: 'gesture' }));

  async function runNow(cmd, opts) {
    try {
      await runChecked(cmd, opts);
      voice.answered(null); // a spoken question that was edited into a command: voice is done
    } catch (error) {
      // Easter egg with a purpose (plan §5a): a real failure shows a Guru Meditation instead of
      // failing silently, and the terminal stays usable.
      const g = guruResult(String(error?.stack ?? error), 'crash');
      if (crt) await crt.guru(g.guru, msg(lang, 'guruAlert', { code: g.guru }));
      appendBlock(cmd.trim(), [[{ t: msg(lang, 'crashed'), c: 'err' }]]);
    }
  }

  async function runChecked(cmd, { source = 'typed' } = {}) {
    const line = cmd.trim();
    if (!line) return;
    if (!(await ready)) { say(msg(lang, 'notFound', { cmd: line.split(/\s+/)[0] }), 'error'); return; }
    // An assignment pasted after match is not kept in the command history; match itself is.
    if (source !== 'gesture') remember(/^(match|opdracht)\b/i.test(line) ? line.split(/\s+/)[0] : line);
    const result = execute(line, session, env);
    if (result.effect === 'bang') {
      const what = crt ? crt.bang(source === 'typed') : 'hit';
      appendBlock(line, [what === 'many'
        ? [{ t: `${msg(lang, 'bang_many')} `, c: 'meta' }, { t: 'degauss', cmd: 'degauss' }, { t: '.', c: 'meta' }]
        : [{ t: msg(lang, `bang_${what}`), c: 'meta' }]]);
      resetStatus();
      return;
    }
    if (result.effect === 'clear') { closePager(false); emit('beforechange'); output.replaceChildren(); emit('changed'); resetStatus(); return; }
    if (result.effect === 'guru') {
      closePager(false);
      if (crt) await crt.guru(result.guru, msg(lang, 'guruAlert', { code: result.guru }));
      appendBlock(line, result.lines ?? []);
      resetStatus();
      return;
    }
    if (result.effect === 'reboot') {
      closePager(false);
      const reset = async () => {
        session.history = []; store.set(HISTORY_KEY, []); histIndex = null; markHistory();
        setCwd('');
        await openDocument('README.md', { cmd: 'cat README.md', push: location.pathname !== vpathToUrl('README.md', lang) });
        if (location.pathname === vpathToUrl('README.md', lang)) history.replaceState({ vpath: 'README.md', cmd: 'cat README.md' }, '', location.href);
      };
      if (crt) await crt.reboot(reset); else await reset();
      say(msg(lang, 'rebooted'));
      return;
    }
    if (result.effect === 'askReset') { chat.clear(); lastStage = null; }
    if (result.effect === 'match') { closePager(false); runMatch('match', result.text ?? ''); return; }
    if (result.effect === 'ask') { closePager(false); const answered = await runAsk(line, result.question); resetStatus(); voice.answered(answered); return; }
    if (result.effect === 'voice') { appendBlock(line, await voice.command(result.voice)); return; }
    if (result.effect === 'play') {
      // The game draws over the terminal screen (or the 80×25 text screen) until Esc; then its score
      // is printed under the command, like any other output.
      closePager(false);
      const block = appendBlock(line, []);
      const container = crt?.textMode?.screen() ?? document.querySelector('.screen');
      const run = result.game === 'touchdown'
        ? (await import('../games/touchdown.mjs')).runTouchdown
        : (await import('../games/shatter.mjs')).runShatter;
      document.documentElement.classList.add('playing');
      const res = await run({ container, lang, settings: crt?.settings.active() ?? {} }).finally(() => document.documentElement.classList.remove('playing'));
      input.focus({ preventScroll: true });
      const lines = [[{ t: msg(lang, `gameResult_${res.game}`, res), c: 'meta' }]];
      if (res.newBest && res.score > 0) lines.push([{ t: msg(lang, 'gameNewBest'), c: 'strong' }]);
      block.append(renderLines(lines));
      emit('changed');
      resetStatus();
      return;
    }
    if (result.effect === 'display' && crt) crt.settings.set(result.set);
    if (result.effect === 'degauss' && crt) crt.degauss();
    if (result.effect === 'mode' && crt) crt.textMode.set(result.mode);
    if (result.effect === 'view') {
      const img = env.vfs.getImage(result.view.vpath);
      const head = [{ t: result.view.vpath, v: result.view.vpath }, { t: `  ${img.width}×${img.height}${result.view.color ? '' : '  (phosphor)'}`, c: 'meta' }];
      // In the bare 80×25 terminal the picture is printed as ASCII art; --color still shows the original.
      if (!result.view.color && env.textMode?.()?.active && img.ascii) {
        appendBlock(line, [head, ...img.ascii.map((t) => [{ t: `  ${t}`, c: 'art' }])]);
        resetStatus();
        return;
      }
      appendBlock(line, [head]);
      openViewer(img, result.view.color);
      resetStatus();
      return;
    }
    if (result.open) {
      // The executed line shows the prompt the command was typed at; the new directory applies after.
      await openDocument(result.open.vpath, { cmd: line, note: result.note, mode: result.open.mode, focus: source === 'click' });
      if (result.cwd !== undefined) setCwd(result.cwd);
      resetStatus();
      if (source === 'typed' && matchMedia('(pointer: coarse)').matches) input.blur();
      return;
    }
    if (result.cwd !== undefined) setCwd(result.cwd);
    closePager(false);
    appendBlock(line, result.lines ?? []);
    if (result.error) say((result.lines?.[0] ?? []).map((s) => s.t).join(''), 'error'); else resetStatus();
  }

  // Type anywhere: printable keys (and Backspace) go to the prompt wherever focus is, so nobody has
  // to click the input first. Left alone: other text fields, Tab and keyboard shortcuts, Enter/Space
  // on a focused link or button, and the keys of the pager, the image viewer and the Guru screen.
  document.addEventListener('keydown', (e) => {
    if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t === input || t.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], dialog, .guru')) return;
    if (pager || document.querySelector('dialog[open], .guru, .crt-boot, .game')) return;
    const printable = e.key.length === 1;
    if (!printable && e.key !== 'Backspace') return;
    if (e.key === ' ' && t.closest?.('a, button, summary, [role="button"]')) return;
    e.preventDefault();
    input.focus({ preventScroll: true });
    const end = input.selectionEnd ?? input.value.length;
    const start = input.selectionStart ?? end;
    if (printable) input.setRangeText(e.key, start, end, 'end');
    else if (start !== end) input.setRangeText('', start, end, 'end');
    else if (start > 0) input.setRangeText('', start - 1, start, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  // Typed commands
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const value = input.value;
    stopAnswer();
    voice.submitted(value);
    emit('submit', { value });
    input.value = '';
    run(value, { source: 'typed' });
  });

  // Clicks on documents, directories, shortcuts and command tiles: the same run().
  // "Ask TaktX": put "ask " at the prompt and let the visitor type the question.
  document.addEventListener('click', (e) => {
    const fill = e.target.closest('[data-fill]');
    if (!fill || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    input.value = fill.dataset.fill;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });

  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-fill]')) return;
    const el = e.target.closest('[data-cmd], a[data-vpath]');
    if (!el || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!el.closest('.frame')) return;
    if (el.tagName === 'A' && el.target && el.target !== '_self') return;
    e.preventDefault();
    const cmd = el.dataset.cmd || commandForVpath(el.dataset.vpath, session.cwd);
    run(cmd, { source: 'click' });
  });

  // Back / forward: show the document for the URL without adding a history entry.
  history.replaceState({ vpath: currentVpath, cmd: null }, '', location.href);
  window.addEventListener('popstate', (e) => enqueue(() => restore(e)));
  async function restore(e) {
    let vpath = e.state?.vpath;
    if (!vpath) {
      const r = urlToVpath(location.pathname);
      const e2 = await ready;
      vpath = r && e2 ? r.candidates.find((c) => e2.vfs.isFile(c)) : null;
    }
    if (!vpath) { location.reload(); return; }
    const cwd = dirOf(vpath);
    setCwd(baseName(vpath) === 'README.md' ? cwd : session.cwd);
    await openDocument(vpath, { cmd: e.state?.cmd ?? commandForVpath(vpath, session.cwd), push: false });
  }

  // ---------- keyboard: history, completion, escape ----------
  // Before sending anything: say so in the status line when Enter would ask the AI.
  let aiHinted = false;
  input.addEventListener('input', () => {
    const v = input.value.trim();
    const isQuestion = /^ask\s+\S/i.test(v) || (v && classify(v).kind === 'question');
    if (isQuestion && !aiHinted) { say(msg(lang, 'aiHint')); aiHinted = true; }
    else if (!isQuestion && aiHinted) { resetStatus(); aiHinted = false; }
  });

  input.addEventListener('keydown', async (e) => {
    if (voice.key(e)) return;
    if (streaming && (e.key === 'Escape' || (e.ctrlKey && (e.key === 'c' || e.key === 'C') && input.selectionStart === input.selectionEnd))) {
      e.preventDefault(); stopAnswer(); return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      const h = session.history;
      if (!h.length) return;
      e.preventDefault();
      if (histIndex === null) { if (e.key === 'ArrowDown') return; draft = input.value; histIndex = h.length; }
      histIndex += e.key === 'ArrowUp' ? -1 : 1;
      if (histIndex < 0) histIndex = 0;
      if (histIndex >= h.length) { histIndex = null; input.value = draft; } else input.value = h[histIndex];
      const end = input.value.length;
      input.setSelectionRange(end, end);
      input.dispatchEvent(new Event('caretmove'));
      return;
    }
    if (e.key === 'Tab' && !e.shiftKey && input.value.trim()) {
      e.preventDefault();
      const env_ = await ready;
      if (!env_) return;
      const r = complete(input.value, input.selectionStart ?? input.value.length, { vfs: env_.vfs, cwd: session.cwd });
      input.value = r.value;
      input.setSelectionRange(r.caret, r.caret);
      input.dispatchEvent(new Event('caretmove'));
      emit('completions', { options: r.options });
      if (r.options.length) say(msg(lang, 'completions', { list: r.options.join('  ') }));
      else resetStatus();
      return;
    }
    if (e.key === 'Escape') {
      if (pager) { closePager(); return; }
      if (input.value) { input.value = ''; histIndex = null; resetStatus(); }
    }
  });

  // ---------- mobile: keep the workstation inside the visible viewport (virtual keyboard) ----------
  const vv = window.visualViewport;
  if (vv) {
    const fit = () => {
      document.documentElement.style.setProperty('--app-h', `${Math.round(vv.height)}px`);
      if (vv.offsetTop) window.scrollTo(0, 0);
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    fit();
  }

  return { run, session, ready };
}
