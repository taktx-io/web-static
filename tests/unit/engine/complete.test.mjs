import { test } from 'node:test';
import assert from 'node:assert/strict';
import { complete } from '../../../site/web/engine/complete.mjs';
import { vfs } from './fixture.mjs';

const c = (input, cwd = '', caret = input.length) => complete(input, caret, { vfs, cwd });

test('completes command names', () => {
  assert.deepEqual(c('wh'), { value: 'whoami ', caret: 7, options: [] });
  const r = c('c');
  assert.equal(r.value, 'c');
  assert.deepEqual(r.options.sort(), ['cat', 'cd', 'clear', 'contact']);
  assert.deepEqual(c('gu'), { value: 'gu', caret: 2, options: [] }, 'hidden commands are not offered');
});

test('completes paths relative to cwd, directories end in /', () => {
  assert.deepEqual(c('cd pr'), { value: 'cd products/', caret: 12, options: [] });
  assert.equal(c('cat expertise/s').value, 'cat expertise/software-architecture.md ');
  assert.equal(c('cat ab').value, 'cat about.md ');
  assert.equal(c('cat ../ab', 'products/').value, 'cat ../about.md ');
  assert.deepEqual(c('ls products/').options, ['flow/', 'babbl/', 'README.md']);
  assert.equal(c('view products/babbl/ph').value, 'view products/babbl/photo.jpg ');
  assert.equal(c('cat EXP').value, 'cat expertise/', 'falls back to case-insensitive');
});

test('completes options and man topics', () => {
  assert.deepEqual(c('ls -').options, ['-l', '-a', '-la']);
  assert.equal(c('view x --c').value, 'view x --color ');
  assert.equal(c('man fl').value, 'man flow ');
});

test('completes after a pipe and in the middle of a line', () => {
  assert.equal(c('ls | gr').value, 'ls | grep ');
  const mid = complete('cat ab | wc', 6, { vfs, cwd: '' });
  assert.equal(mid.value, 'cat about.md | wc');
});

test('nothing to complete leaves the input alone', () => {
  assert.deepEqual(c('zz'), { value: 'zz', caret: 2, options: [] });
  assert.deepEqual(c('cat nope/x'), { value: 'cat nope/x', caret: 10, options: [] });
  assert.deepEqual(c('git st'), { value: 'git st', caret: 6, options: [] });
});
