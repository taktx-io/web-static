// The private-data check itself, with made-up data only (the real values are only stored as hashes).
import test from 'node:test';
import assert from 'node:assert/strict';
import { privateFindings } from '../../tools/private-check.mjs';

test('private-data check: phone numbers and e-mail addresses other than the business one are found', () => {
  assert.deepEqual(privateFindings('Contact: eric.hendriks@taktx.io, or the contact page.'), []);
  assert.equal(privateFindings('Call 06-12345678 today').length, 1);
  assert.equal(privateFindings('Call +31 6 12 34 56 78').length, 1);
  assert.equal(privateFindings('mail someone@example.com').length, 1);
  assert.deepEqual(privateFindings('TaktX Flow runs on Kafka since 2025; BPMN 2.0.'), []);
});
