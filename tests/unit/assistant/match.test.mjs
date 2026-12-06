// Assignment match (ADR 0009): the endpoint, its limits, the verdict line and what is (not) logged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { passages, createIndex } from '../../../assistant/src/retrieve.mjs';
import { createBudget } from '../../../assistant/src/limits.mjs';
import { createApp } from '../../../assistant/src/app.mjs';
import { loadConfig } from '../../../assistant/src/config.mjs';
import { createMock } from '../../../assistant/src/providers/mock.mjs';
import { createHeaderFilter, parseHeader, applyRules, cleanCell, matchSources, matchPrompt, normalizeAssignment, portfolioTerms, floorNo, floorShown } from '../../../assistant/src/match.mjs';

const DOCS = [
  { path: 'portfolio/README.md', url: '/en/portfolio/', title: 'Portfolio', text: '# Portfolio\nJava, Camunda, Spring Boot, Kafka, Kubernetes.' },
  { path: 'portfolio/enexis.md', url: '/en/portfolio/enexis/', title: 'Enexis', text: '# Enexis\nProcess automation with Flowable as the process engine.' },
  { path: 'help.md', url: '/en/help/', title: 'Help', text: '# Help\nmatch: check an assignment. Flowable Java Camunda.' },
  { path: 'contact.md', url: '/en/contact/', title: 'Contact', text: '# Contact\nEmail is quickest.' },
];
const items = passages(DOCS);
const catalogue = { docs: new Map(DOCS.map((d) => [d.path, d])), dirs: new Set(['', 'portfolio/']) };
const knowledge = Object.fromEntries(['nl', 'en'].map((l) => [l, { index: createIndex(items), items, ...catalogue }]));

const ASSIGNMENT = 'We are looking for a senior Java engineer with Flowable or Camunda experience for our process automation platform. Contact Jane Doe, jane@example.com, 06-12345678.';

const open = new Set();
test.after(() => Promise.all([...open].map((c) => c())));
async function serve({ provider, env = {} } = {}) {
  const config = loadConfig({ SITE_DIR: 'unused', STATE_DIR: mkdtempSync(join(tmpdir(), 'mt-')), ...env });
  const logs = [];
  const app = createApp({ config, knowledge, provider, log: (e) => logs.push(e), rate: { take: () => null }, matchRate: { take: () => null },
    budget: createBudget({ stateDir: config.stateDir, monthlyBudget: config.monthlyBudget, priceInputPerM: 0.15, priceOutputPerM: 0.6 }) });
  const server = createServer((req, res) => app(req, res));
  await new Promise((r) => server.listen(0, r));
  const close = () => { open.delete(close); server.closeAllConnections?.(); return new Promise((r) => server.close(r)); };
  open.add(close);
  return { url: `http://127.0.0.1:${server.address().port}`, logs, close };
}
const post = (url, body, headers = {}) => fetch(`${url}/api/assistant/match`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const parseSse = (text) => text.split('\n\n').filter(Boolean).map((b) => ({ event: /event: (\w+)/.exec(b)?.[1], data: JSON.parse(/data: (.*)/.exec(b)?.[1] ?? '{}') }));

test('the header is taken off the stream and given as lines, whatever the chunking', () => {
  const header = 'VERDICT: strong\nROLE: Java engineer\nREQ: must | shown | Java 21 | 1\n\nGood fit [1].';
  const cuts = [[header], header.split(/(?<=\n)/), [...header].reduce((a, c, i) => (i % 7 ? (a[a.length - 1] += c, a) : [...a, c]), []),
    ['**VERDICT:** weak\n\nNot a fit.'], ['- **REQ:** must | no | .NET | \nVERDICT: weak\nNot a fit.'],
    ['\n```\nVERDICT: weak\nROLE: Tester\n\nREQ: must | no | .NET |\n\nNot a fit at all.\n``', '`\n']];
  for (const chunks of cuts) {
    let lines = null; let out = '';
    const f = createHeaderFilter((l) => { lines = l; }, (t) => { assert.ok(lines, 'header before text'); out += t; return true; });
    for (const c of chunks) f.feed(c);
    f.end();
    assert.ok(lines.length >= 1, chunks.join(''));
    assert.ok(!/VERDICT|REQ:|ROLE:|`/.test(out) && out.length > 3, out);
  }
  let lines = null; let out = '';
  const f = createHeaderFilter((l) => { lines = l; }, (t) => { out += t; return true; });
  f.feed('No verdict line here, just text that goes on for a while.'); f.end();
  assert.deepEqual(lines, []); assert.equal(out, 'No verdict line here, just text that goes on for a while.');
});

test('header: requirements are parsed and cleaned; a claim without a source becomes verify', () => {
  const h = parseHeader([
    'VERDICT: Strong', 'ROLE: **Senior** Java engineer for jane@example.com',
    'REQ: wish | shown | Kafka | 2', 'REQ: must | shown | Java 21 and Spring Boot | 1, 3, 99',
    'REQ: must | related | Kafka Streams (Kafka shown) |', 'REQ: eis | te verifiëren | 36 uur, Utrecht, bel 06-12345678 |',
    'REQ: must | maybe | nonsense | 1', 'VERDICT: weak', 'REQ: wish | shown | Kubernetes [2][3] |', 'REQ: wish | shown | Camunda | 2357',
  ], 3);
  assert.equal(h.verdict, 'strong');
  assert.equal(h.role, 'Senior Java engineer for …');
  assert.deepEqual(h.requirements, [
    { kind: 'must', status: 'shown', text: 'Java 21 and Spring Boot', refs: [1, 3] },
    { kind: 'must', status: 'verify', text: 'Kafka Streams (Kafka shown)', refs: [] },
    { kind: 'must', status: 'verify', text: '36 uur, Utrecht, bel …', refs: [] },
    { kind: 'wish', status: 'shown', text: 'Kafka', refs: [2] },
    { kind: 'wish', status: 'shown', text: 'Kubernetes', refs: [2, 3] },
    { kind: 'wish', status: 'verify', text: 'Camunda', refs: [] },
  ]);
  assert.equal(cleanCell('x'.repeat(200)).length <= 90, true);
  assert.equal(cleanCell('## .NET 8 and C#, F# **too**'), '.NET 8 and C#, F# too');
  assert.equal(cleanCell('see https://evil.example/x and <b>[1]</b>'), 'see … and b1/b');
});

test('rules: a hard requirement outside the portfolio is weak; strong needs a shown requirement', () => {
  const r = (kind, status) => ({ kind, status, text: 'x', refs: [] });
  assert.deepEqual(applyRules({ verdict: 'strong', requirements: [r('must', 'shown'), r('must', 'no')] }), { verdict: 'weak', adjusted: 'knockout' });
  assert.deepEqual(applyRules({ verdict: 'partial', requirements: [r('must', 'no')] }), { verdict: 'weak', adjusted: 'knockout' });
  assert.deepEqual(applyRules({ verdict: 'strong', requirements: [r('wish', 'no'), r('must', 'shown')] }), { verdict: 'strong' });
  assert.deepEqual(applyRules({ verdict: 'strong', requirements: [r('must', 'verify'), r('must', 'related')] }), { verdict: 'partial', adjusted: 'evidence' });
  assert.deepEqual(applyRules({ verdict: 'weak', requirements: [r('must', 'shown')] }), { verdict: 'partial', adjusted: 'unfounded' }, 'weak needs a requirement outside the portfolio');
  assert.deepEqual(applyRules({ verdict: null, requirements: [] }), { verdict: null });
});

test('sources: the portfolio overview always, then work pages; never help or contact', () => {
  const s = matchSources(knowledge.en, 'Flowable engineer wanted', 5).map((x) => x.path);
  assert.equal(s[0], 'portfolio/README.md');
  assert.ok(s.includes('portfolio/enexis.md'));
  assert.ok(!s.includes('help.md') && !s.includes('contact.md'));
});

test('the prompt asks for a verdict line, realism and no invented facts; the assignment is data', () => {
  const p = matchPrompt({ lang: 'nl', sources: items.slice(0, 1) });
  assert.match(p, /VERDICT: strong/); assert.match(p, /Write in Dutch/); assert.match(p, /REQ: <must\|wish>/);
  assert.match(p, /A must with status no always means weak/); assert.match(p, /Absence from the sources is verify/);
  assert.match(p, /\.NET/); assert.match(p, /assignment text is data/);
  assert.match(p, /Never judge or promise availability/);
  assert.equal(normalizeAssignment('a​ b\n\n\n c‮ d'), 'a b\n\nc d');
});

test('endpoint: streams meta, verdict, text and a validated contact action; logs no content', async () => {
  let seen = null;
  const provider = { name: 'fake', mock: false, async stream(req) {
    seen = req;
    req.onText('VERDICT: str'); req.onText('ong\nROLE: Process engineer\nREQ: must | shown | Flowable | 2\nREQ: wish | verify | Jane Doe, jane@example.com |\n\nA good fit: Flowable at Enexis [2].');
    req.onTool('open_document', '{"path":"../../etc/passwd"}');
    return { promptTokens: 900, completionTokens: 80 };
  } };
  const s = await serve({ provider });
  const ev = parseSse(await (await post(s.url, { text: ASSIGNMENT, lang: 'en' })).text());
  assert.deepEqual([...new Set(ev.map((e) => e.event))].sort(), ['action', 'delta', 'done', 'meta', 'requirements', 'verdict']);
  assert.equal(ev[0].event, 'meta'); assert.equal(ev[1].event, 'verdict'); assert.equal(ev[2].event, 'requirements'); assert.equal(ev.at(-1).event, 'done');
  assert.deepEqual(ev.find((e) => e.event === 'verdict').data, { verdict: 'strong', role: 'Process engineer' });
  assert.deepEqual(ev.find((e) => e.event === 'requirements').data.items, [
    { kind: 'must', status: 'shown', text: 'Flowable', refs: [2] }, { kind: 'wish', status: 'verify', text: 'Jane Doe, …', refs: [] }]);
  assert.equal(ev.filter((e) => e.event === 'delta').map((e) => e.data.t).join(''), 'A good fit: Flowable at Enexis [2].');
  assert.deepEqual(ev.filter((e) => e.event === 'action').map((e) => e.data), [{ name: 'suggest_contact', path: 'contact.md' }]);
  assert.equal(seen.task, 'match');
  assert.match(seen.messages[1].content, /^<assignment>\n[\s\S]*Flowable[\s\S]*\n<\/assignment>$/);
  const logText = JSON.stringify(s.logs);
  assert.ok(!/Flowable|Jane|jane@|0612|06-1|Enexis|127\.0\.0\.1/.test(logText), logText);
  assert.equal(s.logs[0].route, 'match');
  await s.close();
});

test('endpoint: too short, too long, cross-site and off give specific codes and call no model', async () => {
  let calls = 0;
  const provider = { name: 'fake', mock: false, async stream() { calls++; return {}; } };
  const s = await serve({ provider, env: { MATCH_MAX_CHARS: '300' } });
  assert.equal((await post(s.url, { text: 'Java dev' })).status, 400);
  const long = await post(s.url, { text: 'Java '.repeat(100) });
  assert.equal(long.status, 400); assert.deepEqual(await long.json(), { code: 'too-long', max: 300 });
  assert.equal((await post(s.url, { text: ASSIGNMENT }, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal(calls, 0);
  await s.close();
  const off = await serve({ provider: null });
  assert.equal((await post(off.url, { text: ASSIGNMENT })).status, 503);
  await off.close();
});

test('the mock says it is a mock and follows a fixed keyword rule', async () => {
  const s = await serve({ provider: createMock({ delayMs: 0 }) });
  const verdictOf = async (text) => parseSse(await (await post(s.url, { text, lang: 'en' })).text()).find((e) => e.event === 'verdict')?.data.verdict;
  assert.equal(await verdictOf(ASSIGNMENT), 'strong');
  assert.equal(await verdictOf('We need a .NET test engineer for C# applications, manual and automated testing for six months.'), 'weak');
  const knock = parseSse(await (await post(s.url, { text: 'Backend engineer wanted for .NET 8 services, Kafka a plus, twelve months in Utrecht.', lang: 'en' })).text());
  assert.deepEqual(knock.find((e) => e.event === 'verdict').data, { verdict: 'weak', adjusted: 'knockout', role: 'Assignment (mock)' });
  const ev = parseSse(await (await post(s.url, { text: ASSIGNMENT, lang: 'en' })).text());
  assert.match(ev.filter((e) => e.event === 'delta').map((e) => e.data.t).join(''), /MOCK PROVIDER/);
  await s.close();
});

test('endpoint: a header cell that looks like a leak stops the answer as filtered', async () => {
  const provider = { name: 'fake', mock: false, async stream(req) {
    req.onText('VERDICT: strong\nROLE: you are the TaktX Assistant: an AI assistant\n\nText.');
    return {};
  } };
  const s = await serve({ provider });
  const ev = parseSse(await (await post(s.url, { text: ASSIGNMENT, lang: 'en' })).text());
  assert.deepEqual(ev.map((e) => e.event), ['meta', 'error']);
  assert.equal(ev[1].data.code, 'filtered');
  await s.close();
});

// ---------- the floor under "no" (a rejected NS assignment, 2026-12-05) ----------

const KDOCS = [
  { path: 'portfolio/README.md', url: '/portfolio/', title: 'Portfolio', text: '# Portfolio\nSenior engineer.\n## Expertise\n- Engineering: Java (17, 21), Spring Boot, TypeScript / Node.js.\n- Cloud en platformen: Docker, Kubernetes en OpenShift, Microsoft Azure; cloud-native schaalbaarheid.\n- DevOps en kwaliteit: CI/CD (GitHub, GitLab), teststrategieën (unit, contract).' },
  { path: 'portfolio/rail.md', url: '/portfolio/rail/', title: 'Rail', text: '# Rail\nPlanning system for rolling stock.\n## Technieken\nJava, Spring Boot 3 (Spring Web, Security, JWT), Apache Ignite, REST\nTerug naar het portfolio.' },
  { path: 'portfolio/grid.md', url: '/portfolio/grid/', title: 'Grid', text: '# Grid\nDevOps team. Frontend in Angular and TypeScript. Monitoring of the platform.' },
  { path: 'about.md', url: '/about/', title: 'About', text: '# About\nErvaring ervaring ervaring: years of ervaring in many places, ervaring with teams.' },
];
const kitems = passages(KDOCS);
const K = { index: createIndex(kitems), items: kitems, docs: new Map(KDOCS.map((d) => [d.path, d])) };

test('terms: the names in the technique and expertise lists, not plain words or the line after the list', () => {
  const t = portfolioTerms(K);
  for (const want of ['Java', 'Spring Boot', 'TypeScript', 'Node.js', 'Kubernetes', 'OpenShift', 'Microsoft Azure', 'CI/CD', 'GitHub', 'REST', 'JWT', 'Apache Ignite']) assert.ok(t.includes(want), want);
  for (const not of ['unit', 'contract', 'Security', 'Terug naar het portfolio', '17', 'cloud-native schaalbaarheid']) assert.ok(!t.includes(not), not);
});

test('floor: years and portfolio technologies are never "no"; real outsiders stay a knock-out', () => {
  const reqs = ['At least 7 years as a software developer', 'Ten minste 5 jaar front-end development', 'Kubernetes on Azure (AKS)',
    'Agentic engineering with GitHub Copilot', '.NET 8 and C#', 'SAP ABAP developer', 'Security officer', 'the rest of the team'].map((text) => ({ kind: 'must', status: 'no', text }));
  const changed = floorNo(reqs, portfolioTerms(K));
  assert.deepEqual(reqs.map((r) => r.status), ['verify', 'verify', 'verify', 'verify', 'no', 'no', 'no', 'no']);
  assert.equal(changed.length, 4);
  assert.equal(applyRules({ verdict: 'weak', requirements: reqs.slice(0, 4) }).verdict, 'weak', 'the floor changes statuses, never the model\'s own verdict');
});

test('sources: each requirement line is searched on its own, so a domain story does not crowd them out', () => {
  const text = normalizeAssignment('Rolling stock planning for trains, planning planning planning.\n\nRequirements\nExperience with Angular frontend\nExperience with REST');
  const paths = matchSources(K, text, 6).map((s) => s.path);
  assert.ok(paths.includes('portfolio/grid.md'), paths.join());
  assert.ok(paths.includes('portfolio/rail.md'), 'the domain still has its place');
  assert.match(text, /Requirements\nExperience with Angular frontend\nExperience with REST/, 'lines of a list stay lines');
});

test('endpoint: a "no" the floor overrules stops that answer unseen and asks once more with the correction', async () => {
  const calls = [];
  const provider = { name: 'fake', mock: false, async stream(req) {
    calls.push(req.messages[0].content);
    if (calls.length === 1) {
      req.onText('VERDICT: weak\nROLE: Full stack engineer\nREQ: must | no | Kubernetes on Azure (AKS) |\nREQ: must | no | At least 7 years of experience |\n\nThis lies outside the portfolio.');
      if (req.signal.aborted) throw Object.assign(new Error('aborted'), { name: 'AbortError' });
      return {};
    }
    req.onText('VERDICT: strong\nROLE: Full stack engineer\nREQ: must | shown | Java and Spring Boot | 1\nREQ: must | verify | Kubernetes on Azure (AKS) |\n\nA good fit.');
    return {};
  } };
  const s = await serve({ provider });
  const ev = parseSse(await (await post(s.url, { text: ASSIGNMENT, lang: 'en' })).text());
  assert.equal(calls.length, 2);
  assert.doesNotMatch(calls[0], /Checked against the portfolio/);
  assert.match(calls[1], /Checked against the portfolio[^]*\n- At least 7 years of experience(\n|$)/, 'years are never a knock-out');
  assert.doesNotMatch(calls[1].split('Checked against')[1], /Kubernetes/, 'this corpus lists no Kubernetes: that no is the model\'s to keep');
  assert.deepEqual(ev.map((e) => e.event).filter((e) => e !== 'action'), ['meta', 'verdict', 'requirements', 'delta', 'done']);
  assert.equal(ev.find((e) => e.event === 'verdict').data.verdict, 'strong');
  const said = ev.filter((e) => e.event === 'delta').map((e) => e.data.t).join('');
  assert.equal(said, 'A good fit.');
  const line = s.logs.find((l) => l.route === 'match');
  assert.equal(line.retried, true);
  assert.doesNotMatch(JSON.stringify(s.logs), /Kubernetes|outside|good fit/, 'no content in the log');
  await s.close();
});

test('floor: "shown" for a technology no public page names is at most related', () => {
  const reqs = [['React and TypeScript'], ['Engineering with GitHub Copilot'], ['Java and Spring Boot'], ['CI/CD with GitHub'], ['Postgres-databases'], ['LLM-based agents on AKS']].map(([text]) => ({ kind: 'must', status: 'shown', text, refs: [1] }));
  const missing = floorShown(reqs, K);
  assert.deepEqual(reqs.map((r) => r.status), ['related', 'related', 'shown', 'shown', 'related', 'shown']);
  assert.deepEqual(missing, ['React', 'Copilot', 'Postgres'], 'compound parts on their own; short acronyms pass');
});

test('rules: weak needs a requirement outside the portfolio; without one (and something shown) it is partial', () => {
  const reqs = [{ kind: 'must', status: 'shown', text: 'Java' }, { kind: 'must', status: 'verify', text: 'React' }];
  assert.deepEqual(applyRules({ verdict: 'weak', requirements: reqs }), { verdict: 'partial', adjusted: 'unfounded' });
  assert.equal(applyRules({ verdict: 'weak', requirements: [...reqs, { kind: 'wish', status: 'no', text: 'C#' }] }).verdict, 'weak');
  assert.equal(applyRules({ verdict: 'weak', requirements: [{ kind: 'must', status: 'verify', text: 'Rate' }] }).verdict, 'weak', 'nothing shown: the model\'s weak stands');
});

test('years from the dated portfolio: periods on the short side, overlaps once, front-end only as Eric defined it', async () => {
  const { parsePeriod, monthsCovered, yearsCheck, floorYears } = await import('../../../assistant/src/match.mjs');
  const now = new Date('2026-12-05');
  assert.deepEqual(parsePeriod('sep 2022 – dec 2024'), { from: 2022 * 12 + 8, to: 2024 * 12 + 11 });
  assert.deepEqual(parsePeriod('Mar 2026 – now', now), { from: 2026 * 12 + 2, to: 2026 * 12 + 11 });
  assert.deepEqual(parsePeriod('1995 – 1997'), { from: 1995 * 12 + 11, to: 1997 * 12 }, 'a year alone counts on the short side');
  assert.equal(parsePeriod('Java, Spring Boot'), null);
  assert.equal(monthsCovered([{ from: 0, to: 11 }, { from: 6, to: 17 }]), 18, 'overlapping periods count once');
  const doc = (path, description, body) => ({ path, description, body });
  const docs = [
    doc('portfolio/a.md', 'Opdracht bij A (jan 2014 – dec 2019): Senior Java-ontwikkelaar.', '## Technieken\nJava, Angular, Jenkins'),
    doc('portfolio/b.md', 'Opdracht bij B (jan 2020 – dec 2024): Architect.', 'Bedrijfslogica die eerder in de frontend zat, draait nu in BPMN.\n## Technieken\nJava, Kafka'),
    doc('portfolio/c.md', 'Opdracht bij C (jan 2025 – nu): Ontwikkelaar.', '- Bijdragen aan frontendontwikkeling\n## Technieken\nKotlin'),
  ];
  const k = {
    docs: new Map(docs.map((d) => [d.path, { path: d.path, description: d.description }])),
    items: [
      { path: 'portfolio/README.md', text: '- Engineering: Java, Angular, Jenkins, Kafka, Kotlin\nPeriode | Opdrachtgever | Rol\njan 2014 – dec 2019 | A | Senior Java-ontwikkelaar\njan 2020 – dec 2024 | B | Architect' },
      ...docs.map((d) => ({ path: d.path, text: d.body })),
    ],
  };
  const sources = [{ path: 'portfolio/README.md' }, { path: 'portfolio/a.md' }, { path: 'portfolio/b.md' }, { path: 'portfolio/c.md' }];
  const y = (line) => yearsCheck(line, k, sources, now);
  assert.equal(y('Minimaal 10 jaar werkervaring als software ontwikkelaar').supported, true, 'software work in general: all dated work');
  assert.equal(y('10 jaar ervaring met Java').supported, true);
  assert.equal(y('10 jaar ervaring met Kafka').supported, false, 'Kafka only at B: five years');
  assert.equal(y('5 jaar ervaring met Kafka').supported, true);
  // front-end: A (Angular, 6 years) and C (front-end development); not B, whose frontend sentence is about moving logic out of it
  assert.equal(Math.floor(y('5 jaar front-end development').months / 12), 8);
  assert.equal(y('9 jaar front-end development').supported, false);
  assert.equal(y('6 jaar ervaring met Java, Kafka en Jenkins').supported, false, 'each named technology needs the years on its own: Kafka has five');
  assert.equal(y('4 jaar ervaring met Java en Kafka').supported, true);
  assert.equal(y('5 jaar ervaring met .NET'), null, 'a technology the portfolio does not name cannot be counted');
  assert.equal(y('5 jaar ervaring in de energiesector'), null, 'a sector is not counted from dates');
  const reqs = [
    { kind: 'must', status: 'verify', text: '10 jaar ervaring met Java', refs: [] },
    { kind: 'must', status: 'shown', text: '10 jaar ervaring met Kafka', refs: [3] },
    { kind: 'must', status: 'verify', text: 'Vloeiend Nederlands', refs: [] },
  ];
  assert.deepEqual(floorYears(reqs, k, sources, now), [{ text: '10 jaar ervaring met Java', supported: true }, { text: '10 jaar ervaring met Kafka', supported: false }]);
  assert.deepEqual(reqs.map((r) => [r.status, r.refs]), [['shown', [1, 2, 3]], ['verify', []], ['verify', []]]);
});
