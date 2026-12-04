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
