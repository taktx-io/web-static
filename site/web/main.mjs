// Terminal shell entry point (phase 1).
// The pre-rendered page is already complete; this script only enhances it. Phase 1 wires the prompt
// to plain navigation for the basic commands. The parser and engine replace this in phase 2.

import { Vfs } from '../lib/vfs.mjs';
import { commandTarget } from '../lib/links.mjs';

const body = document.body;
const lang = body.dataset.lang || 'nl';
const cwd = body.dataset.cwd || '';
const form = document.getElementById('cmd-form');
const input = document.getElementById('cmd');
const status = document.getElementById('status');

const STRINGS = {
  nl: { notSupported: 'Nog niet beschikbaar in deze preview: {cmd}. Probeer cat, ls, cd, whoami, contact of help.', offline: 'De bestandsindex kon niet worden geladen.' },
  en: { notSupported: 'Not available in this preview yet: {cmd}. Try cat, ls, cd, whoami, contact or help.', offline: 'The file index could not be loaded.' },
};
const t = STRINGS[lang] ?? STRINGS.nl;

let vfsPromise;
const loadVfs = () => (vfsPromise ??= fetch(`/assets/vfs.${lang}.json`).then((r) => {
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}).then((m) => new Vfs(m)));

function say(text, isError = false) {
  status.textContent = text;
  status.classList.toggle('error', isError);
}

form?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const line = input.value.trim();
  if (!line) return;
  try {
    const vfs = await loadVfs();
    const target = commandTarget(line, vfs, cwd);
    if (target) { window.location.assign(target.url); return; }
    say(t.notSupported.replace('{cmd}', line.split(/\s+/)[0]), true);
  } catch {
    say(t.offline, true);
  }
});

// Keep the current section visible in the horizontally scrolling mobile navigation.
document.querySelector('.side-main [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
