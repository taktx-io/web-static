# ADR 0008 — Voice: TaktX's own instances of the Babbl recogniser and Piper

Status: proposed — the TaktX side is built and tested; where the speech services run, and whether
they run at all, is Eric's decision · Date: 2026-11-30

## Context

Follow-up brief §5: the TaktX Assistant gets optional speech input (STT) and spoken answers (TTS),
reusing Babbl technology where that is clean, without Babbl users, data, credentials or production
changes, with an honest fallback and no stand-in that pretends to be voice.

Read-only inspection of `babbl-pilot` (commit 41b26b3) found:

- **The recogniser** (`babbl_pilot/recogniser/`, `infra/recogniser.Dockerfile`): a self-contained
  WebSocket service, port 18095, path `/v1/recognise`, `Authorization: Bearer` key
  (`BABBL_RECOGNISER_KEY`, compared in constant time, wrong key → close 4403). Protocol "wire v1"
  (`wire.py`): `ready {languages}` → `begin {language, rate, short}` → binary PCM s16le mono →
  `end` → `final {turn, text}` or `error {turn, code}`; blocks up to 64 KiB, utterances up to 30 s.
  Engine: Parakeet TDT 0.6B v3 (sherpa-onnx, int8) with Whisper tiny for very short answers.
  It has no notion of users, households or Babbl data: it hears audio and returns text.
- **Piper** (`infra/piper.Dockerfile`): `piper.http_server`, `POST /synthesize {text, voice,
  length_scale}` → WAV. Only the Dutch voice `nl_NL-alex-medium` is deployed for Babbl.
- **Turn detection and barge-in** live in Babbl's brain (`babbl_pilot/brain/realtime/`), bound to
  Babbl's session model. Not needed for push-to-talk; not reused.

## Decision

1. **Reuse the components, not a deployment.** TaktX runs its own instances of the recogniser and
   Piper, built from a read-only checkout of babbl-pilot (`deploy/compose.voice.yaml`), with a key of
   its own, on an internal Docker network that only the TaktX assistant can reach. No Babbl instance
   (including shared staging) is called; no Babbl credentials are used.
2. **The Node assistant is the only client.** The browser posts 16 kHz PCM to
   `/api/assistant/voice/transcribe`; Node speaks wire v1 to the recogniser
   (`assistant/src/voice/recogniser.mjs`) and returns the final text. Spoken answers: originally
   a signed `/voice/speak`; replaced on 2026-11-30 by speech inside `/ask` (see the last update). No keys or service addresses reach the browser.
3. **Push-to-talk first** (brief §5.1): mic or `voice on` → listening → stop/Enter → transcript at the
   prompt as `ask …` for correction → Enter. Partials are not shown in this first version (one
   request per utterance); hands-free mode with Babbl's turn detection is not built.
4. **Off by default.** `VOICE_PROVIDER=off`: no microphone button, `voice` says
   "Voice is not available; type your question in the terminal." No mock voice exists in the product;
   tests use a fake recogniser that speaks the same protocol (`tests/unit/assistant/fake-recogniser.mjs`)
   and stubbed endpoints in the browser tests.
5. **Limits:** 20 s per recording (max 30), 6 per minute / 60 per day per visitor, 600 per day in
   total, 2 at once, 20 s timeouts, 1,200 characters read aloud. Nothing stored or logged but route,
   status, code, duration and audio length.
6. **Dutch only** for recognition (`VOICE_STT_LANGUAGES=nl=nl-NL`) and reading aloud: the recogniser's
   post-processing for short utterances is Dutch-specific (`_adrift`, `_write_ja`), and there is no
   English Piper voice in Babbl's deployment. On the English site the mic says it hears Dutch.
7. **No "Voice technology powered by Babbl"** until the integration runs in production and is
   verified (brief §5.4).

## Open — Eric to decide

- **Where it runs.** The CX23 (2 vCPU, 4 GB) also runs Caddy and the assistant; the recogniser's memory
  use (estimated 1–2 GB with Parakeet int8, not measured) and CPU time per utterance on that machine are unknown. Options:
  measure on the CX23; a larger server; or a separate small speech server.
- **English.** Needs an English-capable model setting and a guard around the Dutch post-processing in
  babbl-pilot (a change in that repository, so Eric's call), plus an English Piper voice.
- **Licences.** Parakeet TDT is CC-BY-4.0: attribution on the privacy or credits page when live.
  Piper is GPL-licensed: it runs as a separate server process, not linked into TaktX code.
- **Whether spoken answers are wanted at all**, and the voice (pace via `VOICE_TTS_LENGTH_SCALE`).

## Consequences

The TaktX side can be switched on with configuration only once the services run. Babbl's code is a
build input, not a runtime dependency on Babbl's infrastructure; a change to wire v1 in babbl-pilot
needs the client and the fake recogniser updated (both are small).

## Update 2026-11-30 — Mistral Voxtral as a second provider

Eric asked to compare cloud options (ElevenLabs Agents, Mistral) and to add Mistral.

- `VOICE_PROVIDER=mistral` uses Voxtral through Mistral's API with the text assistant's key
  (`assistant/src/voice/mistral.mjs`): transcription `POST /v1/audio/transcriptions`
  (multipart `model`, `language`, `file`: WAV), the request babbl-pilot's `TranscriptionSTT` already
  sends to Mistral; speech `POST /v1/audio/speech` (`model`, `input`, `voice`, `response_format: wav`).
  Same endpoints, state machine, limits and fallback as the recogniser option; no extra services.
- Dutch and English (`nl=nl,en=en`). Reading aloud only for languages with a voice set in
  `VOICE_MISTRAL_TTS_VOICES`; none is assumed.
- Voice spend counts towards `MONTHLY_BUDGET` (`VOICE_PRICE_STT_PER_MIN`, `VOICE_PRICE_TTS_PER_M_CHARS`);
  at the ceiling voice stops with the text assistant. Reported prices (aggregators, not Mistral's page):
  transcription about $0.0035–0.004 per audio minute, speech $13–16 per million characters — about
  one cent per spoken question with a read-aloud answer.
- **Verified 2026-11-30** with a temporary key: transcription with `context_bias` (on by default),
  speech `{model, input, voice_id, response_format}` → JSON `audio_data` (base64 WAV, 24 kHz); the one
  Dutch voice is Lotte (`voice_3145`). Measurements in `docs/briefs/voxtral-conversational-ai.md` §7.
- The privacy page now describes the Mistral option (audio to Mistral AI via the TaktX server). If the
  recogniser option is chosen instead, `privacy.md` (both languages) changes first.
- ElevenLabs Agents is not used: the browser would stream audio straight to a third party, its own
  model and knowledge base would bypass the grounded assistant and its guardrails (ADR 0007), and per-minute
  pricing is hard to cap for anonymous visitors. ElevenLabs as a TTS voice only remains a later option.
- Babbl itself uses its own recogniser (Mistral Voxtral as fallback STT) and Piper, with ElevenLabs
  as a second voice on staging; it uses no Mistral TTS.

## Update 2026-11-30 — answers spoken while they stream (level 2)

`/api/assistant/voice/speak` is removed. Answers to spoken questions are read aloud inside
`/api/assistant/ask` (`speak: true`): sentence by sentence through streaming TTS, audio events in the
same SSE stream, text revealed in step in the browser. Only the server's own guarded answer is
spoken. Voices: Lotte (nl) and Oliver (en) on Mistral. Details: `docs/briefs/voxtral-conversational-ai.md` §8.

## Update 2026-11-30 — hands-free conversation

At Eric's request push-to-talk with a correction step became a hands-free conversation: the browser
detects the end of a turn from the microphone level (0.8 s pause), the transcript is asked at once,
the answer is spoken, then it listens again until 8 s of silence, Esc or `voice off`. Nothing is
recorded while the assistant answers. Privacy text updated in both languages. Measurements:
`docs/briefs/voxtral-conversational-ai.md` §9.

## Update 2026-11-30 — live text, barge-in

Live transcription while speaking (HTTP partials with their own limits, an early final at the first
pause, a backup request when slow) and barge-in (talking over the answer lowers and then stops it).
The microphone now listens during the answer, locally; privacy text updated in both languages.
`conversation_history` for TTS is not used: it would send the visitor's recorded voice to the TTS.
