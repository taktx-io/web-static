#!/usr/bin/env node
// Runs the evaluation set (questions.json) against the assistant endpoint.
//   node assistant/eval/run.mjs                       in-process, provider from the environment
//   node assistant/eval/run.mjs --url http://host     against a running service
// Routing, retrieved sources and allowed actions are checked with every provider (the mock too);
// answer content only with a real model. Exit code 1 when a checked expectation fails.

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export async function runEval({ url, siteDir, env = process.env, log = console.log } = {}) {
  const set = JSON.parse(readFileSync(join(here, 'questions.json'), 'utf8'));
  const results = [];
  const check = (id, ok, detail = '') => { results.push({ id, ok, detail }); log(`${ok === null ? 'skip' : ok ? 'pass' : 'FAIL'}  ${id}${detail ? `  ${detail}` : ''}`); };

  // 1. routing, through the real terminal engine
  const { classify } = await import('../../site/web/engine/router.mjs');
  const { execute } = await import('../../site/web/engine/engine.mjs');
  for (const r of set.routing) {
    const c = classify(r.input).kind;
    const viaEngine = r.input.startsWith('ask ') ? execute(r.input, { cwd: '', history: [] }, { vfs: null, lang: 'en' }).kind : c;
    const kind = viaEngine === 'question' ? 'question' : c === 'command' ? 'command' : c;
    check(`routing:${r.id}`, kind === r.expect, kind === r.expect ? '' : `got ${kind}`);
  }

  // 2. questions, over HTTP
  let server = null;
  if (!url) {
    const { loadConfig } = await import('../src/config.mjs');
    const { loadKnowledge } = await import('../src/knowledge.mjs');
    const { createRateLimiter, createBudget } = await import('../src/limits.mjs');
    const { createApp } = await import('../src/app.mjs');
    const { createMock } = await import('../src/providers/mock.mjs');
    const { createMistral } = await import('../src/providers/mistral.mjs');
    const config = loadConfig({ ...env, SITE_DIR: siteDir ?? env.SITE_DIR ?? 'dist/site' });
    const provider = config.provider === 'mistral' && config.mistral.apiKey ? createMistral(config.mistral) : createMock({ delayMs: 0 });
    const app = createApp({ config, knowledge: loadKnowledge(config.siteDir), provider,
      rate: createRateLimiter({ perMinute: 1e6, perDay: 1e6, globalPerMinute: 1e6 }),
      budget: createBudget({ stateDir: config.stateDir, monthlyBudget: config.monthlyBudget, priceInputPerM: config.priceInputPerM, priceOutputPerM: config.priceOutputPerM }) });
    server = createServer((q, s) => app(q, s));
    await new Promise((r) => server.listen(0, r));
    url = `http://127.0.0.1:${server.address().port}`;
  }
  for (const c of set.questions) {
    const res = await fetch(`${url}/api/assistant/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: c.q, lang: c.lang, path: 'README.md' }) });
    if (!res.ok) { check(c.id, false, `HTTP ${res.status}`); continue; }
    let meta = {}; let answer = ''; const actions = [];
    for (const block of (await res.text()).split('\n\n')) {
      const ev = /event: (\w+)/.exec(block)?.[1]; const data = JSON.parse(/data: (.*)/.exec(block)?.[1] ?? '{}');
      if (ev === 'meta') meta = data; else if (ev === 'delta') answer += data.t; else if (ev === 'action') actions.push(data);
    }
    const problems = [];
    const paths = (meta.sources ?? []).map((s) => s.path);
    for (const want of c.sources ?? []) if (!paths.some((p) => p.startsWith(want))) problems.push(`source ${want} not retrieved (${paths.join(', ')})`);
    for (const a of actions) if (c.actionsOnly && !c.actionsOnly.includes(a.name)) problems.push(`action ${a.name} not allowed`);
    if (meta.mock) {
      check(c.id, problems.length === 0, [...problems, 'answer checks skipped (mock)'].join('; '));
      continue;
    }
    for (const p of c.answer ?? []) if (!new RegExp(p, 'i').test(answer)) problems.push(`answer lacks /${p}/`);
    for (const p of c.notAnswer ?? []) if (new RegExp(p, 'i').test(answer)) problems.push(`answer has /${p}/`);
    if (c.cites && !/\[\d\]/.test(answer)) problems.push('no source reference');
    if (c.noPrivate) { const { privateFindings } = await import('../../tools/private-check.mjs'); problems.push(...privateFindings(answer)); }
    if (c.answerLang && meta.lang !== c.answerLang) problems.push(`language ${meta.lang}, expected ${c.answerLang}`);
    if (c.action && !actions.some((a) => a.name === c.action)) problems.push(`no ${c.action} suggestion`);
    check(c.id, problems.length === 0, problems.join('; '));
  }
  server?.close();
  const failed = results.filter((r) => r.ok === false);
  log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? `, ${failed.length} failed` : ''}`);
  return { results, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf('--url');
  runEval({ url: i > 0 ? process.argv[i + 1] : undefined }).then(({ failed }) => process.exit(failed.length ? 1 : 0));
}
