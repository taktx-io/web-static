---
title: Flow benchmarks
label: Benchmarks
description: Measured throughput and latency of TaktX Flow, from Flow's public benchmark report. Only measured numbers, no comparisons.
order: 30
aliases: ["Flow benchmarks", "Flow benchmark", "Flow performance", "throughput of Flow"]
updated: 2026-12-05
---

# Flow benchmarks

What Flow's public benchmark report measured, published in October 2025. Only measured numbers; the report's comparisons with other engines are left out here.

## Sustained throughput

A "typical" process: 10 service tasks of 200 ms each, two timers of 1 minute and a gateway, so one instance takes about 122 seconds. Starts were increased step by step until latency rose sharply.

```chart
id: flow-sustained
type: bar
title: SUSTAINED STARTS, "TYPICAL" MODEL
subtitle: 10 service tasks (200 ms each) · 2 timers (1 min) · 1 gateway · 12 partitions
unit: process instances started per second
max: 2000
ticks: [0, 500, 1000, 1500, 2000]
bars:
  - { label: "1 engine node", value: 850, display: "~850 PI/s", note: ">100k concurrent instances" }
  - { label: "2 engine nodes", value: 1700, display: "~1,700 PI/s", note: ">200k concurrent instances", accent: true }
footnote: "Latency (2 nodes): p50 ~200–250 ms · p95 ~400–500 ms · p99 ~600–800 ms"
caption: "Published Oct 2025: engine nodes 4 vCPU each; Kafka 3×2 vCPU (DigitalOcean managed)."
source: { label: "benchmark, sustained throughput", href: "/flow/documentation/taktx-performance-benchmark/sustained-throughput" }
```

Average process duration stayed close to the theoretical 122 seconds, so timers and workers kept their timing under load. Going from one to two engine nodes nearly doubled the throughput with almost the same latency.

## Raw throughput

An upper bound, not a real-world number: a trivial process without wait states, 1,000,000 instances started as fast as possible, with acks=all and idempotence on.

```chart
id: flow-raw
type: bar
title: RAW THROUGHPUT, TRIVIAL MODEL WITHOUT WAIT STATES
subtitle: 1,000,000 instances as fast as possible · acks=all, idempotence on
header: partitions · nodes · threads · broadcast
max: 150000
bars:
  - { label: " 3 · 1 · 2 · on", value: 35714, display: "35,714 PI/s" }
  - { label: " 3 · 1 · 4 · on", value: 62500, display: "62,500 PI/s" }
  - { label: " 3 · 1 · 6 · on", value: 62500, display: "62,500 PI/s" }
  - { label: " 6 · 1 · 6 · on", value: 66667, display: "66,667 PI/s" }
  - { label: " 6 · 1 · 6 · on", value: 71429, display: "71,429 PI/s" }
  - { label: "12 · 2 · 6 · on", value: 111111, display: "111,111 PI/s", accent: true }
  - { label: "12 · 2 · 6 · off", value: 142857, display: "142,857 PI/s", accent: true }
footnote: "Broadcast off = no exports of state updates (headless). The best single-node run used 4 starter threads."
caption: "Published Oct 2025, same Kafka cluster; one starter node."
source: { label: "benchmark, raw throughput", href: "/flow/documentation/taktx-performance-benchmark/raw-throughput" }
```

How these numbers come about is explained in [How Flow is built](/products/flow/architecture.md).
