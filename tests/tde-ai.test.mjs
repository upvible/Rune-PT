/* TDE 의 AI 경로 시험. 진짜 API 는 부르지 않고 가짜 Claude 를 씁니다. 지시문 파일(~/.tde/brain.mjs)이 없으면 건너뜁니다. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import path from 'node:path';
import { createHandler } from '../supabase/functions/tde/handler.mjs';
import { createAi, SCHEMAS, FOLLOW_TIMEOUT } from '../supabase/functions/tde/ai.mjs';
import { memoryDb } from './tde-memory-db.mjs';

const BRAIN = process.env.TDE_BRAIN || path.join(homedir(), '.tde', 'brain.mjs');
const brain = existsSync(BRAIN) ? await import(pathToFileURL(BRAIN).href) : null;
const opts = { skip: brain ? false : 'AI 지시문 파일이 없어요' };

const answer = '무릎이 불편한 회원에게 <script>alert(1)</script> 스쿼트를 멈추고 의자에 앉는 연습부터 했습니다';
const conclusion = {
  cases: [{ who: '무릎 회원', did: '연습을 바꿨다', result: 'worked', quote: '의자에 앉는 연습부터 했습니다' }, { who: '없는 장면', did: '지어냄', result: 'failed', quote: '한 번도 한 적 없는 말' }],
  difference: '차이', headline: '결론 한 줄', strengths: [{ title: '장점', why: '이유' }], limits: [{ title: '한계', why: '이유' }],
  mission: { line: '하려는 일', why: '까닭' }, contradiction: { says: '', does: '', cost: '' }, critique: { title: '비판', body: ['근거'], unless: '' }
};
const deep = {
  good_fit: [{ who: '누구', why: '왜', how: '어떻게' }], bad_fit: [], branding: { line: '한 줄', why: '왜', avoid: '' },
  content: { line: '한 문장', pillars: [{ title: '기둥', topics: ['주제'] }] }, price: null, next: [{ title: '할 일', how: '방법' }],
  roadmap: [{ title: '단계', how: '방법' }], letter: ['편지'], ask: [{ code: '02', question: '그때 회원이 뭐라고 했나요?' }]
};
const entry = { summary: '요약', evidence_quotes: ['의자에 앉는 연습부터', '없는 인용'], evidence_label: '확인된 사실' };
const ledger = {
  four_self_ledger: { actual_self: entry, desired_self: entry, believed_self: entry, market_self: entry }, gaps: [], domains: [],
  friction_audit: { has_contradiction: false, has_money_vs_principle: false, has_unexamined_failure: false, unresolved_probes: [] },
  self_chosen_options: [], one_line_synthesis: '한 문장'
};

// 가짜 Claude. reply(purpose) 가 돌려주는 값이 곧 답입니다
function fakeClient(reply) {
  const seen = [];
  const answerTo = async (params, options) => {
    const purpose = Object.keys(SCHEMAS).find(k => SCHEMAS[k] === params.output_config.format.schema);
    seen.push({ purpose, params, options });
    const v = reply(purpose, seen.filter(x => x.purpose === purpose).length);
    if (v instanceof Error) throw v;
    return { stop_reason: v.stop || 'end_turn', model: params.model, usage: { input_tokens: 100, output_tokens: 10 }, content: [{ type: 'text', text: v.text ?? JSON.stringify(v) }] };
  };
  return { seen, beta: { messages: { create: answerTo, stream: (p, o) => ({ finalMessage: () => answerTo(p, o) }) } } };
}
const good = (purpose, n) => ({ follow: { question: '그때 회원은 뭐라고 했나요 ' + n + '?' }, conclusion, deep, ledger })[purpose];

function setup(reply = good, extra = {}) {
  const db = memoryDb(), client = fakeClient(reply), jobs = [];
  const ai = createAi({ client, brain, db, ...extra });
  const handle = createHandler({
    db, ipSalt: 's', ai, jobKey: 'jk', ownerId: 'owner', verifyUser: async jwt => (jwt === 'o' ? 'owner' : null),
    background: p => jobs.push(p),
    kick: async body => { await send(body, { 'x-tde-job': 'jk' }); }
  });
  async function send(body, headers = {}) {
    const res = await handle(new Request('http://x/tde', { method: 'POST', headers: { 'x-forwarded-for': '1.1.1.1', ...headers }, body: JSON.stringify(body) }));
    return { status: res.status, data: await res.json() };
  }
  const idle = async () => { for (let i = 0; i < jobs.length; i++) await jobs[i]; };
  const me = (token, action, data) => send({ action, ...data }, { 'x-tde-token': token });
  const boss = (action, data) => send({ action, ...data }, { authorization: 'Bearer o' });
  async function start() {
    const token = (await send({ action: 'create', name: '시험', agree: true })).data.token;
    return { token, id: db.tables.interviews.at(-1).id };
  }
  return { db, client, send, me, boss, start, idle };
}

test('기본 질문마다 되묻기는 두 번까지', opts, async () => {
  const { me, start, client } = setup();
  const { token } = await start();
  const first = (await me(token, 'save', { k: '01', a: answer })).data.follow;
  assert.equal(first.k, '01-1');
  assert.equal((await me(token, 'save', { k: '01-1', a: '고맙다고 했어요' })).data.follow.k, '01-2');
  assert.equal((await me(token, 'save', { k: '01-2', a: '그랬어요' })).data.follow, undefined);
  assert.equal((await me(token, 'save', { k: '01', a: '고친 답' })).data.follow, undefined, '이미 물었으면 다시 묻지 않는다');
  assert.equal((await me(token, 'load')).data.extra.length, 2);
  assert.equal(client.seen.length, 2);
  const { params, options } = client.seen[0];
  assert.equal(params.model, 'claude-opus-5-6');
  assert.equal(params.fallbacks, 'default');
  assert.deepEqual(params.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(params.output_config.effort, 'low');
  assert.equal(options.timeout, FOLLOW_TIMEOUT);
  for (const k of ['temperature', 'thinking', 'tool_choice']) assert.ok(!(k in params), k);
});

test('AI 오류·시간 초과·거절·잘림·틀린 모양·한도 초과에도 인터뷰는 이어진다', opts, async () => {
  const bad = [new Error('timeout'), { stop: 'refusal' }, { stop: 'max_tokens' }, { stop: 'schema_enforcement_failed' }, { text: '{"question":' }, { question: '' }];
  for (const v of bad) {
    const { me, start, db } = setup(() => v);
    const { token } = await start();
    const out = await me(token, 'save', { k: '01', a: answer });
    assert.equal(out.status, 200);
    assert.equal(out.data.follow, undefined);
    assert.equal(db.tables.answers.length, 1);
  }
  for (const caps of [{ day: 0, person: 30 }, { day: 300, person: 0 }]) {
    const { me, start, client } = setup(good, { caps });
    const { token } = await start();
    assert.equal((await me(token, 'save', { k: '01', a: answer })).status, 200);
    assert.equal(client.seen.length, 0);
  }
});

test('끝내면 결론과 추천을 한 번 만들고, 없는 인용은 버린다', opts, async () => {
  const { me, start, idle, db, client } = setup();
  const { token } = await start();
  await me(token, 'save', { k: '03', a: answer });
  await me(token, 'finish');
  await me(token, 'finish');
  await idle();
  const [report] = db.tables.reports;
  assert.equal(report.status, 'ok');
  assert.deepEqual(report.conclusion.cases.map(c => c.who), ['무릎 회원']);
  assert.equal(db.tables.interviews[0].status, 'analyzed');
  assert.deepEqual(client.seen.map(x => x.purpose), ['follow', 'conclusion', 'deep']);
  assert.equal(db.tables.questions.filter(q => q.source === 'ai').length, 2);
  assert.ok(!JSON.stringify(db.tables.calls).includes('무릎'), '사용량 표에는 답변이 없다');
});

test('실패한 분석은 다시 누르면 이어서 하고, 공개 전에는 결과가 안 보인다', opts, async () => {
  const { me, boss, start, idle, db, client } = setup((p, n) => (p === 'deep' && n === 1 ? { stop: 'max_tokens' } : good(p, n)));
  const { token, id } = await start();
  await me(token, 'save', { k: '03', a: answer });
  await me(token, 'finish');
  await idle();
  assert.equal(db.tables.interviews[0].status, 'failed');
  assert.equal((await boss('admin_get', { id })).data.job.error, 'max_tokens');
  assert.equal((await boss('admin_publish', { id, on: true })).data.error, 'no_report');
  assert.equal((await boss('admin_reanalyze', { id })).data.started, true);
  await idle();
  assert.equal(client.seen.filter(x => x.purpose === 'conclusion').length, 1, '결론은 다시 만들지 않는다');
  assert.equal(db.tables.reports[0].status, 'ok');

  assert.equal((await me(token, 'load')).data.result, null);
  await boss('admin_publish', { id, on: true });
  assert.equal((await me(token, 'load')).data.result.conclusion.headline, '결론 한 줄');
  assert.equal((await boss('admin_reanalyze', { id })).data.error, 'published');
  await boss('admin_publish', { id, on: false });
  assert.equal((await me(token, 'load')).data.published, false);
  await me(token, 'wipe');
  for (const k of ['answers', 'questions', 'reports']) assert.equal(db.tables[k].length, 0, k);
});

test('근거 자료는 한 번만 만들고 사용량이 잡힌다', opts, async () => {
  const { me, boss, start, idle, db, client, send } = setup();
  const { token, id } = await start();
  await me(token, 'save', { k: '03', a: answer });
  await me(token, 'finish');
  await idle();
  await boss('admin_ledger', { id });
  await boss('admin_ledger', { id });
  await idle();
  await boss('admin_ledger', { id });
  assert.equal(client.seen.filter(x => x.purpose === 'ledger').length, 1);
  assert.deepEqual(db.tables.reports[0].ledger.four_self_ledger.actual_self.evidence_quotes, ['의자에 앉는 연습부터']);
  const use = (await boss('admin_usage')).data;
  assert.equal(use.calls, 4);
  assert.equal(use.cost, (400 * 4 + 40 * 20) / 1e6);
  assert.equal((await send({ action: 'admin_usage' })).status, 403);
  assert.equal((await send({ action: 'job', id, hash: 'x' }, { 'x-tde-job': 'wrong' })).status, 403);
});
