// Interference: now and then the set misbehaves for a moment, like an old monitor on a long cable.
// One of four short disturbances, at random, about once a minute or two:
//
//   tear   horizontal sync slips: the picture jitters sideways and a bright line runs down
//   snow   a burst of static over the picture
//   dip    the brightness dips once, as if the supply sagged
//   band   a soft dark band rolls slowly down the screen
//
// Never while the visitor types, scrolls, clicks or reads the pager (five quiet seconds first), never
// in a hidden tab, over a game, the Guru Meditation, the boot screen or a dialog, never with reduced
// motion, and `display interference off` switches it off. Each event is short and flashes at most
// once (far below three flashes a second). `crt:interfere` (detail: a kind) runs one now, for tests.

export const KINDS = ['tear', 'snow', 'dip', 'band'];
const WEIGHTS = [0.4, 0.3, 0.2, 0.1];
const QUIET_MS = 5000;

/** The next delay in ms: 40 to 110 seconds. */
export function nextDelay(random = Math.random) { return 40_000 + random() * 70_000; }

/** A kind, by weight. */
export function pickKind(random = Math.random) {
  let r = random();
  for (let i = 0; i < KINDS.length; i++) { if ((r -= WEIGHTS[i]) < 0) return KINDS[i]; }
  return KINDS[0];
}

export function initInterference({ tube, settings, random = Math.random }) {
  let last = Date.now();
  let timer = 0;
  const busy = () => document.hidden || Date.now() - last < QUIET_MS
    || !!document.querySelector('.game, .guru, .crt-boot, dialog[open], .pager-bar, .crt-vroll, .crt-off');
  for (const type of ['keydown', 'pointerdown', 'wheel', 'touchstart', 'input']) {
    document.addEventListener(type, () => { last = Date.now(); }, { capture: true, passive: true });
  }
  document.addEventListener('scroll', () => { last = Date.now(); }, { capture: true, passive: true });

  const schedule = (ms = nextDelay(random)) => { clearTimeout(timer); timer = setTimeout(tick, ms); };
  function tick() {
    if (!settings.active().interference) return schedule();
    if (busy()) return schedule(8000 + random() * 12_000);
    run(pickKind(random));
    schedule();
  }

  function run(kind) {
    const frame = tube();
    if (!frame?.animate || !settings.active().interference) return;
    document.documentElement.dataset.interference = kind; // for tests and curious devtools users
    const done = () => { if (document.documentElement.dataset.interference === kind) delete document.documentElement.dataset.interference; };
    if (kind === 'tear') {
      const line = overlay('crt-tear');
      line.animate([{ transform: 'translateY(-5vh)', opacity: 0 }, { opacity: 1, offset: .1 }, { transform: 'translateY(105vh)', opacity: .6 }],
        { duration: 380, easing: 'linear' }).finished.catch(() => {}).finally(() => line.remove());
      frame.animate([
        { transform: 'none' }, { transform: 'translateX(-3px)', offset: .1 }, { transform: 'translateX(2px) skewX(.35deg)', offset: .22 },
        { transform: 'translateX(-6px) skewX(-.5deg)', offset: .34 }, { transform: 'translateX(1px)', offset: .55 }, { transform: 'none' },
      ], { duration: 320, easing: 'steps(6, end)' }).finished.catch(() => {}).finally(done);
    } else if (kind === 'snow') {
      const snow = overlay('crt-snow');
      snow.animate([{ opacity: 0, backgroundPosition: '0 0' }, { opacity: .2, offset: .2, backgroundPosition: '-37px 61px' },
        { opacity: .14, offset: .6, backgroundPosition: '53px -29px' }, { opacity: 0, backgroundPosition: '-11px 17px' }],
      { duration: 420, easing: 'steps(8, end)' }).finished.catch(() => {}).finally(() => { snow.remove(); done(); });
    } else if (kind === 'dip') {
      frame.animate([{ filter: 'brightness(1)' }, { filter: 'brightness(.72)', offset: .3 }, { filter: 'brightness(1.06)', offset: .7 }, { filter: 'brightness(1)' }],
        { duration: 260, easing: 'ease-out' }).finished.catch(() => {}).finally(done);
    } else {
      const band = overlay('crt-band');
      band.animate([{ transform: 'translateY(-30vh)' }, { transform: 'translateY(110vh)' }], { duration: 1800, easing: 'linear' })
        .finished.catch(() => {}).finally(() => { band.remove(); done(); });
    }
  }

  document.addEventListener('crt:interfere', (e) => run(KINDS.includes(e.detail) ? e.detail : pickKind(random)));
  schedule();
  return { run };
}

function overlay(cls) {
  const el = document.createElement('div'); el.className = cls; el.setAttribute('aria-hidden', 'true');
  document.body.append(el);
  return el;
}
