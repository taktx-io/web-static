import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Vfs } from '../../site/lib/vfs.mjs';
import { commandTarget } from '../../site/lib/links.mjs';

const doc = (path, order = 100) => ({ path, title: path, order });
const vfs = new Vfs({ lang: 'en', docs: [
  doc('README.md', 0), doc('about.md', 50), doc('contact.md', 70), doc('help.md', 90),
  doc('expertise/README.md', 10), doc('expertise/b.md', 20), doc('expertise/a.md', 10),
  doc('products/README.md', 30), doc('products/flow/README.md', 10), doc('products/babbl/README.md', 20),
] });

test('directories are implied by document paths', () => {
  assert.ok(vfs.isDir(''));
  assert.ok(vfs.isDir('products/flow/'));
  assert.ok(!vfs.isDir('products/vroemmm/'));
  assert.ok(vfs.isFile('expertise/a.md'));
});

test('lookup distinguishes files, directories and missing paths', () => {
  assert.deepEqual(vfs.lookup('products', ''), { kind: 'dir', vpath: 'products/' });
  assert.deepEqual(vfs.lookup('products/', ''), { kind: 'dir', vpath: 'products/' });
  assert.deepEqual(vfs.lookup('flow', 'products/'), { kind: 'dir', vpath: 'products/flow/' });
  assert.deepEqual(vfs.lookup('../about.md', 'products/'), { kind: 'file', vpath: 'about.md' });
  assert.deepEqual(vfs.lookup('help', ''), { kind: 'file', vpath: 'help.md' });
  assert.equal(vfs.lookup('nope.md', '').kind, 'missing');
  assert.equal(vfs.lookup('about.md/', '').kind, 'missing');
  assert.equal(vfs.lookup('../../etc/passwd', '').kind, 'missing');
});

test('children: directories first, then files, by order', () => {
  assert.deepEqual(vfs.children('expertise/'), ['expertise/a.md', 'expertise/README.md', 'expertise/b.md']);
  assert.deepEqual(vfs.children('products/'), ['products/flow/', 'products/babbl/', 'products/README.md']);
  assert.deepEqual(vfs.children('').slice(0, 2), ['expertise/', 'products/']);
});

test('commandTarget maps navigation commands to documents', () => {
  assert.equal(commandTarget('ls products', vfs).url, '/en/products/');
  assert.equal(commandTarget('cd ~/products/flow', vfs).vpath, 'products/flow/README.md');
  assert.equal(commandTarget('cat ../about.md', vfs, 'expertise/').url, '/en/about/');
  assert.equal(commandTarget('cat expertise/a.md', vfs).url, '/en/expertise/a/');
  assert.equal(commandTarget('whoami', vfs).vpath, 'about.md');
  assert.equal(commandTarget('contact', vfs).vpath, 'contact.md');
  assert.equal(commandTarget('help', vfs).vpath, 'help.md');
  assert.equal(commandTarget('ls -la products', vfs).url, '/en/products/');
  assert.equal(commandTarget('cd', vfs, 'products/').url, '/en/');
});

test('commandTarget refuses what it cannot show', () => {
  assert.equal(commandTarget('cat products', vfs), null);
  assert.equal(commandTarget('cat missing.md', vfs), null);
  assert.equal(commandTarget('git status', vfs), null);
  assert.equal(commandTarget('rm -rf /', vfs), null);
  assert.equal(commandTarget('', vfs), null);
  assert.equal(commandTarget('whoami --verbose extra', vfs), null);
});
