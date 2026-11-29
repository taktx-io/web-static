# ADR 0004 — One terminal engine for typing, clicking and the build

Status: accepted (phase 2) · Date: 2026-11-29

## Decision

- The terminal is a **pure engine** (`site/web/engine/`): tokenizer/parser, command registry, router,
  completion. It never touches the DOM, the network or anything outside the public catalogue
  (`vfs.<lang>.json` + `corpus.<lang>.json`). There is no `eval`, no generic shell and no globbing.
- **Clicking is typing.** Every link to a document carries `data-vpath` (or `data-cmd`); the UI turns it
  into the command a visitor would type (`cat about.md`, `cd ~/products`) and runs it through the same
  `run()`. The command shows on screen and lands in `history`.
- **Documents are the pre-rendered pages.** Opening a document fetches its static page, takes the
  `<article>` and swaps it in, then `history.pushState`s the real URL. Back/forward, reload, deep links
  and new tabs therefore all show the same document; without JavaScript the link simply navigates.
- **The build uses the engine too**: command tiles in content (`ls products`, `whoami`) get their
  plain-HTML `href` from what the engine would open, and the help page's command reference is generated
  from the registry. There is no second, hand-kept list of commands.
- **Routing (brief §7.1)** is deterministic: a known first word is always a local command (including its
  errors); a sentence-like line is a question for the assistant; anything else is "command not found".

## Semantics worth knowing

- `cat` and `less` do not change the working directory; `cd` does. A deep link or reload starts in the
  document's own directory.
- `grep` is literal (no regular expressions), searches the current directory recursively when no path is
  given, and stops at 50 results. Pipes allow at most three stages, and only between text commands.
- `clear` clears the visible output only; site content and history stay. History lives in
  `sessionStorage` (this tab only, max 100 entries). The assistant's conversation (phase 5) is separate.

## Consequences

Each page is fetched once per session when visited (the HTML is small and cached). Content and
commands cannot drift apart because both come from the same catalogue and registry.
