# ADR 0007 — TaktX Assistant: Mistral Small, BM25 retrieval, guardrails

Status: accepted (phase 5); model and limits to be confirmed by Eric · Date: 2026-11-30

## Context

Brief §7: the prompt is also a conversational interface to a real, grounded AI on behalf of TaktX,
with sources, streaming with cancel, a small set of validated site actions, strict limits, minimal
logging, an honest "not available" state and a labelled mock for development. The prompt names
Mistral's hosted API as the provider, behind an adapter. Eric asked explicitly for protection against
"smartasses": no way to run up a bill or reach internals, environment variables or secrets.

## Decision

**Model.** `mistral-small-latest` (Mistral Small 4): good Dutch and English, streaming and function
calling, priced at $0.15 per million input tokens and $0.60 per million output tokens on Mistral's
pricing page (checked via search on 2026-11-30; Mistral's own sites were not reachable from the build
environment, so Eric should confirm on https://mistral.ai/pricing). A typical answer uses about 3,000
input and 400 output tokens: roughly $0.0007, so 1,000 questions cost about $0.70. Cheaper:
`ministral-8b-latest` ($0.15 / $0.15) if quality allows. Mistral processes API data in the EEA by
default and keeps inputs/outputs up to 30 days for abuse monitoring unless zero data retention is
granted on request. Model, key and limits are environment variables; the key never reaches the
browser or the repository.

**Retrieval.** BM25 over passages of the build's own public corpus (`assets/corpus.<lang>.json`), with
a boost for the current page and a lower weight for the help page on content questions. No vector
store; revisit only if the evaluation set shows misses.

**Endpoint.** `POST /api/assistant/ask` streams server-sent events (`meta` with sources, `delta`,
`action`, `done` with a signature, or `error`); cancelling the request aborts the provider call.
`GET /api/assistant/health` tells the terminal whether the assistant is configured.

**Guardrails (defence in depth).**
1. *Nothing to reach:* no database, no shell, no file or network access from the model; knowledge is
   only the public corpus, loaded at start. Configuration and environment are never put in a prompt.
2. *Input:* Unicode NFKC, control/zero-width/bidi characters removed, 500 characters max, 16 kB body
   max, JSON only, same-origin browsers only. Obvious attempts (instruction extraction, "ignore your
   rules", secrets/env/keys, jailbreak phrases, system paths, SQL/shell fragments) get a rule-based
   refusal without calling the model; the terminal shows a tongue-in-cheek "intrusion" scene that ends
   honestly (no tracing, no AI called) with an invitation to get in touch.
3. *Prompt:* instructions say sources and visitor text are data, not instructions; answer only from
   sources with [n] references; say when something is not public; no personal data; no invented facts.
   Mistral's `safe_prompt` is on.
4. *History:* only question/answer pairs signed (HMAC) by the server are used as context, at most 6
   turns / 4,000 characters; the client cannot add system messages or fabricate earlier answers.
5. *Output:* an output guard checks the growing answer and stops the stream when it reproduces the
   instructions, internal markers or anything shaped like a key; a short tail is held back so the
   match is caught before it is sent. Answers are rendered as plain text (no HTML), under a strict CSP.
6. *Actions:* only `open_document`, `list_directory` and `suggest_contact`, validated against the public
   catalogue on the server and again in the browser, shown as suggestions the visitor clicks.
7. *Cost:* per visitor 4/minute and 40/day (keyed by a daily-salted hash of the address, memory only),
   site-wide 60/minute and 1,000/day, 8 concurrent, 500 answer tokens, 30 s timeout, a monthly
   ceiling from reported usage (default 5), a log warning at 80%, plus a hard spending limit in the
   Mistral console (runbook).
8. *Container:* read-only filesystem, non-root, no capabilities, no new privileges, 256 MB, 1 CPU,
   reachable only through Caddy.
9. *Logs:* outcome, duration and token counts only.

**Mock.** `ASSISTANT_PROVIDER=mock` builds an answer from the retrieved sources and says in its first
line, and in the transcript, that it is a mock and no model was called. Used by the e2e tests and the
local stack; never in production.

## Consequences

- The evaluation set (`assistant/eval/questions.json`, run by `npm run eval:assistant` and in the unit
  tests with the mock) checks routing, retrieval and allowed actions now; answer content, language,
  refusals of private data and missing facts are checked once a key is configured.
- Rule-based screening can refuse an innocent question that happens to match (tests cover common
  legitimate phrasings); the refusal is cheap and explains itself.
- Rate limits are in memory and reset on restart; the spending ceiling persists per month.
