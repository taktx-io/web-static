// CRT renderer entry: settings, cursor, afterglow, power-on, reboot and the Guru Meditation.
// It listens to the terminal through DOM events only (terminal:submit, terminal:beforechange,
// terminal:changed) and offers a small API for the effects the engine asks for.

import { createSettings } from './settings.mjs';
import { initCursor } from './cursor.mjs';
import { initAfterglow } from './afterglow.mjs';
import { powerOn, reboot } from './power.mjs';
import { showGuru } from './guru.mjs';

export function initCrt() {
  const frame = document.querySelector('.frame');
  const screen = document.querySelector('.screen');
  const output = document.getElementById('output');
  const input = document.getElementById('cmd');
  const field = input?.closest('.prompt-field');
  const settings = createSettings();
  if (!frame || !screen || !output || !input || !field) return { settings };

  initCursor({ input, field, settings });
  initAfterglow({ screen, output, settings });
  powerOn(frame, settings);

  // A visible, persistent switch for everyone who does not want to type `display effects off`.
  const toggle = document.querySelector('.fx-toggle');
  const syncToggle = (a) => { if (toggle) toggle.setAttribute('aria-pressed', String(a.effects)); };
  toggle?.addEventListener('click', () => settings.set({ effects: !settings.active().effects }));
  settings.onChange(syncToggle);
  syncToggle(settings.active());

  return {
    settings,
    reboot: (reset) => reboot(frame, settings, reset),
    guru: (code, label) => showGuru({ screen, input, code, label }),
  };
}
