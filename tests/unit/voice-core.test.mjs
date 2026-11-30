import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceMachine, toPcm16, recogniseLanguage } from '../../site/web/ui/voice-core.mjs';

test('voice state machine: the push-to-talk path, start to spoken answer', () => {
  const m = createVoiceMachine({ available: true });
  const seen = []; m.on((s) => seen.push(s));
  for (const e of ['start', 'granted', 'stop', 'heard', 'submit', 'speak', 'done']) assert.ok(m.send(e), e);
  assert.deepEqual(seen, ['permission', 'listening', 'transcribing', 'review', 'generating', 'speaking', 'off']);
});

test('voice state machine: unavailable stays unavailable; denied permission is an error, not a recording', () => {
  const u = createVoiceMachine({ available: false });
  assert.equal(u.send('start'), false);
  assert.equal(u.state, 'unavailable');
  const m = createVoiceMachine({ available: true });
  m.send('start'); m.send('denied');
  assert.equal(m.state, 'error');
  assert.equal(m.capturing, false);
  m.send('start'); assert.equal(m.state, 'permission', 'a new attempt asks again');
});

test('voice state machine: cancel and voice off end every step; mute stops speaking', () => {
  for (const path of [['start'], ['start', 'granted'], ['start', 'granted', 'stop'], ['start', 'granted', 'stop', 'heard']]) {
    for (const end of ['cancel', 'off']) {
      const m = createVoiceMachine({ available: true });
      for (const e of path) m.send(e);
      assert.ok(m.send(end), `${path.join('>')} ${end}`);
      assert.equal(m.state, 'off');
    }
  }
  const m = createVoiceMachine({ available: true });
  for (const e of ['start', 'granted', 'stop', 'heard', 'submit', 'speak']) m.send(e);
  m.send('mute');
  assert.equal(m.state, 'off'); assert.equal(m.muted, true);
  m.send('unmute'); assert.equal(m.muted, false);
  assert.equal(m.send('heard'), false, 'events out of order are ignored');
});

test('audio: float chunks at 48 kHz become 16 kHz 16-bit PCM', () => {
  const a = new Float32Array(4800).fill(0.5); const b = new Float32Array(4800).fill(-1);
  const pcm = toPcm16([a, b], 48000);
  assert.equal(pcm.length, 3200);
  assert.ok(Math.abs(pcm[10] - 16383) <= 1);
  assert.equal(pcm[3199], -32768);
  assert.equal(recogniseLanguage('en', ['nl']), 'nl');
  assert.equal(recogniseLanguage('nl', ['nl', 'en']), 'nl');
  assert.equal(recogniseLanguage('en', []), null);
});
