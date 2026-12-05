# TaktX Flow: diagram and charts (draft for approval)

**Status:** approved by Eric, 2026-12-04 (decisions below). On the site since phase 1 (2026-12-05): the
`diagram` and `chart` blocks in `site/content/<lang>/products/flow/architecture.md` and `benchmarks.md`
are now the source of truth; this sheet records where the numbers come from.
**Part of:** the TaktX Stage plan, phase 0. In phase 1 these become catalogue items the assistant may *show*.
It shows them; it does not make them.
**Preview:** `/products/flow/architecture/` and `/products/flow/benchmarks/` on the site (`npm run build:site`).
The draft generator and its HTML were removed once the figures were in the content.

## Rules this draft follows

- Name: everything BPMN-related is **TaktX Flow** or **Flow** (Eric, 2026-12-04); the Flow docs were
  renamed the same day.

- The only source is Flow's own public documentation (`src/assets/docs/content/*.json`, served under
  `/flow/documentation/`). No numbers are taken from elsewhere, and none are rounded beyond what the
  docs say.
- Measured values only. Comparisons and derived claims are left out (see below).
- Every figure gets a caption with its setup and a link to the page it comes from.

## 1. Architecture diagram

Source: section 51, the architecture overview (`/flow/documentation/taktx-engine-architecture`),
including its own drawing (`section_51_…png`: Clients ⇄ Kafka cluster ⇄ Engine nodes + local state
store; Kafka → CQRS event stream topic → stream consumers).

| Element in the diagram | Source wording |
|---|---|
| Clients: applications and services, job workers, user tasks | "Applications and services interact with TaktX exclusively through Kafka" (51); job workers and user tasks have their own topics (56) |
| Kafka cluster, "the only interface" | "All communication and state management is handled via Kafka topics" (51) |
| Topics per job worker, user task and process type, created on demand | "Topics are created on demand for job workers, user tasks, and process types" (51) |
| Plugins talk via topics | "Plugins and custom integrations communicate via Kafka topics" (51) |
| Engine nodes: stateless Kafka Streams workers, each owning a subset of partitions | "Stateless workers…" / "Each engine node is responsible for a subset of partitions" (51) |
| Partitioned by process instance | "messages for a given key (such as a process instance ID) are routed to the correct node" (51) |
| State stores: instances, variables, timers, subscriptions; restored from changelog | "All state—process instances, variables, timers, and message subscriptions—is managed in Kafka Streams state stores" / "restored from Kafka changelogs" (51) |
| Scale out; failover | "add more engine nodes and partitions" / "Other nodes can take over processing" (51) |
| Stream consumers: live process state, 100–200 ms at low load | the CQRS arrow from the drawing (51); "near real time with 100-200ms latency during low loads" (6) |

## 2. Sustained throughput chart

Source: sections 9 and 10 (`…/taktx-performance-benchmark/sustained-throughput`, `…/cpu-memory-usage`).

| | 1 engine node | 2 engine nodes |
|---|---|---|
| Sustained starts | ~850 PI/s | ~1,600–1,700 PI/s (shown as ~1,700, as the conclusion and TL;DR say) |
| Flow nodes per second | ~12,500 peak (~12k) | ~24k |
| Concurrent active instances | >100,000 | >200,000 |
| Latency | p50 200–300 ms, p95/p99 < 500 ms (stable phase) | p50 ~200–250, p95 ~400–500, p99 ~600–800 ms |

Model: 10 service tasks of 200 ms, each with a FEEL expression; 2 timers of 1 minute; 1 gateway;
about 100 bytes of variables. Setup: 12 partitions, 6 threads per node, engine nodes 4 vCPU, Kafka
3×2 vCPU with 8 GB, acks=all, idempotence on, broadcast on.

## 3. Raw throughput chart

Source: section 8 (`…/taktx-performance-benchmark/raw-throughput`): the results table, copied row by row.

| Partitions | Nodes | Streams threads | Broadcast | PI/s |
|---|---|---|---|---|
| 3 | 1 | 2 | yes | 35,714 |
| 3 | 1 | 4 | yes | 62,500 |
| 3 | 1 | 6 | yes | 62,500 |
| 6 | 1 | 6 | yes | 66,667 |
| 6 | 1 | 6 | yes | 71,429 (the text says: 4 client threads) |
| 12 | 2 | 6 | yes | 111,111 |
| 12 | 2 | 6 | no | 142,857 |

This is a trivial model without wait states, so it shows an upper bound and not a real-world
number. My recommendation: the stage shows chart 2 by default and chart 3 only when someone asks
about maximum or raw throughput.

## Deliberately left out

- "~20–50× higher throughput per node than … database-centric engines" and "70–90% fewer cores"
  (section 6). These compare against what teams "commonly report", not against our own measurement.
- Section 12, "Compared to others". Same reason.
- "40× faster than leading competitors" (the Flow landing page).
- Cost, energy and "€ per process instance" claims (sections 6, 13). They are derived, not measured.

Doc links: checked in the built site. The architecture page and both benchmark pages open
(`/flow/documentation/<section>/<subsection>`).

## Decisions (Eric, 2026-12-04)

1. **Concurrent instances:** the stage shows the measured ">200k"; the "millions" sentence in the Flow
   docs' conclusion (section 10) was corrected to "over 200,000" the same day.
2. **Date:** the captions say "Published Oct 2025".
3. **Diagram:** the wording is approved as it is. The Dutch version comes with phase 1.
4. **Name:** everything BPMN-related is TaktX Flow or Flow.
