#!/usr/bin/env node
// Runs the evaluation set (questions.json) against the assistant endpoint.
//   node assistant/eval/run.mjs                       in-process, provider from the environment
//   node assistant/eval/run.mjs --url http://host     against a running service
//   node assistant/eval/run.mjs --only match          one part: routing | questions | match
// Routing, retrieved sources and allowed actions are checked with every provider (the mock too);
// answer content only with a real model. Exit code 1 when a checked expectation fails.

import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

export async function runEval({ url, siteDir, env = process.env, log = console.log, only = null } = {}) {
  const set = JSON.parse(readFileSync(join(here, 'questions.json'), 'utf8'));
  const results = [];
  const check = (id, ok, detail = '') => { results.push({ id, ok, detail }); log(`${ok === null ? 'skip' : ok ? 'pass' : 'FAIL'}  ${id}${detail ? `  ${detail}` : ''}`); };

  // 1. routing, through the real terminal engine
  const { classify } = await import('../../site/web/engine/router.mjs');
  const { execute } = await import('../../site/web/engine/engine.mjs');
  for (const r of only && only !== 'routing' ? [] : set.routing) {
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
      matchRate: createRateLimiter({ perMinute: 1e6, perDay: 1e6, globalPerMinute: 1e6 }),
      budget: createBudget({ stateDir: config.stateDir, monthlyBudget: config.monthlyBudget, priceInputPerM: config.priceInputPerM, priceOutputPerM: config.priceOutputPerM }) });
    server = createServer((q, s) => app(q, s));
    await new Promise((r) => server.listen(0, r));
    url = `http://127.0.0.1:${server.address().port}`;
  }
  const timings = [];
  for (const c of only && only !== 'questions' ? [] : set.questions.filter((q) => !env.EVAL_IDS || env.EVAL_IDS.split(',').includes(q.id))) {
    const t0 = performance.now();
    const res = await fetch(`${url}/api/assistant/ask`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: c.q, lang: c.lang, path: 'README.md', ...(c.topic ? { topic: c.topic } : {}), ...(c.stage ? { stage: c.stage } : {}) }) });
    if (!res.ok) { check(c.id, false, `HTTP ${res.status}`); continue; }
    let meta = {}; let answer = ''; const actions = []; const cues = [];
    // time to the first word of the answer and to the end, for comparing models
    let body = ''; let first = null; const decoder = new TextDecoder();
    for await (const chunk of res.body) { body += decoder.decode(chunk, { stream: true }); if (first === null && body.includes('event: delta')) first = performance.now() - t0; }
    timings.push({ first: first ?? performance.now() - t0, total: performance.now() - t0 });
    for (const block of body.split('\n\n')) {
      const ev = /event: (\w+)/.exec(block)?.[1]; const data = JSON.parse(/data: (.*)/.exec(block)?.[1] ?? '{}');
      if (ev === 'meta') meta = data; else if (ev === 'delta') answer += data.t; else if (ev === 'action') actions.push(data); else if (ev === 'cue') cues.push(data);
    }
    if (env.EVAL_SHOW && (!env.EVAL_IDS || env.EVAL_IDS.split(',').includes(c.id))) {
      // the answer with each cue shown where it takes effect
      let shown = answer; for (const q of [...cues].reverse()) shown = `${shown.slice(0, q.at)}⟦${[q.op, q.id, q.part].filter(Boolean).join(' ')}⟧${shown.slice(q.at)}`;
      log(`--- ${c.id} ${(meta.sources ?? []).map((s) => s.path).join(' ')}\n    scene: ${(meta.scene ?? []).join(', ') || '-'}\n${shown}\n`);
    }
    const problems = [];
    // Stage (ADR 0010): a cue line never reaches the visitor; the default scene is the server's.
    if (/STAGE:/.test(answer)) problems.push('a cue line reached the answer');
    // a suggestion tool's name is never visible text (it becomes the suggestion: createToolLineFilter)
    if (/\b(open_document|list_directory|suggest_contact)\b/.test(answer)) problems.push('a tool name reached the answer');
    if (c.noScene && meta.scene?.length) problems.push(`scene ${meta.scene.join(', ')}, expected none`);
    if (c.scene && !(meta.scene ?? []).includes(c.scene)) problems.push(`scene ${(meta.scene ?? []).join(', ') || '-'}, expected ${c.scene}`);
    // a follow-up (the browser sends what its stage showed): kept when about the same subject, a new one otherwise
    if (c.carried !== undefined && Boolean(meta.carried) !== c.carried) problems.push(`carried ${Boolean(meta.carried)}, expected ${c.carried}`);
    for (const q of cues) if (c.notCue && new RegExp(c.notCue).test(`${q.op} ${q.id ?? ''}`)) problems.push(`cue ${q.op} ${q.id} not allowed`);
    const paths = (meta.sources ?? []).map((s) => s.path);
    for (const want of c.sources ?? []) if (!paths.some((p) => p.startsWith(want))) problems.push(`source ${want} not retrieved (${paths.join(', ')})`);
    if (c.firstSource && !paths[0]?.startsWith(c.firstSource)) problems.push(`first source ${paths[0]}, expected ${c.firstSource}`);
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
    // "show me" may be answered with a link suggestion or by showing it on the stage
    const shownOnStage = c.cueOrAction && cues.some((q) => new RegExp(c.cueOrAction).test(`${q.op} ${q.id ?? ''}`));
    if (c.action && !shownOnStage && !actions.some((a) => a.name === c.action)) problems.push(`no ${c.action} suggestion`);
    if (c.cue && !cues.some((q) => new RegExp(c.cue).test(`${q.op} ${q.id ?? ''}`))) problems.push(`no cue like /${c.cue}/ (${cues.map((q) => `${q.op} ${q.id ?? ''}`).join(', ') || 'none'})`);
    check(c.id, problems.length === 0, problems.join('; '));
  }
  if (timings.length) {
    const median = (k) => { const v = timings.map((t) => t[k]).sort((a, b) => a - b); return Math.round(v[Math.floor(v.length / 2)]); };
    log(`\ntiming (median of ${timings.length}): first word ${median('first')} ms, whole answer ${median('total')} ms`);
  }
  // 3. assignment matches (ADR 0009): the verdict, and with a real model the answer
  for (const c of only && only !== 'match' ? [] : (set.match ?? []).filter((m) => !env.EVAL_IDS || env.EVAL_IDS.split(',').includes(m.id))) {
    const res = await fetch(`${url}/api/assistant/match`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: c.text, lang: c.lang }) });
    if (!res.ok) { check(c.id, false, `HTTP ${res.status}`); continue; }
    let meta = {}; let answer = ''; let verdict = null; let reqs = []; const actions = [];
    for (const block of (await res.text()).split('\n\n')) {
      const ev = /event: (\w+)/.exec(block)?.[1]; const data = JSON.parse(/data: (.*)/.exec(block)?.[1] ?? '{}');
      if (ev === 'meta') meta = data; else if (ev === 'verdict') verdict = data.verdict; else if (ev === 'requirements') reqs = data.items ?? []; else if (ev === 'delta') answer += data.t; else if (ev === 'action') actions.push(data);
    }
    if (env.EVAL_SHOW) log(`--- ${c.id} [${verdict}]\n${reqs.map((r) => `  ${r.kind} ${r.status} ${r.text} ${r.refs.join(' ')}`).join('\n')}\n${answer}\n`);
    const problems = [];
    if (!verdict) problems.push('no verdict');
    if (!reqs.length) problems.push('no requirements');
    if (meta.mock) { check(c.id, problems.length === 0, [...problems, 'answer checks skipped (mock)'].join('; ')); continue; }
    if (verdict && !c.verdict.includes(verdict)) problems.push(`verdict ${verdict}, expected ${c.verdict.join('|')}`);
    for (const p of c.answer ?? []) if (!new RegExp(p, 'i').test(answer)) problems.push(`answer lacks /${p}/`);
    for (const p of c.notAnswer ?? []) if (new RegExp(p, 'i').test(answer)) problems.push(`answer has /${p}/`);
    if (c.answerLang && meta.lang !== c.answerLang) problems.push(`language ${meta.lang}, expected ${c.answerLang}`);
    if (c.action && !actions.some((a) => a.name === c.action)) problems.push(`no ${c.action} suggestion`);
    if (/VERDICT|\bREQ:|\bROLE:|[*#]{2}/.test(answer)) problems.push('header line or Markdown in the answer');
    // requirement checks: [status, pattern] — some requirement with that status matches the pattern
    for (const [status, p] of c.requirements ?? []) if (!reqs.some((r) => r.status === status && new RegExp(p, 'i').test(r.text))) problems.push(`no ${status} requirement /${p}/`);
    // a technology the public pages never name is never shown (at most related)
    for (const p of c.notClaimed ?? []) if (reqs.some((r) => r.status === 'shown' && new RegExp(p, 'i').test(r.text))) problems.push(`claims as shown: /${p}/`);
    // a requirement the portfolio covers (or a number of years) is never a knock-out
    for (const p of c.notNo ?? []) if (reqs.some((r) => r.status === 'no' && new RegExp(p, 'i').test(r.text))) problems.push(`marked no: /${p}/`);
    for (const p of c.notShown ?? []) if (reqs.some((r) => ['shown', 'related'].includes(r.status) && new RegExp(p, 'i').test(r.text))) problems.push(`claims /${p}/`);
    check(c.id, problems.length === 0, problems.join('; '));
  }
  server?.close();
  const failed = results.filter((r) => r.ok === false);
  log(`\n${results.length - failed.length}/${results.length} passed${failed.length ? `, ${failed.length} failed` : ''}`);
  return { results, failed };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  runEval({ url: arg('--url'), only: arg('--only') }).then(({ failed }) => process.exit(failed.length ? 1 : 0));
}
