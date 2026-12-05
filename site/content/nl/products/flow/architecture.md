---
title: Hoe Flow is gebouwd
label: Architectuur
description: De architectuur van TaktX Flow, nagetekend uit de eigen documentatie van Flow. Clients, Kafka, stateless engine-nodes en state stores.
order: 20
aliases: ["Flow-architectuur", "architectuur van Flow", "Flow Engine"]
updated: 2026-12-05
---

# Hoe Flow is gebouwd

Flow is een BPMN-engine die van de grond af op Apache Kafka is gebouwd. Kafka is de enige interface: clients, engine-nodes en plug-ins communiceren via Kafka-topics, en alle state staat in Kafka Streams state stores.

```diagram
id: flow-architecture
title: Hoe Flow is gebouwd
caption: Nagetekend uit de documentatie van Flow.
source: { label: "Flow-documentatie, architectuur", href: "/flow/documentation/taktx-engine-architecture" }
nodes:
  - { id: clients, col: 0, row: 0, kicker: CLIENTS, title: "applicaties en services", lines: ["job workers · user tasks"] }
  - { id: kafka, col: 0, row: 1, kicker: KAFKA-CLUSTER, title: "de enige interface", accent: true, lines: ["· topics per job worker, user task", "  en procestype, op aanvraag gemaakt", "· changelog-topics voor alle state", "· ook plug-ins praten via topics"] }
  - { id: consumers, col: 1, row: 1, kicker: STREAM CONSUMERS, title: "live processtatus", stack: true, lines: ["100–200 ms bij lage belasting"] }
  - { id: engine, col: 0, row: 2, kicker: ENGINE-NODES, title: "stateless Kafka Streams-workers", stack: true, lines: ["elk met een deel van de partities"] }
  - { id: state, col: 1, row: 2, kicker: STATE STORES, dashed: true, lines: ["instanties, variabelen, timers,", "subscriptions; hersteld uit changelog"] }
edges:
  - { from: clients, to: kafka, label: "commando's in, events uit", both: true }
  - { from: kafka, to: engine, label: "gepartitioneerd per procesinstantie", both: true }
  - { from: kafka, to: consumers, label: "CQRS-eventstream" }
  - { from: engine, to: state, line: true }
notes:
  - "Opschalen: engine-nodes en partities toevoegen."
  - "Valt een node uit, dan wordt zijn state hersteld uit de changelog en nemen andere nodes het over."
```

## Hoe een proces loopt

Een client die een proces wil starten, zet een bericht op een Kafka-topic. Engine-nodes, die als Kafka Streams-applicaties draaien, lezen het, verwerken het en schrijven resultaten of vervolgevents naar andere topics. Dat patroon geldt voor elke interactie: een proces starten, een user task afronden of een timer afhandelen.

## Schalen en storingen

Topics en state stores zijn gepartitioneerd. Elke engine-node verwerkt een deel van de partities, en Kafka stuurt de berichten van één procesinstantie naar de juiste node. Bij meer belasting voeg je engine-nodes en partities toe. Valt een node uit, dan herstelt Kafka Streams zijn state uit de changelog-topic en nemen andere nodes het over; clients merken daar niets van.

Meer details, en de gemeten cijfers, in [Flow-benchmarks](/products/flow/benchmarks.md) en de [Flow-documentatie](/flow/documentation/taktx-engine-architecture).
