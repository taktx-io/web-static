---
title: Flow-benchmarks
label: Benchmarks
description: Gemeten doorvoer en latency van TaktX Flow, uit het openbare benchmarkrapport van Flow. Alleen gemeten cijfers, geen vergelijkingen.
order: 30
aliases: ["Flow-benchmarks", "Flow-benchmark", "prestaties van Flow", "doorvoer van Flow"]
updated: 2026-12-05
---

# Flow-benchmarks

Wat het openbare benchmarkrapport van Flow heeft gemeten, gepubliceerd in oktober 2025. Alleen gemeten cijfers; de vergelijkingen met andere engines uit het rapport staan hier niet.

## Duurzame doorvoer

Een "typisch" proces: 10 service tasks van elk 200 ms, twee timers van 1 minuut en een gateway, dus één instantie duurt ongeveer 122 seconden. Het aantal starts is stap voor stap verhoogd tot de latency sterk opliep.

```chart
id: flow-sustained
type: bar
title: DUURZAME STARTS, "TYPISCH" MODEL
subtitle: 10 service tasks (elk 200 ms) · 2 timers (1 min) · 1 gateway · 12 partities
unit: gestarte procesinstanties per seconde
max: 2000
ticks: [0, 500, 1000, 1500, 2000]
bars:
  - { label: "1 engine-node", value: 850, display: "~850 PI/s", note: ">100k gelijktijdige instanties" }
  - { label: "2 engine-nodes", value: 1700, display: "~1.700 PI/s", note: ">200k gelijktijdige instanties", accent: true }
footnote: "Latency (2 nodes): p50 ~200–250 ms · p95 ~400–500 ms · p99 ~600–800 ms"
caption: "Gepubliceerd okt. 2025: engine-nodes elk 4 vCPU; Kafka 3×2 vCPU (DigitalOcean managed)."
source: { label: "benchmark, sustained throughput", href: "/flow/documentation/taktx-performance-benchmark/sustained-throughput" }
```

De gemiddelde procesduur bleef dicht bij de theoretische 122 seconden: timers en workers hielden hun timing onder belasting. Van één naar twee engine-nodes verdubbelde de doorvoer bijna, met vrijwel dezelfde latency.

## Ruwe doorvoer

Een bovengrens, geen praktijkcijfer: een triviaal proces zonder wachtmomenten, 1.000.000 instanties zo snel mogelijk gestart, met acks=all en idempotence aan.

```chart
id: flow-raw
type: bar
title: RUWE DOORVOER, TRIVIAAL MODEL ZONDER WACHTMOMENTEN
subtitle: 1.000.000 instanties zo snel mogelijk · acks=all, idempotence aan
header: partities · nodes · threads · broadcast
max: 150000
bars:
  - { label: " 3 · 1 · 2 · aan", value: 35714, display: "35.714 PI/s" }
  - { label: " 3 · 1 · 4 · aan", value: 62500, display: "62.500 PI/s" }
  - { label: " 3 · 1 · 6 · aan", value: 62500, display: "62.500 PI/s" }
  - { label: " 6 · 1 · 6 · aan", value: 66667, display: "66.667 PI/s" }
  - { label: " 6 · 1 · 6 · aan", value: 71429, display: "71.429 PI/s" }
  - { label: "12 · 2 · 6 · aan", value: 111111, display: "111.111 PI/s", accent: true }
  - { label: "12 · 2 · 6 · uit", value: 142857, display: "142.857 PI/s", accent: true }
footnote: "Broadcast uit = geen export van state-updates (headless). De beste run op één node gebruikte 4 starter-threads."
caption: "Gepubliceerd okt. 2025, zelfde Kafka-cluster; één starter-node."
source: { label: "benchmark, raw throughput", href: "/flow/documentation/taktx-performance-benchmark/raw-throughput" }
```

Hoe deze cijfers tot stand komen, staat in [Hoe Flow is gebouwd](/products/flow/architecture.md).
