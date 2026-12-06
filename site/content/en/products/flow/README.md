---
title: TaktX Flow
label: TaktX Flow
description: A BPMN process engine that runs entirely on Kafka. Open source, Apache 2.0.
order: 10
status: realised
aliases: ["TaktX Flow", "Flow", "TaktX BPMN", "TaktX engine", "BPMN engine", "process engine", "workflow engine"]
updated: 2026-11-30
images:
  - { src: "/flow/assets/images/screenshots/console-instance-monitor.png", alt: "Flow Community Console: live monitor of a BPMN process with a heatmap of running instances", name: "instance-monitor.png" }
  - { src: "/flow/assets/images/screenshots/console-process-list.png", alt: "Flow Community Console: list of deployed process definitions with versions", name: "process-list.png" }
  - { src: "/flow/assets/images/screenshots/dmn.png", alt: "DMN decision table for a loan application, modelled in Camunda Desktop Modeler and executed by TaktX Flow", name: "dmn-decision-table.png" }
links:
  - { label: "taktx.io/flow", href: "/flow/" }
  - { label: "Documentation", href: "/flow/documentation" }
  - { label: "GitHub", href: "https://github.com/taktx-io" }
---

# TaktX Flow

Distributed process orchestration. Open source under Apache 2.0.

A BPMN process engine that runs entirely on Kafka. No database, no central bottleneck: scales per partition and handles tens of thousands of process instances per second on ordinary hardware.

## The problem

Process engines often become the bottleneck themselves: one central database that every step of every process has to pass through. Anyone running many processes at once, or already working with Kafka, wants orchestration that scales the same way as the rest of the event-driven landscape.

## What it does

- Executes BPMN 2.0 processes, with near-complete coverage of the standard.
- Executes DMN decision tables and decision requirements graphs (DRGs) natively, inline in running processes.
- Scales horizontally on Kafka, with per-worker Kafka topics for fine-grained tuning.
- Multi-tenancy through namespace isolation at infrastructure level.
- Works with any Kafka-compatible broker, such as Apache Kafka, Confluent, Redpanda, AWS MSK and Axual.
- The open-source Community Console: deploy and manage process definitions, start and cancel instances, and a live monitor with heatmaps.

## Status

Open source under Apache 2.0, with documentation, quickstart and benchmarks at [taktx.io/flow](/flow/). On this site: [How Flow is built](/products/flow/architecture.md) and [Flow benchmarks](/products/flow/benchmarks.md), with the measured numbers. A cluster-wide dashboard and fine-grained access control in the console are on the roadmap.

## Engineering

Process execution, event-driven processing, scalability and traceability come together here. Flow is TaktX's architecture project par excellence.

```text
# clone and run (Docker required)
$ git clone https://github.com/taktx-io/quickstart
$ docker compose up -d
```
