// Interference (web/crt/interference.mjs): rare, and the kinds by weight.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nextDelay, pickKind, KINDS } from '../../site/web/crt/interference.mjs';

test('the next disturbance is 40 to 110 seconds away', () => {
  assert.equal(nextDelay(() => 0), 40_000);
  assert.equal(nextDelay(() => 0.999999) < 110_000, true);
});

test('kinds by weight: tear most often, band least', () => {
  assert.equal(pickKind(() => 0), 'tear');
  assert.equal(pickKind(() => 0.45), 'snow');
  assert.equal(pickKind(() => 0.75), 'dip');
  assert.equal(pickKind(() => 0.95), 'band');
  assert.deepEqual(KINDS, ['tear', 'snow', 'dip', 'band']);
});
