import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../../../site/web/engine/router.mjs';

test('known commands are always commands, even with bad arguments', () => {
  for (const s of ['ls', 'ls -z', 'cat', 'grep "unclosed', 'help me please with something', 'ask', 'man'])
    assert.equal(classify(s).kind, 'command', s);
});

test('natural-language questions go to the assistant', () => {
  for (const s of [
    'Wat heeft TaktX met agentic AI gedaan?',
    'Welke ervaring heeft Eric met event-driven systemen',
    'What does TaktX do?',
    'how does Flow scale on Kafka',
    'Tell me about the products of this studio please',
  ]) assert.equal(classify(s).kind, 'question', s);
});

test('command-like unknown input is "not found", never a question', () => {
  for (const s of ['rm -rf /', 'sudo ls', ':(){ :|:& };:', '\\rm', '\\rm -rf ~', '/bin/rm x', 'command rm x', "'rm' -rf /", 'env sudo ls', '/usr/sbin/shutdown now']) assert.equal(classify(s).kind, 'destructive', s);
  for (const s of ['git status', 'vim about.md', 'curl https://example.org', 'echo $HOME', 'python3', 'npm install --save x', 'cat2 file.md'])
    assert.equal(classify(s).kind, 'notFound', s);
  assert.equal(classify('git status').name, 'git');
  assert.equal(classify('git status').maybeQuestion, false);
  assert.equal(classify('').kind, 'empty');
  assert.equal(classify('   ').kind, 'empty');
});
