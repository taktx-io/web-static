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

test('commands for later phases and the assistant answer honestly, without calling anything', () => {
  for (const c of ['view x.jpg', 'display', 'reboot']) assert.match(text(run(c))[0], /later version/, c);
  const ask = run('ask What is Flow?');
  assert.equal(ask.effect, 'ask');
  assert.match(text(ask)[0], /not available yet/);
  assert.equal(run('Wat doet TaktX precies?').kind, 'question');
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
  for (const c of ['cat /etc/passwd', 'cat ../../../etc/passwd', 'ls /proc', 'cat ~/.env', 'cat package.json', 'grep secret /etc']) {
    const r = run(c);
    assert.ok(r.error && !r.open, c);
  }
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
