// BIOS-style boot screen (about 2 s): shown before the power-on on the first visit of a session and
// on `reboot`. Purely visual and skippable: any key, click or tap ends it at once. Without JavaScript,
// with reduced motion or with the effects off it never runs (the page is in the DOM underneath all
// along, and the overlay is aria-hidden). The text is a pastiche: no real BIOS vendor is imitated.

const HINT = {
  nl: 'Druk op een toets om over te slaan',
  en: 'Press any key to skip',
};

const sleep = (ms, signal) => new Promise((resolve) => {
  if (signal.aborted) return resolve();
  const t = setTimeout(resolve, ms);
  signal.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

const dots = (label, value, width = 34) => `${label} ${'.'.repeat(Math.max(3, width - label.length))} ${value}`;

/** The screen, as steps: [delay before, text] or a memory count. */
const SCRIPT = [
  [180, 'TaktX Phosphor BIOS v1.0'],
  [60, 'Read-only workstation, 80x25 text, P1 green phosphor'],
  [140, ''],
  ['memory', 640],
  [110, ''],
  [110, dots('Keyboard', 'OK')],
  [110, dots('Pointing device', 'OK')],
  [110, dots('Fixed disk 0', 'site content, read-only')],
  [110, dots('Fixed disk 1', 'none')],
  [110, dots('Display adapter', 'phosphor mono')],
  [180, ''],
  [120, 'Booting from fixed disk 0 ...'],
  [420, null], // the last line stays with the cursor for a moment
];

/** Runs the boot screen. Resolves when it has finished or was skipped. */
export function bootScreen({ lang = document.documentElement.lang } = {}) {
  const el = document.createElement('div');
  el.className = 'crt-boot';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<pre class="boot-text"></pre><p class="boot-hint"></p>`;
  el.querySelector('.boot-hint').textContent = HINT[lang] ?? HINT.en;
  const pre = el.querySelector('.boot-text');
  document.body.append(el);
  document.documentElement.classList.remove('boot');

  const ctl = new AbortController();
  const skip = (e) => { e.preventDefault(); e.stopPropagation(); ctl.abort(); };
  window.addEventListener('keydown', skip, { capture: true });
  el.addEventListener('click', skip);

  const lines = [];
  const show = (current = '') => {
    pre.textContent = [...lines, current].join('\n');
    const cursor = document.createElement('span');
    cursor.className = 'boot-cursor';
    pre.append(cursor);
  };

  const run = async () => {
    show();
    for (const step of SCRIPT) {
      if (ctl.signal.aborted) return;
      if (step[0] === 'memory') {
        for (let k = 0; k <= step[1] && !ctl.signal.aborted; k += 32) {
          show(`Memory test: ${String(k).padStart(5, '0')}K`);
          await sleep(22, ctl.signal);
        }
        lines.push(`Memory test: ${String(step[1]).padStart(5, '0')}K OK`);
        show();
        continue;
      }
      await sleep(step[0], ctl.signal);
      if (step[1] !== null) { lines.push(step[1]); show(); }
    }
  };

  return run().finally(() => {
    window.removeEventListener('keydown', skip, { capture: true });
    el.remove();
  });
}
