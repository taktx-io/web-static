import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vpathToUrl, urlToVpath, resolvePath, tildePath, displayName, dirOf, baseName } from '../../site/lib/routes.mjs';

test('vpathToUrl maps documents and directories per language', () => {
  assert.equal(vpathToUrl('README.md', 'nl'), '/');
  assert.equal(vpathToUrl('README.md', 'en'), '/en/');
  assert.equal(vpathToUrl('expertise/README.md', 'nl'), '/expertise/');
  assert.equal(vpathToUrl('expertise/', 'en'), '/en/expertise/');
  assert.equal(vpathToUrl('expertise/software-architecture.md', 'nl'), '/expertise/software-architecture/');
  assert.equal(vpathToUrl('products/flow/README.md', 'en'), '/en/products/flow/');
  assert.equal(vpathToUrl('', 'nl'), '/');
  assert.equal(vpathToUrl('help.md', 'en'), '/en/help/');
  assert.throws(() => vpathToUrl('logo.png', 'nl'));
});

test('urlToVpath gives the candidates a URL can name', () => {
  assert.deepEqual(urlToVpath('/'), { lang: 'nl', candidates: ['README.md'] });
  assert.deepEqual(urlToVpath('/en/'), { lang: 'en', candidates: ['README.md'] });
  assert.deepEqual(urlToVpath('/en/about/?x=1#y'), { lang: 'en', candidates: ['about/README.md', 'about.md'] });
  assert.deepEqual(urlToVpath('/products/flow'), { lang: 'nl', candidates: ['products/flow/README.md', 'products/flow.md'] });
  assert.equal(urlToVpath('relative'), null);
});

test('resolvePath normalises inside the virtual root', () => {
  assert.equal(resolvePath('products', ''), 'products');
  assert.equal(resolvePath('products/', ''), 'products/');
  assert.equal(resolvePath('..', 'products/flow/'), 'products/');
  assert.equal(resolvePath('../babbl/README.md', 'products/flow/'), 'products/babbl/README.md');
  assert.equal(resolvePath('~', 'products/'), '');
  assert.equal(resolvePath('~/expertise', 'products/'), 'expertise');
  assert.equal(resolvePath('/about.md', 'products/'), 'about.md');
  assert.equal(resolvePath('.', 'products/'), 'products/');
  assert.equal(resolvePath('', 'products/'), 'products/');
  assert.equal(resolvePath('./a//b/./c.md', ''), 'a/b/c.md');
});

test('resolvePath never escapes the root', () => {
  assert.equal(resolvePath('../../..', 'expertise/'), '');
  assert.equal(resolvePath('../../../etc/passwd', ''), 'etc/passwd');
  assert.equal(resolvePath('/../../x.md', ''), 'x.md');
});

test('path helpers', () => {
  assert.equal(tildePath(''), '~');
  assert.equal(tildePath('products/flow/'), '~/products/flow');
  assert.equal(displayName('help.md'), 'help');
  assert.equal(displayName('expertise/technical-advisory.md'), 'technical-advisory.md');
  assert.equal(dirOf('products/flow/README.md'), 'products/flow/');
  assert.equal(dirOf('products/flow/'), 'products/');
  assert.equal(dirOf('about.md'), '');
  assert.equal(baseName('products/flow/'), 'flow/');
});
