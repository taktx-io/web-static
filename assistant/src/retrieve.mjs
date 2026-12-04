// Retrieval over the public corpus: the site's own build output (assets/corpus.<lang>.json), split
// into passages and ranked with BM25. Small, explainable and testable; no vector store needed for a
// corpus of a few hundred passages (brief §7.3).

const STOP = new Set(`de het een en of in op aan van voor met naar bij uit als dat die dit is zijn was wordt worden ook
niet wel te om er hij zij ze je jij u we wij ik mijn zijn haar hun wat wie waar welke welk hoe kan kun heeft hebben
the a an and or of in on at to for with from by as that this these those is are was were be been it its he she they
you your we our i my what who where which how can could does do did has have will would should
bekijk bekijken zien vind vinden lees lezen see find look read`.split(/\s+/)); // and verbs of looking: every page has them

// A light stemmer for Dutch and English, so word forms meet: spelletjes, spelen, spellen → spel;
// games → game; playing → play. Only common endings, only on words long enough to keep a stem of
// four letters or more, and a doubled final consonant is made single (spell → spel). Applied to the
// passages and the question alike.
const SUFFIXES = ['etjes', 'tjes', 'jes', 'ing', 'en', 'es', 'e', 's'];
export function stem(w) {
  if (!/^[a-z]+$/.test(w)) return w;
  for (const s of SUFFIXES) {
    if (w.length - s.length >= 4 && w.endsWith(s)) { w = w.slice(0, -s.length); break; }
  }
  return w.length >= 5 && /([^aeiou])\1$/.test(w) ? w.slice(0, -1) : w;
}

export const tokenize = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .split(/[^a-z0-9+#]+/).filter((w) => w.length > 1 && !STOP.has(w)).map(stem);

/** Split documents into passages of roughly `size` characters, keeping lines whole. */
export function passages(docs, size = 700) {
  const out = [];
  for (const d of docs) {
    const lines = d.text.split('\n').filter((l) => l.trim());
    let buf = []; let len = 0; let n = 0;
    const flush = () => { if (buf.length) out.push({ id: `${d.path}#${n++}`, path: d.path, url: d.url, title: d.title, text: buf.join('\n') }); buf = []; len = 0; };
    for (const l of lines) {
      if (len + l.length > size && len > 0) flush();
      buf.push(l); len += l.length + 1;
    }
    flush();
  }
  return out;
}

export function createIndex(items, { k1 = 1.2, b = 0.75 } = {}) {
  const docs = items.map((it) => {
    const terms = tokenize(`${it.title} ${it.path.replace(/[/._-]/g, ' ')} ${it.text}`);
    const tf = new Map(); for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { it, tf, len: terms.length };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const N = docs.length; const avg = docs.reduce((a, d) => a + d.len, 0) / Math.max(1, N);
  const vocab = [...df.keys()];
  // Folders with an overview page (portfolio/README.md, products/README.md, …): a question that names the
  // folder ("waar staat zijn portfolio?") favours that overview over pages that merely mention the word.
  const folders = new Map(items.filter((it) => /^[^/]+\/README\.md$/.test(it.path)).map((it) => [stem(it.path.split('/')[0].toLowerCase()), it.path]));
  const idf = (t) => Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
  return {
    size: N,
    /** @returns {Array<{item, score}>} best first */
    search(query, { limit = 6, boostPath = null, weights = {}, only = null } = {}) {
      // Dutch compounds: "engine" also matches "procesengine" (at a lower weight).
      const q = [];
      for (const t of new Set(tokenize(query))) {
        q.push([t, 1]);
        if (t.length >= 5) for (const v of vocab) if (v !== t && v.length > t.length + 2 && v.endsWith(t)) q.push([v, 0.7]);
      }
      const named = new Set(q.filter(([t, w]) => w === 1 && folders.has(t)).map(([t]) => folders.get(t)));
      const scored = (only ? docs.filter((d) => d.it.path === only) : docs).map((d) => {
        let s = 0;
        for (const [t, w] of q) {
          const f = d.tf.get(t); if (!f) continue;
          s += w * idf(t) * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / avg)));
        }
        if (boostPath && d.it.path === boostPath && s > 0) s *= 1.3;
        if (s > 0 && named.has(d.it.path)) s *= 1.6;
        s *= weights[d.it.path] ?? 1;
        return { item: d.it, score: s };
      }).filter((r) => r.score > 0);
      scored.sort((a, b2) => b2.score - a.score);
      return scored.slice(0, limit);
    },
    /** The first passages of a document, in reading order. */
    first(path, n = 3) { return items.filter((it) => it.path === path).slice(0, n); },
  };
}
