// Virtual path ⇄ URL mapping. Pure functions, shared by the build and the browser.
//
// A virtual path (vpath) is the path of a document inside the read-only virtual file system,
// relative to the root `~`, without a leading slash: "README.md", "expertise/software-architecture.md",
// "products/flow/README.md". Directories are written with a trailing slash: "products/", "" for the root.
//
// URLs: Dutch at the root, English under /en/. Every document gets a directory-style URL:
//   README.md                         → /            /en/
//   expertise/README.md               → /expertise/  /en/expertise/
//   expertise/software-architecture.md→ /expertise/software-architecture/
//   help.md                           → /help/

export const LANGS = ['nl', 'en'];
export const DEFAULT_LANG = 'nl';
export const SITE_ORIGIN = 'https://taktx.io';

const prefix = (lang) => (lang === DEFAULT_LANG ? '/' : `/${lang}/`);

/** Directory part of a vpath: "products/flow/README.md" → "products/flow/", "about.md" → "". */
export function dirOf(vpath) {
  const i = vpath.lastIndexOf('/', vpath.endsWith('/') ? vpath.length - 2 : vpath.length);
  return i < 0 ? '' : vpath.slice(0, i + 1);
}

/** Base name: "products/flow/README.md" → "README.md", "products/flow/" → "flow/". */
export function baseName(vpath) {
  return vpath.slice(dirOf(vpath).length);
}

/** True for a directory vpath ("" or ending in "/"). */
export const isDir = (vpath) => vpath === '' || vpath.endsWith('/');

/** The name shown in the terminal. `help.md` is shown as the bare command-like `help`. */
export function displayName(vpath) {
  return vpath === 'help.md' ? 'help' : baseName(vpath);
}

/** Map a document or directory vpath to its URL path in a language. A directory maps to its README. */
export function vpathToUrl(vpath, lang = DEFAULT_LANG) {
  let p = vpath;
  if (isDir(p)) p += 'README.md';
  if (!p.endsWith('.md')) throw new Error(`not a document path: ${vpath}`);
  p = p.endsWith('README.md') ? p.slice(0, -'README.md'.length) : p.slice(0, -'.md'.length) + '/';
  return prefix(lang) + p;
}

/** Inverse of vpathToUrl. Returns { lang, vpath } or null when the URL is not a document URL. */
export function urlToVpath(url) {
  let path = url.replace(/[?#].*$/, '');
  if (!path.startsWith('/')) return null;
  let lang = DEFAULT_LANG;
  for (const l of LANGS) {
    if (l !== DEFAULT_LANG && (path === `/${l}` || path.startsWith(`/${l}/`))) {
      lang = l;
      path = path.slice(l.length + 1) || '/';
    }
  }
  if (!path.endsWith('/')) path += '/';
  const rel = path.slice(1);
  return { lang, candidates: [rel + 'README.md', rel.slice(0, -1) + '.md'].filter((c) => c !== '.md') };
}

/** Same document in another language. */
export const alternateUrl = (vpath, lang) => vpathToUrl(vpath, lang);

/** The page a directory shows: its README.md. */
export const indexOf = (dirVpath) => dirVpath + 'README.md';

/** "~", "~/expertise", "~/products/flow" for the prompt and panel title. */
export function tildePath(dirVpath) {
  return dirVpath ? `~/${dirVpath.replace(/\/$/, '')}` : '~';
}

/**
 * Resolve a user-typed path against a working directory, inside the virtual root only.
 * Supports ".", "..", "~", "~/x", absolute "/x" (= "~/x") and relative paths.
 * Returns a normalised vpath (directories end in "/") or null when it escapes nothing — ".." at the
 * root stays at the root, like a real shell.
 * Existence is not checked here; that is the VFS's job.
 */
export function resolvePath(input, cwd = '') {
  if (typeof input !== 'string') return null;
  let raw = input.trim();
  if (raw === '') return cwd;
  let parts;
  if (raw === '~' || raw.startsWith('~/')) parts = raw.slice(1).split('/');
  else if (raw.startsWith('/')) parts = raw.split('/');
  else parts = (cwd + raw).split('/');
  const trailingSlash = raw.endsWith('/') || raw === '~' || raw === '.' || raw === '..' || raw.endsWith('/.') || raw.endsWith('/..');
  const out = [];
  for (const seg of parts) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') { out.pop(); continue; }
    out.push(seg);
  }
  const joined = out.join('/');
  if (joined === '') return '';
  return trailingSlash ? joined + '/' : joined;
}
