// Server configuration, from environment variables only. Secrets (the provider key) never have a
// default, are never logged and never leave this process except in the request to the provider.

const list = (v) => String(v).split(',').map((x) => x.trim()).filter(Boolean);
const pairs = (v) => Object.fromEntries(list(v).map((p) => p.split('=').map((x) => x.trim())).filter(([l, x]) => l && x));
const json = (v, d) => { if (v === undefined || v === '') return d; try { return JSON.parse(v); } catch { return d; } };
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
      provider: (env.VOICE_PROVIDER ?? 'off').toLowerCase(), // recogniser | mistral | off
      recogniserUrl: env.VOICE_RECOGNISER_URL ?? '',
      recogniserKey: env.VOICE_RECOGNISER_KEY ?? '',
      // site language = recogniser locale (the recogniser names locales, e.g. BABBL_RECOGNISER_LANGUAGES=nl-NL)
      sttLocales: pairs(env.VOICE_STT_LANGUAGES ?? ((env.VOICE_PROVIDER ?? '').toLowerCase() === 'mistral' ? 'nl=nl,en=en' : 'nl=nl-NL')),
      // VOICE_PROVIDER=mistral: Voxtral with the text assistant's key (or a separate one).
      mistral: {
        apiKey: env.VOICE_MISTRAL_API_KEY || env.MISTRAL_API_KEY || '',
        baseUrl: env.VOICE_MISTRAL_BASE_URL ?? 'https://api.mistral.ai/v1',
        sttModel: env.VOICE_MISTRAL_STT_MODEL ?? 'voxtral-mini-transcribe-3-0',
        // Names the recogniser should expect (measured 2026-11-30: 3/16 → 12/16 exact on site questions).
        contextBias: list(env.VOICE_MISTRAL_CONTEXT_BIAS ?? 'TaktX,TaktX Flow,Eric,BPMN,Kafka,Babbl,vroemmm,Terra Formata,GOESB,Rabobank,Alliander,Enexis'),
        ttsModel: env.VOICE_MISTRAL_TTS_MODEL ?? 'voxtral-mini-tts-3-0',
        // site language = Voxtral voice; empty = no answers read aloud (no voice is assumed)
        // Lotte is Mistral's one Dutch preset voice; Oliver (neutral, British English) chosen by Eric 2026-11-30.
        ttsVoices: pairs(env.VOICE_MISTRAL_TTS_VOICES ?? 'nl=voice_3145,en=gb_oliver_neutral'),
        ttsRate: num(env.VOICE_MISTRAL_TTS_RATE, 24000),
        // How words are pronounced: IPA phones per word (case-sensitive), per language or for all ("*").
        // Eric, 2026-11-30: "TaktX" is said "taktiks" (without a hint the Dutch voice reads "takt-x");
        // in Dutch "Eric" is said "Eerik"; "GOESB" is "goesbie" in Dutch, "goosebee" in English.
        phonemeHints: json(env.VOICE_MISTRAL_PHONEME_HINTS, {
          '*': { TaktX: ['t', 'ɑ', 'k', 't', 'ɪ', 'k', 's'] },
          nl: { Eric: ['e', 'r', 'ɪ', 'k'], GOESB: ['ɣ', 'u', 's', 'b', 'i'] },
          en: { TaktX: ['t', 'æ', 'k', 't', 'ɪ', 'k', 's'], GOESB: ['g', 'u', 's', 'b', 'i'] },
        }),
      },
      // Estimated prices for the monthly ceiling (MONTHLY_BUDGET): per audio minute and per million characters.
      priceSttPerMin: num(env.VOICE_PRICE_STT_PER_MIN, 0.004),
      priceTtsPerMChars: num(env.VOICE_PRICE_TTS_PER_M_CHARS, 16),
      ttsUrl: env.VOICE_TTS_URL ?? '',
      ttsVoices: pairs(env.VOICE_TTS_VOICES ?? ''),
      ttsLengthScale: num(env.VOICE_TTS_LENGTH_SCALE, 1.0),
      maxSeconds: num(env.VOICE_MAX_SECONDS, 20),
      maxSpeakChars: num(env.VOICE_MAX_SPEAK_CHARS, 1200),
      concurrent: num(env.VOICE_MAX_CONCURRENT, 6),
      perMinute: num(env.VOICE_RATE_PER_MINUTE, 20),
      perDay: num(env.VOICE_RATE_PER_DAY, 200),
      globalPerMinute: num(env.VOICE_GLOBAL_PER_MINUTE, 60),
      globalPerDay: num(env.VOICE_GLOBAL_PER_DAY, 2000),
      timeoutMs: num(env.VOICE_TIMEOUT_MS, 20000),
    },
    // Assignment match (ADR 0009): longer input, fewer requests, the same monthly budget.
    match: {
      chars: num(env.MATCH_MAX_CHARS, 15000),
      minChars: num(env.MATCH_MIN_CHARS, 80),
      answerTokens: num(env.MATCH_ANSWER_TOKENS, 600),
      sources: num(env.MATCH_SOURCES, 12),
      // A match weighs a dozen requirements against a dozen sources: a larger model may be worth its
      // price here. Unset: the assistant's own model and prices.
      model: env.MATCH_MODEL || null,
      priceInputPerM: num(env.MATCH_PRICE_INPUT_PER_M, num(env.PRICE_INPUT_PER_M, 0.15)),
      priceOutputPerM: num(env.MATCH_PRICE_OUTPUT_PER_M, num(env.PRICE_OUTPUT_PER_M, 0.60)),
      concurrent: num(env.MATCH_MAX_CONCURRENT, 4),
      perMinute: num(env.MATCH_RATE_PER_MINUTE, 3),
      perDay: num(env.MATCH_RATE_PER_DAY, 20),
      globalPerMinute: num(env.MATCH_GLOBAL_PER_MINUTE, 20),
      globalPerDay: num(env.MATCH_GLOBAL_PER_DAY, 300),
    },
    limits: {
      questionChars: num(env.MAX_QUESTION_CHARS, 500),
      answerTokens: num(env.MAX_ANSWER_TOKENS, 500),
      historyTurns: num(env.MAX_HISTORY_TURNS, 6),
      historyChars: num(env.MAX_HISTORY_CHARS, 4000),
      perVisitorPerMinute: num(env.RATE_PER_MINUTE, 8),
      perVisitorPerDay: num(env.RATE_PER_DAY, 100),
      globalPerMinute: num(env.GLOBAL_PER_MINUTE, 60),
      globalPerDay: num(env.GLOBAL_PER_DAY, 1000),
      concurrent: num(env.MAX_CONCURRENT, 8),
      timeoutMs: num(env.UPSTREAM_TIMEOUT_MS, 30000),
      sources: num(env.MAX_SOURCES, 6),
    },
  };
}
