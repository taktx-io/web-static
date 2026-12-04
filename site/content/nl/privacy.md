---
title: Privacy — TaktX
label: Privacy
description: Wat taktx.io en de TaktX Assistant verwerken, waarom, waar en hoe lang.
order: 90
updated: 2026-12-04
---

# Privacy

Deze verklaring gaat over de bedrijfssite van TaktX op taktx.io en over de TaktX Assistant. De productsite van TaktX Flow heeft een eigen [privacyverklaring](https://taktx.io/flow/privacy).

## Wat de site niet doet

Geen analytics, geen trackingcookies, geen advertenties, geen lettertypes of scripts van derden. De commando's van de terminal draaien volledig in je browser; wat je als commando typt, gaat nergens heen.

## Alleen in je browser

De site bewaart een paar voorkeuren in je eigen browser: weergave-instellingen (effecten, tekstmodus), geluid aan of uit, of antwoorden worden voorgelezen, en de records van de spelletjes (local storage), en de commandogeschiedenis en het gesprek met de assistent van het huidige tabblad (session storage, weg zodra je het tabblad sluit). Niets daarvan gaat naar de server.

## Serverlogboek

De webserver houdt een kort toegangslogboek bij om de site werkend en veilig te houden: tijdstip, opgevraagde pagina, status en grootte. Het IP-adres wordt ingekort (de laatste twee delen van een IPv4-adres vallen weg), en zoekparameters, browsergegevens en cookies worden niet gelogd. Het logboek wordt na hoogstens 7 dagen gewist.

## De TaktX Assistant

De assistent is een AI die vragen beantwoordt met alleen de openbare inhoud van deze site. Hij krijgt pas iets als je een vraag verstuurt (een gewone vraag, of `ask`), nooit tijdens typen of bladeren.

- **Wat er wordt verstuurd:** je vraag, de pagina waarop je bent, en de eerdere vragen en antwoorden van dit gesprek in dit tabblad (hoogstens de laatste paar). Zet er geen persoonlijke gegevens in die je niet wilt delen.
- **Wie het verwerkt:** de vraag gaat naar Mistral AI, dat het taalmodel draait. Standaard verwerkt Mistral API-verzoeken in de Europese Economische Ruimte. Volgens de voorwaarden van Mistral worden API-invoer en -uitvoer tot 30 dagen bewaard om misbruik te kunnen opsporen en daarna verwijderd.
- **Wat TaktX bewaart:** niets van het gesprek. De assistentdienst slaat vragen en antwoorden niet op en logt ze niet. Voor de limiet per bezoeker telt hij verzoeken met een code die van je IP-adres is afgeleid, alleen in het geheugen bestaat en dagelijks verandert, en hij houdt een lopend totaal bij van de geschatte kosten van de maand.
- **Geen acties namens jou:** de assistent kan een pagina of de contactgegevens voorstellen; hij kan geen e-mail, formulieren of iets anders versturen.

## Opdracht laten matchen (`match`)

Met `match` kun je een opdrachtomschrijving laten vergelijken met het openbare portfolio.

- **Wat er wordt verstuurd:** alleen de tekst in het invoerveld, eenmalig, als je op de knop drukt. Een bestand dat je kiest of op de terminal sleept (.txt, .md, .docx, .pdf) wordt in je eigen browser gelezen; het bestand zelf gaat nergens heen. Laat vertrouwelijke gegevens en namen of contactgegevens van personen weg.
- **Wie het verwerkt:** Mistral AI, onder dezelfde voorwaarden als de vragen (zie hierboven).
- **Wat TaktX bewaart:** niets. De tekst en de beoordeling worden niet opgeslagen of gelogd, en ze komen niet in het gesprek van dit tabblad.

## Spraak (als die beschikbaar is)

Praten met de assistent is optioneel en begint alleen als je op mic klikt of `voice on` typt; pas dan vraagt je browser om de microfoon. Tijdens het gesprek blijft de microfoon open en wordt telkens één beurt opgenomen: tot je even stil bent, hoogstens 20 seconden. Terwijl de assistent spreekt luistert de microfoon alleen in je browser of je erdoorheen praat (om het antwoord te stoppen); dat geluid blijft korter dan een seconde bewaard en wordt alleen verstuurd als je inderdaad onderbreekt, als begin van je volgende beurt. Het gesprek pauzeert na 8 seconden stilte en stopt met Esc, stop, `voice off`, of als je de pagina verlaat of van tabblad wisselt.

- **Wat er wordt verstuurd:** de opname, als gewone audio, naar de server van TaktX, die hem doorgeeft aan de spraakherkenning van Mistral AI (Voxtral) om er tekst van te maken. De tekst verschijnt in de terminal en gaat als vraag naar de assistent (zie hierboven).
- **Voorlezen:** een antwoord op een gesproken vraag wordt ook door Mistral AI omgezet in spraak, tenzij je `mute` hebt getypt. Getypte vragen worden nooit voorgelezen.
- **Wie het verwerkt:** Mistral AI, onder dezelfde API-voorwaarden als de vragen (zie hierboven).
- **Wat TaktX bewaart:** niets. Audio, tekst en spraak gaan alleen via het geheugen van de TaktX-server; ze worden daar niet opgeslagen of gelogd.
- Is spraak op de server niet beschikbaar, dan is er geen microfoonknop en wordt er niets opgenomen.

## Vragen

Vragen over deze verklaring of je gegevens: zie [contact](/contact.md).
