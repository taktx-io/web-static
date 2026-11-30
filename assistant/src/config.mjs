// Server configuration, from environment variables only. Secrets (the provider key) never have a
// default, are never logged and never leave this process except in the request to the provider.

const list = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);
const pairs = (v) => Object.fromEntries(list(v).map((p) => p.split('=').map((x) => x.trim())).filter(([l, x]) => l && x));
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
    // Voice (ADR 0008): off unless VOICE_PROVIDER=recogniser with a TaktX-only recogniser instance
    // (the babbl-pilot recogniser, its own key) and optionally a Piper instance for spoken answers.
    voice: {
      provider: (env.VOICE_PROVIDER ?? 'off').toLowerCase(), // recogniser | off
      recogniserUrl: env.VOICE_RECOGNISER_URL ?? '',
      recogniserKey: env.VOICE_RECOGNISER_KEY ?? '',
      // site language = recogniser locale (the recogniser names locales, e.g. BABBL_RECOGNISER_LANGUAGES=nl-NL)
      sttLocales: pairs(env.VOICE_STT_LANGUAGES ?? 'nl=nl-NL'),
      ttsUrl: env.VOICE_TTS_URL ?? '',
      ttsVoices: pairs(env.VOICE_TTS_VOICES ?? ''),
      ttsLengthScale: num(env.VOICE_TTS_LENGTH_SCALE, 1.0),
      maxSeconds: num(env.VOICE_MAX_SECONDS, 20),
      maxSpeakChars: num(env.VOICE_MAX_SPEAK_CHARS, 1200),
      concurrent: num(env.VOICE_MAX_CONCURRENT, 2),
      perMinute: num(env.VOICE_RATE_PER_MINUTE, 6),
      perDay: num(env.VOICE_RATE_PER_DAY, 60),
      globalPerMinute: num(env.VOICE_GLOBAL_PER_MINUTE, 30),
      globalPerDay: num(env.VOICE_GLOBAL_PER_DAY, 600),
      timeoutMs: num(env.VOICE_TIMEOUT_MS, 20000),
    },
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
