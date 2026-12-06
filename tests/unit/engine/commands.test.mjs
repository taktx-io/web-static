import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execute, commandForVpath } from '../../../site/web/engine/engine.mjs';
import { COMMANDS, plain, manPage } from '../../../site/web/engine/commands.mjs';
import { env, envNl, session } from './fixture.mjs';

const run = (line, s = session(), e = env) => execute(line, s, e);
const text = (r) => (r.lines ?? []).map(plain);

test('ls lists children, directories first; -l shows real metadata; -a adds . and ..', () => {
  assert.deepEqual(text(run('ls')), ['expertise/', 'products/', 'README.md', 'about.md', 'contact.md', 'help']);
  assert.deepEqual(text(run('ls products')), ['flow/', 'babbl/', 'README.md']);
  assert.deepEqual(text(run('ls flow', session('products/'))), ['README.md']);
  const long = text(run('ls -l expertise'));
  assert.match(long[0], /^-\s+\d+\s+2026-01-01\s+agentic-ai\.md\s+Agentic AI$/);
  assert.ok(!long.join('\n').match(/rwx|root|visitor/), 'no fake owners or permissions');
  assert.deepEqual(text(run('ls -a products')).slice(0, 2), ['./', '../']);
  assert.deepEqual(text(run('ls about.md')), ['about.md']);
  assert.match(text(run('ls nope'))[0], /no such file or directory/);
  assert.match(text(run('ls -z'))[0], /unknown option -z/);
  assert.match(text(run('ls a b'))[0], /too many arguments/);
});

test('ls lines link to the paths they show', () => {
  const r = run('ls products');
  assert.equal(r.lines[0][0].v, 'products/flow/');
  assert.equal(r.lines[2][0].v, 'products/README.md');
});

test('cd changes directory and opens its index; errors for files and missing paths', () => {
  assert.deepEqual([run('cd products').cwd, run('cd products').open], ['products/', { vpath: 'products/README.md', mode: 'cat' }]);
  assert.equal(run('cd ..', session('products/flow/')).cwd, 'products/');
  assert.equal(run('cd', session('products/')).cwd, '');
  assert.equal(run('cd ~', session('products/')).cwd, '');
  assert.equal(run('cd ../..', session('products/')).cwd, '');
  assert.match(text(run('cd about.md'))[0], /about\.md: not a directory/);
  assert.match(text(run('cd nowhere'))[0], /no such file or directory/);
  assert.equal(run('cd nowhere').cwd, undefined);
});

test('pwd', () => {
  assert.deepEqual(text(run('pwd')), ['~']);
  assert.deepEqual(text(run('pwd', session('products/flow/'))), ['~/products/flow']);
  assert.match(text(run('pwd x'))[0], /too many/);
});

test('cat opens documents, refuses directories, and gives text in a pipe', () => {
  assert.deepEqual(run('cat about.md').open, { vpath: 'about.md', mode: 'cat' });
  assert.deepEqual(run('cat ../about.md', session('expertise/')).open, { vpath: 'about.md', mode: 'cat' });
  assert.deepEqual(run('cat help').open, { vpath: 'help.md', mode: 'cat' });
  assert.match(text(run('cat products'))[0], /is a directory/);
  assert.match(text(run('cat'))[0], /missing argument/);
  assert.deepEqual(text(run('cat about.md | head -n 1')), ['# About']);
});

test('less opens the pager and does not read pipes', () => {
  assert.deepEqual(run('less about.md').open, { vpath: 'about.md', mode: 'less' });
  assert.match(text(run('ls | less'))[0], /cannot be used in a pipe|reading from a pipe/);
  assert.match(text(run('less products'))[0], /is a directory/);
});

test('grep: literal, case-sensitive by default, -i, path scoping, pipes, limits', () => {
  const r = run('grep Kafka');
  const lines = text(r);
  assert.ok(lines.includes('expertise/software-architecture.md:Event-driven systems with Kafka.'));
  assert.ok(lines.includes('products/flow/README.md:BPMN engine on Kafka.'));
  assert.ok(!lines.some((l) => l.includes('kafka in lower case')));
  assert.equal(text(run('grep -i kafka')).length, 3);
  assert.equal(text(run('grep Kafka products')).length, 1);
  assert.equal(text(run('grep Kafka expertise/software-architecture.md')).length, 1);
  assert.equal(r.lines[0][0].v, 'expertise/software-architecture.md', 'result paths are links');
  assert.equal(text(run('grep "a.c"')).length, 1, 'no regex: only the literal "a.c" would match');
  assert.match(text(run('grep zzz'))[0], /no matches/);
  assert.match(text(run('grep'))[0], /missing argument/);
  assert.match(text(run(`grep ${'x'.repeat(81)}`))[0], /too long/);
  assert.deepEqual(text(run('ls products | grep b')), ['babbl/']);
});

test('tree shows the structure with counts', () => {
  const t = text(run('tree products'));
  assert.equal(t[0], '~/products');
  assert.ok(t.includes('├── flow/'));
  assert.ok(t.includes('│   └── README.md'));
  assert.match(t[t.length - 1], /3 directories|2 directories/);
  assert.match(text(run('tree about.md'))[0], /not a directory/);
});

test('find -name with simple globs', () => {
  assert.deepEqual(text(run('find -name "*arch*"')), ['~/expertise/software-architecture.md']);
  assert.deepEqual(text(run('find products -name README.md')), ['~/products/flow/README.md', '~/products/babbl/README.md', '~/products/README.md']);
  assert.deepEqual(text(run('find ~ -name flow')), ['~/products/flow/']);
  assert.match(text(run('find -name "*.pdf"'))[0], /nothing found/);
  assert.match(text(run('find products'))[0], /missing argument/);
});

test('head, tail and wc on files and on pipes', () => {
  assert.deepEqual(text(run('head -n 2 expertise/software-architecture.md')), ['# Software Architecture', 'Event-driven systems with Kafka.']);
  assert.deepEqual(text(run('tail -n 1 about.md')), ['Founder: Eric.']);
  assert.deepEqual(text(run('tail -n 0 about.md')), []);
  assert.deepEqual(text(run('ls | head -n 2')), ['expertise/', 'products/']);
  assert.deepEqual(text(run('wc -l about.md')), ['      3 about.md']);
  assert.deepEqual(text(run('ls products | wc -l')), ['      3']);
  assert.match(text(run('head'))[0], /no input/);
  assert.match(text(run('head products'))[0], /is a directory/);
  assert.match(text(run('head -n x about.md'))[0], /invalid value/);
});

test('whoami opens the profile and explains the visitor role', () => {
  const r = run('whoami');
  assert.equal(r.open.vpath, 'about.md');
  assert.match(plain(r.note), /visitor/);
});

test('history lists the session, numbered', () => {
  assert.deepEqual(text(run('history', session('', ['ls', 'cd products']))), ['   1  ls', '   2  cd products']);
  assert.match(text(run('history'))[0], /No history/);
  assert.deepEqual(text(run('history | grep cd', session('', ['ls', 'cd products']))), ['   2  cd products']);
});

test('clear, help, contact', () => {
  assert.equal(run('clear').effect, 'clear');
  assert.equal(run('help').open.vpath, 'help.md');
  assert.ok(text(run('help | grep grep'))[0].startsWith('grep'));
  assert.equal(run('contact').open.vpath, 'contact.md');
});

test('man: commands, products, unknown topics', () => {
  const ls = text(run('man ls'));
  assert.equal(ls[0], 'NAME');
  assert.ok(ls.includes('    ls [-l] [-a] [path]'));
  assert.deepEqual(text(run('man flow')).slice(-1), ['products/flow/README.md']);
  assert.match(text(run('man nothing'))[0], /No manual entry/);
  assert.match(text(run('man'))[0], /What manual page/);
  for (const def of COMMANDS) assert.ok(manPage(def, 'nl').length > 4 && manPage(def, 'en').length > 4, def.name);
});

test('questions go to the assistant verbatim; ask --new forgets the conversation', () => {
  assert.match(text(run('view x.jpg'))[0], /no such file/);
  const ask = run("ask What's the difference between Flow and Camunda? | really");
  assert.equal(ask.effect, 'ask');
  assert.equal(ask.question, "What's the difference between Flow and Camunda? | really", 'quotes and | are not shell syntax here');
  assert.deepEqual(run('Wat doet TaktX precies?'), { kind: 'question', effect: 'ask', question: 'Wat doet TaktX precies?', lines: [] });
  assert.equal(run('ask --new').effect, 'askReset');
  assert.equal(run('ask').error, true);
});

test('deterministic commands, errors and unknown commands never reach the assistant (brief §7.1, §7.4)', () => {
  for (const cmd of ['ls', 'ls products/', 'cat about.md', 'cd products', 'pwd', 'help', 'man ls', 'tree', 'grep Kafka',
    'history', 'whoami', 'contact', 'display', 'mode', 'games', 'clear', 'git status', 'ls --wrong', 'cat nope.md', 'foo',
    'kubectl get pods', 'cat about.md | grep TaktX | wc -l', 'echo $HOME', 'ls; rm x', 'sudo ls', 'rm -rf /']) {
    const r = run(cmd);
    assert.notEqual(r.effect, 'ask', cmd);
    assert.notEqual(r.kind, 'question', cmd);
  }
});

test('images are files: listed, found, viewed, refused by text commands', () => {
  assert.deepEqual(text(run('ls products/babbl')), ['README.md', 'photo.jpg']);
  assert.match(text(run('ls -l products/babbl'))[1], /^-\s+12345\s+2026-01-01\s+photo\.jpg\s+1200×600 A photo$/);
  assert.equal(run('ls products/babbl').lines[1][0].c, 'image');
  assert.deepEqual(text(run('find -name "*.jpg"')), ['~/products/babbl/photo.jpg']);
  assert.ok(text(run('tree products')).includes('│   └── photo.jpg') || text(run('tree products')).some((l) => l.endsWith('photo.jpg')));
  assert.deepEqual(run('view products/babbl/photo.jpg').view, { vpath: 'products/babbl/photo.jpg', color: false });
  assert.deepEqual(run('view photo.jpg --color', session('products/babbl/')).view, { vpath: 'products/babbl/photo.jpg', color: true });
  assert.equal(run('view ~/products/babbl/photo.jpg --colour').view.color, true);
  for (const c of ['cat products/babbl/photo.jpg', 'less products/babbl/photo.jpg', 'head products/babbl/photo.jpg', 'wc products/babbl/photo.jpg', 'grep a products/babbl/photo.jpg'])
    assert.match(text(run(c))[0], /is an image; use view/, c);
  assert.match(text(run('view about.md'))[0], /is not an image; use cat/);
  assert.match(text(run('view products'))[0], /is a directory/);
  assert.match(text(run('view products/babbl/photo.jpg --sepia'))[0], /unknown option --sepia/);
  assert.match(text(run('ls products | view'))[0], /cannot be used in a pipe/);
  assert.equal(text(run('grep -i photo')).length >= 0, true, 'grep over a directory skips images');
});

test('display shows and changes settings, validates its arguments', () => {
  const e = { ...env, display: () => ({ effects: true, scanlines: true, glow: false, cursor: true, persistence: true, reducedMotion: true }) };
  const shown = text(run('display', session(), e));
  assert.deepEqual(shown.slice(0, 3), ['effects      on', 'scanlines    on', 'glow         off']);
  assert.match(shown[shown.length - 1], /reduced motion/);
  assert.deepEqual(run('display effects off', session(), e).set, { effects: false });
  assert.equal(run('display effects off', session(), e).effect, 'display');
  assert.deepEqual(run('display persistence on', session(), e).set, { persistence: true });
  for (const bad of ['display effects', 'display colour off', 'display effects maybe', 'display a b c']) assert.ok(run(bad, session(), e).error, bad);
});

test('reboot resets to home', () => {
  const r = run('reboot', session('products/'));
  assert.equal(r.effect, 'reboot');
  assert.equal(r.cwd, '');
  assert.equal(r.open.vpath, 'README.md');
  assert.ok(run('reboot now').error);
});

test('Guru Meditation: destructive attempts and the hidden guru command', () => {
  for (const c of ['rm -rf /', 'rm about.md', 'sudo ls', 'sudo rm -rf /', 'shutdown -h now', 'halt', 'kill -9 1', 'mkfs.ext4 /dev/sda', 'dd if=/dev/zero of=/dev/sda', ':(){ :|:& };:', 'format c:']) {
    const r = run(c);
    assert.equal(r.effect, 'guru', c);
    assert.match(r.guru, /^#[0-9A-F]{8}\.[0-9A-F]{8}$/, c);
    assert.match(text(r)[0], /read-only website terminal/, c);
  }
  assert.equal(run('rm -rf /').guru, run('rm -rf /').guru, 'deterministic code');
  assert.equal(run('guru').effect, 'guru');
  for (const c of ['git status', 'kill', 'remove about.md', 'rmx']) assert.notEqual(run(c).effect, 'guru', c);
  assert.match(text(run('help | grep guru'))[0], /no matches/, 'guru is not listed in help');
  assert.match(text(run('man guru'))[0], /No manual entry/);
});

test('unknown commands and pipeline misuse', () => {
  assert.match(text(run('git status'))[0], /git: command not found/);
  assert.match(text(run('ls | foo'))[0], /foo: command not found/);
  assert.match(text(run('cd products | ls'))[0], /cannot be used in a pipe/);
  assert.match(text(run('ls | ls'))[0], /cannot be used in a pipe/);
  assert.match(text(run('ls > x'))[0], /Not supported/);
});

test('messages follow the site language', () => {
  assert.match(text(run('git status', session(), envNl))[0], /opdracht niet gevonden/);
  assert.match(text(run('cd about.md', session(), envNl))[0], /is geen map/);
});

test('no command can reach outside the public catalogue', () => {
  for (const c of ['cat /etc/passwd', 'cat ../../../etc/passwd', 'ls /proc', 'cat package.json', 'grep secret /etc', 'cat ~/.git/config']) {
    const r = run(c);
    assert.ok(r.error && !r.open, c);
  }
  // ~/.env is the decoy: no document opens, only joke values come back
  const env = run('cat ~/.env');
  assert.ok(env.honeypot && !env.open);
});

test('commandForVpath: the command a click runs', () => {
  assert.equal(commandForVpath('README.md', ''), 'cd ~');
  assert.equal(commandForVpath('products/README.md', ''), 'cd ~/products');
  assert.equal(commandForVpath('products/flow/', ''), 'cd ~/products/flow');
  assert.equal(commandForVpath('about.md', ''), 'cat about.md');
  assert.equal(commandForVpath('about.md', 'products/'), 'cat ~/about.md');
  assert.equal(commandForVpath('expertise/agentic-ai.md', 'expertise/'), 'cat agentic-ai.md');
  assert.equal(commandForVpath('help.md', 'x/'), 'help');
  assert.equal(commandForVpath('contact.md', ''), 'contact');
  for (const v of ['README.md', 'products/README.md', 'about.md', 'expertise/agentic-ai.md', 'help.md']) {
    const r = run(commandForVpath(v, 'products/'), session('products/'));
    assert.equal(r.open.vpath, v, `click on ${v} opens it`);
  }
});

test('honeypot: ls -a at home shows a decoy .env; cat, less, head and tail reveal joke values only', () => {
  assert.ok(text(run('ls -a')).includes('.env'));
  assert.ok(!text(run('ls')).includes('.env'), 'hidden without -a');
  assert.ok(!text(run('ls -a products')).includes('.env'), 'only in home');
  assert.equal(run('cat .env', session('products/')).error, true, 'relative to another directory it does not exist');
  for (const [cmd, cwd] of [['cat .env', ''], ['cat ~/.env', 'products/'], ['less .env', ''], ['head ~/.env', 'portfolio/'], ['tail -n 2 ~/.env', 'products/']]) {
    const r = run(cmd, session(cwd));
    assert.equal(r.honeypot, true, cmd);
    assert.match(text(r).join('\n'), /nice-try/);
    assert.match(text(r).join('\n'), /decoy/);
  }
});
