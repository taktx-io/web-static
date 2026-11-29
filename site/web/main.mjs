// Terminal shell entry point. The pre-rendered page is complete without this script; it only
// enhances it into the workstation. See ui/terminal.mjs for the wiring and engine/ for the commands.

import { initTerminal } from './ui/terminal.mjs';

initTerminal().catch(() => { /* the page keeps working as plain HTML */ });

// Keep the current section visible in the horizontally scrolling mobile navigation.
document.querySelector('.side-main [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
