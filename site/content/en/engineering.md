---
title: Engineering in practice
label: Way of working
description: The difference between building AI systems and building software with AI, and how TaktX does both.
order: 20
nav: true
updated: 2026-11-29
---

# Engineering in practice

Building AI systems and building software with AI are two different things. TaktX does both.

## Two sides

**Building AI systems** means making software in which a model plays a part: an agent that carries out a task, a voice interface, an assistant. **Building software with AI** means agents do part of the development work themselves: working out designs, writing code, testing, reviewing.

## Dividing the work

People define the problem, the desired outcome, the architecture and the acceptance criteria. Agents can take over a substantial part of the execution, on their own or in parallel, within boundaries agreed in advance.

Engineering remains a discipline. Architecture decisions are recorded. The context agents receive is controlled. Tests, evaluations, CI and review decide whether something is done, not the impression that it works.

## What changes

Ownership shifts from code to system: fewer questions like "who wrote this line" and more like "who understands why this system works the way it does, and can show it". That asks more of architecture and documentation, not less.

More autonomy is not better by definition. An agent that decides more on its own needs better boundaries, evaluations and fallbacks. And sometimes ordinary, deterministic software is simply the better choice: cheaper, faster, predictable and easier to test.

The principles behind it, from simplicity to autonomy by risk: see [Principles](/principles.md).

## Examples from our own work

vroemmm, Babbl and Terra Formata were built entirely with agentic AI, under human direction. TaktX Flow and GOESB show the architecture side.

```status
realised | TaktX Flow | A distributed BPMN engine on Kafka, open source. | /products/flow/README.md
realised | GOESB | An open benchmark with reproducible measurements of speech recognition on local hardware. | /products/goesb/README.md
prototype | Babbl | A prototype of a voice companion for the home, with a waitlist. | /products/babbl/README.md
in-review | vroemmm | Scooter navigation, submitted for App Store review. | /products/vroemmm/README.md
```
