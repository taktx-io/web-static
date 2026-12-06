// The assistant's evaluation set (assistant/eval/questions.json) against a fresh site build, with the
// mock provider: routing, retrieved sources and allowed actions. Answer content needs a real model
// (run: ASSISTANT_PROVIDER=mistral MISTRAL_API_KEY=… npm run eval:assistant).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite } from '../../../site/build.mjs';
import { runEval } from '../../../assistant/eval/run.mjs';

test('evaluation set passes with the mock provider (routing, retrieval, actions)', async () => {
  const out = mkdtempSync(join(tmpdir(), 'taktx-eval-'));
  await buildSite({ outDir: out, log: () => {} });
  const { results, failed } = await runEval({ siteDir: out, env: { ASSISTANT_PROVIDER: 'mock', STATE_DIR: join(out, '.state') }, log: () => {} });
  assert.ok(results.length >= 30);
  assert.deepEqual(failed, []);
});
