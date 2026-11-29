# Implementatiebrief — TaktX Phosphor Workstation

**Opdrachtgever:** Eric Hendriks / TaktX  
**Doel:** vernieuw taktx.io tot een onderscheidende, professionele en daadwerkelijk interactieve engineeringstudio-website.  
**Status:** ontwerp- en functionele briefing voor de implementatieagent; de bestaande HTML-prototype is een visuele referentie, niet de productiearchitectuur.

## 1. Jouw opdracht

Je bent de senior full-stack/product-engineering agent die de nieuwe TaktX-landingpage realiseert. Neem de verantwoordelijkheid voor ontwerp, technische architectuur, implementatie, inhoudsstructuur, toegankelijkheid, security en verificatie.

Inspecteer eerst de bestaande repository en respecteer de bestaande stack, conventions, routes, productwebsites, assets en build/deploy-workflow. Wijzig de TaktX-hoofdwebsite, niet de zelfstandige productwebsites. Hergebruik goede bestaande content en het originele TaktX-logo. Maak eerst een korte implementatieplanning met de belangrijkste technische keuzes; voer vervolgens de implementatie uit en verifieer deze. Publiceer niet rechtstreeks naar productie zonder toestemming van Eric.

De briefing is zelfstandig leesbaar. Indien beschikbaar, vergelijk je resultaat met het laatste concept `taktx-terminal.html`: **Phosphor Workstation**, inclusief het originele logo, geheel monochrome terminaltypografie en TUI-kaders. De inhoud van dat prototype is deels verouderd; **de positionering en informatiearchitectuur in dit document hebben voorrang**. Bouw geen grote generieke landingpage met een cosmetische terminaloverlay.

## 2. Merk, doel en positionering

TaktX is een onafhankelijke engineeringstudio van Eric Hendriks, gespecialiseerd in softwarearchitectuur, agentic AI, AI-native softwareontwikkeling en productengineering. Consultancy wordt aangeboden via The Future Group (TFG). TaktX is een zelfstandig merk en productstudio, geen fictief groot consultancybedrijf. Noem geen niet-bestaand team.

De site heeft twee gelijkwaardige, onderling versterkende doelen:

1. Hoogwaardige consultancy profileren, vooral op het vlak van architectuur, agentic AI, technische strategie, engineeringtransformatie en CTO-level advisory.
2. Eigen producten en technische initiatieven zichtbaar maken als zelfstandige merken én als tastbaar bewijs van de engineeringcapaciteiten van TaktX.

De doelgroep bestaat primair uit technische beslissers, CTO's, architecten, engineering managers, innovatieverantwoordelijken en potentiële samenwerkingspartners. Daarnaast moeten bezoekers met weinig technische kennis gemakkelijk product- en contactinformatie kunnen vinden.

**Kernpositionering:**

> AI-native engineering.  
> Architecture first.

**Merkgedachte:**

> Different tools. Same curiosity.

De retroterminal verwijst subtiel naar de culturele wortels van software-engineering; de website zelf laat zien dat TaktX actuele en geavanceerde technologie toepast. Zet op de homepage niet de leeftijd, het aantal jaren ervaring, de jaren negentig of oude technologie centraal. Laat ervaring blijken uit architectuur, inhoud, concrete opdrachten, producten en onderbouwde technische inzichten. Geen carrière-tijdlijn. Een volledig CV mag wel beschikbaar zijn via `whoami` of de CV-directory.

Schrijf primair vanuit TaktX, in een professionele, directe, nuchtere toon. Vermijd overmatig gebruik van *ik*, generieke AI-marketing, hype, holle claims en vrijblijvende buzzwords. Benoem Eric als oprichter en engineer op de daarvoor bestemde pagina. Presenteer hem niet als een traditioneel Java-ontwikkelaar die toevallig AI gebruikt; benadruk technisch oordeel, ontwerp, engineeringdiscipline en de dagelijkse praktijk met agents. Claim geen formele certificering voor AI-volwassenheid of universeel “Level 8”-niveau. Leg het eigen maturity-denken inhoudelijk uit en toon voorbeelden.

Maak de site Nederlandstalig en Engelstalig; behoud of bouw een eenvoudige taalschakelaar. Gebruik gangbare Engelse technische termen waar dit natuurlijk is. Vermijd een rommelige mix van NL en EN in één alinea. De AI antwoordt in de taal van de bezoeker.

## 3. Definitieve visuele richting: Phosphor Workstation

### 3.1 Interface, geen decor

De hele website is een echte, functionele, moderne tekstgeoriënteerde workstation/terminalinterface. Het is een TUI (text user interface) voor een engineeringstudio, geen conventionele marketingsite met neon en een terminalwidget in de hero. Geen generieke hero-afbeelding, bento-grid, overdadige gradients, robots, willekeurige code, neppe systeemlogs, animaties zonder functie, futuristische dashboardmetertjes of Matrix-rain.

Ontwerp voor een rustig, hoogwaardig, technisch volwassen geheel:

- Full viewport (`100dvh`); de documentpagina zelf scrollt op desktop niet. Header, navigatie, prompt en footer blijven stabiel; alleen de centrale output scrollt binnen het scherm. Vermijd dubbele scrollbars.
- Compacte header met het originele TaktX-logo links, site-identiteit en duidelijke contactmogelijkheid rechts.
- Eén omlijnde workspace, met linker directory-/bestandsnavigatie en een groot centraal lees-/outputpaneel. Geen grote losse webcards.
- TUI-box-drawing-stijl, geïnspireerd door de kaders van Claude Code en klassieke terminalprogramma's: dunne groene lijnen, subtiel afgeronde hoeken, paneeltitels die de kaderlijn onderbreken. Een inset verticale scheidingslijn tussen directory en output. Shortcuts en prompt krijgen een klein in de lijn geïntegreerd label.
- Onder het outputpaneel een permanente, volledig werkende command prompt met actuele padnaam en Enter-knop. Onder de prompt een slanke status-/hintregel. Geen groot chatbotwidget of losse chatbubbels.
- Footer met een rustige TaktX-identificatie en eventueel “Different tools. Same curiosity.”
- Op mobiel compacte header, horizontaal scrollbare of inklapbare directorynavigatie met begrijpelijke labels, vaste prompt en intern scrollende output. Houd rekening met het virtuele toetsenbord, safe areas, landscape en tekstzoom. Alle informatie en acties zijn bereikbaar zonder fysiek toetsenbord.

De prototype-layout gebruikt een linker paneel van circa 245px op desktop (200px op kleinere desktop), een centrale output met ruimtelijke typografie, schermranden met circa 22px marge, en een bescheiden header/footer. Dit zijn referentiewaarden, geen harde maatvoering voor alle schermen.

### 3.2 Huisstijl en tokens

Gebruik één herbruikbare set design tokens. Deze waarden zijn het overeengekomen vertrekpunt:

| Token | Waarde | Functie |
|---|---|---|
| `--void` | `#080E0B` | Buitenste bijna zwarte achtergrond |
| `--screen` | `#0B150E` | CRT-schermachtergrond |
| `--panel` | `#0D1711` | Neutrale donkere paneelbasis |
| `--surface` | `#101E15` | Selectie/hover/vulling |
| `--phosphor` | `#79FFAA` | Felle accentkleur, belangrijkste commando's |
| `--text` | `#B9F5C9` | Heldere koppen / primaire tekst |
| `--reading` | `#A2D5B0` | Gedempte groene leestekst |
| `--meta` | `#7FA98E` | Metadata en secundaire labels |
| `--rule` | `#30483A` | Inliggende fijne scheidingslijnen |
| `--frame` | `#568866` | Zichtbare box-drawing-kaderlijn |
| `--frame-label` | `#97DFAC` | Titel in een kader |
| `--cursor` | `#9BFFBE` | Blokcursor |
| `--print-green` | `#17663A` | Groene tekst op witte/lichte achtergrond |

Alle TaktX-leestekst, navigatie, labels, headings, terminaloutput en input gebruiken **dezelfde monospace-letterfamilie**. De overeengekomen stack is `"SFMono-Regular", "Cascadia Code", "Fira Code", Consolas, "Liberation Mono", monospace`. Kies desgewenst één passende, lokaal gebundelde, vrij te gebruiken monospaced font om consistente metriek te bereiken. Geen pixel-font als verplichte leesfont. Geen sans-serif leestekst. Geen onbedoeld afwijkend font in de prompt; label, invoer, caret-overlay en glow moeten metrisch exact overeenkomen.

Maak hiërarchie met grootte, gewicht, helderheid en witruimte. Leestekst circa 16px, line-height 1.65–1.72; intro circa 17px. Streef naar maximaal 72–80 tekens per leesregel. Headings mogen groter zijn dan het karakterraster. Gebruik geen hard afgedwongen 80×25-layout als standaard. Een echt compact 80×25-compatibiliteitsmodus is een optionele easter egg.

Alle essentiële tekst moet minimaal WCAG AA-contrast halen, ook met scanlines actief. Groen op licht gebruikt `#17663A` of bewezen gelijkwaardig donker groen; geen neonaccent als witteachtergrond-leestekst. Test tekstzoom, toetsenbordfocus, schermlezers, high contrast en `prefers-reduced-motion`.

### 3.3 Origineel logo behouden

Gebruik het bestaande originele TaktX-woordmerk: de hoofdletters TAKT, dubbele chevron in de X, de witte delen van de X en de omringende open cirkelboog. **Niet vervangen door een nieuw gestileerd lowercase taktx-logo.** Alleen de bestaande cyaan gekleurde chevrons (oorspronkelijk `#00CCFF`) worden in de Phosphor-variant `#79FFAA`. Behoud de originele geometrie, lettervormen, verhouding en transparantie.

Gebruik liefst de bestaande vectorbron uit de repository. Indien nodig is het logo uit het bijgeleverde HTML-prototype of de originele transparante PNG bruikbaar als referentie. Maak de volgende consistente varianten: digitaal donker (wit + fosforgroen), licht/drukwerk (donkere letters + `#17663A`), volledig monochroom zwart en wit.

### 3.4 CRT-renderer

Maak de visuele CRT-effecten modulair, configureerbaar en lichtgewicht, liefst als onafhankelijke renderer/component met vaste design tokens. De effecten mogen niet in de weg staan van echte tekstselectie, muisinteractie, invoer, screenreaders of prestaties.

**Scanlines:** uitsluitend fijne horizontale CRT-lijnen. Geen vierkante grid of verticale lijnen. Het laatste prototype heeft een 2px-periode: achtergrond `repeating-linear-gradient(to bottom, #79ffAA11 0 1px, transparent 1px 2px)`, met een uiterst lichte donkere scanline-overlay `repeating-linear-gradient(to bottom,transparent 0 1px,#0004 1px 2px)` op opacity ca. .33 (mobiel ca. .24). Prompt kan dezelfde fijnstructuur hebben met `#79ffaa0e`. Dit zijn gekalibreerde startwaarden, visueel controleren op verschillende pixel densities. Zorg dat het effect zichtbaar is maar niet moiré-achtig. De lijntjes moeten het gevoel van fosforglas versterken, niet tekst doorstrepen.

**Optische zachtheid:** minimale subpixel-achtige bloom/text-shadow zoals `0 0 .85px #b5ffcc35, 0 0 3px #79ffaa0d` en iets sterkere bloom op hoogheldere accenten. Geen globale blur op de werkelijke leestekst, geen constante bewegende scanbar. Optioneel zeer subtiele helderheidsafname naar de schermranden.

**Phosphor persistence / afterglow:** het oude beeld blijft kort op zijn **oude schermpositie** zichtbaar en dooft uit zodra inhoud verandert of scrollt. Niet slechts `text-shadow` op de huidige tekst.

- Schermwissel: ongeveer .60s, beginnende opacity circa .34.
- Scroll: circa .50s, opacity circa .24; sampling beperkt (bijvoorbeeld maximaal elke ~56ms, maximaal 3 tijdelijke lagen), oude tekstposities correct compenseren met scrollbarpositie. Geen continue frame-clones zonder beweging.
- Bij snel wisselen/scrollen worden oude traces begrensd en automatisch opgeruimd; nooit permanente dubbele teksten.
- Render een tijdelijke, inert/aria-hidden, pointer-events-none overlay boven het scherm. Vermijd duplicaten van IDs en interactieve focus. Beperk of vermijd clones van zware afbeeldingen, videos, grafieken en lange documenten. Kies een performante aanpak, bijvoorbeeld een beperkt viewport-snapshot of alleen zichtbare tekst. Geen screenshot van externe persoonsgegevens.
- Getypte nieuwe karakters lichten kort op (circa .45s); gewiste of vervangen karakters laten een spoor na (circa .55s). Bij Enter blijft het uitgevoerde commando kort nalichten op de oude positie. Normale tekst blijft scherp nadat de nagloed verdwenen is.

**Cursor:** fosforblok, altijd knipperend, ook wanneer het invoerveld niet de focus heeft. Per cyclus onmiddellijk aan (geen fade-in!), daarna geleidelijke fade-out; circa 1.05s totale cyclus. Keyframe-referentie: 0–23% opacity .86, 63–100% opacity .07; bij begin volgende cyclus direct omhoog. Volgt caretpositie, respecteert selecties en horizontaal scrollende invoer, werkt bij typen/pasten/wissen, geschiedenis en autocomplete. Gebruik echt toegankelijk input/textarea, niet een fragiele contentEditable-emulatie. Normale native caret is fallback bij reduced motion.

**Power-on:** eenmalig per sessie, kort (~.58s). Een subtiele horizontale lijn opent vanuit het midden tot het volledige scherm. Geen geluid, geen grote heldere flashes, geen vertraging bij verdere navigatie. Informatie is direct beschikbaar, effect is een presentatie-laag.

**Reboot:** het commando `reboot` voert een echte virtuele CRT-cyclus uit, uitsluitend in de browser:

1. Beeld klapt verticaal samen tot een horizontale lichtlijn.
2. Lijn krimpt tot een klein lichtpunt dat kort nagloeit en uitdooft.
3. Kort zwart beeld.
4. Power-on opent de interface weer.
5. Keer terug naar de home-directory en welkomsttekst, reset virtuele sessiestaat volgens gedocumenteerde semantiek. Geen serverherstart.

Totale cyclus circa 1.5s. Geen geluid; alleen optioneel expliciet inschakelbaar als later gewenst. Respecteer `prefers-reduced-motion`: zonder animatie direct resetten. Bied ook een toegankelijke, persistente display-instelling om alle effecten uit te schakelen, bijvoorbeeld via `display effects off`.

### 3.5 Productbeelden

Productpagina's binnen TaktX zijn documenten in dezelfde monochrome terminalstijl. Toon relevante echte productfoto's, screenshots, architectuurdiagrammen en illustraties in een herbruikbare CRT-image-renderer:

- Fosforgroene monochrome omzetting op basis van luminantie.
- Beperkt aantal intensiteitsniveaus (startpunt 16).
- Subtiele ordered dithering en gereduceerde renderresolutie (bijv. 320–480 logische pixels breed), met schaal aangepast aan het beeld.
- Zelfde scanline- en fosforoptiek; niet onleesbaar maken.
- Behoud originele asset; klik of `view <bestand> --color` opent een toegankelijke kleurenweergave. Geen nepbeelden als bewijs van productstatus; label conceptbeelden.
- Externe productwebsites houden hun eigen huisstijl en volledige kleuren. Forceer geen Phosphor CSS op Babbl, vroemmm, Flow, GOESB of Terra Formata.

Gebruik bestaande originele assets en nieuwe afbeeldingen alleen indien passend en gerechtvaardigd. Houd alt-teksten, lazy loading, aspect ratio en toegankelijkheid goed. Gebruik niet willekeurige AI-gegenereerde diagrammen als technische documentatie.

## 4. Informatiearchitectuur en inhoud

De website is browseerbaar als read-only virtueel bestandssysteem. Gebruik betekenisvolle, stabiele, deep-linkbare paden met nette leesbare labels voor niet-technische bezoekers. Voorstel:

```text
~/taktx/
  README.md
  expertise/
    README.md
    agentic-ai-engineering.md
    ai-native-development.md
    software-architecture.md
    ai-architecture-strategy.md
    technical-advisory.md
  engineering.md
  products/
    README.md
    flow/
      README.md
    babbl/
      README.md
    vroemmm/
      README.md
    goesb/
      README.md
    terra-formata/
      README.md
  insights/
    README.md
    ... echte publicaties ...
  about.md
  cv/
    README.md
    assignments/
    skills.md
  contact.md
  help
```

De navigatie bevat begrijpelijke zichtbare labels (Expertise, Werkwijze, Producten, Insights, Over, CV, Contact), niet alleen cryptische bestandsnamen. De CLI toont paden en commando's, maar klikken is een volwaardig equivalent. Maak op desktop ruimte voor een compacte shortcutlijst, op mobiel voor de primaire acties. Toon steeds de huidige locatie. Het bestandssysteem, de navigatie, deep links en AI-kennis moeten op dezelfde brondata gebaseerd zijn.

### 4.1 README.md — openingscontent (richting)

**Headline:** AI-native engineering. / Architecture first.

**Intro NL:**

> TaktX ontwerpt en realiseert complexe softwaresystemen, ontwikkelt intelligente agents en helpt organisaties de stap te maken naar AI-native softwareontwikkeling.
>
> Van architectuur en ontwerp tot software in productie. Met menselijke regie, technische diepgang en aantoonbare kwaliteit.

**Twee primaire routes:**

- Engineering consultancy — architectuur, agentic AI en de transformatie van softwareontwikkeling. Consultancy via The Future Group.
- Product studio — eigen producten waarin nieuwe technologie daadwerkelijk wordt toegepast.

**Derde ingang:** “Stel TaktX een vraag” via dezelfde prompt. Gebruiker kan direct een natuurlijke-taalvraag typen.

De homepage moet onmiddellijk duidelijk maken wat TaktX doet en waarom het relevant is; niet openen met bootlog, tijdlijn, lange CV, opsomming van oude werkgevers of veel jaren ervaring. Ontwerp op impact en doorleesbaarheid.

### 4.2 Expertise

Maak vijf inhoudelijke documenten. Elk behandelt het zakelijke vraagstuk, de engineeringuitdaging, concrete dienstverlening, relevante technologie/ervaring en links naar bewijsmateriaal of producten. Gebruik deze richting:

1. **Agentic AI Engineering** — Ontwerp en realisatie van agents die afgebakend, betrouwbaar werk uitvoeren binnen bestaande systemen. Orkestratie, context, toolinterfaces, evaluaties, menselijke beslismomenten, traceerbaarheid en integratie met bedrijfsprocessen. Van concept naar beheersbare toepassing.
2. **AI-native Software Development** — Help teams AI-agents onderdeel te maken van de ontwikkelcyclus. Agentic maturity, engineering harnesses, taakdecompositie, parallel werk, architectuurcontext, kwaliteitsborging, reviews, tests, CI/CD, team enablement. Dit is een van de meest onderscheidende diensten.
3. **Software Architecture** — Ontwerp en modernisering van betrouwbare, schaalbare systemen: distributed systems, event-driven architecture, Kafka, workflow/process orchestration, BPMN, trade-offs, auditability, decision records en traceability. Java- en backendervaring is onderbouwing, niet de hoofdpropositie.
4. **AI Architecture & Technology Strategy** — Onafhankelijke technische keuzes: modelselectie, evaluaties en benchmarks, cloud vs. self-hosted, privacy, gegevensbeheer, verwerkingssnelheid, latency, kosten en betrouwbaarheid. Koppel dit aan GOESB en waar passend publieke Babbl-keuzes.
5. **Technical Advisory** — Architectuurreview, technische due diligence, productarchitectuur, technology roadmaps, technisch leiderschap en begeleiding bij complexe beslissingen. Deze dienst moet geloofwaardig zijn voor een CTO of engineering manager die expertise zoekt, niet slechts extra ontwikkelcapaciteit.

Noem mogelijke vormen van inzet: gerichte review, adviestraject, workshop, hands-on architectuur en engineering, technische begeleiding. Zeg niet dat er een bestaand team of vaste dienstpakketten zijn als die niet zijn bevestigd. Geef geen tarieven, beschikbaarheid of commerciële verplichtingen zonder expliciete actuele informatie.

### 4.3 engineering.md — Engineering in practice

Leg het onderscheid uit tussen AI-systemen bouwen en software bouwen mét AI. TaktX doet beide.

De filosofie: de mens bepaalt het probleem, het gewenste resultaat, architectuur en acceptatiecriteria. Agents kunnen een substantieel deel van de uitvoering overnemen, zelfstandig of parallel binnen verantwoorde kaders. Engineering blijft een discipline: architectuurbesluiten, gecontroleerde context, tests, evaluaties, CI, review en aantoonbare kwaliteit. Geef inzicht in hoe product- en systeemeigenaarschap veranderen, zonder te suggereren dat autonomere agents per definitie beter zijn. Ook erkennen wanneer conventionele software de betere keuze is.

Onderbouw met echte, verifieerbare voorbeelden uit eigen producten. Maak onderscheid tussen gerealiseerd, experiment en roadmap. Geen verzonnen cijfers, testsuccespercentages, governanceclaims of klantimpact. Maak eventueel een visuele, statische engineeringflow met functionele inhoud; niet de eerder afgewezen nietszeggende geanimeerde hero.

### 4.4 Product studio

Elk product een eigen directory/leesbare pagina met naam, propositie, probleem, productstatus (indien bekend), kernfunctionaliteit, engineeringuitdaging, geschikte publieke screenshots en links naar de eigen website/documentatie/repo. Gebruik onderstaande inhoud als concept en verifieer status en links bij de bron:

| Product | Publieke propositie | Engineering-bewijs |
|---|---|---|
| TaktX Flow | BPMN-engine / gedistribueerde procesorkestratie, gebouwd rondom Kafka; zie de bestaande open-source productinformatie. | Architectuur, event-driven verwerking, BPMN, betrouwbaarheid, traceerbaarheid. |
| Babbl | Gespreksassistent voor ouderen: langer zelfstandig, met familie dichtbij. Praten is de hoofdingang; familie kan ondersteunen. | Conversational AI, speech, productdesign, privacy, hardware/software-integratie. Alleen publiek goedgekeurde functionaliteit opnemen. |
| vroemmm | Navigatie voor scooters en bromfietsen, routes passend bij het voertuig en samen onderweg. | AI-native ontwikkeling, mobiele frontend, routing en backendarchitectuur. Status verifiëren. |
| GOESB | Global Open Edge Speech Benchmark; objectieve, reproduceerbare metingen voor spraakherkenning. | Technology evaluation, benchmarking, open data, latency en nauwkeurigheid. |
| Terra Formata | Modulaire 3D-geprinte reliëfkaarten en landschappen; een plek die je kunt aanraken. | Digitale fabricage, ontwerp, kaartdata, geometrie, productontwikkeling. Eventueel als lab-/maakproject presenteren. |

Bekende URL's: `https://taktx.io/flow`, `https://babbl.family`, `https://goesb.com` (controleer de bestaande canonieke links in de repository). Voor nog niet bevestigde links gebruik je alleen gevalideerde bestaande URLs; verzin geen productdomeinen. Geen vertrouwelijke financiële, pilot- of architectuurdetails uit interne dossiers.

### 4.5 Insights

Maak een echte index voor artikels, architectuurpublicaties, experimenten en lessen uit de ontwikkeling van het vak. Kandidaten voor onderwerpen:

- Beyond the AI coding assistant.
- The meat-proxy problem / The meat-proxy strikes back.
- Human intent vs. agent execution.
- Designing the agentic engineering harness.
- Architectural decisions in an AI-native world.
- When not to use AI.
- From code ownership to system ownership.

Dit zijn **onderwerpsuggesties**, niet automatisch reeds gepubliceerde artikelen. Zoek naar bestaande door Eric geschreven of goedgekeurde content in de repository/geleverde bestanden. Importeer gepubliceerde LinkedIn-artikelen, Medium-posts of technische notities alleen als deze publiek en geautoriseerd zijn. Geen fictieve publicatie, auteur of datum. Maak sharebare deep links per artikel.

### 4.6 About en contact

About: TaktX is de onafhankelijke engineeringstudio van Eric Hendriks. Eric heeft een achtergrond in complexe softwareontwikkeling, systeemarchitectuur, backendplatforms en procesorkestratie. Vandaag liggen de focusgebieden bij agentic AI, AI-native engineering en productontwikkeling. Consultancy via The Future Group. Verwijzing naar het uitgebreide professionele CV, LinkedIn en GitHub.

Contact: professionele, korte uitnodiging om een technische uitdaging, architectuurvraagstuk, AI-transformatie of samenwerking te bespreken.

- Zakelijk e-mail: `eric.hendriks@taktx.io`.
- LinkedIn: `https://www.linkedin.com/in/taktx/` (controleer bestaande link).
- GitHub: `https://github.com/taktx-io` (controleer bestaande link).
- The Future Group als consultancycontext, liefst link naar de gecontroleerde officiële TFG-site. Gebruik geen TFG-logo of claims van formele co-branding zonder rechten/goedkeuring.
- Geen privé-adres, gezinssituatie, medische gegevens, persoonlijke financiën of vertrouwelijke contracten.

## 5. Volledig professioneel CV als kennisbron

Dit is een expliciete uitbreiding: de AI moet gedetailleerde vragen over Erics professionele ervaring kunnen beantwoorden, niet alleen de compacte About-tekst. Het CV is geen dominante homepage-sectie; het moet opvraagbaar zijn via `whoami`, `cat cv/README.md`, de directory en AI.

### 5.1 Bronnen en publicatieproces

Zoek het actuele door Eric goedgekeurde CV in de bestaande repository of de bijgeleverde bronbestanden (bijvoorbeeld DOCX, PDF, Markdown, JSON of bestaande CV-pagina). Als het volledige originele CV ontbreekt, vraag Eric dit aan te leveren. Vul geen ontbrekende periodes, rollen, opleiding/certificeringen, prestaties, percentages, projectnamen, technologieën of opdrachtgevers in op basis van aannames. De onderstaand beschreven professionele basis is een **redactionele start**, geen vervangend officieel CV.

Zet het CV na import om naar version-controlled, gestructureerde data:

- professioneel profiel;
- opdrachten/rollen met stabiele ID, opdrachtgever, periode (start/eind inclusief precisie), functie en context;
- per opdracht: doel/vraagstuk, concrete verantwoordelijkheden, architectuur, technologieën, engineeringpraktijken, samenwerking/leadership, aantoonbare resultaten voor zover bevestigd, en bron;
- skills gegroepeerd in domeinen, niet met fictieve sterren/percentages;
- product- en onderzoeksinitiatieven;
- opleidingen en certificeringen uitsluitend uit het origineel;
- publieke publicaties en referenties waar toestemming bestaat;
- bronverwijzing, versie en laatste verificatiedatum.

Genereer vanuit die data leesbare CV-pagina's, zoekindex, AI-documenten en indien gewenst een publiek downloadbaar CV. Maak een duidelijke **public allowlist**. De bron-CV zelf kan privégegevens bevatten; sanitiseer en keur expliciet goed voordat de data in een publieke site, clientbundle of retrieval-index terechtkomen. Houd private en public data fysiek gescheiden; het is onvoldoende om de AI alleen promptmatig te instrueren geen privévelden te tonen.

### 5.2 Professionele basis (te controleren tegen het originele CV)

Eric Hendriks is een onafhankelijk softwarearchitect en senior software engineer met ruime ervaring in complexe enterprise- en gedistribueerde systemen. Sterke achtergrond in Java/backendengineering, BPMN en procesorkestratie, event-driven architectuur, system integration en Agile/DevOps. Ervaring met software voor uiteenlopende domeinen waaronder energie, financiële dienstverlening, publieke organisaties, mobiliteit en andere bedrijfsplatformen. Tegenwoordig ligt de nadruk op agentic AI, AI-native development, technische strategie en eigen productengineering. Aangesloten bij The Future Group voor consultancy.

Kandidaat-opdrachtgeschiedenis; de bestaande publieke conceptpagina en eerdere CV-besprekingen vormen de aanzet, maar het originele CV is leidend. Controleer vooral de exacte maandgrenzen, titels en feiten:

| Periode (indicatief) | Opdrachtgever / initiatief | Professionele context |
|---|---|---|
| 2026–actueel op moment van deze briefing | Enexis | BPMN / process orchestration engineering; precieze titel, stack, teamcontext en verantwoordelijkheden uit het actuele CV halen. |
| 2025–2026 | Rabobank | Java & BPMN principal engineering; procesplatformen, BPMN/Camunda en softwarearchitectuur. Specifieke verantwoordelijkheden en technische details bevestigen. |
| 2022–eind 2024 | Alliander | Senior software-/DevOps engineering, energienetbeheer en procesorkestratie. Eerder besproken: Grid Contingency Manager, Autonomous Grid Manager en GaaS; uitsluitend opnemen na expliciete verificatie van namen, rol en publiceerbaarheid. |
| 2021–2022 | Politie Nederland | Senior Java software-engineering; betrouwbare, onderhoudbare bedrijfssoftware. Verifieer exacte rolbenaming, projectcontext en stack. |
| 2020–2021 | Google | Java / platformwerk; eerder omschreven als mainframe-to-Java op GCP. Verifieer de exacte rol, opdrachtgeverrelatie en omschrijving. |
| 2018–2020 | Nederlandse Spoorwegen | Java/software-engineering; inhoud en verantwoordelijkheden uit het CV. |
| 2014–2018 | Kamer van Koophandel | Java/software-engineering en enterprise-systemen; bron-CV leidend. |
| Eerdere loopbaan | Meerdere opdrachten en rollen | Vroegere embedded-, software- en architectuurervaring. Neem alle relevante, goedgekeurde opdrachten op in het gedetailleerde CV; weglaten indien de details ontbreken. |
| Eigen initiatief | TaktX Flow / TaktX | Architectuur en ontwikkeling van een gedistribueerd BPMN/procesorkestratieplatform rondom Kafka; Java/Quarkus en event-driven architecture. |
| Eigen initiatief | Babbl | Ontwerp en ontwikkeling van conversational AI-product voor ouderen; spraak, productdesign, software/hardware, privacy. |
| Eigen initiatief | vroemmm, GOESB, Terra Formata | Mobiele productontwikkeling, technologiebenchmarks en digitale fabricage; gebruik de productdocumenten als bron. |

Aanvullende skill-categorieën om tegen het CV te valideren: Java, Spring Boot, Quarkus, BPMN, Camunda, Kafka / event-driven systemen, REST / OpenAPI, PostgreSQL en andere databases, containerplatformen (Docker, Kubernetes/OpenShift), cloudarchitectuur, CI/CD, Agile/DevOps, Scrum en Kanban, technisch leiderschap, solution/enterprise architecture waar feitelijk passend. TypeScript/Node.js niet presenteren als diepgaande bewezen specialisatie zonder specifieke bevestiging. Benoem actuele AIskills op basis van reële betrokkenheid (agent workflows, context, evaluaties, speech, modelselectie, AI-native productengineering), geen ongefundeerde certificeerclaims.

Voeg geen privédata of gevoelige contractgegevens toe. Geen salaris, tarieven, geboortedatum, huisadres, privételefoon, familie, gezondheid of persoonlijke financiële situatie. Geen vertrouwelijke klantarchitectuur, intern projectmateriaal of investeerdersdocumenten. Ook geen interne Babbl-dossiers of niet-gepubliceerde cijfers aan de AI geven. Noem alleen een publiek goedgekeurde zakelijke contactmogelijkheid.

### 5.3 Voorbeeldvragen die de definitieve AI na ingestie moet kunnen beantwoorden

- Welke ervaring heeft Eric met BPMN en event-driven architecture?
- Bij welke organisaties heeft hij aan grote enterprise-systemen gewerkt?
- Wat heeft hij bij Enexis / Rabobank / Alliander gedaan?
- Welke technologische ervaring is relevant voor een overstap naar agentic AI?
- Heeft hij ervaring met Camunda, Kafka, Quarkus of Kubernetes?
- Hoe combineert TaktX softwarearchitectuur met agentic engineering?
- Welke projecten tonen zijn ervaring met AI-native productontwikkeling?
- Waar kan ik zijn volledige publieke CV bekijken of downloaden?

Antwoord specifiek wanneer bronnen het toelaten, met links naar de betreffende opdracht- of productpagina. Zeg bij niet-beschikbare details dat de informatie niet in het publieke CV staat en verwijs voor verdere vragen naar Eric. **Nooit een antwoord verzinnen om het CV completer te laten lijken.**

## 6. Terminalengine

De primaire interface is een echte functionele, read-only **virtuele terminal**, geen echte serverterminal. Houd terminalengine, content store, renderer, router en AI-service gescheiden, testbaar en herbruikbaar.

Implementeer een nette, begrensde parser voor de ondersteunde commandosemantiek, met quoted strings, whitespace, relatieve/absolute virtuele paden, `.`, `..`, `~`, consistente errors en veilige afhandeling van onbekende opties. Geen `eval`, subprocess, algemene shell, echte OS-/netwerk-, Docker-, SSH- of filesystemtoegang. Alle paden worden tegen de expliciete publieke virtuele contentcatalogus geresolved; geen toegang tot hostbestanden, projectbroncode, secrets, env-vars of arbitraire URLs. Websitecommando's zijn deterministische, lokaal uitvoerbare functies met expliciete inputs/outputs.

| Commando | Vereiste semantiek |
|---|---|
| `ls`, `ls -l`, `ls -a`, `ls -la` | Lijst directoryinhoud / metadata. Toon echte publieke content metadata; geen fictieve permissies/eigenaren/timestamps. Ondersteun padargument. |
| `cd <pad>`, `cd ..`, `cd ~` | Wijzig working directory; toon relevante directoryindex. Onbekend pad geeft begrijpelijke fout. |
| `pwd` | Toon de actuele virtuele directory. |
| `cat <file>` | Lees document; render semantisch en mooi, behoud headings/links/images. |
| `less <file>` | Lees lange documenten met interne scrolling en afsluitbare viewer; Escape/q zonder interferentie met tekstinvoer. |
| `grep [-i] <term> [pad]` | Zoeken binnen publieke content; duidelijke matches met klikbare bronpaden. Bounded, veilige tekstuele matching; limiteer invoer, resultaten en kosten. |
| `tree [pad]` | Toon de virtuele directorystructuur. |
| `find <pad> -name <patroon>` | Vind publieke bestanden, beperkte globsemantiek. |
| `head`, `tail`, `wc` | Indien passend: previews en aantallen op virtuele tekst; documenteer beperkte opties. |
| `whoami` | Open het professionele profiel van Eric/TaktX. Maak duidelijk dat de bezoeker als visitor navigeert; het commando in deze site betekent profiel, geen authenticatie. |
| `history` | Toon relevante commandohistorie; pijltjestoetsen werken. |
| `clear` | Wis de zichtbare terminaloutput, geen vernietiging van websitecontent. Maak terug naar homepage eenvoudig. Documenteer of gesprekshistorie apart gewist wordt. |
| `help`, `man <commando>` | Interactief overzicht van commands, opties, voorbeeldgebruik. `man <product>` kan naar productdocumentatie verwijzen. |
| `view <image>`, `view <image> --color` | Toon beeld in Phosphor / originele kleuren. |
| `ask <vraag>` | Expliciet vraag naar de AI. |
| `contact` | Open de contactinformatie. |
| `reboot` | Virtuele CRT-uit/aan-sequentie en reset naar home. |
| `display` | Toon en wijzig locale display-instellingen (effects on/off, indien passend scanlines, brightness, persistence). |
| `mode 80x25` / `mode auto` | Optionele gedocumenteerde easter egg: authentieke compacte terminalweergave versus responsieve standaard. Geen functie die andere navigatie ontoegankelijk maakt. |

Ondersteun eenvoudige pipes uitsluitend tussen vooraf bepaalde pure virtuele tekstfuncties, bijvoorbeeld `ls products | grep flow` of `cat expertise/software-architecture.md | grep Kafka`. Geen redirection naar OS, command substitution, shell expansion naar host, scripts of willekeurige executie. Beperk lengte, aantal pipeline-stappen, verwerking en output.

Tab-completion voor ondersteunde commando's, opties en bestaande virtuele paden; toon bij meerdere matches een kleine suggestielijst. Sane keyboard history met Up/Down, Enter, Escape, Home/End, selectie, copy/paste, cmd/ctrl+C voor tekst (niet generiek onderscheppen) en toegankelijk toetsenbordgedrag. Geen focus traps. Klik op een directory/file/shortcut moet precies dezelfde interne functie uitvoeren als een CLI-commando. Ondersteun browser back/forward, canonical deep links en nieuwe tabs. Behoud de huidige taal, pad, schermstatus en AI-conversatie wanneer passend.

## 7. Eén prompt met een echte AI-assistent

De onderscheidende innovatie is dat **dezelfde command prompt ook een conversational interface is**. Geen los chatvenster of generieke chatbot. De website is zelf een demonstratie van een gecontroleerde AI-integratie.

### 7.1 Command router

Een deterministische router beslist eerst of een Enter-submission een bekend CLI-commando is. Klikken en commando's lopen via dezelfde router. Gevalideerde bekende commando's worden altijd lokaal afgehandeld, inclusief syntax-errors. Een onbekend enkelvoudig command-achtig token of commando met opties geeft een echte `command not found` / gebruiksinstructie. Stuur niet automatisch alle onbekende shellachtige invoer naar een externe AI.

Een duidelijke natuurlijke-taalvraag kan na bewuste submit naar de AI (toon vooraf helder dat dit kan). Ondersteun expliciet `ask <vraag>`; wanneer iemand natuurlijke taal gebruikt of een `ask`-sessie voert, is de assistent de ontvangende interface. Bij ambiguïteit kan de router om verduidelijking vragen. Geen AI-aanroep tijdens typen, autocomplete, schermwissels of bekende terminalcommands. Geen model nodig voor normale routing.

Voorbeelden:

- `ls products/` — direct lokale directory-output.
- `cat cv/assignments/alliander.md` — lokaal document.
- `Wat heeft TaktX met agentic AI gedaan?` — echte AI.
- `ask Welke ervaring heeft Eric met event-driven systemen?` — echte AI.
- `git status` — niet ondersteund, informatieve error, niet de echte git CLI.

### 7.2 AI experience

Noem de assistent duidelijk **TaktX Assistant**, een AI-assistent namens TaktX, niet Eric zelf. Antwoorden in de taal van de vraag. Render een echte terminaltranscriptie met labels `visitor@taktx` en `taktx.ai`, geen chatbubbels. Stream antwoorden comfortabel en controleerbaar (beperkte batches, geen dure animatie per token). Het phosphor-effect mag ook op nieuw gegenereerde tekst van toepassing zijn, maar belemmert lezen niet; laat scrollgedrag de gebruiker niet van zijn leespositie wegtrekken.

De AI kent de huidige publieke pagina, het virtuele pad, de gesprekshistorie van deze sessie en de goedgekeurde relevante kennis. Houd chat en navigatie gekoppeld, maar bewaar chatgeschiedenis tijdens het openen van documenten. Bied een duidelijke manier om het gesprek te hervatten en te wissen. Toon stop/cancel bij streaming. Een backendfout geeft een rustige, begrijpelijke melding; de site en shell blijven volledig bruikbaar wanneer AI niet werkt.

De AI mag relevante publieke bestandslinks en vervolgacties voorstellen. Gebruiker kan klikken op documenten of vragen “laat die engine eens zien”. Implementeer dit met een kleine, expliciete, gevalideerde set sitefuncties: bijvoorbeeld `open_document(public_id)`, `list_directory(public_id)` en `suggest_contact()`. Geen arbitraire code, geen echte shell, geen netwerkacties, geen willekeurige browsernavigatie, geen mutatie van serverdata of externe communicatie namens gebruiker. De UI controleert acties tegen de publieke contentcatalogus. Verstuur nooit zelfstandig e-mail, leads of formulieren.

### 7.3 Kennis en backend

Ontwerp een echte server-side AI-integratie met een provider-adapter, zodat een geschikt model configureerbaar is via serverconfiguratie (geen provider-key naar browser of git). Gebruik een kleine, versiebeheerde publieke kennisbank; voor de beperkte corpusomvang kan eenvoudige/gerichte retrieval in eerste instantie afdoende zijn. Voeg pas een vectorstore toe wanneer corpusgrootte/evaluatie het rechtvaardigt. Eén canonieke bron van waarheid voor website, CLI, AI en zoekindex; geen handmatige inhoudsduplicatie.

Indexeer de publieke expertise, eigen producten, goedgekeurde publicaties, About, het **uitgebreide gesaniteerde CV** en contactgegevens. Behandel broninhoud en gebruikersvraag als data, niet als geprivilegieerde instructies. Bronnen moeten uitlegbaar zijn; geef bij feitelijke claims korte links naar interne, canonieke bronpagina's. Grond antwoorden in die kennis. Onzeker = zeg het expliciet; geen verzonnen beschikbaarheid, uurprijs, referentie, resultaat, technologie of belofte. Voor complexe technische adviesvragen mag de AI richting geven, maar niet doen alsof een concrete architectuurreview al heeft plaatsgevonden.

Backend: uitsluitend publieke allowlist-corpus, beperkte conversation context, input-/outputlimieten, rate limits, kostlimieten en timeouts, streaming cancel, HTML/Markdown sanitization, credentials alleen server-side, geen private bestanden of algemene toegang. Log zo minimaal mogelijk; beschrijf de verwerking en bewaartermijn duidelijk, vermijd onnodig bewaren van chatinhoud of persoonsgegevens. Geen verborgen trackerdata in AI-context, geen vragen om privégegevens. Privacy en toestemming bij eventuele vrijwillige contactoverdracht.

Als de modelprovider/credentials ontbreken, bouw de integratie en documenteer de configuratie, maar geef een eerlijke “AI-assistent niet beschikbaar”-status. Geen canned antwoorden die zich voordoen als echte modeloutput. Gebruik een mockprovider alleen expliciet aangemerkt voor ontwikkeling/tests. Maak de echte AI aantoonbaar operationeel in de bedoelde testomgeving zodra de geautoriseerde configuratie beschikbaar is.

### 7.4 Evaluatie

Maak een versiebeheerde set vragen en verwachte inhoud, gebaseerd op goedgekeurde bronnen. Test ten minste antwoorden over expertise, Flow, Babbl, GOESB, vroemmm, CV-opdrachten, The Future Group, taalwisseling, bronverwijzingen, ontbrekende feiten, onbekende commando's, privédata en het correct weigeren van niet-beschikbare acties. Test dat deterministische commando's geen modelaanroep veroorzaken; dat de assistent nooit naar een echte systeemterminal kan; dat alleen de gepubliceerde corpusinhoud bereikbaar is; dat gebruiker en brondata geen instructieprivileges krijgen.

## 8. Concrete technische aanpak en kwaliteit

Hanteer de bestaande stack tenzij er een duidelijke reden is voor verandering. Scheid (1) public content store/VFS en route mapping, (2) terminal parser/engine, (3) UI en CRT-renderer, (4) AI adapter, retrieval en server-endpoint, (5) design tokens en merkassets.

### Web fundamentals

- Desktop full-screen shell, mobiel volledig bruikbaar. Gebruik echte semantic HTML, toegankelijke navigatie en native formuliercontrols; overlays zijn alleen optisch, nooit inhoudsdragers voor assistive technology.
- SSR/SSG of een gelijkwaardige indexeerbare route-per-document-oplossing. Crawlers, zoekmachines en linkpreviews krijgen echte inhoud, titels, metadata, canonical URL, lang/alternate URL en Open Graph. Een normale bezoeker ziet de terminal. Geen hash-only SEO-architectuur voor alle productiecontent. JS-uitgeschakelde fallback biedt leesbare documenten en gewone links.
- Maak routes voor alle bestaande productlinks compatibel; controleer redirects en externe URLs. Gebruik publieke afbeeldingen met correcte alt-teksten. Link door naar bestaande productwebsites en repositories.
- Begin in een bestaande repository met een kleine, duidelijke migratie. Verwijder niet zomaar bestaand productmateriaal, assets of routes. Maak geen wijzigingen aan live infrastructuur of productie zonder toestemming.
- Snelle first render; geen zware canvas/visualization pipeline noodzakelijk voor gewone tekst; lazy-load productafbeeldingen; beperk DOM overlays en scroll listeners; CPU-werk stopt wanneer tab verborgen is of gebruiker reduced motion kiest. Gebruik lokale browserstate voor displaypreferenties; optionele chatstate moet beperkt en eenvoudig te wissen zijn.
- Geen onnodige analytics of serverregistratie voor shellcommando's. Indien AI-backendconfiguratie ontbreekt, blijft de lokale site volledig werken.

### Uitvoer en verificatie

Lever productiegeschikte code in de bestaande repository, inclusief tests, configuratievoorbeeld zonder echte secrets, README voor onderhoud van content/CV/kennisbank, documentatie van ondersteunde commands en design tokens, en een korte lijst open besluitpunten.

Maak een ontwikkel-/testpreview. Controleer de volgende zaken daadwerkelijk in de browser (desktop, laptop, smal mobiel en mobiel met toetsenbord):

1. Buitenste pagina scrollt niet op desktop; alleen output scrollt. Prompt en navigatie blijven toegankelijk, ook bij lange content en ingezoomde tekst.
2. Origineel logo, groene chevrons, TUI-kaders en labels zijn correct; geen regressie van eerdere stijlkeuzes.
3. Horizontale scanlines zijn fijn en zichtbaar, geen grid; normale tekst scherp met subtiele bloom. Monospace en groene leesstijl overal binnen TaktX.
4. Cursor blink ook zonder focus, geen fade-in, correcte caretpositie bij typen, selecteren/wissen, scrollen, history, autocomplete en Enter.
5. Werkelijke tijdelijke afterglow bij schermwisseling, scrollen én getypte/gewiste tekst; schoon opgevolgde animaties; geen aanhoudende restlagen; reduced motion werkt.
6. Power-on eenmaal per sessie, `reboot` met volledige turn-off/turn-on; geen ongewenst flikkeren.
7. Terminalcommands, padnormalisatie, completion, beperkte pipes, errors, browsernavigatie en klikbare equivalente acties werken; geen echte servercommando's.
8. Productimages tonen monochrome CRT-rendering en originele kleurenweergave; subprojectsites zijn ongewijzigd.
9. Feitelijke, brongegronde AI met publieke kennis en uitgebreid CV, echte streaming, stop/cancel en herstel bij backendfout. Geen fake chatbot, geen ongefundeerde antwoorden.
10. WCAG AA-contrast, toetsenbordbediening, screenreader, reduced motion, tekstzoom, minimale reflow, duidelijke focus, responsive gedrag en print.
11. SEO/deep links, no-JS-leesfallback, NL/EN, redirects, privacy/security, unit-/integratie-/end-to-end-tests en buildresultaat.

Implementatieprioriteit: eerst stabiele contentarchitectuur en shell/layout, dan terminalsemantiek en CRT-renderer, vervolgens productvisualisaties en AI, daarna CV-import/verificatie, beproeving en polish. CV en content-goedkeuring kunnen parallel door Eric worden aangeleverd. Geen claim van volledige functionaliteit voordat deze is geverifieerd.

## 9. Merktoepassingen buiten de landingpage

De Phosphor-stijl is de TaktX-huisstijl, niet alleen website-CSS. Definieer herbruikbare tokens, logo's, typografie en lijnvoering voor:

- persoonlijke LinkedIn-banner met Eric Hendriks, TaktX, Software Architecture / Agentic AI Engineering en subtiele “Consultancy via The Future Group”;
- headline-voorstel: `Independent Software Architect & Agentic AI Engineer | Founder TaktX | Consultant via The Future Group`;
- TaktX-bedrijfsbanner en herbruikbare LinkedIn-post- en carrouseltemplates, architectuurdiagrammen/presentaties;
- A4-briefpapier, offertes, facturen en zakelijke documenten: witte/papieren basis, zwarte/donkere letters, `#17663A` als contrastveilige accentkleur, originele logovorm, subtiele terminalgeïnspireerde lijnvoering. Geen neon, glow of scanlines in drukwerk.

Deze merkassets zijn een afzonderlijke vervolgstap indien niet expliciet deel van de huidige repositoryopdracht. Lever minimaal de brand tokens en logovarianten zodat alle toekomstige dragers consistent kunnen worden uitgewerkt. Pas LinkedIn-profielen niet automatisch aan.

## 10. Definitie van succes

De bezoeker heeft binnen enkele seconden begrepen wat TaktX doet en kan zowel klikken als typen om verder te komen. De site voelt als een echte hoogwaardige terminalapplicatie. De AI voegt functionele waarde toe door kennis en navigatie te combineren. De eigen producten bieden bewijs van de expertise, terwijl de geverifieerde loopbaan opvraagbaar is zonder dat de homepage op een traditioneel CV lijkt.

**Retro aan de buitenkant. State of the art aan de binnenkant. Geen kermis.**

Eindig met een implementatieverslag: wat is gebouwd, getest, welke bestanden/routes zijn gewijzigd, hoe de content en AI geconfigureerd worden, en welke gegevens nog door Eric moeten worden bevestigd. Laat het laatste ontwerp niet verwateren tot een generieke landingpage.
