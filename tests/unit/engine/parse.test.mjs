import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tokenize, parse, parseOptions, ParseError, MAX_INPUT } from '../../../site/web/engine/parse.mjs';

const code = (fn) => { try { fn(); } catch (e) { return e instanceof ParseError ? e.code : 'other'; } return null; };

test('words, whitespace and quotes', () => {
  assert.deepEqual(tokenize('  ls   -l  products '), ['ls', '-l', 'products']);
  assert.deepEqual(tokenize(`grep "event driven" 'a b'`), ['grep', 'event driven', 'a b']);
  assert.deepEqual(tokenize('grep "say \\"hi\\""'), ['grep', 'say "hi"']);
  assert.deepEqual(tokenize("grep it\\'s"), ['grep', "it's"]);
  assert.deepEqual(tokenize('find -name "*.md"'), ['find', '-name', '*.md']);
  assert.deepEqual(tokenize('a"b c"d'), ['ab cd']);
  assert.deepEqual(tokenize(''), []);
});

test('pipes split into stages', () => {
  assert.deepEqual(parse('ls products | grep a'), [{ name: 'ls', args: ['products'] }, { name: 'grep', args: ['a'] }]);
  assert.deepEqual(parse('grep "a|b"'), [{ name: 'grep', args: ['a|b'] }]);
  assert.deepEqual(parse('   '), []);
});

test('shell syntax is refused, not passed on', () => {
  for (const s of ['ls; rm x', 'ls && pwd', 'ls > out', 'cat < x', 'echo `id`', 'echo $(id)', 'echo $HOME', 'ls &', 'a || b', '(ls)']) {
    assert.ok(['unsupported', 'syntax'].includes(code(() => parse(s))), s);
  }
});

test('malformed input gives specific errors', () => {
  assert.equal(code(() => parse('grep "open')), 'unclosedQuote');
  assert.equal(code(() => parse("grep 'open")), 'unclosedQuote');
  assert.equal(code(() => parse('ls |')), 'syntax');
  assert.equal(code(() => parse('| ls')), 'syntax');
  assert.equal(code(() => parse('ls | | ls')), 'syntax');
  assert.equal(code(() => parse('ls | grep a | grep b | wc')), 'tooManyStages');
  assert.equal(code(() => parse('x'.repeat(MAX_INPUT + 1))), 'tooLong');
  assert.equal(code(() => parse('ls \\')), 'syntax');
});

test('parseOptions: combined, valued, long, end of options, unknown', () => {
  const r = parseOptions(['-la', 'x'], { flags: 'la' });
  assert.deepEqual([...r.flags].sort(), ['a', 'l']);
  assert.deepEqual(r.operands, ['x']);
  assert.equal(parseOptions(['-n', '5', 'f'], { valued: { n: 'number' } }).values.n, 5);
  assert.equal(parseOptions(['-n5'], { valued: { n: 'number' } }).values.n, 5);
  assert.equal(parseOptions(['-name', '*.md'], { valued: { name: 'string' } }).values.name, '*.md');
  assert.ok(parseOptions(['--color'], { long: ['color'] }).flags.has('color'));
  assert.deepEqual(parseOptions(['--', '-l'], { flags: 'l' }).operands, ['-l']);
  assert.deepEqual(parseOptions(['-x'], { flags: 'l' }), { error: 'unknownOption', option: '-x' });
  assert.deepEqual(parseOptions(['--verbose'], {}), { error: 'unknownOption', option: '--verbose' });
  assert.deepEqual(parseOptions(['-n'], { valued: { n: 'number' } }), { error: 'missingValue', option: '-n' });
  assert.deepEqual(parseOptions(['-n', 'abc'], { valued: { n: 'number' } }), { error: 'badValue', option: '-n' });
  assert.deepEqual(parseOptions(['-n', '99999'], { valued: { n: 'number' } }), { error: 'badValue', option: '-n' });
  assert.deepEqual(parseOptions(['-'], {}).operands, ['-']);
});
