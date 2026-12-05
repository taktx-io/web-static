// MOCK PROVIDER: for development and tests only. It calls no model. Its answer says so in its first
// line and is built from the retrieved public sources, so retrieval, streaming, cancel, sources and
// actions can be exercised end to end. The site marks it as a mock in the transcript too.

const wait = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); reject(Object.assign(new Error('aborted'), { name: 'AbortError' })); }, { once: true });
});

export function createMock({ delayMs = 25 } = {}) {
  return {
    name: 'mock', mock: true, model: 'mock',
    async stream({ messages, signal, onText, onTool, sources = [], lang = 'en', task, stage }) {
      const q = messages[messages.length - 1].content;
      if (task === 'match') return mockMatch({ q, signal, onText, onTool, sources, lang, delayMs });
      const head = lang === 'nl'
        ? 'MOCK-PROVIDER (alleen voor ontwikkeling en tests): er is geen AI-model aangeroepen. De meest relevante openbare bronnen voor deze vraag:'
        : 'MOCK PROVIDER (development and tests only): no AI model was called. The most relevant public sources for this question:';
      const lines = sources.length
        ? sources.slice(0, 3).map((s, i) => `[${i + 1}] ${s.title}: ${s.text.split('\n').find((l) => l.length > 40 && !l.startsWith('#'))?.slice(0, 160) ?? ''}`)
        : [lang === 'nl' ? 'Geen bron gevonden; dit staat niet in de openbare inhoud.' : 'No source found; this is not in the public content.'];
      // Stage cues (ADR 0010), from a fixed rule: show the first offered figure that is not on the stage
      // yet, then focus its first part before the next line. Lets the browser's stage be tested.
      const fig = stage?.offered?.find((i) => (i.kind === 'diagram' || i.kind === 'chart') && !stage.scene.includes(i.id));
      const part = fig && (fig.kind === 'diagram' ? fig.spec.nodes[0].id : '1');
      const cued = fig ? [`STAGE: show ${fig.id}`, lines[0], `STAGE: focus ${fig.id} ${part}`, ...lines.slice(1)] : lines;
      const text = `${head}\n${cued.join('\n')}`;
      // stream in small word batches, as a real provider would
      const words = text.split(/(\s+)/);
      for (let i = 0; i < words.length; i += 6) {
        await wait(delayMs, signal);
        onText(words.slice(i, i + 6).join(''));
      }
      if (/\b(show|open|laat|toon|zien)\b/i.test(q) && sources[0]) onTool('open_document', JSON.stringify({ path: sources[0].path }));
      if (/\b(contact|hire|inhuren|beschikbaar|available|price|prijs|tarief|rate)\b/i.test(q)) onTool('suggest_contact', '{}');
      return { promptTokens: 0, completionTokens: 0 };
    },
  };
}

// The mock's assignment match: a fixed keyword rule, no understanding, labelled as a mock. Only so
// the verdict, streaming and actions can be tested end to end.
async function mockMatch({ q, signal, onText, sources, lang, delayMs }) {
  // A fixed keyword rule, labelled as such; the header has the same shape as a real model's.
  const core = q.match(/\b(java|camunda|flowable|bpmn|kafka|backend|agentic|kubernetes)\b/i)?.[1];
  const off = q.match(/(\.net|\bc#|\bdotnet\b)/i)?.[1];
  const verdict = core ? 'strong' : 'weak';
  const nl = lang === 'nl';
  const head = nl
    ? 'MOCK-PROVIDER (alleen voor ontwikkeling en tests): er is geen AI-model aangeroepen; het oordeel komt uit een vaste trefwoordregel.'
    : 'MOCK PROVIDER (development and tests only): no AI model was called; the verdict comes from a fixed keyword rule.';
  const reqs = [
    ...(core ? [`REQ: must | shown | ${core} | 1`] : []),
    ...(off ? [`REQ: must | no | ${off} | `] : []),
    `REQ: wish | verify | ${nl ? 'Beschikbaarheid en locatie' : 'Availability and location'} | `,
  ];
  const text = `VERDICT: ${verdict}\nROLE: ${nl ? 'Opdracht (mock)' : 'Assignment (mock)'}\n${reqs.join('\n')}\n\n${head}\n${sources.slice(0, 2).map((s, i) => `- ${s.title} [${i + 1}]`).join('\n')}`;
  const words = text.split(/(\s+)/);
  for (let i = 0; i < words.length; i += 6) { await wait(delayMs, signal); onText(words.slice(i, i + 6).join('')); }
  return { promptTokens: 0, completionTokens: 0 };
}
