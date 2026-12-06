// CRT renderer entry: settings, cursor, afterglow, power-on, reboot and the Guru Meditation.
// It listens to the terminal through DOM events only (terminal:submit, terminal:beforechange,
// terminal:changed) and offers a small API for the effects the engine asks for.

import { createSettings } from './settings.mjs';
import { initCursor } from './cursor.mjs';
import { initAfterglow } from './afterglow.mjs';
import { startUp, reboot, degauss, bang } from './power.mjs';
import { showGuru } from './guru.mjs';
import { createTextMode } from './textmode.mjs';
import { initInterference } from './interference.mjs';

export function initCrt() {
  const frame = document.querySelector('.frame');
  const screen = document.querySelector('.screen');
  const output = document.getElementById('output');
  const input = document.getElementById('cmd');
  const field = input?.closest('.prompt-field');
  const settings = createSettings();
  const textMode = createTextMode();
  if (!frame || !screen || !output || !input || !field) { document.documentElement.classList.remove('boot'); return { settings, textMode }; }

  // The glass in front of the screen (curvature, reflection, grain, hum bar): one overlay, CSS only,
  // never in the way of the pointer or assistive technology.
  const shell = document.querySelector('.shell');
  if (shell && !shell.querySelector('.tube-glass')) {
    const glass = document.createElement('div');
    glass.className = 'tube-glass'; // not crt-glass: that is the setting's class on <html>
    glass.setAttribute('aria-hidden', 'true');
    glass.innerHTML = '<i class="hum"></i>';
    shell.append(glass);
  }

  // On an HDR display the beam and the dot are images (crt.css); fetch them now so the short
  // power-off beam does not appear before its image has loaded.
  if (matchMedia('(dynamic-range: high)').matches) {
    for (const name of ['beam-hdr.png', 'dot-hdr.png']) new Image().src = `/assets/crt/${name}`;
  }

  // In mode 80x25 the glass sits over the text screen instead of the (invisible) page, and degauss
  // and bang shake that screen.
  const glass = shell?.querySelector('.tube-glass'); // kept: leaving 80x25 removes the text screen with it inside
  const placeGlass = () => {
    if (!glass) return;
    const target = textMode.screen() ?? shell;
    if (target && glass.parentElement !== target) target.append(glass);
  };
  document.addEventListener('crt:textmode', placeGlass);
  placeGlass();
  const tube = () => textMode.screen() ?? frame;

  initCursor({ input, field, settings });
  initAfterglow({ screen, output, settings, textScreen: () => textMode.screen() });
  startUp(frame, settings);
  initInterference({ tube, settings });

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

  // Banging on the set without typing: a triple click on the bezel (the frame and the empty parts of
  // the screen, never on text, so selecting text is unaffected), or a firm shake of a phone once
  // `bang` has been typed (iOS asks for motion access then; nothing is asked unprompted). The terminal
  // runs `bang` for it (crt:bang), so the effect and the message are the same as typed.
  const BEZEL = '.frame, .top, .shell, .terminal, .terminal-bar, .screen, .output, .input-area';
  frame.addEventListener('click', (e) => {
    if (e.detail === 3 && e.target instanceof Element && e.target.matches(BEZEL)) document.dispatchEvent(new CustomEvent('crt:bang'));
  });
  let shaking = false;
  const listenForShake = () => {
    if (shaking || typeof DeviceMotionEvent === 'undefined') return;
    shaking = true;
    let last = 0;
    const onMotion = (e) => {
      const a = e.acceleration;
      if (!a || a.x == null) return;
      const now = performance.now();
      if (Math.hypot(a.x, a.y, a.z) > 22 && now - last > 1200) { last = now; document.dispatchEvent(new CustomEvent('crt:bang')); }
    };
    const ask = DeviceMotionEvent.requestPermission;
    if (typeof ask === 'function') ask.call(DeviceMotionEvent).then((r) => { if (r === 'granted') addEventListener('devicemotion', onMotion); }, () => {});
    else addEventListener('devicemotion', onMotion);
  };

  return {
    settings,
    textMode,
    reboot: (reset) => reboot(frame, settings, reset),
    degauss: () => degauss(tube(), settings),
    bang: (typed) => { if (typed && matchMedia('(pointer: coarse)').matches) listenForShake(); return bang(tube(), settings); },
    guru: (code, label) => showGuru({ screen: textMode.screen() ?? screen, input, code, label }),
  };
}
