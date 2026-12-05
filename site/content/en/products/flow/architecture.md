---
title: How Flow is built
label: Architecture
description: The architecture of TaktX Flow, redrawn from Flow's own documentation. Clients, Kafka, stateless engine nodes and state stores.
order: 20
aliases: ["Flow architecture", "architecture of Flow", "Flow Engine"]
updated: 2026-12-05
---

# How Flow is built

Flow is a BPMN engine built natively on Apache Kafka. Kafka is the only interface: clients, engine nodes and plugins communicate through Kafka topics, and all state lives in Kafka Streams state stores.

```diagram
id: flow-architecture
title: How Flow is built
caption: Redrawn from Flow's documentation.
source: { label: "Flow documentation, architecture", href: "/flow/documentation/taktx-engine-architecture" }
nodes:
  - { id: clients, col: 0, row: 0, kicker: CLIENTS, title: "applications and services", lines: ["job workers · user tasks"] }
  - { id: kafka, col: 0, row: 1, kicker: KAFKA CLUSTER, title: "the only interface", accent: true, lines: ["· topics per job worker, user task", "  and process type, created on demand", "· changelog topics for all state", "· plugins also talk via topics"] }
  - { id: consumers, col: 1, row: 1, kicker: STREAM CONSUMERS, title: "live process state", stack: true, lines: ["100–200 ms at low load"] }
  - { id: engine, col: 0, row: 2, kicker: ENGINE NODES, title: "stateless Kafka Streams workers", stack: true, lines: ["each owns a subset of partitions"] }
  - { id: state, col: 1, row: 2, kicker: STATE STORES, dashed: true, lines: ["instances, variables, timers,", "subscriptions; restored from changelog"] }
edges:
  - { from: clients, to: kafka, label: "commands in, events out", both: true }
  - { from: kafka, to: engine, label: "partitioned by process instance", both: true }
  - { from: kafka, to: consumers, label: "CQRS event stream" }
  - { from: engine, to: state, line: true }
notes:
  - "Scale out: add engine nodes and partitions."
  - "A failed node's state is restored from its changelog; other nodes take over."
```

## How a process runs

A client that wants to start a process produces a message to a Kafka topic. Engine nodes, running as Kafka Streams applications, consume it, process it and write results or follow-up events to other topics. The same pattern holds for every interaction: starting a process, completing a user task or handling a timer.

## Scaling and failures

Topics and state stores are partitioned. Each engine node handles a subset of the partitions, and Kafka routes the messages for one process instance to the right node. Under more load you add engine nodes and partitions. If a node fails, Kafka Streams restores its state from the changelog topic and other nodes take over; clients are not affected.

More detail, and the measured numbers, in [Flow benchmarks](/products/flow/benchmarks.md) and the [Flow documentation](/flow/documentation/taktx-engine-architecture).
