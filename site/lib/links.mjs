// Which document a simple navigation command shows. Used by the build to turn command tiles into
// real links, and by the phase-1 prompt. The full parser and engine (phase 2) replace the prompt use;
// the build keeps using this so every clickable command has a plain-HTML URL.

import { vpathToUrl } from './routes.mjs';

const ALIASES = { whoami: 'about.md', contact: 'contact.md', help: 'help.md' };
const OPEN_FILE = new Set(['cat', 'less', 'head', 'tail', 'view']);
const OPEN_ANY = new Set(['ls', 'cd', 'tree']);

/**
 * @param {string} command  e.g. "cat expertise/README.md", "ls products", "whoami"
 * @param {import('./vfs.mjs').Vfs} vfs
 * @param {string} cwd      current directory vpath
 * @returns {{vpath: string, url: string} | null}
 */
export function commandTarget(command, vfs, cwd = '') {
  const words = command.trim().split(/\s+/).filter((w) => !w.startsWith('-'));
  const [cmd, arg] = words;
  if (!cmd) return null;
  if (ALIASES[cmd] && words.length === 1) {
    const vpath = ALIASES[cmd];
    return vfs.isFile(vpath) ? { vpath, url: vpathToUrl(vpath, vfs.lang) } : null;
  }
  if (!OPEN_FILE.has(cmd) && !OPEN_ANY.has(cmd)) return null;
  const hit = vfs.lookup(arg ?? (cmd === 'cd' ? '~' : '.'), cwd);
  if (hit.kind === 'missing') return null;
  if (hit.kind === 'dir' && OPEN_FILE.has(cmd)) return null;
  return { vpath: hit.kind === 'dir' ? hit.vpath + 'README.md' : hit.vpath, url: vpathToUrl(hit.vpath, vfs.lang) };
}
