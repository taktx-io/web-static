---
title: Engineering in de praktijk
label: Werkwijze
description: Het verschil tussen AI-systemen bouwen en software bouwen mét AI, en hoe TaktX beide doet.
order: 20
nav: true
updated: 2026-11-29
---

# Engineering in de praktijk

AI-systemen bouwen en software bouwen mét AI zijn twee verschillende dingen. TaktX doet beide.

## Twee kanten

**AI-systemen bouwen** betekent software maken waarin een model een rol speelt: een agent die een taak uitvoert, een spraakinterface, een assistent. **Software bouwen mét AI** betekent dat agents een deel van het ontwikkelwerk zelf doen: ontwerp uitwerken, code schrijven, testen, reviewen.

## De verdeling van het werk

De mens bepaalt het probleem, het gewenste resultaat, de architectuur en de acceptatiecriteria. Agents kunnen een substantieel deel van de uitvoering overnemen, zelfstandig of parallel, binnen kaders die vooraf zijn afgesproken.

Engineering blijft een discipline. Architectuurbesluiten worden vastgelegd. De context die agents krijgen, is gecontroleerd. Tests, evaluaties, CI en review bepalen of iets af is, niet de indruk dat het werkt.

## Wat er verandert

Eigenaarschap verschuift van code naar systeem: minder vragen als "wie heeft deze regel geschreven" en meer als "wie begrijpt waarom dit systeem zo werkt en kan dat aantonen". Dat vraagt meer van architectuur en documentatie, niet minder.

Meer autonomie is niet per definitie beter. Een agent die meer zelf beslist, heeft betere kaders, evaluaties en terugvalopties nodig. En soms is gewone, deterministische software gewoon de betere keuze: goedkoper, sneller, voorspelbaar en beter te testen.

De principes erachter, van eenvoud tot autonomie naar risico: zie [Uitgangspunten](/principles.md).

## Voorbeelden uit eigen werk

vroemmm, Babbl en Terra Formata zijn volledig met agentic AI gebouwd, onder menselijke regie. TaktX Flow en GOESB laten de architectuurkant zien.

```status
realised | TaktX Flow | Een gedistribueerde BPMN-engine op Kafka, open source. | /products/flow/README.md
realised | GOESB | Een open benchmark met reproduceerbare metingen van spraakherkenning op lokale hardware. | /products/goesb/README.md
prototype | Babbl | Een prototype van een spraakhulp voor thuis, met wachtlijst. | /products/babbl/README.md
in-review | vroemmm | Scooternavigatie, ingediend voor review in de App Store. | /products/vroemmm/README.md
```
