// The stage's logic (stage plan, phase 3; ADR 0010), pure and DOM-free so it can be unit-tested.
//
// A scene is a short list of catalogue items, at most MAX at once, and at most one focus: an item, or
// one part of it (a diagram node, a chart bar). Cues from the server change it; each cue waits until
// the answer text has reached its position (`at`): typed, when the text arrives; spoken, when the
// voice reaches it. A stopped answer drops the cues that have not taken effect.

export const MAX = 3;

/**
 * @param {{valid?: (id: string) => boolean}} [o]  valid: whether the catalogue has the item (the
 *        server already checked; this guards against a stale or partial catalogue in the browser)
 */
export function createSceneState({ valid = () => true } = {}) {
  let items = []; let focus = null; // focus: { id, part? }
  const has = (id) => items.includes(id);
  const show = (id) => { if (!has(id)) { items = [...items, id]; if (items.length > MAX) items = items.slice(-MAX); } };
  return {
    /** Apply one cue; returns true when the scene changed. */
    apply(cue) {
      const before = JSON.stringify([items, focus]);
      const { op, id, part } = cue ?? {};
      if (op === 'clear') { items = []; focus = null; }
      else if (typeof id === 'string' && valid(id)) {
        if (op === 'show') show(id);
        else if (op === 'focus') { show(id); focus = part ? { id, part: String(part) } : { id }; }
        else if (op === 'remove') items = items.filter((x) => x !== id);
      }
      if (focus && !has(focus.id)) focus = null;
      return JSON.stringify([items, focus]) !== before;
    },
    /** Replace the scene at once (the server's default scene, or a stored one). */
    set(ids = [], f = null) {
      items = ids.filter((id) => typeof id === 'string' && valid(id)).slice(-MAX);
      focus = f && has(f.id) ? { ...f } : null;
    },
    get items() { return [...items]; },
    get focus() { return focus ? { ...focus } : null; },
    /** What is kept with the answer in this tab, to show it again later. */
    snapshot() { return { items: [...items], ...(focus ? { focus: { ...focus } } : {}) }; },
  };
}

/** Cues waiting for their position in the answer. */
export function createCueQueue() {
  let waiting = [];
  return {
    add(cue) { if (cue && Number.isFinite(cue.at) && cue.at >= 0) waiting.push(cue); },
    /** The cues whose position the visible text has reached, in the order they came. */
    due(revealed) {
      const now = waiting.filter((c) => c.at <= revealed);
      if (now.length) waiting = waiting.filter((c) => c.at > revealed);
      return now;
    },
    /** A stopped answer: what has not taken effect never will. */
    drop() { const n = waiting.length; waiting = []; return n; },
    get size() { return waiting.length; },
  };
}
