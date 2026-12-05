// Named things the visitor asks about (stage plan, phase 0): products, clients and Eric's view, each a
// public document with `aliases` in its front matter. A name in the question puts that document first,
// whatever general words ("AI", "technisch", "privacy") match elsewhere. Short all-capital names (NS,
// KvK) only match as written; the rest ignores case and accents and matches whole words.

const fold = (s) => String(s).normalize('NFKD').replace(/[̀-ͯ]/g, '');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** @param {Map<string, {path, label, aliases?}>} docs  the catalogue (vfs docs by path) */
export function createEntities(docs) {
  const list = [];
  for (const d of docs.values()) {
    if (!Array.isArray(d.aliases) || !d.aliases.length) continue;
    const names = [...new Set([d.label, ...d.aliases].filter(Boolean))];
    const patterns = names.map((n) => {
      const exact = n.length <= 3; // NS, KvK: as written, so the Dutch word "ns" or "kvk" in a sentence does not count
      return new RegExp(`(?<![\\p{L}\\p{N}])${escape(fold(n)).replace(/\s+/g, '\\s+')}(?![\\p{L}\\p{N}])`, exact ? 'u' : 'iu');
    });
    list.push({ path: d.path, patterns });
  }
  return {
    /** Documents named in `text`, in the order they are first named. */
    find(text) {
      const t = fold(text ?? '');
      return list.map((e) => ({ path: e.path, at: Math.min(...e.patterns.map((re) => { const m = re.exec(t); return m ? m.index : Infinity; })) }))
        .filter((e) => e.at < Infinity).sort((a, b) => a.at - b.at).map((e) => e.path);
    },
    has(path) { return list.some((e) => e.path === path); },
  };
}

/**
 * The sources for a question: the passages of the named documents first (the best few of each), then
 * the best of the rest. `pins` are the named paths (at most two are used).
 */
export function selectSources(index, query, { pins = [], limit = 6, perPin = pins.length === 1 ? 4 : 3, boostPath = null, weights = {} } = {}) {
  const out = []; const seen = new Set();
  const take = (it) => { if (!seen.has(it.id) && out.length < limit) { seen.add(it.id); out.push(it); } };
  for (const path of pins.slice(0, 2)) {
    const own = index.search(query, { limit: perPin, only: path });
    const items = own.length ? own.map((h) => h.item) : index.first(path, perPin);
    for (const it of items) take(it);
  }
  // The other pages of a named product or client count a bit more (Flow's architecture page for a
  // question about how Flow is built), never less than a weight the caller set.
  const dirs = pins.map((p) => p.replace(/[^/]*$/, '')).filter((d) => d && d !== 'portfolio/');
  const near = dirs.length ? (path) => (dirs.some((d) => path.startsWith(d)) ? 1.5 : 1) : null;
  const w = near ? new Proxy(weights, { get: (t, path) => (typeof path === 'string' && near(path) > 1 && t[path] === undefined ? near(path) : t[path]) }) : weights;
  for (const h of index.search(query, { limit: limit * 2, boostPath, weights: w })) take(h.item);
  return out;
}
