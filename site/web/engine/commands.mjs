// The command set of the virtual terminal (brief §6). Every command is a pure function of its
// arguments, the public virtual file system and the session; none touches the DOM, the network,
// the host or anything outside the public catalogue.
//
// A command returns a Result:
//   { lines?: Line[], open?: {vpath, mode: 'cat'|'less'}, cwd?: string, effect?: string,
//     note?: Line, error?: boolean }
// A Line is an array of spans { t: text, v?: vpath (makes it a link), c?: css class }.

import { parseOptions } from './parse.mjs';
import { msg } from './messages.mjs';
import { dirOf, displayName, isDir, tildePath, baseName, resolvePath } from '../../lib/routes.mjs';

export const LIMITS = { lines: 500, grepResults: 50, grepTerm: 80, lineChars: 200, treeEntries: 300 };

const span = (t, extra = {}) => ({ t: String(t), ...extra });
export const line = (...parts) => parts.map((p) => (typeof p === 'string' ? span(p) : p));
export const plain = (l) => l.map((s) => s.t).join('');
const err = (text) => ({ lines: [line(span(text, { c: 'err' }))], error: true });
const pathSpan = (vpath, label) => span(label ?? (vpath === '' ? '~' : displayName(vpath) + (isDir(vpath) && vpath ? '' : '')), { v: vpath, c: isDir(vpath) ? 'dir' : 'file' });

/** Text lines of a document, for pipes and counting. */
function docLines(ctx, vpath) {
  return (ctx.text(vpath) ?? '').split('\n');
}

/** Resolve an operand or produce a ready-made error result. */
// Honeypot: a tempting ~/.env that ls -a shows and cat reveals. It is a decoy with joke values; the
// real configuration never reaches the browser.
const HONEYPOT = '.env';
const isHoneypot = (ctx, operand) => typeof operand === 'string' && resolvePath(operand, ctx.cwd) === HONEYPOT;
function honeypot(ctx) {
  return { honeypot: true, lines: [
    line(span('# .env — production secrets. Do not share!', { c: 'meta' })),
    line(span('MISTRAL_API_KEY=nice-try-it-never-leaves-the-server')),
    line(span('DATABASE_URL=there-is-no-database')),
    line(span('ADMIN_PASSWORD=hunter2')),
    line(span('AWS_SECRET=we-do-not-even-use-aws')),
    line(span('COFFEE_LEVEL=critical')),
    line(span('')),
    line(span(msg(ctx.lang, 'honeypot'), { c: 'meta' }), span(' → contact', { cmd: 'contact' })),
  ] };
}

function need(ctx, cmd, operand, want) {
  const hit = ctx.vfs.lookup(operand, ctx.cwd);
  if (hit.kind === 'missing') return { fail: err(msg(ctx.lang, 'noSuchPath', { cmd, path: operand })) };
  if (want === 'file' && hit.kind === 'dir') return { fail: err(msg(ctx.lang, 'isADir', { cmd, path: operand })) };
  if (want === 'file' && hit.kind === 'image') return { fail: err(msg(ctx.lang, 'binaryFile', { cmd, path: operand })) };
  if (want === 'dir' && hit.kind !== 'dir') return { fail: err(msg(ctx.lang, 'notADir', { cmd, path: operand })) };
  if (want === 'image' && hit.kind === 'dir') return { fail: err(msg(ctx.lang, 'isADir', { cmd, path: operand })) };
  if (want === 'image' && hit.kind !== 'image') return { fail: err(msg(ctx.lang, 'notAnImage', { cmd, path: operand })) };
  return { hit };
}

/** css class of a path in listings */
const kindOf = (ctx, p) => (isDir(p) ? 'dir' : ctx.vfs.isImage(p) ? 'image' : 'file');

function opts(ctx, def, args) {
  const r = parseOptions(args, def.options ?? {});
  if (r.error) return { fail: err(msg(ctx.lang, r.error, { cmd: def.name, option: r.option, usage: def.synopsis })) };
  return { o: r };
}

const tooMany = (ctx, def) => err(msg(ctx.lang, 'tooManyArgs', { cmd: def.name, usage: def.synopsis }));
const missing = (ctx, def) => err(msg(ctx.lang, 'missingOperand', { cmd: def.name, usage: def.synopsis }));

/** Input lines for filters: piped input, or the text of one file operand. */
function filterInput(ctx, def, operands) {
  if (operands.length > 1) return { fail: tooMany(ctx, def) };
  if (operands.length === 1) {
    const { hit, fail } = need(ctx, def.name, operands[0], 'file');
    if (fail) return { fail };
    return { input: docLines(ctx, hit.vpath), label: displayName(hit.vpath) };
  }
  if (ctx.input) return { input: ctx.input };
  return { fail: err(msg(ctx.lang, 'needsInput', { cmd: def.name })) };
}

function globToRegExp(glob) {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${esc}$`, 'i');
}

/** All document and directory vpaths under a directory, depth first, in listing order. */
function walk(vfs, dir, out = []) {
  for (const child of vfs.children(dir)) {
    out.push(child);
    if (isDir(child)) walk(vfs, child, out);
  }
  return out;
}

const DEFS = [
  {
    name: 'ls', synopsis: 'ls [-l] [-a] [path]', pipe: 'source',
    options: { flags: 'la' },
    summary: { nl: 'Toon de inhoud van een map', en: 'List directory contents' },
    description: {
      nl: 'Toont de bestanden en mappen in de huidige map of in path. Met -l ook type, grootte, datum van de laatste inhoudswijziging en titel; met -a ook . en ..',
      en: 'Lists the files and directories in the current directory or in path. With -l also type, size, date of the last content change and title; with -a also . and ..',
    },
    optionHelp: [['-l', { nl: 'lang formaat met metadata', en: 'long format with metadata' }], ['-a', { nl: 'toon ook . en ..', en: 'also show . and ..' }]],
    examples: ['ls', 'ls -l products', 'ls -la ~/expertise'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.length > 1) return tooMany(ctx, this);
      const { hit, fail: f2 } = need(ctx, 'ls', o.operands[0] ?? '.', 'any'); if (f2) return f2;
      const entries = hit.kind === 'dir' ? ctx.vfs.children(hit.vpath) : [hit.vpath];
      const long = o.flags.has('l');
      const lines = [];
      if (o.flags.has('a') && hit.kind === 'dir') {
        lines.push(line(span('./', { v: hit.vpath, c: 'dir' })));
        lines.push(line(span('../', { v: dirOf(hit.vpath), c: 'dir' })));
        if (hit.vpath === '') lines.push(line(span(long ? `-       42  1970-01-01  ${HONEYPOT}` : HONEYPOT, { c: 'file', cmd: `cat ~/${HONEYPOT}` })));
      }
      for (const p of entries) {
        const name = isDir(p) ? baseName(p) : displayName(p);
        if (!long) { lines.push(line(span(name, { v: p, c: kindOf(ctx, p) }))); continue; }
        if (ctx.vfs.isImage(p)) {
          const img = ctx.vfs.getImage(p);
          const docOf = ctx.vfs.get(img.doc);
          lines.push(line(span(`-  ${String(img.size).padStart(6)}  ${docOf.updated}  `, { c: 'meta' }), span(name.padEnd(30), { v: p, c: 'image' }), span(` ${img.width}×${img.height} ${img.alt}`, { c: 'meta' })));
          continue;
        }
        const doc = ctx.vfs.get(isDir(p) ? p + 'README.md' : p);
        const type = isDir(p) ? 'd' : '-';
        const size = isDir(p) ? '-' : String(doc.size);
        lines.push(line(span(`${type}  ${size.padStart(6)}  ${doc.updated}  `, { c: 'meta' }), span(name.padEnd(30), { v: p, c: isDir(p) ? 'dir' : 'file' }), span(' ' + doc.title, { c: 'meta' })));
      }
      return { lines };
    },
  },
  {
    name: 'cd', synopsis: 'cd [path]', pipe: 'none',
    summary: { nl: 'Ga naar een map en toon de index', en: 'Change directory and show its index' },
    description: {
      nl: 'Maakt path de huidige map en toont de README van die map. Zonder path, of met ~, ga je naar de start. .. is de bovenliggende map.',
      en: 'Makes path the current directory and shows that directory’s README. Without path, or with ~, you go home. .. is the parent directory.',
    },
    examples: ['cd products', 'cd ..', 'cd ~/expertise'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.length > 1) return tooMany(ctx, this);
      const { hit, fail: f2 } = need(ctx, 'cd', o.operands[0] ?? '~', 'dir'); if (f2) return f2;
      return { cwd: hit.vpath, open: { vpath: hit.vpath + 'README.md', mode: 'cat' } };
    },
  },
  {
    name: 'pwd', synopsis: 'pwd', pipe: 'source',
    summary: { nl: 'Toon de huidige map', en: 'Print the current directory' },
    description: { nl: 'Toont het pad van de huidige virtuele map.', en: 'Prints the path of the current virtual directory.' },
    examples: ['pwd'],
    run(ctx, args) {
      if (args.length) return tooMany(ctx, this);
      return { lines: [line(span(tildePath(ctx.cwd), { v: ctx.cwd, c: 'dir' }))] };
    },
  },
  {
    name: 'cat', synopsis: 'cat <file>', pipe: 'source',
    summary: { nl: 'Lees een document', en: 'Read a document' },
    description: {
      nl: 'Toont een document. In een pipe levert cat de platte tekst, bijvoorbeeld voor grep of wc.',
      en: 'Shows a document. In a pipe cat produces the plain text, for example for grep or wc.',
    },
    examples: ['cat about.md', 'cat expertise/software-architecture.md', 'cat engineering.md | grep agents'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.some((x) => isHoneypot(ctx, x))) return honeypot(ctx);
      if (o.operands.length === 0) return ctx.input ? { lines: ctx.input.map((l) => line(l)) } : missing(ctx, this);
      if (o.operands.length > 1) return tooMany(ctx, this);
      const { hit, fail: f2 } = need(ctx, 'cat', o.operands[0], 'file'); if (f2) return f2;
      if (ctx.inPipe) return { lines: docLines(ctx, hit.vpath).map((l) => line(l)) };
      return { open: { vpath: hit.vpath, mode: 'cat' } };
    },
  },
  {
    name: 'less', synopsis: 'less <file>', pipe: 'none',
    summary: { nl: 'Lees een document in een pager', en: 'Read a document in a pager' },
    description: {
      nl: 'Opent een document in een pager met eigen scrollgebied. q of Esc sluit, spatie en b bladeren, de pijltjes scrollen.',
      en: 'Opens a document in a pager with its own scroll area. q or Esc closes, space and b page, the arrow keys scroll.',
    },
    examples: ['less engineering.md'],
    run(ctx, args) {
      if (ctx.input) return err(msg(ctx.lang, 'pipeReading', { cmd: 'less' }));
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.some((x) => isHoneypot(ctx, x))) return honeypot(ctx);
      if (o.operands.length !== 1) return o.operands.length ? tooMany(ctx, this) : missing(ctx, this);
      const { hit, fail: f2 } = need(ctx, 'less', o.operands[0], 'file'); if (f2) return f2;
      return { open: { vpath: hit.vpath, mode: 'less' } };
    },
  },
  {
    name: 'grep', synopsis: 'grep [-i] <term> [path]', pipe: 'filter',
    options: { flags: 'i' },
    summary: { nl: 'Zoek in de inhoud', en: 'Search the content' },
    description: {
      nl: 'Zoekt letterlijk naar term (geen reguliere expressies) in path, standaard de huidige map en alles daaronder. Met -i hoofdletterongevoelig. In een pipe filtert grep de regels van de invoer. Maximaal 50 resultaten.',
      en: 'Searches literally for term (no regular expressions) in path, by default the current directory and everything below it. With -i case-insensitive. In a pipe grep filters the input lines. At most 50 results.',
    },
    optionHelp: [['-i', { nl: 'hoofdletterongevoelig', en: 'ignore case' }]],
    examples: ['grep Kafka', 'grep -i bpmn ~/portfolio', 'ls products | grep a', 'cat engineering.md | grep -i agent'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      const [term, where, ...rest] = o.operands;
      if (!term) return missing(ctx, this);
      if (rest.length) return tooMany(ctx, this);
      if (term.length > LIMITS.grepTerm) return err(msg(ctx.lang, 'termTooLong', { max: LIMITS.grepTerm }));
      const ci = o.flags.has('i');
      const needle = ci ? term.toLowerCase() : term;
      const has = (s) => (ci ? s.toLowerCase() : s).includes(needle);
      const clip = (s) => (s.length > LIMITS.lineChars ? s.slice(0, LIMITS.lineChars - 1) + '…' : s);
      const mark = (s) => {
        const hay = ci ? s.toLowerCase() : s; const i = hay.indexOf(needle);
        return i < 0 ? [span(clip(s))] : [span(clip(s.slice(0, i))), span(s.slice(i, i + term.length), { c: 'hit' }), span(clip(s.slice(i + term.length)))];
      };
      if (ctx.input && where === undefined) {
        const lines = ctx.input.filter(has).map((l) => mark(l));
        return lines.length ? { lines } : err(msg(ctx.lang, 'noMatches', { term }));
      }
      const { hit, fail: f2 } = need(ctx, 'grep', where ?? '.', 'any'); if (f2) return f2;
      if (hit.kind === 'image') return err(msg(ctx.lang, 'binaryFile', { cmd: 'grep', path: where }));
      const files = hit.kind === 'file' ? [hit.vpath] : walk(ctx.vfs, hit.vpath).filter((p) => ctx.vfs.isFile(p));
      const lines = []; let total = 0;
      for (const f of files) {
        for (const l of docLines(ctx, f)) {
          if (!has(l)) continue;
          total++;
          if (lines.length < LIMITS.grepResults) lines.push([span(f, { v: f, c: 'file' }), span(':', { c: 'meta' }), ...mark(l)]);
        }
      }
      if (!total) return err(msg(ctx.lang, 'noMatches', { term }));
      if (total > lines.length) lines.push(line(span(msg(ctx.lang, 'truncated', { n: total - lines.length, max: LIMITS.grepResults }), { c: 'meta' })));
      return { lines };
    },
  },
  {
    name: 'tree', synopsis: 'tree [path]', pipe: 'source',
    summary: { nl: 'Toon de mapstructuur', en: 'Show the directory tree' },
    description: { nl: 'Toont de virtuele mapstructuur onder path, standaard de huidige map.', en: 'Shows the virtual directory structure below path, by default the current directory.' },
    examples: ['tree', 'tree ~/products'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.length > 1) return tooMany(ctx, this);
      const { hit, fail: f2 } = need(ctx, 'tree', o.operands[0] ?? '.', 'dir'); if (f2) return f2;
      const lines = [line(span(tildePath(hit.vpath), { v: hit.vpath, c: 'dir' }))];
      let dirs = 0; let files = 0;
      const rec = (dir, prefix) => {
        const kids = ctx.vfs.children(dir);
        kids.forEach((p, i) => {
          if (lines.length > LIMITS.treeEntries) return;
          const last = i === kids.length - 1;
          const name = isDir(p) ? baseName(p) : displayName(p);
          lines.push(line(span(prefix + (last ? '└── ' : '├── '), { c: 'meta' }), span(name, { v: p, c: kindOf(ctx, p) })));
          if (isDir(p)) { dirs++; rec(p, prefix + (last ? '    ' : '│   ')); } else files++;
        });
      };
      rec(hit.vpath, '');
      lines.push(line(span(ctx.lang === 'nl' ? `\n${dirs} mappen, ${files} bestanden` : `\n${dirs} directories, ${files} files`, { c: 'meta' })));
      return { lines };
    },
  },
  {
    name: 'find', synopsis: 'find [path] -name <pattern>', pipe: 'source',
    options: { valued: { name: 'string' } },
    summary: { nl: 'Vind bestanden op naam', en: 'Find files by name' },
    description: {
      nl: 'Vindt bestanden en mappen onder path (standaard de huidige map) waarvan de naam overeenkomt met pattern. * staat voor willekeurige tekens, ? voor één teken; hoofdletterongevoelig.',
      en: 'Finds files and directories below path (default: the current directory) whose name matches pattern. * matches any characters, ? one character; case-insensitive.',
    },
    examples: ['find -name "*.md"', 'find ~ -name "*architecture*"', 'find products -name README.md'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.length > 1) return tooMany(ctx, this);
      if (!o.values.name) return missing(ctx, this);
      const { hit, fail: f2 } = need(ctx, 'find', o.operands[0] ?? '.', 'dir'); if (f2) return f2;
      const re = globToRegExp(o.values.name);
      const found = walk(ctx.vfs, hit.vpath).filter((p) => re.test(isDir(p) ? baseName(p).replace(/\/$/, '') : displayName(p)));
      if (!found.length) return err(msg(ctx.lang, 'noFind', { pattern: o.values.name }));
      return { lines: found.slice(0, LIMITS.lines).map((p) => line(span(tildePath(dirOf(p)) + '/' + (isDir(p) ? baseName(p) : displayName(p)), { v: p, c: kindOf(ctx, p) }))) };
    },
  },
  {
    name: 'head', synopsis: 'head [-n N] [file]', pipe: 'filter',
    options: { valued: { n: 'number' } },
    summary: { nl: 'Toon de eerste regels', en: 'Show the first lines' },
    description: { nl: 'Toont de eerste N regels (standaard 10) van een document of van de invoer.', en: 'Shows the first N lines (default 10) of a document or of the input.' },
    optionHelp: [['-n N', { nl: 'aantal regels', en: 'number of lines' }]],
    examples: ['head about.md', 'head -n 3 engineering.md', 'ls -l | head -n 5'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.some((x) => isHoneypot(ctx, x))) return honeypot(ctx);
      const { input, fail: f2 } = filterInput(ctx, this, o.operands); if (f2) return f2;
      return { lines: input.slice(0, o.values.n ?? 10).map((l) => line(l)) };
    },
  },
  {
    name: 'tail', synopsis: 'tail [-n N] [file]', pipe: 'filter',
    options: { valued: { n: 'number' } },
    summary: { nl: 'Toon de laatste regels', en: 'Show the last lines' },
    description: { nl: 'Toont de laatste N regels (standaard 10) van een document of van de invoer.', en: 'Shows the last N lines (default 10) of a document or of the input.' },
    optionHelp: [['-n N', { nl: 'aantal regels', en: 'number of lines' }]],
    examples: ['tail contact.md', 'tail -n 3 portfolio/README.md'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.some((x) => isHoneypot(ctx, x))) return honeypot(ctx);
      const { input, fail: f2 } = filterInput(ctx, this, o.operands); if (f2) return f2;
      const n = o.values.n ?? 10;
      return { lines: (n === 0 ? [] : input.slice(-n)).map((l) => line(l)) };
    },
  },
  {
    name: 'wc', synopsis: 'wc [-l] [-w] [-c] [file]', pipe: 'filter',
    options: { flags: 'lwc' },
    summary: { nl: 'Tel regels, woorden en tekens', en: 'Count lines, words and characters' },
    description: { nl: 'Telt regels, woorden en tekens van de platte tekst van een document of van de invoer.', en: 'Counts lines, words and characters of a document’s plain text or of the input.' },
    optionHelp: [['-l', { nl: 'alleen regels', en: 'lines only' }], ['-w', { nl: 'alleen woorden', en: 'words only' }], ['-c', { nl: 'alleen tekens', en: 'characters only' }]],
    examples: ['wc about.md', 'ls products | wc -l'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      const { input, label, fail: f2 } = filterInput(ctx, this, o.operands); if (f2) return f2;
      const text = input.join('\n');
      const counts = { l: input.length, w: text.split(/\s+/).filter(Boolean).length, c: [...text].length };
      const pick = ['l', 'w', 'c'].filter((k) => o.flags.size === 0 || o.flags.has(k));
      return { lines: [line(pick.map((k) => String(counts[k]).padStart(7)).join(' ') + (label ? ` ${label}` : ''))] };
    },
  },
  {
    name: 'whoami', synopsis: 'whoami', pipe: 'none',
    summary: { nl: 'Profiel van TaktX en Eric Hendriks', en: 'Profile of TaktX and Eric Hendriks' },
    description: {
      nl: 'Je bezoekt deze site als visitor; er is geen login. Op deze site opent whoami het profiel van TaktX en oprichter Eric Hendriks.',
      en: 'You browse this site as visitor; there is no login. On this site whoami opens the profile of TaktX and its founder Eric Hendriks.',
    },
    examples: ['whoami'],
    run(ctx, args) {
      if (args.length) return tooMany(ctx, this);
      return { note: line(span(msg(ctx.lang, 'whoami'), { c: 'meta' })), open: { vpath: 'about.md', mode: 'cat' } };
    },
  },
  {
    name: 'history', synopsis: 'history', pipe: 'source',
    summary: { nl: 'Toon eerdere commando’s', en: 'Show earlier commands' },
    description: {
      nl: 'Toont de commando’s van deze sessie, ook die van klikken. Pijltje omhoog en omlaag in de prompt bladeren erdoor. De geschiedenis blijft alleen in dit browsertabblad.',
      en: 'Shows the commands of this session, including those from clicks. Arrow up and down in the prompt step through them. History stays in this browser tab only.',
    },
    examples: ['history', 'history | grep cat'],
    run(ctx, args) {
      if (args.length) return tooMany(ctx, this);
      if (!ctx.history.length) return { lines: [line(span(msg(ctx.lang, 'historyEmpty'), { c: 'meta' }))] };
      return { lines: ctx.history.map((h, i) => line(span(String(i + 1).padStart(4) + '  ', { c: 'meta' }), span(h))) };
    },
  },
  {
    name: 'clear', synopsis: 'clear', pipe: 'none',
    summary: { nl: 'Maak het scherm leeg', en: 'Clear the screen' },
    description: {
      nl: 'Maakt de zichtbare terminaluitvoer leeg. Inhoud van de site en de geschiedenis blijven bestaan; cat README.md of cd brengt je terug naar de start.',
      en: 'Clears the visible terminal output. Site content and history stay; cat README.md or cd takes you back home.',
    },
    examples: ['clear'],
    run(ctx, args) { return args.length ? tooMany(ctx, this) : { effect: 'clear' }; },
  },
  {
    name: 'help', synopsis: 'help', pipe: 'source',
    summary: { nl: 'Overzicht van de commando’s', en: 'Overview of the commands' },
    description: { nl: 'Toont alle commando’s met een korte uitleg.', en: 'Lists all commands with a short explanation.' },
    examples: ['help', 'help | grep map'],
    run(ctx, args) {
      if (args.length) return tooMany(ctx, this);
      if (ctx.inPipe) return { lines: COMMANDS.map((d) => line(`${d.synopsis.padEnd(30)} ${d.summary[ctx.lang]}`)) };
      return { open: { vpath: 'help.md', mode: 'cat' } };
    },
  },
  {
    name: 'man', synopsis: 'man <command>', pipe: 'source',
    summary: { nl: 'Handleiding van een commando', en: 'Manual for a command' },
    description: {
      nl: 'Toont de handleiding van een commando. man <product> verwijst naar de documentatie van dat product.',
      en: 'Shows the manual for a command. man <product> points to that product’s documentation.',
    },
    examples: ['man ls', 'man grep', 'man flow'],
    run(ctx, args) {
      if (args.length === 0) return err(msg(ctx.lang, 'whatManual'));
      if (args.length > 1) return tooMany(ctx, this);
      const topic = args[0].toLowerCase();
      const def = COMMANDS.find((d) => d.name === topic);
      if (def) return { lines: manPage(def, ctx.lang) };
      const product = ctx.vfs.children('products/').find((p) => isDir(p) && baseName(p).replace(/\/$/, '') === topic);
      if (product) return { lines: [line(msg(ctx.lang, 'manProduct', { topic: args[0] })), line(span(product + 'README.md', { v: product + 'README.md', c: 'file' }))] };
      return err(msg(ctx.lang, 'noManual', { topic: args[0] }));
    },
  },
  {
    name: 'contact', synopsis: 'contact', pipe: 'none',
    summary: { nl: 'Contactgegevens', en: 'Contact details' },
    description: { nl: 'Opent de contactgegevens van TaktX.', en: 'Opens the TaktX contact details.' },
    examples: ['contact'],
    run(ctx, args) { return args.length ? tooMany(ctx, this) : { open: { vpath: 'contact.md', mode: 'cat' } }; },
  },
  {
    name: 'view', synopsis: 'view <image> [--color]', pipe: 'none',
    options: { long: ['color', 'colour'] },
    summary: { nl: 'Toon een productbeeld', en: 'Show a product image' },
    description: {
      nl: 'Opent een productbeeld in de viewer: in fosforgroen, zoals op de pagina, of met --color in de originele kleuren. In de viewer wissel je tussen beide; Esc sluit. Beelden staan naast hun document, bijvoorbeeld products/babbl/babbl.jpg; ls toont ze.',
      en: 'Opens a product image in the viewer: in phosphor green, as on the page, or with --color in its original colours. In the viewer you can switch between both; Esc closes. Images sit next to their document, for example products/babbl/babbl.jpg; ls shows them.',
    },
    optionHelp: [['--color', { nl: 'originele kleuren', en: 'original colours' }]],
    examples: ['view products/babbl/babbl.jpg', 'view ~/products/flow/instance-monitor.png --color', 'find -name "*.png"'],
    run(ctx, args) {
      const { o, fail } = opts(ctx, this, args); if (fail) return fail;
      if (o.operands.length !== 1) return o.operands.length ? tooMany(ctx, this) : missing(ctx, this);
      const { hit, fail: f2 } = need(ctx, 'view', o.operands[0], 'image'); if (f2) return f2;
      return { effect: 'view', view: { vpath: hit.vpath, color: o.flags.has('color') || o.flags.has('colour') } };
    },
  },
  {
    name: 'display', synopsis: 'display [<setting> on|off]', pipe: 'source',
    summary: { nl: 'Weergave-instellingen', en: 'Display settings' },
    description: {
      nl: 'Toont en wijzigt de weergave-instellingen. effects zet alle CRT-effecten tegelijk aan of uit; scanlines, glow, cursor, persistence, glass en interference elk afzonderlijk. Instellingen blijven bewaard in deze browser. Met "verminderde beweging" in je systeeminstellingen staan bewegende effecten altijd uit.',
      en: 'Shows and changes the display settings. effects switches all CRT effects on or off at once; scanlines, glow, cursor, persistence, glass and interference each on their own. Settings are kept in this browser. With "reduce motion" in your system settings, moving effects are always off.',
    },
    optionHelp: [
      ['effects', { nl: 'alle effecten', en: 'all effects' }],
      ['scanlines', { nl: 'fijne horizontale lijnen', en: 'fine horizontal lines' }],
      ['glow', { nl: 'zachte fosforgloed op tekst', en: 'soft phosphor glow on text' }],
      ['cursor', { nl: 'knipperende blokcursor', en: 'blinking block cursor' }],
      ['persistence', { nl: 'nagloed bij wisselen, scrollen en typen', en: 'afterglow on change, scroll and typing' }],
      ['glass', { nl: 'bol glas: donkere hoeken, reflectie, korrel en brombalk', en: 'curved glass: dark corners, reflection, grain and hum bar' }],
      ['interference', { nl: 'af en toe een korte storing: synchronisatie, sneeuw, een dip, een rollende balk', en: 'now and then a short disturbance: sync, static, a dip, a rolling band' }],
    ],
    examples: ['display', 'display effects off', 'display scanlines on'],
    run(ctx, args) {
      const current = ctx.display ?? {};
      const KEYS = ['effects', 'scanlines', 'glow', 'cursor', 'persistence', 'glass', 'interference'];
      const word = (v) => msg(ctx.lang, v ? 'on' : 'off');
      if (args.length === 0) {
        const lines = KEYS.map((k) => line(span(k.padEnd(13)), span(word(current[k]), { c: current[k] ? 'strong' : 'meta' })));
        if (current.reducedMotion) lines.push(line(span(msg(ctx.lang, 'reducedMotion'), { c: 'meta' })));
        if (current.profile === '80x25') lines.push(line(span(msg(ctx.lang, 'displayTextmode'), { c: 'meta' })));
        return { lines };
      }
      if (args.length !== 2 || !KEYS.includes(args[0]) || !['on', 'off'].includes(args[1])) {
        return err(msg(ctx.lang, 'usage', { usage: this.synopsis }) + ' — ' + KEYS.join(', '));
      }
      if (ctx.inPipe) return err(msg(ctx.lang, 'notInPipe', { cmd: 'display' }));
      const value = args[1] === 'on';
      return { effect: 'display', set: { [args[0]]: value }, lines: [line(span(`${args[0]} ${word(value)}`, { c: 'meta' }))] };
    },
  },
  {
    name: 'mode', synopsis: 'mode [80x25|auto]', pipe: 'source',
    summary: { nl: 'Kale 80×25-terminal of gewone weergave', en: 'Bare 80×25 terminal or normal layout' },
    description: {
      nl: 'mode 80x25 maakt van de site een kale terminal van 80 kolommen en 25 regels, met de letters zo groot als het venster toelaat: geen menu, geen kop, alleen tekst. Pagina’s worden als tekst afgedrukt, afbeeldingen als ASCII-art, en de prompt staat direct na de laatste regel. Commando’s, bestanden en links in de tekst zijn klikbaar. mode auto zet de gewone weergave terug. Is het venster te klein voor leesbare 80×25, dan pauzeert de modus tot er weer ruimte is. De keuze blijft bewaard in deze browser.',
      en: 'mode 80x25 turns the site into a bare terminal of 80 columns by 25 rows, with letters as large as the window allows: no menu, no header, only text. Pages print as text, images as ASCII art, and the prompt follows the last line. Commands, files and links in the text are clickable. mode auto restores the normal layout. If the window is too small for a readable 80×25, the mode pauses until there is room again. The choice is kept in this browser.',
    },
    examples: ['mode', 'mode 80x25', 'mode auto'],
    run(ctx, args) {
      const tm = ctx.textMode ?? { mode: 'auto', fits: false, active: false };
      if (args.length === 0) {
        const note = tm.mode === '80x25' && !tm.active ? msg(ctx.lang, 'modePaused') : '';
        return { lines: [line(span('mode '), span(tm.mode, { c: 'strong' }), ...(note ? [span(`  ${note}`, { c: 'meta' })] : []))] };
      }
      if (args.length !== 1 || !['80x25', 'auto'].includes(args[0].toLowerCase())) return err(msg(ctx.lang, 'usage', { usage: this.synopsis }));
      if (ctx.inPipe) return err(msg(ctx.lang, 'notInPipe', { cmd: 'mode' }));
      const mode = args[0].toLowerCase();
      if (mode === '80x25' && !tm.fits) return err(msg(ctx.lang, 'modeTooSmall'));
      return { effect: 'mode', mode, lines: [line(span(`mode ${mode}`, { c: 'meta' }))] };
    },
  },
  {
    name: 'reboot', synopsis: 'reboot', pipe: 'none',
    summary: { nl: 'Herstart de virtuele terminal', en: 'Restart the virtual terminal' },
    description: {
      nl: 'Zet het virtuele scherm uit en weer aan, maakt het scherm, de huidige map en de geschiedenis van deze sessie leeg en toont de startpagina. Weergave-instellingen blijven. Alles gebeurt alleen in je browser; er wordt niets op een server herstart.',
      en: 'Switches the virtual screen off and on, clears the screen, the working directory and this session’s history, and shows the home page. Display settings stay. Everything happens in your browser only; nothing on a server is restarted.',
    },
    examples: ['reboot'],
    run(ctx, args) { return args.length ? tooMany(ctx, this) : { effect: 'reboot', cwd: '', open: { vpath: 'README.md', mode: 'cat' } }; },
  },
  {
    // The vector games (site/web/games/), each loaded only when it is started.
    name: 'play', synopsis: 'play <game>', pipe: 'none',
    summary: { nl: 'Speel een spel: shatter of touchdown', en: 'Play a game: shatter or touchdown' },
    description: {
      nl: 'Start een van de twee vectorspellen in het terminalscherm. shatter: breek drijvende monolieten in services en functies. touchdown: zet een lander neer op een platform; hoe smaller het platform, hoe hoger de score. Pijltjestoetsen, spatie, P pauze, M geluid, Esc stopt; op telefoons met knoppen. Zonder spelnaam toont play de lijst. Het record blijft alleen in deze browser.',
      en: 'Starts one of the two vector games in the terminal screen. shatter: break drifting monoliths into services and functions. touchdown: put a lander down on a pad; the narrower the pad, the higher the score. Arrow keys, space, P pause, M sound, Esc quits; buttons on phones. Without a game name play shows the list. The best score stays in this browser only.',
    },
    examples: ['play shatter', 'play touchdown', 'games'],
    run(ctx, args) {
      if (!args.length) return gamesList(ctx);
      const game = args[0].toLowerCase();
      if (args.length > 1 || !GAMES.includes(game)) return err(msg(ctx.lang, 'noSuchGame', { game: args[0] }));
      if (ctx.display?.reducedMotion) return { lines: [line(span(msg(ctx.lang, 'gameNeedsMotion'), { c: 'meta' }))] };
      return { effect: 'play', game, lines: [] };
    },
  },
  {
    name: 'games', synopsis: 'games', pipe: 'source',
    summary: { nl: 'Toon de spellen', en: 'List the games' },
    description: {
      nl: 'Toont de spellen die je met play kunt starten. Klik een spel om het te starten.',
      en: 'Lists the games you can start with play. Click a game to start it.',
    },
    examples: ['games'],
    run: (ctx) => gamesList(ctx),
  },
  {
    // Easter egg: the degauss button of an old monitor.
    name: 'degauss', synopsis: 'degauss', pipe: 'none',
    summary: { nl: 'Demagnetiseer de beeldbuis', en: 'Degauss the picture tube' },
    description: {
      nl: 'De knop van een oude monitor: een dreun, het beeld trilt en komt tot rust. Zonder CRT-effecten of met verminderde beweging alleen het geluid.',
      en: 'The button on an old monitor: a thunk, the picture shudders and settles. With CRT effects off or reduced motion, only the sound.',
    },
    examples: ['degauss'],
    run(ctx) { return { effect: 'degauss', lines: [line(span(msg(ctx.lang, 'degaussed'), { c: 'meta' }))] }; },
  },
  // Easter egg: banging on the side of the set. The CRT layer decides what happens (a jolt, now and
  // then a rolling picture) and the terminal picks the message.
  // bang and klap are listed in help; whack, slap and mep stay hidden.
  ...['bang', 'klap', 'whack', 'slap', 'mep'].map((name) => ({
    name, synopsis: name, pipe: 'none', hidden: !['bang', 'klap'].includes(name),
    summary: { nl: 'Geef de monitor een klap', en: 'Bang on the side of the monitor' },
    description: {
      nl: 'Een klap op de kast: het beeld schokt en komt terug. Soms gaat het beeldrollen mis; een volgende klap helpt dan. Ook: drie keer klikken op de rand van het scherm, of je telefoon schudden nadat je bang of klap hebt getypt.',
      en: 'A hand on the side of the cabinet: the picture jolts and settles. Sometimes it starts to roll; another bang fixes that. Also: a triple click on the edge of the screen, or shaking your phone once you have typed bang.',
    },
    examples: [name],
    run() { return { effect: 'bang', lines: [] }; },
  })),
  {
    name: 'guru', synopsis: 'guru', pipe: 'none', hidden: true,
    summary: { nl: '', en: '' }, description: { nl: '', en: '' }, examples: [],
    run() { return { ...guruResult('guru', 'meditate'), lines: [] }; },
  },
  {
    name: 'ask', synopsis: 'ask <question> | ask --new', pipe: 'none',
    summary: { nl: 'Stel de TaktX Assistant een vraag', en: 'Ask the TaktX Assistant a question' },
    description: {
      nl: 'Stelt een vraag aan de TaktX Assistant, een AI-assistent namens TaktX (niet Eric zelf) die alleen de publieke inhoud van deze site gebruikt en zijn bronnen noemt. Een gewone vraag in de prompt werkt ook, zonder ask. Het antwoord komt live binnen; Esc of Ctrl+C stopt het. Vervolgvragen gaan door op hetzelfde gesprek; ask --new begint opnieuw. Het gesprek blijft alleen in dit tabblad en wordt niet op de server bewaard.',
      en: 'Asks the TaktX Assistant, an AI assistant on behalf of TaktX (not Eric himself) that only uses the public content of this site and names its sources. A plain question at the prompt works too, without ask. The answer streams in; Esc or Ctrl+C stops it. Follow-up questions continue the same conversation; ask --new starts over. The conversation stays in this tab only and is not stored on the server.',
    },
    optionHelp: [['--new', { nl: 'begin een nieuw gesprek', en: 'start a new conversation' }]],
    examples: ['ask Welke ervaring heeft Eric met BPMN?', 'What has TaktX done with agentic AI?', 'ask --new'],
    run(ctx, args) {
      // Normally handled by the engine before parsing (the question is taken verbatim).
      if (!args.length) return missing(ctx, this);
      return { effect: 'ask', question: args.join(' '), lines: [] };
    },
  },
  ...['match', 'opdracht'].map((name) => ({
    // The assignment check (ADR 0009): handled by the engine before parsing, like ask.
    name, synopsis: `${name} [text]`, pipe: 'none', hidden: name !== 'match',
    summary: { nl: 'Past jouw opdracht bij TaktX?', en: 'Does your assignment fit TaktX?' },
    description: {
      nl: 'Plak een opdrachtomschrijving of upload een bestand (.txt, .md, .docx of .pdf, of sleep het op de terminal). De TaktX Assistant vergelijkt de opdracht met het openbare portfolio en zegt eerlijk of en waar TaktX past: per eis en wens wat het portfolio laat zien, met bronnen, en wat er nog te bespreken is. Bij een (gedeeltelijke) match maak je er een printbaar profiel voor deze opdracht van, uit de openbare pagina’s. Het bestand wordt in je browser gelezen; alleen de tekst gaat, eenmalig, naar de assistent en wordt niet bewaard. Laat vertrouwelijke gegevens en namen van personen weg. Beschikbaarheid en tarieven bespreek je via contact.',
      en: 'Paste an assignment description or upload a file (.txt, .md, .docx or .pdf, or drop it on the terminal). The TaktX Assistant compares the assignment with the public portfolio and says honestly whether and where TaktX fits: for each requirement and wish what the portfolio shows, with sources, and what is left to discuss. For a (partial) match you can turn it into a printable profile for the assignment, from the public pages. The file is read in your browser; only the text goes, once, to the assistant and is not kept. Leave out confidential details and names of people. Availability and rates are for a conversation via contact.',
    },
    examples: ['match', 'opdracht'],
    run(ctx, args) { return { effect: 'match', text: args.join(' '), lines: [] }; },
  })),
  {
    // Voice (follow-up brief §5.2): the terminal's voice controller does the work and prints the
    // status; the engine only checks the words.
    name: 'voice', synopsis: 'voice [on|off]', pipe: 'none',
    summary: { nl: 'Stel je vraag met je stem', en: 'Ask your question by voice' },
    description: {
      nl: 'voice toont of spraak beschikbaar is en hoe het werkt. voice on start een gesprek met de TaktX Assistant: praat gewoon, een korte stilte rondt je vraag af, het antwoord wordt voorgelezen terwijl het verschijnt, en daarna luistert de terminal weer. Na een lange stilte pauzeert het gesprek; Esc of voice off stopt het. mute leest niet meer voor. Door het antwoord heen praten onderbreekt het. Er wordt niets opgenomen zonder dat je zelf start, en audio wordt niet bewaard. Is spraak niet beschikbaar, dan typ je je vraag gewoon.',
      en: 'voice shows whether voice is available and how it works. voice on starts a conversation with the TaktX Assistant: just talk, a short pause ends your question, the answer is read aloud as it appears, and then the terminal listens again. After a long silence the conversation pauses; Esc or voice off ends it. mute stops reading aloud. Talking over the answer interrupts it. Nothing is recorded unless you start it, and audio is not kept. If voice is not available, just type your question.',
    },
    optionHelp: [['on', { nl: 'start een gesprek', en: 'start a conversation' }], ['off', { nl: 'stop het gesprek: microfoon en geluid uit', en: 'end the conversation: microphone and sound off' }]],
    examples: ['voice', 'voice on', 'voice off', 'mute'],
    run(ctx, args) {
      if (args.length > 1 || (args.length && !['on', 'off'].includes(args[0].toLowerCase()))) return err(msg(ctx.lang, 'usage', { usage: this.synopsis }));
      return { effect: 'voice', voice: args.length ? args[0].toLowerCase() : 'status', lines: [] };
    },
  },
  {
    name: 'mute', synopsis: 'mute', pipe: 'none',
    summary: { nl: 'Stop en demp voorlezen', en: 'Stop and mute spoken answers' },
    description: {
      nl: 'Stopt een antwoord dat wordt voorgelezen en leest volgende antwoorden niet meer voor. De tekst blijft gewoon in de terminal. unmute zet voorlezen weer aan.',
      en: 'Stops an answer that is being read aloud and does not read later answers aloud. The text stays in the terminal as usual. unmute turns reading aloud back on.',
    },
    examples: ['mute', 'unmute'],
    run(ctx, args) { return args.length ? tooMany(ctx, this) : { effect: 'voice', voice: 'mute', lines: [] }; },
  },
  {
    name: 'unmute', synopsis: 'unmute', pipe: 'none',
    summary: { nl: 'Lees antwoorden op gesproken vragen weer voor', en: 'Read answers to spoken questions aloud again' },
    description: {
      nl: 'Zet voorlezen weer aan voor antwoorden op gesproken vragen (als de server een stem heeft voor de taal van het antwoord). Getypte vragen blijven stil.',
      en: 'Turns reading aloud back on for answers to spoken questions (if the server has a voice for the answer’s language). Typed questions stay silent.',
    },
    examples: ['unmute'],
    run(ctx, args) { return args.length ? tooMany(ctx, this) : { effect: 'voice', voice: 'unmute', lines: [] }; },
  },
];

const GAMES = ['shatter', 'touchdown'];
function gamesList(ctx) {
  return { lines: [
    ...GAMES.map((g) => line(span(`play ${g}`.padEnd(16), { c: 'strong', cmd: `play ${g}` }), span(msg(ctx.lang, `game_${g}`), { c: 'meta' }))),
    line(span(msg(ctx.lang, 'gamesHint'), { c: 'meta' })),
  ] };
}

/** Commands shown in help, man listings and completion (hidden easter eggs excluded). */
export const COMMANDS = DEFS.filter((d) => !d.hidden);
export const ALL_COMMANDS = DEFS;
export const COMMAND_NAMES = DEFS.map((d) => d.name);

/** Easter egg: the Amiga's Guru Meditation, for attempts to break the read-only terminal. */
export function guruResult(input, kind) {
  let h = 0x811c9dc5;
  for (const ch of input) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  const head = kind === 'crash' ? '8000000B' : kind === 'meditate' ? '00000000' : '81000005';
  return { effect: 'guru', guru: `#${head}.${h.toString(16).toUpperCase().padStart(8, '0')}` };
}
export const getCommand = (name) => DEFS.find((d) => d.name === name);

/** man page as lines. */
export function manPage(def, lang) {
  const h = (k) => line(span(msg(lang, k), { c: 'strong' }));
  const out = [h('manName'), line(`    ${def.name} — ${def.summary[lang]}`), line(''), h('manSynopsis'), line(`    ${def.synopsis}`), line(''), h('manDescription')];
  for (const w of wrap(def.description[lang], 72)) out.push(line(`    ${w}`));
  if (def.optionHelp?.length) {
    out.push(line(''), h('manOptions'));
    for (const [flag, text] of def.optionHelp) out.push(line(`    ${flag.padEnd(8)}${text[lang]}`));
  }
  if (def.examples?.length) {
    out.push(line(''), h('manExamples'));
    for (const ex of def.examples) out.push(line(span('    '), span(ex, { cmd: ex, c: 'cmd' })));
  }
  return out;
}

function wrap(text, width) {
  const words = text.split(' '); const out = []; let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > width) { out.push(cur); cur = w; } else cur = (cur + ' ' + w).trim();
  }
  if (cur) out.push(cur);
  return out;
}
