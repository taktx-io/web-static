import test from 'node:test';
import assert from 'node:assert/strict';
import { createVoiceMachine, toPcm16, recogniseLanguage, createEndpointer } from '../../site/web/ui/voice-core.mjs';

test('voice state machine: a hands-free conversation loops back to listening', () => {
  const m = createVoiceMachine({ available: true });
  const seen = []; m.on((s) => seen.push(s));
  for (const e of ['start', 'granted', 'stop', 'send', 'speak', 'done', 'stop', 'send', 'answered', 'pause']) assert.ok(m.send(e), e);
  assert.deepEqual(seen, ['permission', 'listening', 'transcribing', 'generating', 'speaking', 'listening', 'transcribing', 'generating', 'listening', 'off']);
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

test('voice state machine: cancel and voice off end every step; nothing heard listens again; mute stops speaking', () => {
  for (const path of [['start'], ['start', 'granted'], ['start', 'granted', 'stop'], ['start', 'granted', 'stop', 'send'], ['start', 'granted', 'stop', 'send', 'speak']]) {
    for (const end of ['cancel', 'off']) {
      const m = createVoiceMachine({ available: true });
      for (const e of path) m.send(e);
      assert.ok(m.conversing);
      assert.ok(m.send(end), `${path.join('>')} ${end}`);
      assert.equal(m.state, 'off'); assert.equal(m.conversing, false);
    }
  }
  const n = createVoiceMachine({ available: true });
  for (const e of ['start', 'granted', 'stop', 'nothing']) n.send(e);
  assert.equal(n.state, 'listening');
  const m = createVoiceMachine({ available: true });
  for (const e of ['start', 'granted', 'stop', 'send', 'speak']) m.send(e);
  m.send('mute');
  assert.equal(m.state, 'listening'); assert.equal(m.muted, true);
  m.send('unmute'); assert.equal(m.muted, false);
  assert.equal(m.send('send'), false, 'events out of order are ignored');
});

test('end of turn: speech after background noise, then a pause ends it; silence times out', () => {
  const e = createEndpointer({ silenceMs: 800, noSpeechMs: 3000 });
  const run = (rms, ms, n) => { const out = []; for (let i = 0; i < n; i++) { const r = e.feed(rms, ms); if (r) out.push(r); } return out; };
  assert.deepEqual(run(0.004, 85, 10), [], 'background noise is no speech');
  assert.deepEqual(run(0.2, 85, 3), ['start']);
  assert.equal(e.speaking, true);
  assert.deepEqual(run(0.2, 85, 10), []);
  assert.deepEqual(run(0.005, 85, 6), ['pause'], 'a short breath does not end the turn, but may be its end');
  assert.deepEqual(run(0.2, 85, 2), ['resume']);
  assert.deepEqual(run(0.005, 85, 10).slice(0, 2), ['pause', 'end'], 'a pause of 0.8 s ends it');
  const quiet = createEndpointer({ noSpeechMs: 1000 });
  let r = null; for (let i = 0; i < 20 && !r; i++) r = quiet.feed(0.003, 85);
  assert.equal(r, 'timeout');
  const noisy = createEndpointer({ noSpeechMs: 2000 });
  const got = []; for (let i = 0; i < 40; i++) { const x = noisy.feed(0.03 + (i % 2) * 0.004, 85); if (x) got.push(x); }
  assert.ok(!got.includes('start'), 'steady background noise adapts the threshold');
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

import { revealCount, meterBlock } from '../../site/web/ui/voice-core.mjs';

test('level 2 reveal: text follows the audio sentence by sentence; unannounced text waits', () => {
  const segs = [{ start: 0, end: 20, t0: 1, t1: 3, done: true }, { start: 20, end: 40, t0: 3, t1: 4, done: false }];
  assert.equal(revealCount({ segments: segs, now: 0.5, length: 60 }), 0, 'nothing before the first sound');
  assert.equal(revealCount({ segments: segs, now: 2, length: 60 }), 10, 'half of the first sentence');
  assert.equal(revealCount({ segments: segs, now: 3, length: 60 }), 20);
  const mid = revealCount({ segments: segs, now: 3.5, length: 60 });
  assert.ok(mid > 20 && mid < 40, 'second sentence still arriving: estimated pace');
  assert.equal(revealCount({ segments: segs, now: 99, length: 60 }), 40, 'text after the last sentence waits');
  assert.equal(revealCount({ segments: segs, now: 2, length: 60, final: true }), 60, 'stopped or finished: everything');
  assert.equal(revealCount({ segments: [{ start: 0, end: 20, failed: true }, { start: 20, end: 30 }], now: 0, length: 30 }), 20, 'a failed sentence shows at once');
  assert.equal(meterBlock(0), ' '); assert.equal(meterBlock(1), '█'); assert.ok('▁▂▃'.includes(meterBlock(0.02)));
});
