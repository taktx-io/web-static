#!/usr/bin/env node
// One real round trip against the configured voice provider, to verify the request formats before
// go-live (costs a fraction of a cent with Mistral). Needs the same environment as the service:
//   VOICE_PROVIDER=mistral MISTRAL_API_KEY=… VOICE_MISTRAL_TTS_VOICES=nl=<voice> node assistant/src/voice/smoke.mjs
// Speaks a fixed Dutch sentence, writes it to <tmp>/smoke.wav, and transcribes it back. Logs no key.
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig } from '../config.mjs';
import { voiceServices } from './routes.mjs';

const config = loadConfig();
const { recogniser, tts } = voiceServices(config);
if (!recogniser) { console.error('voice is off: set VOICE_PROVIDER and its key'); process.exit(2); }
const sentence = 'TaktX Flow is een BPMN-engine die op Kafka draait.';
if (tts) {
  const wav = await tts.speak(sentence, { language: tts.languages[0] });
  const out = join(tmpdir(), 'smoke.wav');
  writeFileSync(out, wav);
  console.log(`tts ok: ${wav.length} bytes → ${out}`);
  const rate = Buffer.from(wav).readUInt32LE(24);
  const pcm = Buffer.from(wav).subarray(44);
  const text = await recogniser.transcribe(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length), { language: Object.values(config.voice.sttLocales)[0], rate });
  console.log(`stt ok: "${text}"`);
} else {
  // No voice configured: one second of silence still checks the transcription request (text may be empty).
  const text = await recogniser.transcribe(new Uint8Array(32000), { language: Object.values(config.voice.sttLocales)[0] });
  console.log(`stt ok (silence): "${text}"; no TTS configured`);
}
