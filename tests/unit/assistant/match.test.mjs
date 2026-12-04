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
import { createHeaderFilter, parseHeader, applyRules, cleanCell, matchSources, matchPrompt, normalizeAssignment } from '../../../assistant/src/match.mjs';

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
  assert.deepEqual(applyRules({ verdict: 'weak', requirements: [r('must', 'shown')] }), { verdict: 'weak' });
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
