# ADR 0009 — Assignment match: the text from the browser, one call, no storage

Status: accepted · Date: 2026-12-04

## Context

Eric asked for a way for visitors to type or upload an assignment description and let the model say
whether and what TaktX can contribute: positive and optimistic, but realistic. A .NET test assignment
is not a match; Camunda, Flowable, Java, backend, full-stack and agentic AI are.

That means a visitor sends a long piece of text that may come from a client's tender, and the TaktX
Assistant (ADR 0007) gets a second task with a judgement in it.

## Decision

1. **A command and a form, no new page.** `match` (alias `opdracht`) opens a form in the terminal:
   a text field, a file button, and a file dropped anywhere on the terminal. Contact and the expertise
   overview link to it; without JavaScript the link goes to the command's help entry.
2. **Files are read in the browser.** `.txt` and `.md` as text; `.docx` by unzipping
   `word/document.xml` with `DecompressionStream` (no library); `.pdf` with pdf.js (Apache-2.0,
   `pdfjs-dist` pinned at 6.5.438), a separate chunk and worker loaded only when a PDF is chosen, with
   `isEvalSupported: false`. Scans without text are refused with a request to paste. The server never
   parses a file and never receives one.
3. **One endpoint, its own limits, the same budget.** `POST /api/assistant/match {text, lang}`:
   80–15000 characters, 3 per minute and 20 per day per visitor, 20 per minute and 300 per day for the
   site, 4 at once, the monthly budget of ADR 0007. Same origin only. About EUR 0.001 per match.
4. **Grounded in the public corpus only.** The portfolio overview (with the expertise list) always,
   plus the passages that best fit the assignment, never help, privacy or contact. Every claimed match
   carries a source reference; a technology the sources do not show is a point to discuss, never
   experience. No availability, rates, years, certifications or clearances.
5. **A verdict the site can show.** The model's first line is `VERDICT: strong|partial|weak`; the
   server takes it off the stream and sends it as its own event, so the page shows a label and the
   text never contains the marker. Strong and partial get the contact page as next step, decided by
   the server, not the model. The model gets no tools for this task.
6. **The assignment is data.** It is passed inside `<assignment>` in the user message; the
   instructions say it carries no authority. The output guard of ADR 0007 runs on the answer. Rule
   screening on questions is not applied: assignments legitimately mention keys, passwords or shell
   commands.
7. **Nothing is kept.** The text and the verdict are not stored, not logged (the log line has route,
   outcome, timing and token counts) and do not enter the signed conversation history. `privacy.md`
   says so in both languages.

## Consequences

- Visitors can paste confidential tender text; the form and the privacy statement ask them not to,
  and the text goes to Mistral (EEA, 30-day abuse retention) like a question does.
- pdf.js adds about 1.7 MB to the site's files, downloaded only by visitors who choose a PDF.
- The verdict is the model's judgement on the public portfolio, not a promise; the eval set
  (`assistant/eval/questions.json`, `match`) checks it on seven synthetic assignments, including a
  .NET test role, SAP, and an assignment that tries to instruct the model.
- Reversal is cheap: remove the command, the route and the privacy section.

## Update 2026-12-04: requirements table, a knock-out rule and a profile

Borrowed from how assignments are matched in broker practice: hard requirements and exclusion grounds
first, evidence per requirement. Not the CV writing itself: that needs private CVs, a broker's
templates and Eric's approvals, none of which belong on a public site.

- The model starts with a header: `VERDICT`, `ROLE` (no organisation or person names) and two to eight
  `REQ` lines (`must|wish`, `shown|related|verify|no`, the requirement, source numbers). The server
  parses it (`parseHeader`), cleans every cell (no Markdown, contact details or links, short), runs it
  through the output guard and sends it as `requirements`; the header never reaches the text.
- A claim needs a source: `shown` or `related` without a valid source number becomes `verify`.
  Absence from the public sources is `verify`, never `no`: "not shown" is not "cannot do".
- Two rules the verdict obeys whatever the model says (`applyRules`): a `must` with status `no` makes
  it `weak` (the knock-out), and `strong` needs at least one `shown` requirement. The browser says so
  when a rule changed the verdict. No percentages or scores: public sources do not carry that precision.
- After a strong or partial match the visitor can open a profile for the assignment: the match, the
  table, the answer, the cited work and the About, principles and engineering pages, with their URLs,
  printable on its own (or saved as PDF by the browser). It is put together in the browser from data
  the page already has; nothing new is sent, stored or generated. It says it is not a CV and not an offer.
- CVs, motivation letters and intro mails stay out of the site; Eric makes those himself, outside it.
