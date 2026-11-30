// CRT renderer entry: settings, cursor, afterglow, power-on, reboot and the Guru Meditation.
// It listens to the terminal through DOM events only (terminal:submit, terminal:beforechange,
// terminal:changed) and offers a small API for the effects the engine asks for.

import { createSettings } from './settings.mjs';
import { initCursor } from './cursor.mjs';
import { initAfterglow } from './afterglow.mjs';
import { startUp, reboot } from './power.mjs';
import { showGuru } from './guru.mjs';
import { createTextMode } from './textmode.mjs';

export function initCrt() {
  const frame = document.querySelector('.frame');
  const screen = document.querySelector('.screen');
  const output = document.getElementById('output');
  const input = document.getElementById('cmd');
  const field = input?.closest('.prompt-field');
  const settings = createSettings();
  const textMode = createTextMode();
  if (!frame || !screen || !output || !input || !field) { document.documentElement.classList.remove('boot'); return { settings, textMode }; }

  initCursor({ input, field, settings });
  initAfterglow({ screen, output, settings });
  startUp(frame, settings);

  // A visible, persistent switch for everyone who does not want to type `display effects off`.
  const toggle = document.querySelector('.fx-toggle');
  const syncToggle = (a) => {
    if (!toggle) return;
    toggle.setAttribute('aria-pressed', String(a.effects));
    toggle.textContent = a.effects ? toggle.dataset.on || 'CRT' : toggle.dataset.off || 'CRT';
  };
  toggle?.addEventListener('click', () => settings.set({ effects: !settings.active().effects }));
  settings.onChange(syncToggle);
  syncToggle(settings.active());

  return {
    settings,
    textMode,
    reboot: (reset) => reboot(frame, settings, reset),
    guru: (code, label) => showGuru({ screen: textMode.screen() ?? screen, input, code, label }),
  };
}
