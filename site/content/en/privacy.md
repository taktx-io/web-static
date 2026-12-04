---
title: Privacy — TaktX
label: Privacy
description: What taktx.io and the TaktX Assistant process, why, where and for how long.
order: 90
updated: 2026-12-04
---

# Privacy

This statement covers the TaktX company site at taktx.io and the TaktX Assistant. The TaktX Flow product site has its own [privacy statement](https://taktx.io/flow/privacy).

## What the site does not do

No analytics, no tracking cookies, no advertising, no third-party fonts or scripts. The terminal's commands run entirely in your browser; nothing you type as a command is sent anywhere.

## In your browser only

The site stores a few preferences in your own browser: display settings (effects, text mode), sound on or off, whether answers are read aloud, and best scores of the games (local storage), and the command history and assistant conversation of the current tab (session storage, gone when you close the tab). None of this is sent to the server.

## Server logs

The web server keeps a short access log to keep the site working and secure: time, requested page, status and size. The IP address is shortened (the last two parts of an IPv4 address removed), and query strings, browser details and cookies are not logged. The log is deleted after 7 days at most.

## The TaktX Assistant

The assistant is an AI that answers questions using only the public content of this site. It only receives something when you send a question (a plain question, or `ask`), never while you type or browse.

- **What is sent:** your question, the page you are on, and the earlier questions and answers of this conversation in this tab (at most the last few). Do not include personal details you do not want to share.
- **Who processes it:** the question goes to Mistral AI, which runs the language model. By default Mistral processes API requests in the European Economic Area. According to Mistral's terms, API inputs and outputs are kept for up to 30 days to detect abuse and are then deleted.
- **What TaktX keeps:** nothing of the conversation. The assistant service does not store or log questions or answers. It counts requests per visitor for rate limiting using a code derived from your IP address that only exists in memory and changes daily, and it keeps a running total of the month's estimated costs.
- **No actions on your behalf:** the assistant can suggest a page or the contact details; it cannot send e-mail, forms or anything else.

## Matching an assignment (`match`)

With `match` you can have an assignment description compared with the public portfolio.

- **What is sent:** only the text in the input field, once, when you press the button. A file you choose or drop on the terminal (.txt, .md, .docx, .pdf) is read in your own browser; the file itself goes nowhere. Leave out confidential details and names or contact details of people.
- **Who processes it:** Mistral AI, under the same terms as the questions (see above).
- **What TaktX keeps:** nothing. The text and the assessment are not stored or logged, and they do not become part of this tab's conversation.

## Voice (when available)

Talking to the assistant is optional and only starts when you click mic or type `voice on`; only then does your browser ask for the microphone. During the conversation the microphone stays open and one turn at a time is recorded: until you pause briefly, 20 seconds at most. While the assistant speaks, the microphone only listens in your browser for you talking over it (to stop the answer); that sound is kept for under a second and is only sent if you do interrupt, as the start of your next turn. The conversation pauses after 8 seconds of silence and ends with Esc, stop, `voice off`, or when you leave the page or switch tabs.

- **What is sent:** the recording, as plain audio, to the TaktX server, which passes it to Mistral AI's speech recognition (Voxtral) to turn it into text. The text is shown in the terminal and goes to the assistant as a question (see above).
- **Reading aloud:** an answer to a spoken question is turned into speech by Mistral AI as well, unless you typed `mute`. Typed questions are never read aloud.
- **Who processes it:** Mistral AI, under the same API terms as the questions (see above).
- **What TaktX keeps:** nothing. Audio, text and speech pass through the TaktX server only in memory; they are not stored or logged there.
- If voice is not available on the server, there is no microphone button and nothing is recorded.

## Questions

Questions about this statement or your data: see [contact](/contact.md).
