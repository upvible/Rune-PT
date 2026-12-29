// Claude 호출. SDK 클라이언트와 지시문(brain)은 밖에서 넣어 주므로 가짜로 시험할 수 있어요.
// 지시문, 답변, AI 결과는 로그에 남기지 않습니다. 사용량 표에는 토큰 수만 적어요.
export const MODEL = 'claude-opus-5-6';
// 100만 토큰당 달러. 모델을 바꾸면 여기도 확인해 주세요
export const PRICE = { input: 4, output: 20 };
export const CAPS = { day: 300, person: 30 };
export const FOLLOW_TIMEOUT = 13000;

const str = { type: 'string' };
const obj = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const arr = items => ({ type: 'array', items });
const pick = (...list) => ({ type: 'string', enum: list });
const texts = (...keys) => obj(Object.fromEntries(keys.map(k => [k, str])));

const LABEL = pick('확인된 사실', '가능성 있는 해석', '미해결 질문', '내부 갈등');
const CODE = pick('01', '02', '03', '04', '05', '06', '07', '08');
const ENTRY = obj({ summary: str, evidence_quotes: arr(str), evidence_label: LABEL });

export const SCHEMAS = {
  follow: texts('question'),
  conclusion: obj({
    cases: arr(obj({ who: str, did: str, result: pick('worked', 'failed', 'unclear'), quote: str })),
    difference: str, headline: str,
    strengths: arr(texts('title', 'why')), limits: arr(texts('title', 'why')),
    mission: texts('line', 'why'), contradiction: texts('says', 'does', 'cost'),
    critique: obj({ title: str, body: arr(str), unless: str })
  }),
  deep: obj({
    good_fit: arr(texts('who', 'why', 'how')), bad_fit: arr(texts('who', 'why', 'how')),
    branding: texts('line', 'why', 'avoid'),
    content: obj({ line: str, pillars: arr(obj({ title: str, topics: arr(str) })) }),
    price: { anyOf: [obj({ low: { type: 'integer' }, high: { type: 'integer' } }), { type: 'null' }] },
    next: arr(texts('title', 'how')), roadmap: arr(texts('title', 'how')), letter: arr(str),
    ask: arr(obj({ code: CODE, question: str }))
  }),
  ledger: obj({
    four_self_ledger: obj({ actual_self: ENTRY, desired_self: ENTRY, believed_self: ENTRY, market_self: ENTRY }),
    gaps: arr(obj({ pair: pick('believed_vs_actual', 'actual_vs_market', 'desired_vs_actual', 'believed_vs_market'), severity: pick('aligned', 'minor_drift', 'tension', 'contradiction', 'unknown'), summary: str, evidence_label: LABEL })),
    domains: arr(obj({ code: CODE, summary: str, evidence_label: LABEL })),
    friction_audit: obj({ has_contradiction: { type: 'boolean' }, has_money_vs_principle: { type: 'boolean' }, has_unexamined_failure: { type: 'boolean' }, unresolved_probes: arr(str) }),
    self_chosen_options: arr(texts('title', 'detail')),
    one_line_synthesis: str
  })
};

export function toThreads(answers, DOMAINS) {
  return Object.fromEntries(DOMAINS.map(d => [d.code, answers.filter(a => a.domain_code === d.code)
    .map(a => ({ role: 'a', kind: 'answer', k: a.question_key, q: a.question, text: a.answer }))]));
}

const bare = s => s.replace(/[\s"'“”‘’.,!?…()]/g, '');

export function createAi({ client, brain, db, model = MODEL, caps = CAPS }) {
  // 한도를 넘으면 부르지 않습니다. 사람별 한도는 선생님 화면이 일으키는 호출에만 씁니다
  async function room(interviewId, byOwner) {
    if (!byOwner && (await db.countCalls(interviewId)) >= caps.person) return false;
    return db.hit('ai:all', caps.day, 86400);
  }

  // 성공하면 { value }, 아니면 { error } 를 돌려줍니다. 던지지 않아요
  async function call({ purpose, interviewId, prompt, effort, maxTokens, byOwner = false, timeout }) {
    let message = null;
    try {
      if (!(await room(interviewId, byOwner))) return { error: 'cap' };
      const params = {
        model, max_tokens: maxTokens,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort, format: { type: 'json_schema', schema: SCHEMAS[purpose] } },
        messages: [{ role: 'user', content: prompt }]
      };
      // 긴 답은 흘려 받아야 중간에 끊기지 않아요. 되묻기는 짧게 끊습니다
      message = timeout
        ? await client.beta.messages.create(params, { timeout, maxRetries: 0 })
        : await client.beta.messages.stream(params, { maxRetries: 1 }).finalMessage();
    } catch (e) {
      await record(interviewId, purpose, null, 'error');
      return { error: 'api_' + (e?.status || e?.name || 'error') };
    }
    await record(interviewId, purpose, message, message.stop_reason);
    if (message.stop_reason !== 'end_turn') return { error: String(message.stop_reason) };
    try {
      const text = message.content.filter(b => b.type === 'text').pop().text;
      return { value: JSON.parse(text), model: message.model };
    } catch { return { error: 'bad_json' }; }
  }

  async function record(interviewId, purpose, message, stop) {
    const u = message?.usage, parts = u?.iterations?.length ? u.iterations : u ? [u] : [];
    const sum = k => parts.reduce((n, p) => n + (p[k] || 0), 0);
    try {
      await db.insertCall({ interview_id: interviewId, purpose, model: message?.model || model, input_tokens: sum('input_tokens'), output_tokens: sum('output_tokens'), stop_reason: String(stop) });
    } catch { console.error('tde usage not recorded'); }
  }

  return {
    model,
    // 이어서 물을 질문. 없거나 실패하면 '' — 답변은 이미 저장돼 있어요
    async follow(interviewId, answers, last) {
      const mine = answers.map(a => ({ q: a.question, a: a.answer }));
      const out = await call({ purpose: 'follow', interviewId, prompt: brain.followPrompt_(mine, last), effort: 'low', maxTokens: 4000, timeout: FOLLOW_TIMEOUT });
      const q = typeof out.value?.question === 'string' ? out.value.question.trim().slice(0, 400) : '';
      return q && !mine.some(m => bare(m.q) === bare(q)) ? q : '';
    },

    async conclusion(interviewId, answers, byOwner) {
      const threads = toThreads(answers, brain.DOMAINS);
      const out = await call({ purpose: 'conclusion', interviewId, prompt: brain.conclusionPrompt(threads, ''), effort: 'medium', maxTokens: 24000, byOwner });
      if (out.error) return out;
      const value = brain.readConclusion(out.value, threads);
      return value ? { value, model: out.model } : { error: 'invalid' };
    },

    async deep(interviewId, answers, conclusion, byOwner) {
      const threads = toThreads(answers, brain.DOMAINS);
      const out = await call({ purpose: 'deep', interviewId, prompt: brain.deepPrompt(threads, '', conclusion), effort: 'medium', maxTokens: 24000, byOwner });
      if (out.error) return out;
      const value = brain.readDeep(out.value, threads);
      return value ? { value, model: out.model } : { error: 'invalid' };
    },

    async ledger(interviewId, answers, name, date) {
      const threads = toThreads(answers, brain.DOMAINS);
      const out = await call({ purpose: 'ledger', interviewId, prompt: brain.reportPrompt(threads), effort: 'medium', maxTokens: 24000, byOwner: true });
      if (out.error) return out;
      const value = brain.settleReport(out.value, brain.buildBase(threads, name, date), threads);
      return value ? { value, model: out.model } : { error: 'invalid' };
    }
  };
}
