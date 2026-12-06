// The only things the assistant may ask the site to do (brief §7.2): open a public document, list a
// public directory, or point to the contact page. Every request is checked against the public
// catalogue here, and again in the browser. No code, no shell, no network, no sending anything.

export const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'open_document',
      description: 'Suggest opening one public document of the TaktX website, by its virtual path from the sources, e.g. products/flow/README.md.',
      parameters: { type: 'object', properties: { path: { type: 'string', description: 'Virtual path of a public document' } }, required: ['path'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_directory',
      description: 'Suggest listing one public directory of the TaktX website, e.g. products/ or expertise/.',
      parameters: { type: 'object', properties: { path: { type: 'string', description: 'Virtual directory path ending in /' } }, required: ['path'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'suggest_contact',
      description: 'Suggest the TaktX contact page when the visitor wants to discuss work, availability, prices or anything the public sources do not answer.',
      parameters: { type: 'object', properties: {} },
    },
  },
];

const clean = (p) => String(p ?? '').trim().replace(/^~?\/+/, '').replace(/^\.\//, '');

/**
 * @param {string} name
 * @param {object|string} args   parsed or JSON text
 * @param {{docs: Map, dirs: Set}} catalogue
 * @returns {{name: string, path?: string} | null}  a safe action, or null when it is not allowed
 */
export function validateAction(name, args, catalogue) {
  let a = args;
  if (typeof a === 'string') { try { a = JSON.parse(a || '{}'); } catch { return null; } }
  if (!a || typeof a !== 'object') return null;
  if (name === 'suggest_contact') return { name, path: 'contact.md' };
  if (name === 'open_document') {
    const p = clean(a.path);
    if (catalogue.docs.has(p)) return { name, path: p };
    if (catalogue.dirs.has(p.endsWith('/') ? p : `${p}/`)) return { name: 'list_directory', path: p.endsWith('/') ? p : `${p}/` };
    return null;
  }
  if (name === 'list_directory') {
    let p = clean(a.path); if (p && !p.endsWith('/')) p += '/';
    if (p === '' || catalogue.dirs.has(p)) return { name, path: p };
    return null;
  }
  return null;
}

const NAMES = TOOLS.map((t) => t.function.name);
// a tool name, optionally with its argument: name(x), name: x, name path: x, name {json}
const TOOL_LINE = new RegExp(`^\\s*[\`*]*(${NAMES.join('|')})[\`*]*(?:\\s*\\(([^)]*)\\)|\\s*[:\\s]\\s*((?:path\\s*[:=]\\s*)?(?:\\{[^}]*\\}|\\S+?)))?[\\s\`*.]*$`);
const argsOf = (s) => {
  const a = String(s ?? '').trim();
  if (!a) return {};
  if (a.startsWith('{')) return a;
  return { path: a.replace(/^path\s*[:=]\s*/, '').replace(/^["'`]|["'`]$/g, '') };
};
const nameAhead = (c) => NAMES.some((n) => n.startsWith(c) || (c.startsWith(n) && !/\w/.test(c[n.length] ?? '')));

/**
 * A model sometimes writes a suggestion tool's name as text ("suggest_contact") instead of calling
 * it. This filter takes it out of the streaming answer and passes it on as a tool call, so it goes
 * through `validateAction` like any other; the visitor never sees the name. Taken: a line that holds
 * nothing but a tool name (optionally with its argument), or a tool name that ends a line after a
 * sentence ("… contact page. suggest_contact") or after a comma ("To discuss rates, suggest_contact."
 * becomes "To discuss rates."). A name inside a sentence stays text. Text that could
 * be such a name is held back until it is clear; blank lines are held until text follows, so a
 * removed last line leaves no empty line; `transparent` lines (stage cues) pass without releasing them.
 */
export function createToolLineFilter({ emit, tool, transparent = () => false, mark = '' }) {
  let out = ''; let atStart = true; let held = ''; let holding = true; let blanks = ''; let prev = '\n';
  const text = (t) => { if (!t) return; if (atStart) { out += blanks; blanks = ''; atStart = false; } out += t; prev = t.at(-1); };
  const couldBe = (h) => {
    if (h.length > 200) return false;
    if (atStart) {
      const c = h.replace(/^[\s`*]+/, '');
      return !c || (mark && (mark.startsWith(c) || c.startsWith(mark))) || nameAhead(c);
    }
    const c = h.replace(/^[,;:]?\s+[`*]*/, '');
    return /^[,;:]?(\s|$)/.test(h) && (!c || /^[,;:]$/.test(h) || nameAhead(c));
  };
  const endLine = (nl) => {
    const h = held; const start = atStart;
    held = ''; holding = true;
    const lead = !start && /^[,;:]/.test(h);
    const m = h && TOOL_LINE.exec(lead ? h.slice(1) : h);
    if (m) {
      tool(m[1], argsOf(m[2] ?? m[3]));
      if (start) return;
      // "To discuss rates, suggest_contact." → "To discuss rates."
      if (lead) text(/[.!?]/.exec(h.slice(-3))?.[0] ?? '.');
    }
    else if (start && !h.trim()) { blanks += h + nl; return; }
    else if (start && transparent(h)) { out += h + nl; return; }
    else text(h);
    atStart = true; out += nl; prev = '\n';
  };
  return {
    feed(t) {
      for (const ch of t) {
        if (ch === '\n') { endLine('\n'); continue; }
        if (holding) {
          held += ch;
          if (!couldBe(held)) { const h = held; held = ''; holding = false; text(h); }
          continue;
        }
        if ((/\s/.test(ch) && /[.!?)]/.test(prev)) || /[,;:]/.test(ch)) { holding = true; held = ch; continue; }
        text(ch);
      }
      if (out) { emit(out); out = ''; }
    },
    end() { if (held) endLine(''); blanks = ''; if (out) { emit(out); out = ''; } },
  };
}
