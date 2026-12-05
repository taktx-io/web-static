// The podium (Eric's concept, 2026-11-30): two views on the same terminal.
//   Assistent / Assistant (stage-mode)  one item at a time on the stage — the page that was opened, or
//                                       the latest question with its answer — without the menu;
//                                       "Vorige" steps back, the Gesprek panel lists the questions.
//   Verkennen / Explore                 the full transcript with the menu, as before.
// Same DOM, same commands: the stage only marks which item of #output is current and CSS hides the
// rest. The home page opens on the stage, a deep link in Explore; the visitor's choice is kept in
// this tab. `mode 80x25` (html.textmode) always shows the plain terminal. Without JavaScript nothing
// of this exists and the page is a normal document.

const MODE_KEY = 'taktx.mode';

export function createStage({ output, chat, onStored }) {
  const root = document.documentElement;
  const nav = document.querySelector('.stage-nav');
  const back = document.querySelector('.stage-back');
  const toggle = document.querySelector('.talk-toggle');
  const panel = document.getElementById('talk');
  const list = panel?.querySelector('.talk-items');
  const empty = panel?.querySelector('.talk-empty');
  const modeButtons = [...document.querySelectorAll('.modes .mode')];
  let seq = 0; let current = null;

  const stageOn = () => root.classList.contains('stage-mode');
  const ids = () => [...new Set([...output.children].map((el) => Number(el.dataset.item)).filter((n) => !Number.isNaN(n)))];

  // Give every new top-level element of #output an item number: each terminal block is an item; the
  // lines and article of an opened document together are one item.
  function track() {
    const fresh = [...output.children].filter((el) => el.dataset.item === undefined);
    if (!fresh.length) return false;
    let docId = null;
    for (const el of fresh) {
      if (el.classList.contains('term-block')) el.dataset.item = String(++seq);
      else el.dataset.item = String(docId ??= ++seq);
    }
    return true;
  }

  // When the stage shows an item without a main heading (command output, an answer), the page still
  // needs one for screen readers: a visually hidden h1, only then.
  let srHeading = null;
  function heading() {
    const needs = stageOn() && ![...output.children].some((el) => el.classList.contains('current') && (el.matches('h1') || el.querySelector('h1')));
    if (needs && !srHeading) {
      srHeading = document.createElement('h1');
      srHeading.className = 'stage-h1';
      srHeading.textContent = document.querySelector('.modes')?.dataset.stageHeading ?? 'TaktX';
      output.before(srHeading);
    } else if (!needs && srHeading) { srHeading.remove(); srHeading = null; }
  }

  function show(id) {
    current = id;
    for (const el of output.children) el.classList.toggle('current', Number(el.dataset.item) === id);
    heading();
    updateNav();
    if (stageOn()) output.scrollTo({ top: 0 });
  }

  function updateNav() {
    if (back) back.hidden = !ids().some((n) => n < current);
    if (toggle) toggle.hidden = !hasTurns();
    if (nav) nav.hidden = !stageOn() || (back?.hidden && toggle?.hidden);
  }

  function setMode(mode, { remember = true } = {}) {
    const stage = mode === 'stage';
    root.classList.toggle('stage-mode', stage);
    for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
    if (!stage) closeTalk();
    if (remember) { try { sessionStorage.setItem(MODE_KEY, mode); } catch { /* memory only */ } }
    track();
    const all = ids();
    show(current ?? all.at(-1));
    if (!stage) {
      const first = output.querySelector(`[data-item="${current}"]`);
      if (first) output.scrollTo({ top: Math.max(0, first.offsetTop - 12) });
    }
  }

  // ----- the Gesprek panel: the questions of this tab, newest first -----
  const hasTurns = () => chat.load().some((m) => m.role === 'assistant');
  function renderTalk() {
    if (!list) return;
    const turns = [];
    const h = chat.load();
    for (let i = 0; i + 1 < h.length; i++) if (h[i].role === 'user' && h[i + 1].role === 'assistant') turns.push({ q: h[i].content, a: h[i + 1].content, scene: h[i + 1].scene });
    list.replaceChildren(...turns.reverse().map(({ q, a, scene }) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'talk-item'; b.textContent = q;
      b.addEventListener('click', () => { openQuestion(q, a, scene); closeTalk(); });
      li.append(b);
      return li;
    }));
    if (empty) empty.hidden = turns.length > 0;
  }
  function openTalk() { if (!panel) return; renderTalk(); panel.hidden = false; toggle?.setAttribute('aria-expanded', 'true'); panel.querySelector('.talk-item, .talk-close')?.focus(); }
  function closeTalk() { if (!panel || panel.hidden) return; panel.hidden = true; toggle?.setAttribute('aria-expanded', 'false'); }
  function openQuestion(q, a, scene) {
    const block = [...output.querySelectorAll('.term-block[data-question]')].reverse().find((b) => b.dataset.question === q);
    if (block) { show(Number(block.dataset.item)); return; }
    onStored(q, a, scene); // not on this page any more: shown again from the conversation kept in this tab
  }

  // ----- wiring -----
  for (const b of modeButtons) b.addEventListener('click', () => setMode(b.dataset.mode));
  toggle?.addEventListener('click', () => (panel?.hidden ? openTalk() : closeTalk()));
  panel?.querySelector('.talk-close')?.addEventListener('click', () => { closeTalk(); toggle?.focus(); });
  panel?.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeTalk(); toggle?.focus(); } });
  back?.addEventListener('click', () => {
    const earlier = ids().filter((n) => n < current);
    if (earlier.length) show(earlier.at(-1));
  });
  // New output (a command, a question, an opened page) becomes the current item.
  document.addEventListener('terminal:changed', () => {
    if (track()) show(ids().at(-1));
    else if (!ids().includes(current)) show(ids().at(-1)); // the current item went away (e.g. the pager closed)
    else updateNav();
  });

  // Start: the home page on the stage (unless the visitor chose Explore in this tab), a deep link in Explore.
  let saved = null; try { saved = sessionStorage.getItem(MODE_KEY); } catch { /* none */ }
  const home = document.body.dataset.vpath === 'README.md';
  setMode(home && saved !== 'explore' ? 'stage' : 'explore', { remember: false });

  return { setMode, show, get mode() { return stageOn() ? 'stage' : 'explore'; } };
}
