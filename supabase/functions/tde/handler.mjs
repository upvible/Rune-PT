// 요청 처리. DB 는 밖에서 넣어 주므로 가짜 DB 로 시험할 수 있어요.
// 답변, 이름, 토큰은 로그에 남기지 않습니다.
import { QUESTIONS } from './questions.mjs';

export const LIMITS = { text: 5000, name: 40, answers: 80, body: 40000, createPerIp: 10, createPerDay: 200, callPerIp: 600, question: 400, ownerQuestions: 20 };
export const CONSENT_VERSION = '2026-12-28';
const YEAR = 365 * 864e5;

const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256 = async s => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
// 같은 답변을 두 번 분석하지 않으려고 만드는 값
export const inputHash = answers => sha256(JSON.stringify(answers.map(a => [a.question_key, a.question, a.answer]).sort((x, y) => (x[0] < y[0] ? -1 : 1))));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class Fail extends Error { constructor(status, code) { super(code); this.status = status; this.code = code; } }
const str = v => (typeof v === 'string' ? v.trim() : '');

export function createHandler({ db, ipSalt, origins = [], ownerId = '', verifyUser = async () => null, now = () => Date.now() }) {
  async function ipKey(req) {
    const ip = req.headers.get('cf-connecting-ip') || (req.headers.get('x-forwarded-for') || '').split(',').pop().trim() || 'unknown';
    return sha256(ipSalt + '|' + ip);
  }
  async function limit(key, max, seconds) {
    if (!(await db.hit(key, max, seconds))) throw new Fail(429, 'too_many');
  }
  async function mine(req) {
    const token = req.headers.get('x-tde-token') || '';
    if (!/^[a-f0-9]{64}$/.test(token)) throw new Fail(401, 'bad_token');
    const row = await db.findByHash(await sha256(token));
    if (!row) throw new Fail(401, 'bad_token');
    return row;
  }

  const actions = {
    async create(req, body, ip) {
      const name = str(body.name);
      if (body.agree !== true) throw new Fail(400, 'no_consent');
      if (!name || [...name].length > LIMITS.name) throw new Fail(400, 'bad_name');
      await limit('c:' + ip, LIMITS.createPerIp, 3600);
      await limit('c:all', LIMITS.createPerDay, 86400);
      const token = newToken(), at = new Date(now()).toISOString();
      await db.createInterview({ token_hash: await sha256(token), name, consent_at: at, consent_version: CONSENT_VERSION, created_at: at, updated_at: at });
      return { token };
    },

    async load(req) {
      const me = await mine(req);
      const [answers, extra] = await Promise.all([db.listAnswers(me.id), db.listQuestions(me.id)]);
      return {
        name: me.name,
        finished: !!me.finished_at,
        published: !!me.published_at,
        questions: QUESTIONS,
        extra: extra.map(x => ({ k: x.question_key, code: x.domain_code, q: x.question, hint: '' })),
        answers: answers.map(a => ({ k: a.question_key, code: a.domain_code, q: a.question, a: a.answer }))
      };
    },

    async save(req, body) {
      const me = await mine(req);
      const k = str(body.k), a = str(body.a);
      if (!a) throw new Fail(400, 'empty');
      if (a.length > LIMITS.text) throw new Fail(400, 'too_long');
      // 질문 문구는 화면이 보낸 값이 아니라 서버의 값을 씁니다
      let ask = QUESTIONS.find(x => x.k === k);
      if (!ask) {
        const x = (await db.listQuestions(me.id)).find(y => y.question_key === k);
        if (!x) throw new Fail(400, 'unknown_question');
        ask = { code: x.domain_code, q: x.question };
      }
      const had = await db.listAnswers(me.id);
      if (had.length >= LIMITS.answers && !had.some(x => x.question_key === k)) throw new Fail(400, 'full');
      const at = new Date(now()).toISOString();
      await db.upsertAnswer({ interview_id: me.id, question_key: k, domain_code: ask.code, question: ask.q, answer: a, updated_at: at });
      await db.updateInterview(me.id, { updated_at: at });
      return { ok: true };
    },

    async finish(req) {
      const me = await mine(req);
      if (!(await db.listAnswers(me.id)).length) throw new Fail(400, 'empty');
      if (!me.finished_at) {
        const at = new Date(now()).toISOString();
        await db.updateInterview(me.id, { finished_at: at, updated_at: at, ...(me.status === 'answering' ? { status: 'done' } : {}) });
      }
      return { ok: true };
    },

    async wipe(req) {
      const me = await mine(req);
      await db.deleteInterview(me.id); // 답변·질문·결론은 함께 지워집니다
      return { ok: true };
    }
  };

  // 관리자는 정해 둔 로그인 계정 하나만. 계정이 정해지지 않았으면 아무도 못 들어옵니다
  async function owner(req) {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    if (!ownerId || !jwt || (await verifyUser(jwt)) !== ownerId) throw new Fail(403, 'not_owner');
  }
  async function target(body) {
    const id = str(body.id), row = UUID.test(id) ? await db.findById(id) : null;
    if (!row) throw new Fail(404, 'not_found');
    return row;
  }

  const admin = {
    async admin_list() {
      const rows = await db.listInterviews();
      return {
        people: rows.map(r => ({
          id: r.id, name: r.name, status: r.status, count: r.tde_answers.length,
          last: r.tde_answers.map(a => a.updated_at).sort().pop() || null
        })).sort((a, b) => String(b.last).localeCompare(String(a.last)))
      };
    },

    async admin_get(req, body) {
      const me = await target(body);
      const [answers, questions, reports] = await Promise.all([db.listAnswers(me.id), db.listQuestions(me.id), db.listReports(me.id)]);
      const hash = await inputHash(answers), report = reports.find(r => r.conclusion) || null;
      return {
        name: me.name, status: me.status, finished: !!me.finished_at,
        answers: answers.map(a => ({ k: a.question_key, code: a.domain_code, q: a.question, a: a.answer })),
        questions: questions.map(q => ({ k: q.question_key, code: q.domain_code, q: q.question, source: q.source })),
        report: report && { conclusion: report.conclusion, deep: report.deep, ledger: report.ledger, stale: report.input_hash !== hash, createdAt: report.created_at }
      };
    },

    async admin_add_question(req, body) {
      const me = await target(body), q = str(body.question), code = str(body.code);
      if (!q || q.length > LIMITS.question || !/^0[1-8]$/.test(code)) throw new Fail(400, 'bad_question');
      if ((await db.listQuestions(me.id)).length >= LIMITS.ownerQuestions) throw new Fail(400, 'full');
      await db.insertQuestion({ interview_id: me.id, question_key: 'x' + newToken().slice(0, 12), domain_code: code, question: q, source: 'owner' });
      return { ok: true };
    },

    // 다음 /tde-analyze 때 다시 분석하도록 표시합니다. 지금 결론은 그대로 보입니다
    async admin_reanalyze(req, body) {
      const me = await target(body);
      await db.markRedo(me.id);
      if (me.status !== 'published') await db.updateInterview(me.id, { status: me.finished_at ? 'done' : 'answering' });
      return { ok: true };
    },

    async admin_delete(req, body) {
      await db.deleteInterview((await target(body)).id);
      return { ok: true };
    },

    // 새 링크를 만들면 예전 링크는 끊깁니다. 토큰 원문은 이때 한 번만 돌려줍니다
    async admin_new_link(req, body) {
      const me = await target(body), token = newToken();
      await db.updateInterview(me.id, { token_hash: await sha256(token) });
      return { token };
    }
  };

  return async function handle(req) {
    const origin = req.headers.get('origin') || '';
    const headers = {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
      vary: 'origin',
      ...(origins.includes(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'content-type, x-tde-token, authorization', 'access-control-allow-methods': 'POST' } : {})
    };
    const reply = (status, data) => new Response(JSON.stringify(data), { status, headers });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    try {
      if (req.method !== 'POST') throw new Fail(405, 'method');
      if (Number(req.headers.get('content-length') || 0) > LIMITS.body) throw new Fail(413, 'too_long');
      const text = await req.text();
      if (text.length > LIMITS.body) throw new Fail(413, 'too_long');
      let body;
      try { body = JSON.parse(text); } catch { throw new Fail(400, 'bad_request'); }
      if (!body || !(Object.hasOwn(actions, body.action) || Object.hasOwn(admin, body.action))) throw new Fail(400, 'bad_request');
      const ip = await ipKey(req);
      await limit('a:' + ip, LIMITS.callPerIp, 3600);
      if (Object.hasOwn(admin, body.action)) {
        await owner(req);
        return reply(200, await admin[body.action](req, body));
      }
      // 보관 기간 1년: 마지막으로 고친 지 1년이 지난 인터뷰를 지웁니다
      if (body.action === 'create' || body.action === 'load') await db.purge(new Date(now() - YEAR).toISOString());
      return reply(200, await actions[body.action](req, body, ip));
    } catch (e) {
      if (e instanceof Fail) return reply(e.status, { error: e.code });
      console.error('tde server error', String(e?.code || e?.name || 'unknown'));
      return reply(500, { error: 'server' });
    }
  };
}
