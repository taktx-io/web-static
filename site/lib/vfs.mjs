// The read-only virtual file system: an in-memory index over the public document catalogue.
// Pure; built from the same manifest in the build (Node) and in the browser (vfs.<lang>.json).
//
// Manifest entry: { path, title, label, description, url, updated, order, status?, size, nav? }
// where path is a document vpath ("expertise/software-architecture.md"). Directories are implied by
// the paths of their documents; every directory has a README.md.

import { dirOf, resolvePath, isDir } from './routes.mjs';

export class Vfs {
  /** @param {{lang: string, docs: Array<object>}} manifest */
  constructor(manifest) {
    this.lang = manifest.lang;
    this.docs = new Map(manifest.docs.map((d) => [d.path, d]));
    this.dirs = new Set(['']);
    for (const p of this.docs.keys()) {
      let d = dirOf(p);
      while (d) { this.dirs.add(d); d = dirOf(d); }
    }
  }

  isFile(vpath) { return this.docs.has(vpath); }
  isDir(vpath) { return this.dirs.has(vpath); }
  get(vpath) { return this.docs.get(vpath); }

  /**
   * Resolve a typed path against cwd and decide what it names.
   * "products" and "products/" both name the directory when it exists.
   * @returns {{kind: 'file'|'dir', vpath: string} | {kind: 'missing', vpath: string}}
   */
  lookup(input, cwd = '') {
    const r = resolvePath(input, cwd);
    if (r === null) return { kind: 'missing', vpath: String(input) };
    if (isDir(r)) return this.dirs.has(r) ? { kind: 'dir', vpath: r } : { kind: 'missing', vpath: r };
    if (this.docs.has(r)) return { kind: 'file', vpath: r };
    if (this.dirs.has(r + '/')) return { kind: 'dir', vpath: r + '/' };
    if (r === 'help' && this.docs.has('help.md')) return { kind: 'file', vpath: 'help.md' };
    return { kind: 'missing', vpath: r };
  }

  /** Direct children of a directory: sub-directories first, then files, each by `order` then name. */
  children(dirVpath) {
    const subdirs = [...this.dirs].filter((d) => d && dirOf(d) === dirVpath);
    const files = [...this.docs.keys()].filter((p) => dirOf(p) === dirVpath);
    const ord = (p) => (this.docs.get(isDir(p) ? p + 'README.md' : p)?.order ?? 999);
    const sort = (a, b) => ord(a) - ord(b) || a.localeCompare(b);
    return [...subdirs.sort(sort), ...files.sort(sort)];
  }
}
