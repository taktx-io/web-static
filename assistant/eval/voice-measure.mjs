#!/usr/bin/env node
// Voice measurement against Mistral (ADR 0008 / docs/briefs/voxtral-conversational-ai.md): each
// question is spoken by a Voxtral voice, then transcribed with and without context bias; prints
// exact-match counts and timings. Synthetic speech only (a real microphone is harder), so treat the
// recognition numbers as an upper bound. Costs a few cents. Needs MISTRAL_API_KEY.
//   NODE_USE_ENV_PROXY=1 MISTRAL_API_KEY=… node assistant/eval/voice-measure.mjs
import { createMistralStt, createMistralTts } from '../src/voice/mistral.mjs';

const base = process.env.VOICE_MISTRAL_BASE_URL ?? 'https://api.mistral.ai/v1';
const apiKey = process.env.MISTRAL_API_KEY;
const sttModel = process.env.VOICE_MISTRAL_STT_MODEL ?? 'voxtral-mini-transcribe-3-0';
const bias = (process.env.VOICE_MISTRAL_CONTEXT_BIAS ?? 'TaktX,TaktX Flow,BPMN,Kafka,Babbl,vroemmm,Terra Formata,GOESB,Rabobank,Alliander,Enexis').split(',');
const voices = { nl: process.env.VOICE_NL ?? 'voice_3145', en: process.env.VOICE_EN ?? 'gb_oliver_neutral' };
const QUESTIONS = {
  nl: ['Wat is TaktX Flow?', 'Draait TaktX Flow op Kafka?', 'Welke ervaring heeft Eric met BPMN?', 'Wat is Babbl?', 'Wat meet GOESB?',
    'Is vroemmm al in de App Store?', 'Wat deed Eric bij Rabobank?', 'Hoe kan ik contact opnemen met TaktX?'],
  en: ['What is TaktX Flow?', 'Does TaktX Flow need a database?', 'What did Eric do at Alliander?', 'Which products were built with agentic AI?',
    'What is Terra Formata?', 'Has Eric worked with Camunda and Kafka?', 'What is Eric working on at Enexis?', 'How can I contact TaktX?'],
};
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N} ]/gu, '').replace(/\s+/g, ' ').trim();
const ms = (t) => Math.round(performance.now() - t);

const results = [];
for (const [lang, qs] of Object.entries(QUESTIONS)) {
  const tts = createMistralTts({ baseUrl: base, apiKey, model: 'voxtral-mini-tts-3-0', voices: { [lang]: voices[lang] } });
  for (const q of qs) {
    let t = performance.now();
    const wav = Buffer.from(await tts.speak(q, { language: lang }));
    const ttsMs = ms(t);
    const rate = wav.readUInt32LE(24); const pcm = wav.subarray(44);
    const row = { lang, q, ttsMs, seconds: +(pcm.length / rate / 2).toFixed(1) };
    for (const withBias of [false, true]) {
      const stt = createMistralStt({ baseUrl: base, apiKey, model: sttModel, contextBias: withBias ? bias : [] });
      t = performance.now();
      const text = await stt.transcribe(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length), { language: lang, rate });
      row[withBias ? 'bias' : 'plain'] = { text, ok: norm(text) === norm(q), ms: ms(t) };
    }
    results.push(row);
    console.log(`${lang} tts ${String(row.ttsMs).padStart(5)}ms stt ${String(row.plain.ms).padStart(4)}/${String(row.bias.ms).padStart(4)}ms ${row.plain.ok ? '✓' : '✗'}${row.bias.ok ? '✓' : '✗'}  ${q}${row.plain.ok ? '' : `  | plain: ${row.plain.text}`}${row.bias.ok ? '' : `  | bias: ${row.bias.text}`}`);
  }
}
const avg = (f) => Math.round(results.reduce((a, r) => a + f(r), 0) / results.length);
console.log(`\nexact: plain ${results.filter((r) => r.plain.ok).length}/${results.length}, with bias ${results.filter((r) => r.bias.ok).length}/${results.length}`);
console.log(`avg: tts ${avg((r) => r.ttsMs)} ms for ~${avg((r) => r.seconds * 1000)} ms of audio; stt ${avg((r) => r.plain.ms)} ms plain, ${avg((r) => r.bias.ms)} ms with bias`);
