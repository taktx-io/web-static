# TaktX — vervolgopdracht: positionering, conversie en conversational interface

## Opdracht en uitgangspunt

Je werkt verder in de bestaande TaktX.io-repository. De Phosphor Workstation is inmiddels gebouwd en de vormgeving is goed bevallen. Gebruik de bestaande implementatie en de eerdere implementatiebrief (`taktx-implementatieprompt.md`) als uitgangspunt. Dit document beschrijft de **nieuwe inzichten en wijzigingen**; bij conflicten over positionering, homepage, call-to-actions, spraak en easter eggs heeft deze vervolgopdracht voorrang.

Inspecteer eerst de huidige code, content, CLI-router, AI-integratie, routes, responsive layout, assets en tests. Behoud de bestaande technische architectuur en werk gericht verder. Bouw geen nieuwe site vanaf nul. Maak de gevraagde verbeteringen, test ze en lever een ontwikkelpreview en beknopt implementatieverslag. Publiceer niet naar productie en wijzig geen andere productwebsites of Babbl-infrastructuur zonder expliciete toestemming van Eric.

## 1. Herijk de doelgroep en de positionering

De TaktX-website is niet primair een acquisitiepagina voor reguliere freelance consultancy. De gangbare inhuurroute begint bij een CV, bemiddelaar of ATS; pas bij de shortlist of intake bezoekt iemand mogelijk de site. Verwacht de volgende bezoekers:

| Herkomst | Behoefte |
|---|---|
| LinkedIn-posts van Eric | Wie zit achter deze visie? Wat doet TaktX en welke andere interessante onderwerpen zijn er? |
| Eigen producten (Babbl, Flow, vroemmm, GOESB, Terra Formata) | Wie ontwikkelt dit, en welke andere producten en technologie maakt TaktX? |
| GitHub/open source | Technische diepgang, documentatie, verwante projecten, expertise. |
| CV, The Future Group en intake | Is dit een interessante, onderscheidende technische professional? Wat kan TaktX betekenen? |
| Persoonlijke introductie | Is er een relevante samenwerking mogelijk? |
| Zoekmachines en gedeelde artikelen | Een concreet technisch onderwerp, benchmark, oplossing of engineeringvraagstuk. |

Daarom positioneren we TaktX primair als **onafhankelijke engineeringstudio en kennisplatform**, met consultancy als een van de manieren waarop TaktX zijn expertise inzet. De producten, inzichten en consultancy zijn gelijkwaardige onderdelen die elkaar versterken.

De site moet ook mensen aanspreken die niet precies begrijpen wat agentic AI, engineering harnesses of event-driven architectuur betekenen. Gebruik begrijpelijke, concrete taal op de eerste laag. Verdieping en jargon mogen beschikbaar zijn in de inhoudelijke documenten, productpagina's, CV en technische publicaties.

**Ontwerpprincipe: nieuwsgierigheid belonen.** Een bezoeker moet in enkele seconden begrijpen wat TaktX doet. Daarna mag de bezoeker steeds meer ontdekken: producten, ideeën, technische details, de AI-assistent en uiteindelijk verborgen retrofunctionaliteit. Laat de diepgang en de opgebouwde expertise vanzelf blijken. Geen nadruk op leeftijd, tientallen jaren ervaring, oude technologie of carrière-tijdlijn op de homepage. Geen schreeuwerige AI-consultancymarketing. Schrijf vanuit TaktX, niet voortdurend in de ik-vorm en niet alsof er een groot team bestaat.

## 2. Maak de homepage menselijker en toegankelijker

De huidige headline “AI-native engineering. Architecture first.” is inhoudelijk goed, maar te technisch als eerste boodschap voor een breed, nieuwsgierig publiek. Behoud deze boodschap waar passend op de engineering-/expertisepagina. Kies voor de homepage een bredere, persoonlijkere merkboodschap:

> **Different tools. Same curiosity.**

Voorgestelde korte Nederlandstalige intro:

> TaktX is een onafhankelijke engineeringstudio die nieuwe technologie onderzoekt, toepast en vertaalt naar werkende producten.
>
> Van complexe software en intelligente systemen tot een nieuwe manier van software ontwikkelen. TaktX ontwerpt wat nodig is en bouwt wat werkt.

Engelstalig inhoudelijk equivalent:

> TaktX is an independent engineering studio exploring new technology and turning it into working products.
>
> From complex software and intelligent systems to a new way of engineering. Designed with purpose, built to work.

Dit is redactionele richting, geen verplicht letterlijke vertaling als een betere, kortere formulering binnen de bestaande tone of voice past. Zorg dat het woord “engineeringstudio” concreet wordt gemaakt door de drie routes hieronder.

Maak de homepage compacter: minder verticale witruimte, iets minder dominante headline wanneer dat nodig is, en de primaire acties direct in het eerste zichtbare scherm (op gebruikelijke desktop- en laptopschermen). De boodschap moet duidelijk zijn zonder scrollen. Behoud de terminalidentiteit, monospace, fosforpalet, originele TaktX-logo, CRT-scans, cursor, nagloed, bootanimatie, TUI-kaders en interne scrolling. Geen nieuwe generieke hero, knoppenzee of losstaande marketingcards.

## 3. Call-to-actions geïntegreerd in de terminal

Het primaire doel is dat bezoekers een betekenisvolle **volgende stap** zetten, niet dat iedere bezoeker meteen een consultancyopdracht aanbiedt. Een gesprek, interessante productverkenning, verdiepende publicatie of professionele verbinding is al waardevol.

### 3.1 Primaire routes op de homepage

Toon drie herkenbare, **volledig aanklikbare** acties. Maak het menselijk leesbare label leidend; het bijbehorende terminalcommando kan klein daarnaast staan.

| Label (NL) | Terminalkundige equivalent | Doel |
|---|---|---|
| Ontdek wat TaktX bouwt | `ls products` | Eigen producten en experimenten |
| Bekijk de expertise | `ls expertise` | Consultancy, architectuur en engineering |
| Laten we praten | `contact` | Laagdrempelige kennismaking, samenwerking of vraagstuk |

Engelse equivalenten: Explore what TaktX builds / Explore our expertise / Let's talk. Gebruik geen “our” als dat een niet-bestaand team suggereert; pas desgewenst aan naar “Explore TaktX expertise”.

Geef de contactactie een iets hogere visuele nadruk, passend binnen de bestaande terminalstijl: fosforhelderheid, inverse/bold terminalselectie, dun kader of een duidelijke focus-/hoverstaat. Geen generieke afgeronde SaaS-knop of groot verkoopblok.

Als de bestaande home twee blokken “Engineering Consultancy” en “Product Studio” bevat: maak ze daadwerkelijk klikbaar en geef de bezoeker een duidelijke actie-indicatie. Voorkom dubbele, concurrerende navigatie als de drie nieuwe acties dezelfde functie overnemen.

### 3.2 AI-prompt als primaire uitnodiging

De terminal is de interface; AI is de intelligentie erachter. Maak de AI-functionaliteit direct vindbaar en begrijpelijk voor niet-technische bezoekers.

Voorstel bij de prompt:

> **Nieuwsgierig? Vraag het TaktX.**  
> Typ een commando of stel gewoon een vraag.

Zodra voice werkelijk beschikbaar is:

> **Nieuwsgierig naar wat TaktX doet?**  
> Vraag het. Typend of pratend.

Laat de bezoeker met één klik voorbeeldvragen kunnen stellen, bijvoorbeeld:

- Wat kan TaktX voor mijn organisatie betekenen?
- Welke producten ontwikkelt TaktX?
- Hoe werkt AI-native softwareontwikkeling in de praktijk?
- Wat is jullie visie op het inzetten van AI-agents?

De vragen gaan via dezelfde prompt/router naar de AI. Voeg `ask` toe aan bestaande shortcuts en help; eventueel als leesbaar label “Vraag TaktX”. Houd de permanente prompt bruikbaar voor gewone terminalcommando's. Geen automatisch geopend chatvenster en geen ongevraagde AI-pop-up.

### 3.3 Contextuele vervolgstappen

Elke inhoudelijke pagina, elk product en ieder artikel eindigt met een passende, compacte, aanklikbare uitnodiging:

| Context | Actie |
|---|---|
| Expertise | Bespreek je technische vraagstuk |
| Engineering/werkwijze | Bekijk voorbeelden uit de praktijk / praat verder |
| Product | Bezoek het product, documentatie of probeer het product als dat daadwerkelijk beschikbaar is |
| Insights | Lees een gerelateerd artikel / bespreek dit onderwerp |
| CV | Bekijk/download het geverifieerde publieke CV / neem contact op |
| AI-gesprek | Verdiep het antwoord via bronnen / zet het gesprek voort met Eric als dat logisch is |

Gebruik links naar bestaande interne routes en gecontroleerde externe productlinks. De AI stelt alleen passende vervolgstappen voor op basis van inhoud en intentie; geen agressieve upselling of repetitieve contactprompt na elk antwoord. Maak de contactroute zichtbaar in de header, ook vanuit een gedeeld artikel of productdocument.

### 3.4 Contactpagina

Open met een brede uitnodiging die past bij de verschillende bezoekers:

> **Een interessant vraagstuk, een goed idee of gewoon nieuwsgierig?**  
> Let's talk.

Een kennismaking kan gaan over softwarearchitectuur, AI, productontwikkeling, een opdracht, kennisdeling of een samenwerking. Bied bestaande, betrouwbare contactroutes aan, primair LinkedIn en zakelijke e-mail. Maak The Future Group zichtbaar als consultancycontext. Beloof geen beschikbaarheid, tarief of afspraakslot zonder actuele bevestiging. Een eventuele e-mail of contactformulier wordt alleen bewust door de bezoeker gestart en verzonden; de AI verstuurt nooit autonoom een bericht.

## 4. Maak TaktX vindbaar vanuit de producten en LinkedIn

De homepage is niet de enige ingang. Zorg dat iedere inhoudelijke pagina via een eigen stabiele, indexeerbare URL geopend kan worden in precies dezelfde terminalinterface, inclusief de correcte directory/actieve locatie. Denk aan bezoekers die rechtstreeks op een publicatie of productpagina binnenkomen.

- `insights/`: echte artikelen en publieke technische inzichten, bijvoorbeeld de meat-proxy-discussie, AI-maturity, agentic engineering harness, menselijke regie, architecture decision making en lessen uit eigen producten. Alleen daadwerkelijk geschreven of goedgekeurde inhoud publiceren.
- Elk artikel heeft een eigen titel, inleiding, datum indien bevestigd, auteur, canonical URL, metadata/Open Graph, relevante interne links en een duidelijke vervolgstap. Deel die artikel-URL vanuit LinkedIn, niet uitsluitend de homepage.
- Productpagina's: behoud herkenbare eigen productidentiteit, links naar de eigen productwebsite, en maak de verbinding met engineeringexpertise en andere projecten inhoudelijk relevant.
- Overweeg op de afzonderlijke productwebsites een rustige “Built by TaktX”-verwijzing naar TaktX. Dit is een vervolgstap: pas die websites niet ongevraagd in deze opdracht aan.
- Open-source/GitHub-documentatie kan later links naar relevante TaktX-insights krijgen als eigenaar van de repo daarmee instemt.
- Controleer bestaande SEO, share previews, canonieke deep links, browser terug/vooruit, taalvarianten en no-JS-leesbaarheid. Geen afhankelijkheid van alleen de homepage of hash-navigatie.

Indien er reeds privacyvriendelijke bezoekersmeting is, definieer desgewenst enkele betekenisvolle events (bijvoorbeeld productlink, expertise, start AI-vraag, vrijwillige contactactie), zonder individuele bezoekers of transcripties onnodig te volgen. Voeg niet zonder toestemming externe trackers toe.

## 5. De volgende stap: voice door hergebruik van Babbl-technologie

TaktX moet een **live demonstratie van conversational AI** kunnen worden. De bestaande TaktX Assistant krijgt naast tekst ook optionele STT (speech-to-text) en TTS (text-to-speech), zo veel mogelijk door hergebruik van generieke technische componenten of diensten uit Babbl. Dit toont hoe TaktX nieuwe technologie daadwerkelijk bouwt en toepast.

Babbl beschikt over relevante bouwstenen voor spraakinteractie, waaronder STT, TTS en een eigen conversational stack met turn detection en barge-in. Inspecteer de daadwerkelijk beschikbare code/deployments en interfaces, niet de theoretische mogelijkheden. Beschouw geen functie als beschikbaar totdat die is geverifieerd.

### 5.1 Interactie: één prompt, drie ingangen

Klikken, typen en praten zijn gelijkwaardige ingangen tot dezelfde TaktX-omgeving:

- Klikken navigeert door publieke content.
- Typen voert bekende virtuele terminalcommands direct lokaal uit, of stelt AI-vragen in natuurlijke taal.
- Praten stelt vragen aan dezelfde TaktX Assistant.

Plaats naast de bestaande opdrachtprompt een **kleine toegankelijke microfoonactie** in de bestaande TUI-stijl. Geen losstaande speechwidget, bollen, avatars of onnodige animaties. Geef de knop begrijpelijke tooltip en aria-label (bijv. “Stel een vraag met je stem”). Maak TTS-afspelen en dempen expliciet bestuurbaar.

Start met een betrouwbare, eenvoudige voice flow:

1. Bezoeker kiest bewust de microfoonknop of `voice on`; vraag pas dan toestemming voor microfoontoegang.
2. Toon een ondubbelzinnige luisterstatus, met zichtbare stopannuleeractie. Gebruik push-to-talk of een duidelijk start/stop-mechanisme als eerste betrouwbare variant.
3. De spraakherkenning toont (indien ondersteund) partials en het definitieve transcript in dezelfde command prompt. Bezoeker kan transcript corrigeren voordat een vraag wordt verzonden. Verstuur geen fragmenten naar de tekst-AI voor het einde van de beurt.
4. Het definitieve transcript wordt via dezelfde AI-router verwerkt. Geen verborgen interpretatie van spraak als echte shellopdracht. Een gesproken gebruikersvraag is natuurlijke taal; bied zo nodig expliciete bevestiging voor interpretatie als een virtueel commando.
5. Het antwoord verschijnt streaming in de terminaltranscriptie, precies als bij typen.
6. Als spraakweergave expliciet aan staat, wordt het antwoord ook hoorbaar via TTS. De bezoeker kan stop/mute gebruiken; een puur getypte vraag blijft standaard stil tenzij de bezoeker zelf audio kiest.
7. Stop de microfoon en audio-workflows bij annuleren, voice off, navigatie waarbij voice niet nodig is, tab sluiten en relevante lifecycle-gebeurtenissen. Vermijd dat meerdere tabs of antwoorden ongewenst gelijktijdig spreken.

Optionele verbeterde handsfree-modus (niet vereist voor de eerste werkende versie): expliciet geactiveerde doorlopende conversatie met hergebruik van Babbl turn detection en barge-in als de bestaande componenten geschikt zijn. Test dit voor desktop en mobiel. Laat de bezoeker altijd stoppen of terugkeren naar tekst. Geen automatische, onverwachte microfoonactivering of verborgen opname.

### 5.2 Commandosuggesties

Integreer met de bestaande CLI-help en router:

| Commando | Gedrag |
|---|---|
| `voice` | Toon beschikbaarheid, huidige status en korte gebruiksinstructie. |
| `voice on` | Activeer voice UI; microfoon uitsluitend na daadwerkelijke gebruikersinteractie en browsertoestemming. |
| `voice off` | Stop microfoon, voice sessie en eventuele audio. |
| `mute` | Stop/demp TTS-weergave; tekst blijft volledig bruikbaar. |
| `unmute` | Herstel expliciet gewenste audio-output, rekening houdend met browserrestricties. |

Gebruik één centrale state machine voor idle, permission requested, listening, transcribing, awaiting confirmation, generating, speaking, muted/error. Toon alleen relevante status. Keyboardgebruik, Enter, command history, caret, transcript, AI-source links en normale navigatie blijven werken.

### 5.3 Architectuur en hergebruik

Onderzoek eerst in overleg met Eric welke Babbl-componenten op een nette manier hergebruikt kunnen worden:

- Een bestaande generieke spraakgateway of service-interface die geschikt en geautoriseerd is voor een tweede client.
- Een deelbare module of library voor streaming STT/TTS, turn detection of audio-processing.
- Een TaktX-specifieke serveradapter voor dezelfde providers en diensten wanneer directe hergebruiksmogelijkheid ontbreekt.

Gebruik bestaande stack, deploymentconventies en passende streamingprotocollen. Kies pas na inspectie tussen WebSocket, HTTP-streaming of andere toepasselijke transportlaag. Browsermicrofoon en audiooutput moeten robuust werken; respecteer browserrestricties en mobiele audio-/permission-lifecycle. Op localhost en in productie via passende beveiligde context.

**Belangrijk: hergebruik technologie, niet Babbl-gebruikers of Babbl-context.**

- TaktX blijft een afzonderlijke publieke applicatie. Geen toegang tot huishoudens, profielen, familiekringen, notities, gebruikersbestanden, medische gegevens, interne Babbl-kennis of authentieke Babbl-gebruikerssessies.
- Gebruik een aparte applicatie-identiteit, autorisatie, afgescheiden credentials, resource-/rate-/kostlimieten en logging. De spraakservice ontvangt niet meer dan nodig. De kennisbron van de AI blijft beperkt tot de goedgekeurde publieke TaktX-documenten en het professionele CV.
- Houd secrets op de server; geen sleutels of interne endpoints in de browserbundle, geen onnodige verspreiding van tokens. Gebruik geen bestaande privéservicecredentials buiten hun geautoriseerde doel.
- Ontwerp misbruikpreventie en maximale audiolengte, simultane sessies, time-outs, streaming annuleren en graceful fallback. Geef duidelijke privacy-informatie over microfoongebruik, verwerking, derde partijen en retentie. Sla standaard geen audio of transcripties duurzaam op als dat niet nodig is.
- Bij ontbreken van toegang, providerconfiguratie of autorisatie: bouw de TaktX-side provider interface en transparante fallback, maar vraag Eric om de benodigde beslissing. Geen mock die zich als echte voice/AI voordoet, en geen onaangekondigde wijzigingen aan de Babbl-productieomgeving.

De tekst-AI en virtuele terminal blijven onafhankelijk functioneel bij ontbrekende mic, geweigerde permission, speechservicefout of TTS-probleem. Toon een rustige melding zoals “Spraak is niet beschikbaar; typ je vraag in de terminal.” Test op cancel, timeout, toestemming weigeren/intrekken, modelbeschikbaarheid en netwerkfouten.

### 5.4 De commerciële en inhoudelijke koppeling

Zodra de daadwerkelijke Babbl-spraaktechnologie in de werkende TaktX-voice flow is geïntegreerd en de claim klopt, plaats een subtiele, aanklikbare vermelding:

> Voice technology powered by Babbl.

Link naar de publieke Babbl-productpagina. Hiermee wordt spraak een concrete en overtuigende productdemonstratie, niet een gimmick. De voice assistant spreekt duidelijk als TaktX Assistant, niet als Babbl-gebruiker of als Eric persoonlijk. Gebruik de TaktX-kennisbank, TaktX-tone of voice en voor voice een geschikte, begrijpelijke stem. Geen mix van productbranding of gebruikersgegevens.

## 6. Behoud de speelse onderlaag: “reward curiosity”

De huidige implementatie bevat succesvolle verborgen features zoals Lunar Lander, `games`, een 80×25-modus en een fictieve `.env`. Die horen bij het concept zolang ze optioneel, functioneel geïsoleerd en **niet dominant in de professionele eerste indruk** zijn.

- Houd games/easter eggs aanwezig, maar verwijder de expliciete spelletjespromotie uit de standaard footer. Laat ze ontdekken via `help`, `games`, virtuele verborgen bestanden en nieuwsgierigheid.
- `mode 80x25` behoudt de hardcore modus. Zorg voor werkelijke karakterceluitlijning, gelijk letterformaat in die modus, consistente kolommen en eenvoudige terugkeer met `mode auto`.
- Games hebben een duidelijke `Esc` of `exit`-route naar het vorige scherm en tonen geen onjuiste actieve directory/Contact-selectie tijdens spelen. Bewaar highscores desgewenst lokaal.
- De fictieve `.env` is uitsluitend statische, duidelijk fictieve publieke content uit het virtuele bestandssysteem. Geen toegang tot echte configuratie of geheimen. Houd humor speels, niet als uitnodiging om echte infrastructuur te onderzoeken.
- Behoud reboot, CRT-effecten en display-instellingen. Maak de CRT-knopstatus duidelijk (aan/uit) en toegankelijk.

De zakelijke voorkant moet rustig en geloofwaardig blijven. Geen extra easter eggs toevoegen om hun eigen waarde; de kwaliteit is juist dat een nieuwsgierige bezoeker ze optioneel ontdekt.

## 7. Implementatievolgorde en acceptatiecriteria

Voer dit als gerichte vervolgiteratie uit, met behoud van werkende onderdelen:

1. Inventariseer huidige situatie en eventuele regressies van eerdere eisen.
2. Herwerk homepagepositionering, intro, primaire CTA's, de promptuitnodiging en contacttekst in NL en EN.
3. Implementeer contextafhankelijke CTA's, artikel/product-deep-links en `ask`-shortcut.
4. Verfijn de verborgen games/80×25 en header/footer uitsluitend waar nodig.
5. Onderzoek beschikbare en geautoriseerde Babbl-spraakcomponenten; kies de minimale werkbare integratie en maak de voice flow werkend. Houd infrastructuurwijzigingen apart en vraag goedkeuring waar nodig.
6. Verifieer de volledige gebruikersreis en test edge cases.

Acceptatie:

- Een nieuwe bezoeker begrijpt zonder specialistisch AI-jargon wat TaktX is en kan binnen enkele seconden producten, expertise, AI of contact vinden.
- Belangrijkste CTA's zijn op gebruikelijke desktop/laptop-afmetingen direct zichtbaar, aanklikbaar, toetsenbordtoegankelijk en dezelfde acties als de onderliggende CLI.
- Een rechtstreeks gedeeld insight of productdocument is begrijpelijk zonder eerst de homepage te zien.
- De site blijft beeldvullend, gebruikt interne scrolling en behoudt de goedgekeurde monochrome Phosphor/TUI-stijl. De homepage voelt niet als een CV of generieke consultancywebsite.
- De AI is herkenbaar, werkt achter dezelfde prompt, toont brongegronde antwoorden en biedt passende vervolgstappen zonder verkoopdruk.
- Voice werkt waar geautoriseerde serviceconfiguratie aanwezig is: opt-in microfoon, correct transcript, tekstantwoord, optionele TTS, lokale mute/stop/annuleeractie, toegankelijke fallback en geen expliciete of impliciete toegang tot Babbl-private data.
- Geen spraak of opnames zonder bewuste gebruikersactie; geen secrets in de browser, geen nieuwe ongeautoriseerde serviceverbindingen, geen onnodige opslag.
- Normale bediening, CLI, command history, CRT, reboot, games, `mode 80x25`, taalwissel en deep links zijn ongewijzigd of aantoonbaar verbeterd.
- Desktop, mobiel inclusief virtueel toetsenbord, reduced motion, focus, contrast, toetsenbordbediening en no-JS-content zijn getest. Bestaande unit-, integratie- en E2E-tests blijven groen; voeg regressietests toe voor nieuwe router/CTA/voice state machine en mislukte permissies.
- Lever een kort rapport met implementatiekeuzes, gewijzigde bestanden, testresultaten, concrete voice-servicebeslissing, configuratievereisten en resterende behoeften aan toestemming of broninformatie. Claim niet “powered by Babbl” of volledige voice functionaliteit zolang die niet werkelijk geverifieerd is.

**Leidende merkgedachte:** Different tools. Same curiosity.  
**Leidend ontwerpprincipe:** nieuwsgierigheid belonen.  
**Voorkant professioneel, onderlaag speels.**  
**Klassieke interface, moderne technologie.**
