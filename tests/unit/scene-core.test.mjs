// The stage's logic in the browser (ADR 0010): cues wait for their position, a stopped answer drops
// the rest, at most three items and one focus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSceneState, createCueQueue, MAX } from '../../site/web/ui/scene-core.mjs';

test('show, focus, remove and clear', () => {
  const s = createSceneState();
  s.set(['product:flow']);
  assert.ok(s.apply({ op: 'show', id: 'chart:a' }));
  assert.ok(!s.apply({ op: 'show', id: 'chart:a' }), 'showing twice changes nothing');
  s.apply({ op: 'focus', id: 'chart:a', part: '2' });
  assert.deepEqual(s.focus, { id: 'chart:a', part: '2' });
  s.apply({ op: 'focus', id: 'diagram:b', part: 'kafka' });
  assert.deepEqual(s.items, ['product:flow', 'chart:a', 'diagram:b'], 'focus shows an item that is not on the stage');
  assert.deepEqual(s.focus, { id: 'diagram:b', part: 'kafka' }, 'one focus at a time');
  s.apply({ op: 'remove', id: 'diagram:b' });
  assert.equal(s.focus, null, 'the focus leaves with its item');
  s.apply({ op: 'clear' });
  assert.deepEqual(s.items, []);
  assert.ok(!s.apply({ op: 'explode', id: 'x' }) && !s.apply(null) && !s.apply({ op: 'show' }));
});

test('at most three items: the oldest leaves', () => {
  const s = createSceneState();
  for (const id of ['a', 'b', 'c', 'd']) s.apply({ op: 'show', id });
  assert.equal(MAX, 3);
  assert.deepEqual(s.items, ['b', 'c', 'd']);
  s.set(['1', '2', '3', '4', '5']);
  assert.deepEqual(s.items, ['3', '4', '5']);
});

test('items the browser catalogue does not have are ignored', () => {
  const s = createSceneState({ valid: (id) => id !== 'product:gone' });
  s.apply({ op: 'show', id: 'product:gone' });
  s.set(['product:gone', 'product:flow']);
  assert.deepEqual(s.items, ['product:flow']);
});

test('cues wait for their position; a stopped answer drops the rest', () => {
  const q = createCueQueue();
  q.add({ op: 'show', id: 'a', at: 0 }); q.add({ op: 'focus', id: 'a', part: '1', at: 40 }); q.add({ op: 'show', id: 'b', at: 90 });
  q.add({ op: 'show', id: 'x', at: -1 }); q.add({ op: 'show', id: 'y' });
  assert.deepEqual(q.due(10).map((c) => c.id), ['a']);
  assert.deepEqual(q.due(39), []);
  assert.deepEqual(q.due(40).map((c) => c.op), ['focus'], 'exactly at the position');
  assert.equal(q.drop(), 1);
  assert.deepEqual(q.due(1000), [], 'nothing after stop');
});

test('snapshot keeps items and focus for showing the answer again', () => {
  const s = createSceneState();
  s.apply({ op: 'focus', id: 'diagram:b', part: 'kafka' });
  const snap = s.snapshot();
  const t = createSceneState(); t.set(snap.items, snap.focus);
  assert.deepEqual(t.snapshot(), { items: ['diagram:b'], focus: { id: 'diagram:b', part: 'kafka' } });
});
