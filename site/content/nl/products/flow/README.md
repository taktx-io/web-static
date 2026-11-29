---
title: TaktX Flow
label: TaktX Flow
description: Een BPMN-procesengine die volledig op Kafka draait. Open source, Apache 2.0.
order: 10
status: realised
updated: 2026-11-29
links:
  - { label: "taktx.io/flow", href: "/flow/" }
  - { label: "Documentatie", href: "/flow/documentation" }
  - { label: "GitHub", href: "https://github.com/taktx-io" }
---

# TaktX Flow

Gedistribueerde procesorkestratie. Open source onder Apache 2.0.

Een BPMN-procesengine die volledig op Kafka draait. Geen database, geen centrale bottleneck: schaalt per partitie en verwerkt tienduizenden procesinstanties per seconde op gewone hardware.

## Engineering

Procesuitvoering, event-driven verwerking, schaalbaarheid en traceerbaarheid komen hier samen. Flow is het architectuurproject van TaktX bij uitstek.

## Zelf proberen

```text
# kloon en start (Docker vereist)
$ git clone https://github.com/taktx-io/quickstart
$ docker compose up -d
```
