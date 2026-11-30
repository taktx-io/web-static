// Server configuration, from environment variables only. Secrets (the provider key) never have a
// default, are never logged and never leave this process except in the request to the provider.

const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

export function loadConfig(env = process.env) {
  const provider = (env.ASSISTANT_PROVIDER ?? 'off').toLowerCase(); // mistral | mock | off
  return {
    port: num(env.PORT, 8787),
    siteDir: env.SITE_DIR ?? 'dist/site',
    stateDir: env.STATE_DIR ?? '.assistant-state',
    provider,
    mistral: {
      apiKey: env.MISTRAL_API_KEY ?? '',
      model: env.MISTRAL_MODEL ?? 'mistral-small-latest',
      url: env.MISTRAL_URL ?? 'https://api.mistral.ai/v1/chat/completions',
    },
    // Prices per million tokens, for the monthly spending ceiling (estimate from reported usage).
    priceInputPerM: num(env.PRICE_INPUT_PER_M, 0.15),
    priceOutputPerM: num(env.PRICE_OUTPUT_PER_M, 0.60),
    monthlyBudget: num(env.MONTHLY_BUDGET, 5),
    limits: {
      questionChars: num(env.MAX_QUESTION_CHARS, 500),
      answerTokens: num(env.MAX_ANSWER_TOKENS, 500),
      historyTurns: num(env.MAX_HISTORY_TURNS, 6),
      historyChars: num(env.MAX_HISTORY_CHARS, 4000),
      perVisitorPerMinute: num(env.RATE_PER_MINUTE, 4),
      perVisitorPerDay: num(env.RATE_PER_DAY, 40),
      globalPerMinute: num(env.GLOBAL_PER_MINUTE, 60),
      globalPerDay: num(env.GLOBAL_PER_DAY, 1000),
      concurrent: num(env.MAX_CONCURRENT, 8),
      timeoutMs: num(env.UPSTREAM_TIMEOUT_MS, 30000),
      sources: num(env.MAX_SOURCES, 6),
    },
  };
}
