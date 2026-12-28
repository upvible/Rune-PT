/* TDE 서버 시험. 실행: node --test tests/tde.test.mjs — 지어낸 데이터만 씁니다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, sha256, LIMITS } from '../supabase/functions/tde/handler.mjs';
import { QUESTIONS } from '../supabase/functions/tde/questions.mjs';
import { memoryDb } from './tde-memory-db.mjs';

function setup(opts = {}) {
  const db = memoryDb(), handle = createHandler({ db, ipSalt: 's', origins: ['https://ok.example'], ...opts });
  const call = async (body, { token, ip = '1.1.1.1', origin, raw, method = 'POST' } = {}) => {
    const res = await handle(new Request('http://x/tde', {
      method,
      headers: { 'x-forwarded-for': ip, ...(token ? { 'x-tde-token': token } : {}), ...(origin ? { origin } : {}) },
      body: method === 'POST' ? raw ?? JSON.stringify(body) : undefined
    }));
    return { status: res.status, headers: res.headers, data: res.status === 204 ? null : await res.json() };
  };
  const start = async (name = '시험 트레이너', ip) => (await call({ action: 'create', name, agree: true }, { ip })).data.token;
  return { db, call, start };
}

test('처음부터 끝까지 답하고 다시 불러오면 이어진다', async () => {
  const { db, call, start } = setup();
  const token = await start();
  assert.match(token, /^[a-f0-9]{64}$/);
  assert.equal(db.tables.interviews[0].token_hash, await sha256(token));
  assert.ok(!JSON.stringify(db.tables.interviews).includes(token), '토큰 원문은 저장하지 않는다');
  for (const q of QUESTIONS) assert.equal((await call({ action: 'save', k: q.k, a: '지어낸 답 ' + q.k }, { token })).status, 200);
  await call({ action: 'finish' }, { token });
  const got = (await call({ action: 'load' }, { token, ip: '9.9.9.9' })).data;
  assert.equal(got.answers.length, 10);
  assert.equal(got.finished, true);
  assert.equal(got.published, false);
  assert.equal(db.tables.interviews[0].status, 'done');
});

test('같은 답을 두 번 보내도 한 줄이고, 질문 문구는 서버 값을 저장한다', async () => {
  const { db, call, start } = setup();
  const token = await start();
  for (const a of ['처음', '고침']) await call({ action: 'save', k: '01', a, q: '바꿔치기', code: '08' }, { token });
  assert.equal(db.tables.answers.length, 1);
  assert.equal(db.tables.answers[0].answer, '고침');
  assert.equal(db.tables.answers[0].question, QUESTIONS[0].q);
  assert.equal(db.tables.answers[0].domain_code, '01');
});

test('동의, 이름, 길이, 질문 번호를 서버에서 검사한다', async () => {
  const { call, start } = setup();
  const make = b => call({ action: 'create', name: '가', agree: true, ...b });
  assert.equal((await make({ agree: 'true' })).data.error, 'no_consent');
  assert.equal((await make({ name: ' ' })).data.error, 'bad_name');
  assert.equal((await make({ name: '가'.repeat(LIMITS.name + 1) })).data.error, 'bad_name');
  const token = await start();
  const save = (k, a) => call({ action: 'save', k, a }, { token });
  assert.equal((await save('01', 'a'.repeat(5001))).data.error, 'too_long');
  assert.equal((await save('01', '   ')).data.error, 'empty');
  assert.equal((await save('99', '답')).data.error, 'unknown_question');
  assert.equal((await call(null, { token, raw: '{' })).data.error, 'bad_request');
  assert.equal((await call({ action: 'constructor' }, { token })).data.error, 'bad_request');
  assert.equal((await call(null, { token, raw: 'x'.repeat(LIMITS.body + 1) })).status, 413);
});

test('잘못된 토큰은 거절하고 다른 사람 답은 보이지 않는다', async () => {
  const { call, start } = setup();
  const a = await start('가'), b = await start('나');
  await call({ action: 'save', k: '01', a: '가의 답' }, { token: a });
  for (const token of [undefined, 'zz', 'f'.repeat(64)]) {
    for (const action of ['load', 'save', 'finish', 'wipe']) assert.equal((await call({ action, k: '01', a: 'x' }, { token })).status, 401);
  }
  const got = (await call({ action: 'load' }, { token: b })).data;
  assert.deepEqual(got.answers, []);
  assert.ok(!JSON.stringify(got).includes('가의 답'));
});

test('지우면 모든 표에서 사라진다', async () => {
  const { db, call, start } = setup();
  const token = await start();
  await call({ action: 'save', k: '01', a: '답' }, { token });
  const id = db.tables.interviews[0].id;
  db.tables.questions.push({ interview_id: id, question_key: 'x1', domain_code: '08', question: '추가' });
  db.tables.reports.push({ interview_id: id });
  await call({ action: 'wipe' }, { token });
  for (const k of ['interviews', 'answers', 'questions', 'reports']) assert.equal(db.tables[k].length, 0, k);
  assert.equal((await call({ action: 'load' }, { token })).status, 401);
});

test('1년 지난 인터뷰는 지운다', async () => {
  let t = Date.UTC(2026, 0, 1);
  const { db, call, start } = setup({ now: () => t });
  const old = await start();
  t += 366 * 864e5;
  assert.equal((await call({ action: 'load' }, { token: old })).status, 401);
  assert.equal(db.tables.interviews.length, 0);
});

test('IP 기준 횟수 제한, IP 원문은 저장하지 않는다', async () => {
  const { db, call } = setup();
  const make = ip => call({ action: 'create', name: '가', agree: true }, { ip });
  for (let i = 0; i < LIMITS.createPerIp; i++) assert.equal((await make('5.5.5.5')).status, 200);
  assert.equal((await make('5.5.5.5')).status, 429);
  assert.equal((await make('6.6.6.6')).status, 200);
  assert.ok(![...db.tables.rate.keys()].some(k => k.includes('5.5.5.5')));
});

test('허용한 주소에만 CORS 를 열고 캐시하지 않는다', async () => {
  const { call } = setup();
  const ok = await call(null, { method: 'OPTIONS', origin: 'https://ok.example' });
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://ok.example');
  const no = await call({ action: 'load' }, { origin: 'https://bad.example' });
  assert.equal(no.headers.get('access-control-allow-origin'), null);
  assert.equal(no.headers.get('cache-control'), 'no-store');
});

test('DB 오류는 내용 없이 server 로만 알린다', async () => {
  const db = memoryDb();
  db.upsertAnswer = async () => { throw new Error('비밀 답변이 섞인 오류'); };
  const handle = createHandler({ db, ipSalt: 's' });
  const post = (body, token) => handle(new Request('http://x', { method: 'POST', headers: token ? { 'x-tde-token': token } : {}, body: JSON.stringify(body) }));
  const { token } = await (await post({ action: 'create', name: '가', agree: true })).json();
  const res = await post({ action: 'save', k: '01', a: '답' }, token);
  assert.equal(res.status, 500);
  assert.deepEqual(await res.json(), { error: 'server' });
});

const OWNER = { ownerId: 'owner', verifyUser: async jwt => (jwt === 'ok' ? 'owner' : jwt === 'other' ? 'someone' : null) };
function withAdmin() {
  const env = setup(OWNER);
  const handle = createHandler({ db: env.db, ipSalt: 's', ...OWNER });
  env.admin = async (body, jwt = 'ok') => {
    const res = await handle(new Request('http://x', { method: 'POST', headers: jwt ? { authorization: 'Bearer ' + jwt } : {}, body: JSON.stringify(body) }));
    return { status: res.status, data: await res.json() };
  };
  return env;
}
const ADMIN_ACTIONS = ['admin_list', 'admin_get', 'admin_add_question', 'admin_reanalyze', 'admin_delete', 'admin_new_link'];

test('관리자 기능은 로그인한 주인만 쓸 수 있다', async () => {
  const { admin, call, start, db } = withAdmin();
  const token = await start();
  for (const action of ADMIN_ACTIONS) {
    for (const jwt of [null, 'bad', 'other']) assert.equal((await admin({ action, id: db.tables.interviews[0].id }, jwt)).status, 403, action);
    assert.equal((await call({ action }, { token })).status, 403, action + ' 응답자 토큰');
  }
  const closed = setup({ verifyUser: async () => undefined });
  assert.equal((await closed.call({ action: 'admin_list' })).status, 403, '주인이 정해지지 않으면 닫힘');
});

test('목록과 상세에는 토큰 해시가 없고, 추가 질문이 응답자에게 간다', async () => {
  const { admin, call, start } = withAdmin();
  const token = await start('가');
  await call({ action: 'save', k: '01', a: '답' }, { token });
  const [p] = (await admin({ action: 'admin_list' })).data.people;
  assert.deepEqual([p.name, p.count, p.status], ['가', 1, 'answering']);
  assert.equal((await admin({ action: 'admin_add_question', id: p.id, code: '09', question: 'q' })).status, 400);
  await admin({ action: 'admin_add_question', id: p.id, code: '03', question: '더 물을게요' });
  const got = (await call({ action: 'load' }, { token })).data;
  assert.equal(got.extra[0].q, '더 물을게요');
  assert.equal((await call({ action: 'save', k: got.extra[0].k, a: '추가 답' }, { token })).status, 200);
  const detail = await admin({ action: 'admin_get', id: p.id });
  assert.equal(detail.data.answers.length, 2);
  assert.ok(!JSON.stringify(detail.data).includes('token'));
  assert.equal((await admin({ action: 'admin_get', id: 'x' })).status, 404);
});

test('새 링크를 만들면 예전 링크가 끊기고, 관리자 삭제는 모두 지운다', async () => {
  const { admin, call, start, db } = withAdmin();
  const old = await start();
  await call({ action: 'save', k: '01', a: '답' }, { token: old });
  const id = db.tables.interviews[0].id;
  const { token } = (await admin({ action: 'admin_new_link', id })).data;
  assert.equal((await call({ action: 'load' }, { token: old })).status, 401);
  assert.equal((await call({ action: 'load' }, { token })).data.answers.length, 1);
  await admin({ action: 'admin_delete', id });
  assert.equal(db.tables.interviews.length + db.tables.answers.length, 0);
});
