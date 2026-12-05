# ADR 0010 — The stage: the model directs published items, it does not create them

Status: accepted · Date: 2026-12-05

## Context

Eric's brief for the TaktX Stage asks for a presentation beside the assistant's answer: product
visuals, diagrams, charts, experience and quotes that change while the answer is typed or spoken. In
the brief the model supplies the content of these components. That is where invented features,
numbers and architecture would come from, and the site's rule is that it never invents facts about
Eric, clients, products or dates (ADR 0007).

Phase 1 made the material: `diagram` and `chart` blocks in the content, `quotes` in front matter, and
a catalogue per language (`assets/stage.<lang>.json`) of products, client experience, quotes and
figures, all from published pages and checked by the build.

## Decision

1. **The model only names items.** It can write cue lines and nothing else for the stage:
   `STAGE: show <id>`, `STAGE: focus <id> [<part>]`, `STAGE: remove <id>`, `STAGE: clear`. A part is a
   node id of a diagram or the number of a chart bar. What an item looks like and says comes from the
   catalogue in the browser, never from the model. "No invented benchmarks or features" is a property
   of the system, not a prompt instruction.
2. **Cues are plain text, not tools.** A cue belongs to a position in the answer ("show the diagram,
   then explain it"), which a tool call cannot express. The same parse-and-validate approach as the
   assignment match (ADR 0009, `VERDICT:`): the server takes every line with the marker out of the
   stream before the output guard, so the visitor, the voice and the signed history never get it.
3. **Validated against the items offered for this question.** The server offers at most 8 items: those
   of a named document or the current topic (phase 0), those of the best source, and
   figures and quotes from the best four sources. A product or client experience from a lower source is
   not offered: a passing match is not what the question is about. A cue for anything else, an unknown
   part or a malformed line is dropped silently; words after a valid cue are ignored. At most 8 cues
   per answer; a repeated `show` counts once.
4. **Positions, not timers.** Each valid cue goes to the browser as an SSE event `cue {op, id, part?,
   at}`; `at` is the number of answer characters before it, in the same text the `delta` events carry
   and the voice's `say {start, end}` events point into. The browser applies a cue when typing reaches
   `at`, or by voice when the sentence containing `at` starts (phase 3). A stopped answer drops cues
   that have not taken effect.
5. **A default scene from the server.** `meta.scene` holds the first product, experience or figure of
   the named document (or topic), else of the best source; never a quote. The stage therefore shows
   something sensible before the first word, and the model is told what is already on it. Without a
   catalogue the scene is empty and the stage is off; cue lines are still removed.
6. **Labels.** A quote is always shown as Eric's view. The prompt rule of phase 0 is sharpened: facts
   from the sources carry no label; only a view, a proposal and an expectation are labelled.
7. **Mock and logging.** The mock provider writes cues by a fixed rule (show the first offered figure,
   focus its first part), so the browser's stage can be tested end to end without a model. The log line
   gets the number of cues and nothing else.

## Consequences

- The stage can only be as rich as the published content. A Babbl deep-dive needs a public "how it
  works" section approved by Eric first; until then the stage shows the product and says the technical
  details are not public.
- `mistral-small` follows the cue format after one round of prompt tuning (2026-12-05, a few euro
  cents): it shows the right figure before the explanation and focuses diagram parts in order. It
  rarely focuses chart bars and sometimes places a cue after the sentence; both are harmless (a late
  cue applies at the end). A larger model is not needed for now.
- The prompt grows by about 250 tokens when items are offered (about EUR 0.00004 per question).
- New item kinds (a code sample, a comparison) need catalogue entries, a renderer and, for anything
  that makes claims about others, Eric's approval; Comparison and Code are out of the first version.

## Update 2026-12-05: the browser (phase 3)

- The stage is a `section.scene` in the answer block, drawn from the catalogue with `textContent` and
  the build's own figure renderer. Cues wait in a queue until the visible answer reaches `at` (typed:
  the text that has arrived; spoken: the text the voice has revealed). Nothing is applied before the
  catalogue has loaded, so an id it lacks never pushes a real item off the stage.
- On a wide podium (≥ 1100 px) the stage stands beside the answer and stays in view while the text
  scrolls; on narrow screens and in Explore it stands above the answer. `mode 80x25` shows the answer
  and its sources line only.
- The final scene is kept with the answer in this tab (sessionStorage) and shown again from the
  Gesprek panel; only role, text and signature of the history go to the server.
- A question about the terminal itself (help, commands, games) no longer inherits the conversation's
  topic, so it gets no stage.

## Update 2026-12-05: continuity, interruption and phones (phase 4)

- **One composition across follow-ups.** The browser sends the ids its stage showed after the last
  answer (`stage`). The server keeps those still offered for the new question when one belongs to its
  subject (named or the topic) and returns them as `meta.scene` with `meta.carried: true`; the prompt
  tells the model to build on them. They stay on screen without the entrance glow. A question about
  another product starts a new scene. A named product's own figures (its directory, e.g.
  `products/flow/*`) are always offered, whatever retrieval ranked.
- **Interruption.** An answer stopped by Esc, by a new question or by speaking over the voice drops its
  pending cues; the stage keeps what was visible, and that is what the follow-up builds on.
- **Phones and narrow podiums.** The stage is a sticky strip at the top of the answer (at most a third
  of the screen), scrolled to the item in focus; with reduced motion items appear and leave at once.
- **Tested** as Eric's acceptance scenario (stage brief §12): typed steps 1–8 and spoken steps 9–10 in
  `tests/e2e/acceptance.spec.mjs`, on desktop and phone, with the mock provider and a stubbed voice;
  the follow-up cases in `assistant/eval/questions.json` (`scenario-*`) against `mistral-small`
  (2026-12-05, 7/8 then 8/8 after widening one wording check; a few euro cents).
- **Not yet:** a Babbl technical deep-dive. Babbl has no public "how it works" section, so a technical
  follow-up keeps the product on the stage and answers from the product page only (no Flow figures).
