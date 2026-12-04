// Terminal shell entry point. The pre-rendered page is complete without this script; it only
// enhances it into the workstation: the CRT layer (crt/) and the terminal (ui/ + engine/).

import { initCrt } from './crt/index.mjs';
import { initTerminal } from './ui/terminal.mjs';

let crt = null;
try { crt = initCrt(); } catch { /* effects are optional */ }
initTerminal({ crt }).catch(() => { /* the page keeps working as plain HTML */ });

// Keep the current section visible in the horizontally scrolling mobile navigation.
document.querySelector('.side-main [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
