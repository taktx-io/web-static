// The stage catalogue (stage plan, phase 1): everything the stage may show, taken from published content
// and nothing else. The model will pick items by id and never supply their content (ADR 0010, phase 2).
//
//   product:<name>      products/<name>/README.md: title, description, status, images, links
//   experience:<name>   portfolio/<name>.md for a client (a page with aliases): title, description
//   quote:<doc>-<n>     a sentence from a document's `quotes`, checked to appear word for word in it
//   diagram:<id>        a `diagram` block in a document (lib/figures.mjs)
//   chart:<id>          a `chart` block in a document
//
// Written to assets/stage.<lang>.json; both languages hold the same ids.

const norm = (s) => String(s).replace(/\*\*|__/g, '').replace(/\s+/g, ' ').trim();
const base = (path) => path.replace(/\/README\.md$/, '').replace(/\.md$/, '').split('/').pop();

/**
 * @param {string} lang
 * @param {Iterable<{path, meta, text, figures}>} docs  rendered documents (text: plain text; figures from markdown)
 * @param {{ images: Array<{doc, path, mono, alt, concept?}> }} manifest
 * @returns {{ lang: string, items: object[] }}
 */
export function buildCatalogue(lang, docs, manifest) {
  const items = []; const errors = [];
  const add = (item) => {
    if (items.some((i) => i.id === item.id)) errors.push(`stage catalogue (${lang}): id ${item.id} used twice`);
    items.push(item);
  };
  for (const d of docs) {
    const { path, meta } = d;
    if (/^products\/[^/]+\/README\.md$/.test(path)) {
      add({ id: `product:${base(path)}`, kind: 'product', doc: path, title: meta.title, description: meta.description,
        ...(meta.status ? { status: meta.status } : {}),
        images: manifest.images.filter((i) => i.doc === path).map((i) => ({ path: i.path, src: i.mono, alt: i.alt, ...(i.concept ? { concept: true } : {}) })),
        links: (meta.links ?? []).map((l) => ({ label: l.label, href: l.href })) });
    }
    if (/^portfolio\/[^/]+\.md$/.test(path) && !path.endsWith('README.md') && meta.aliases?.length) {
      add({ id: `experience:${base(path)}`, kind: 'experience', doc: path, title: meta.label, description: meta.description });
    }
    (meta.quotes ?? []).forEach((q, n) => {
      if (!norm(d.text).includes(norm(q))) errors.push(`${path} (${lang}): quote ${n + 1} does not appear word for word in the page: "${q}"`);
      add({ id: `quote:${base(path)}-${n + 1}`, kind: 'quote', doc: path, text: q, label: 'view' });
    });
    for (const f of d.figures ?? []) add({ id: `${f.kind}:${f.spec.id}`, kind: f.kind, doc: path, title: f.spec.title, spec: f.spec });
  }
  if (errors.length) throw new Error(errors.join('\n'));
  return { lang, items };
}

/** Both languages must offer the same items. */
export function checkSameIds(catalogues) {
  const [first, ...rest] = catalogues;
  const ids = (c) => c.items.map((i) => i.id).sort().join('\n');
  for (const c of rest) if (ids(c) !== ids(first)) {
    const a = new Set(first.items.map((i) => i.id)); const b = new Set(c.items.map((i) => i.id));
    const diff = [...a].filter((x) => !b.has(x)).concat([...b].filter((x) => !a.has(x)));
    throw new Error(`stage catalogue differs between ${first.lang} and ${c.lang}: ${diff.join(', ')}`);
  }
}
