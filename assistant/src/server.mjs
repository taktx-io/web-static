#!/usr/bin/env node
// TaktX Assistant service: a small Node HTTP server (no framework) behind the site's proxy at
// /api/assistant/. Configuration from environment variables (see deploy/.env.example).
//
// Logging: one JSON line per request with outcome, duration and token counts. No questions, answers,
// addresses or headers are logged.

import { createServer } from 'node:http';
import { loadConfig } from './config.mjs';
import { loadKnowledge } from './knowledge.mjs';
import { createRateLimiter, createBudget } from './limits.mjs';
import { createMistral } from './providers/mistral.mjs';
import { createMock } from './providers/mock.mjs';
import { createApp } from './app.mjs';
import { voiceServices } from './voice/routes.mjs';

const config = loadConfig();
const log = (entry) => process.stdout.write(`${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`);

function provider() {
  if (config.provider === 'mistral') {
    if (!config.mistral.apiKey) { log({ warn: 'ASSISTANT_PROVIDER=mistral but MISTRAL_API_KEY is empty: assistant off' }); return null; }
    return createMistral(config.mistral);
  }
  if (config.provider === 'mock') { log({ warn: 'MOCK provider: development and tests only, no AI model is called' }); return createMock(); }
  return null;
}

const knowledge = loadKnowledge(config.siteDir);
const app = createApp({
  config, knowledge, provider: provider(), log,
  rate: createRateLimiter({ perMinute: config.limits.perVisitorPerMinute, perDay: config.limits.perVisitorPerDay, globalPerMinute: config.limits.globalPerMinute, globalPerDay: config.limits.globalPerDay }),
  budget: createBudget({ stateDir: config.stateDir, monthlyBudget: config.monthlyBudget, priceInputPerM: config.priceInputPerM, priceOutputPerM: config.priceOutputPerM }),
});

const server = createServer((req, res) => { app(req, res).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); }); });
server.requestTimeout = 60_000;
server.headersTimeout = 10_000;
server.maxHeadersCount = 50;
server.listen(config.port, () => log({ start: true, port: config.port, provider: config.provider, model: config.provider === 'mistral' ? config.mistral.model : undefined, passages: Object.values(knowledge).reduce((a, k) => a + k.index.size, 0), voice: voiceServices(config).kind }));
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => server.close(() => process.exit(0)));
