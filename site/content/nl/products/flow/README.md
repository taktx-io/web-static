---
title: TaktX Flow
label: TaktX Flow
description: Een BPMN-procesengine die volledig op Kafka draait. Open source, Apache 2.0.
order: 10
status: realised
aliases: ["TaktX Flow", "Flow", "TaktX BPMN", "TaktX engine", "BPMN-engine", "procesengine", "workflow-engine"]
updated: 2026-11-30
images:
  - { src: "/flow/assets/images/screenshots/console-instance-monitor.png", alt: "Flow Community Console: live monitor van een BPMN-proces met heatmap van de lopende instanties", name: "instance-monitor.png" }
  - { src: "/flow/assets/images/screenshots/console-process-list.png", alt: "Flow Community Console: lijst van gedeployde procesdefinities met versies", name: "process-list.png" }
  - { src: "/flow/assets/images/screenshots/dmn.png", alt: "DMN-beslistabel voor een leningaanvraag, gemodelleerd in Camunda Desktop Modeler en door TaktX Flow uitgevoerd", name: "dmn-decision-table.png" }
links:
  - { label: "taktx.io/flow", href: "/flow/" }
  - { label: "Documentatie", href: "/flow/documentation" }
  - { label: "GitHub", href: "https://github.com/taktx-io" }
---

# TaktX Flow

Gedistribueerde procesorkestratie. Open source onder Apache 2.0.

Een BPMN-procesengine die volledig op Kafka draait. Geen database, geen centrale bottleneck: schaalt per partitie en verwerkt tienduizenden procesinstanties per seconde op gewone hardware.

## Het probleem

Procesengines worden vaak zelf de bottleneck: één centrale database waar elke stap van elk proces doorheen moet. Wie veel processen tegelijk uitvoert, of al met Kafka werkt, wil orkestratie die op dezelfde manier schaalt als de rest van het event-driven landschap.

## Wat het doet

- BPMN 2.0-processen uitvoeren, met bijna volledige dekking van de standaard.
- DMN-beslistabellen en beslisgrafen (DRG’s) native uitvoeren, inline in lopende processen.
- Horizontaal schalen op Kafka, met eigen Kafka-topics per worker voor fijnmazige afstemming.
- Multi-tenancy via namespace-isolatie op infrastructuurniveau.
- Werkt met elke Kafka-compatibele broker, zoals Apache Kafka, Confluent, Redpanda, AWS MSK en Axual.
- De open-source Community Console: procesdefinities deployen en beheren, instanties starten en stoppen, en een live monitor met heatmaps.

## Status

Open source onder Apache 2.0, met documentatie, quickstart en benchmarks op [taktx.io/flow](/flow/). Een cluster-breed dashboard en fijnmazige toegangsrechten in de console staan op de roadmap. Op deze site: [Hoe Flow is gebouwd](/products/flow/architecture.md) en [Flow-benchmarks](/products/flow/benchmarks.md), met de gemeten cijfers.

## Engineering

Procesuitvoering, event-driven verwerking, schaalbaarheid en traceerbaarheid komen hier samen. Flow is het architectuurproject van TaktX bij uitstek.

```text
# kloon en start (Docker vereist)
$ git clone https://github.com/taktx-io/quickstart
$ docker compose up -d
```
