# Investigation — conversational AI with Voxtral on the Phosphor Workstation

Date: 2026-11-30 · Status: investigation, nothing decided · Related: ADR 0007 (assistant), ADR 0008 (voice)

Question (Eric): what do Voxtral speech-to-text and text-to-speech make possible for conversational AI
on the retro-but-modern site?

Sections 1–6 were written from published material before testing; **§7 has the measurements**
(2026-11-30, with a temporary key) and corrects §1 where they differ.

## 1. What Voxtral offers (as published)

| Capability | What is reported | Matters for |
|---|---|---|
| Batch transcription (Voxtral Mini Transcribe) | ~$0.003–0.004 per audio minute; word timestamps, diarization, context biasing (batch only) | Push-to-talk (built). Context biasing could teach it "TaktX", "BPMN", "Kafka" (*verify* on the hosted API). |
| Realtime transcription (Voxtral Mini Transcribe Realtime) | 13 languages incl. Dutch and English; configurable delay 80–1200 ms (480 ms recommended); ~$0.006–0.008/min; no diarization in realtime | Live partials while speaking; hands-free mode. |
| Turn detection (Voxtral 3 realtime) | `min_silence_ms` (default 500), `end_timeout_ms` (3000), events like `turn.eager_end` / `turn.resume` | Knowing when the visitor has finished, without a button. |
| TTS (Voxtral TTS 3) | 9 languages incl. Dutch; ~$13–16 per million characters; streaming; a realtime WebSocket variant (text in, audio deltas out); model latency ~70 ms reported by Mistral | Answers spoken while the text is still streaming. |
| Voice cloning | Reference sample of 5–25 s | A distinct TaktX voice. Cloning a real person is a consent/brand decision (§5). |
| Voice Agents API / SDK | Built on LiveKit (WebRTC/SIP); STT + LLM + TTS + turn detection + barge-in in one session; ~$0.04–0.08 per minute; tools; default LLM mistral-small | A complete hosted voice agent — but see §3 for why it fits poorly here. |
| Status | Voxtral 3 models in public preview (Oct 2026) | Expect changes in names, prices and formats. |

## 2. What it could feel like on this site — four levels

The constraint that makes this interesting: everything must remain **text in a terminal**. Voice is a
second channel onto the same transcript, never a widget, avatar or orb (follow-up brief §5.1).

**Level 1 — push-to-talk (built, off).** Mic → stop → transcript at the prompt as `ask …` → Enter →
answer streams → read aloud. Honest, cheap, but a speech round trip of a few seconds.

**Level 2 — "speech synthesizer" output.** The answer is spoken *while it streams*: the server cuts the
text into sentences and sends each to TTS (realtime WebSocket) as soon as it is complete, so speech
starts after the first sentence instead of after the whole answer. The terminal reveals the text in
step with the audio, like an 80s speech synthesizer printing what it says. A small text-mode level
meter in the status line (`♪ ▁▃▅▇▅▃▁`) instead of any graphic. Works in `mode 80x25` unchanged.

**Level 3 — live dictation.** Realtime transcription: partials appear at the prompt as the visitor
speaks, character by character like a teletype; Enter (or a pause) ends the turn. Correcting stays
possible because the text is in the prompt. Barge-in: speaking or typing stops the voice.

**Level 4 — `dial`: a hands-free conversation.** An explicit command (`dial taktx` / `voice call`)
opens a session with a modem-style handshake as the retro cue (`ATDT TAKTX … CONNECT 9600`, short,
skippable, silent under reduced motion). Turn detection decides when the visitor has finished; the
answer is spoken and printed; the visitor can interrupt at any moment; `ATH` / Esc / `hangup` ends it
(`NO CARRIER`). A visible `● ON AIR mm:ss` indicator while the mic is open, a hard limit (e.g. 3
minutes) and auto-hangup after silence. Each turn still goes through the grounded assistant, so
sources and suggested next steps appear in the transcript as clickable lines.

The fun is in the framing, not in new features: the classic interface is the joke, and the modern
part is that it actually talks back, in Dutch or English, with sources.

## 3. Architecture options

**A. Own relay through the assistant service (recommended).**
Browser ⇄ (WebSocket, same origin) ⇄ Node assistant ⇄ Mistral realtime STT and TTS; the answer still
comes from our own grounded pipeline (BM25 + guard + signed history + validated actions, ADR 0007).
- Keeps every guardrail, the CSP (`connect-src 'self'`), no third-party script, no key in the browser.
- Needs a WebSocket server in the dependency-free Node service (small; a minimal one already exists
  as the test fake recogniser), Caddy proxies WebSockets as is.
- Levels 2 and 3 fit in the current endpoints plus one WebSocket route; level 4 adds the turn loop.

**B. Mistral Voice Agents (LiveKit) in the browser.**
Fastest route to a polished hands-free agent with barge-in, but: a LiveKit client SDK and a WebRTC
connection to a third party from the page (against "no third-party scripts"), the agent's own LLM and
tools beside our grounded assistant instead of through it (the guardrails of ADR 0007 would have to be
rebuilt as tools/prompts), and per-minute pricing for anonymous visitors. Not recommended for the
public site; possibly interesting as a separate demo.

**C. Self-hosted open weights.** Voxtral Realtime 4B and Voxtral TTS have open weights, but TTS is
CC BY-NC (non-commercial), and both need a GPU. Not for the CX23.

## 4. Cost per conversation (estimate, list prices from aggregators)

| | Push-to-talk (L1) | Hands-free 3 min (L4) |
|---|---|---|
| Speech-to-text | ~$0.001 per question | ~$0.024 (open mic is billed, silence included) |
| TTS (~600 characters per answer) | ~$0.008 per answer | ~$0.03 for 4 answers |
| Text model (Mistral Small) | ~$0.0007 per answer | ~$0.003 |
| **Total** | **~1 cent per spoken question** | **~6 cents per call** |

With the existing ceiling (`MONTHLY_BUDGET`, voice counts towards it) and per-visitor limits, a
monthly budget of €20 allows roughly 300 hands-free calls or 2,000 spoken questions.

## 5. Risks and decisions

- **Privacy:** an open microphone is more sensitive than push-to-talk. Explicit start only, visible
  ON AIR state, hard time limit, stop on tab hide; privacy text per level. Mistral processes the audio
  (EU endpoint *verify*); TaktX keeps nothing.
- **Voice identity (Eric):** a preset voice, or a cloned "TaktX" voice. Cloning Eric's own voice is
  possible technically, but the site speaks as TaktX, not as Eric (CLAUDE.md), and a cloned voice of
  a real person is a brand and consent decision.
- **Preview status:** model names, formats and prices may change; keep it behind the provider
  interface (already so) and off by default.
- **Quality in Dutch:** recognition of names and jargon ("TaktX", "Kafka", "BPMN") and how natural the
  Dutch voices sound are unknown — *verify* first.
- **Abuse:** realtime sessions cost per minute; one session per visitor, global concurrency cap,
  budget ceiling, same-origin, and the existing rate limits.

## 6. Proposed next steps

1. **Verify (≈ 1 hour, < €0.50):** with a key, run `assistant/src/voice/smoke.mjs`, then a small
   measurement script: Dutch/English recognition of 10 site questions, the Dutch preset voices, time
   to first audio from the server, the realtime WebSocket formats. Decide voices.
2. **Level 2** (streaming speech with synced text) — the biggest perceived improvement for little risk.
3. **Level 3** (live partials) — needs the WebSocket relay.
4. **Level 4** (`dial`) — only after 1–3 work well; its own privacy text and limits.

Each step stays off by default and is switched on by configuration.

## 7. Measured (2026-11-30, temporary key, from the build environment in the US)

Total spend of all tests: well under $0.10.

**Models available on the key** (`GET /v1/models`): transcription `voxtral-mini-transcribe-3-0`
(and `-latest`, `-2602`, `voxtral-small-transcribe-3-0`), realtime `voxtral-mini-transcribe-realtime-3-0`,
speech `voxtral-mini-tts-3-0`.

**Voices** (`GET /v1/audio/voices`, 66 presets): **Dutch has one: Lotte** (`voice_3145`, female,
kind `pvc`). English has many, including expressive variants (`gb_oliver_neutral`,
`gb_jane_neutral`, `en_paul_confident`, …). Custom voices (cloning, kind `ivc`) are possible.

**Speech request** (verified, and in the official SDK mistralai 3.10.0):
`POST /v1/audio/speech` `{model, input, voice_id, response_format: pcm|wav|mp3|flac|opus, stream}` →
JSON `{audio_data: <base64>}` (WAV at 24 kHz). Further options from the SDK: `expressiveness`,
`phoneme_hints` (IPA per word: can fix how "TaktX" is pronounced) and `conversation_history` (prior
turns shape the delivery; needs a `pvc` voice, which Lotte is).

**Streaming speech over plain HTTP** (`stream: true`): server-sent events `speech.audio.delta`
(base64 PCM, 32-bit float, 24 kHz) and `speech.audio.done`. **First audio after ~480 ms**; 10 s of
speech complete after 2.5 s. → Level 2 needs **no WebSockets**: the assistant already streams SSE.

**Recognition of site questions** (`assistant/eval/voice-measure.mjs`; questions spoken by Lotte and
Oliver, then transcribed — synthetic speech, so a best case):

| | exact match | time per question (~1.8 s audio) |
|---|---|---|
| without context bias | 3 / 16 | ~0.5 s |
| with `context_bias` (TaktX, Kafka, BPMN, product and client names) | 12 / 16 | ~0.7 s |

Without bias: "Tactics", "TukTuk", "Bubble", "Groesbees", "Annexus". Remaining misses with bias:
"Erik" for Eric (now in the list), "vroommm", once "Tactix". Speech for one question took ~0.9 s.
→ `context_bias` is now on by default in the Mistral provider.

**Round trip** (speak + transcribe one sentence through our own code, `smoke.mjs`): 1.5 s.

**Not testable here:** the realtime WebSocket endpoints (`/v1/audio/transcriptions/realtime`,
`/v1/audio/speech/realtime`) — this environment's proxy does not pass WebSocket upgrades. Their
protocol is documented in the SDK: transcription `session.update` → `input_audio.append` /
`flush` / `end` → `transcription.text.delta`, `transcription.segment`, `transcription.done`, and with
turn detection `turn.start` / `turn.eager_end` / `turn.resume` / `turn.end` (thresholds,
`min_silence_ms` 500, `end_timeout_ms`); speech `input_text.append` / `flush` / `end` →
`speech.audio.delta` / `speech.audio.done`, `streaming_mode: responsive | long_form`. Test from the
server or a laptop before building level 3 or 4.

**What this changes in the plan:**
- Level 2 ("speech synthesizer") is low-risk: sentence-by-sentence HTTP streaming, ~0.5 s to first
  sound, with our existing SSE.
- Dutch has exactly one voice; English several. A cloned TaktX voice remains an option (Eric's call).
- `phoneme_hints` for "TaktX" and `conversation_history` for natural delivery are worth trying in level 2.

## 8. Level 2 built (2026-11-30)

Eric chose level 2 with **Lotte** (Dutch, `voice_3145`) and **Oliver** (English, `gb_oliver_neutral`),
now the defaults of `VOICE_PROVIDER=mistral`.

- **Server** (`assistant/src/voice/pipeline.mjs`): when the browser asks with `speak: true`, the
  answer text that passed the output guard is cut into sentences; each goes to Voxtral streaming TTS
  as soon as it is complete (two at a time, audio passed on in order) and the audio is written into
  the same SSE stream as the text: `say {seq, start, end}`, `audio {seq, pcm, rate}` (16-bit PCM,
  base64), `audio-end`, `speech-done`. Only the server's own answer is spoken; the separate
  `/voice/speak` endpoint is gone. A spoken question gets a spoken-style answer: two to four short
  sentences, at most 200 tokens. Voice spend counts towards the monthly ceiling.
- **Browser** (`site/web/ui/voice.mjs`, `voice-core.mjs`): plays the chunks gap-free with Web Audio
  and reveals the answer in step with the voice (`revealCount`), with a text level meter in the
  status line (`♪ ▃▅▇▅`; a plain `♪` under reduced motion). Esc, stop or ♪ ends the voice and shows
  the whole text; if no audio arrives within 6 s the text simply appears. Typed questions stay silent.
- **Measured in a real browser** (real Mistral model and voices, only the transcription stubbed):
  first sound 2.0–2.4 s after Enter, answers of ~300 characters spoken in ~20 s, no errors.
- **Tests:** pipeline order, failures and cut-off, streaming TTS parsing, the `/ask` speech events,
  reveal logic (unit); spoken answer with partial reveal, Esc (browser, stubbed stream).

Open: `phoneme_hints` for how "TaktX" is pronounced (how does Eric say it?), and
`conversation_history` for more natural delivery in follow-ups.

## 9. Hands-free conversation (2026-11-30)

Eric, after trying push-to-talk: "recognition is really slow and does not recognise end of sentence?
I need to press enter myself. That is not very conversational." So the conversation is now
hands-free (level 4 without the WebSocket relay):

- **End of turn in the browser** (`createEndpointer` in `voice-core.mjs`): the microphone level
  against an adaptive noise floor; speech starts after ~160 ms above it, a pause of 0.8 s ends the
  turn, 20 s at most. Only the turn (plus 0.3 s before it) is sent; nothing leaves the browser to
  detect the pause.
- **No confirm step:** the transcript is asked at once and shown in the transcript as `ask …`, like a
  typed question. (This replaces the brief's "correct before sending"; Eric's call.)
- **Loop:** after the spoken answer the terminal listens again; 8 s of silence pauses the
  conversation; Esc, stop or `voice off` ends it; typing a line takes over. Nothing is recorded while
  the assistant thinks or speaks (no barge-in yet). The microphone stays open during the conversation.
- **Spoken answers are short:** one to three sentences, at most 45 words, 160 tokens; the first
  spoken piece may end at a comma so the voice starts sooner. "TaktX" is pronounced "taktiks"
  (`phoneme_hints`).

**Measured end to end without stubs** (a spoken question as Chromium's microphone, the real
recogniser, model and voices; from the US build environment to Mistral in the EU):

| after the visitor stops talking | nl | en |
|---|---|---|
| turn ends (pause detected) | 0.8 s | 0.8–0.9 s |
| transcribed | 1.4–1.8 s | 1.3–1.8 s |
| first sound of the answer | 3.2–3.8 s | 3.6–4.9 s |

Where the rest goes: retrieval and the model's first sentence (~1–2 s), the output guard's 48-character
hold-back (a short answer is released only at its end), and the first TTS chunk (~0.5 s).
Further options, in order of gain: realtime transcription during speech (level 3, saves the
~0.5–1 s transcription; needs the WebSocket relay); a faster model for spoken answers
(`ministral-8b`); barge-in (talk over the answer to interrupt it; needs echo testing on real devices).

## 10. Live transcription while speaking (2026-11-30)

Mistral's realtime transcription is a WebSocket API, which cannot be tested from the build
environment (its proxy passes no WebSocket upgrades). Built instead on the verified HTTP endpoint:

- **Live text:** while the visitor speaks, the turn so far is transcribed about once a second
  (`/transcribe?partial=1`, own limits: ten times a turn's, never counted as turns) and types itself
  into the prompt, dimmed (`input.voice-live`). Enter or the stop button ends the turn early.
- **Early final:** at 0.3 s of quiet (`pause` from the endpointer) the final transcription already
  starts; if the visitor stays quiet until 0.8 s, that result is the turn; if they go on (`resume`),
  it is dropped.
- **Backup request:** Mistral's transcription time varied 0.3–4.4 s for the same audio; when the final
  takes longer than 1.2 s a second request goes out and the first good answer wins.

Measured end to end without stubs (spoken questions of 4.6–4.9 s, US build environment → Mistral EU):

| after the visitor stops talking | before (§9) | now |
|---|---|---|
| question asked | 1.3–1.8 s (once 4.7 s) | **0.75–1.0 s** |
| first sound of the answer | 3.2–4.9 s | **2.9–3.5 s** |

Live text appears from about a second after the visitor starts talking. Cost: partials roughly
double the transcription minutes (~$0.004 per minute, so still well under a cent per question).
The real WebSocket API (level 3 proper) would remove the per-second requests; it needs testing from
a laptop or the server first.

## 11. Faster model? Barge-in (2026-11-30)

**Model for spoken answers** (6 questions each, through `/ask` with `speak: true`, real voices):

| model | first text | first audio | text complete |
|---|---|---|---|
| mistral-small-latest (current) | 678 ms | 1484 ms | 956 ms |
| ministral-14b-latest | 556 ms | 1273 ms | 1000 ms |
| ministral-8b-latest | 457 ms | 1349 ms | 755 ms |

The smaller models gain 0.1–0.2 s of first audio but drop the source references and use Markdown
bold; kept `mistral-small`. Most of the remaining wait is the first TTS chunk, not the model.

**Conversation history for delivery** (`conversation_history` in the speech request): its user turns
are the visitor's *recorded audio*, so using it would send their voice to the TTS as well, only to
shape intonation. Not used.

**Barge-in** (`site/web/ui/voice.mjs`, `overhear`): while the answer is spoken the microphone keeps
listening in the browser (echo cancellation on). Sound well above the background (RMS > 0.05 and
6× the noise floor) for 120 ms lowers the voice to 20%; for 450 ms it stops the answer (the whole
text is shown) and starts the visitor's turn with the last 0.8 s already heard. An echo of the voice
fades once it is lowered and the voice comes back up. Verified with real voices in Chromium (a second
spoken question over a real spoken answer interrupts it and is asked); **echo through real speakers
needs a check on real devices** (laptop speakers, phone, headphones). Privacy text updated: that
sound stays in the browser and is only sent when the visitor does interrupt.
