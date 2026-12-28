// /tde-analyze 가 쓰는 스크립트. 주인의 컴퓨터에서만 돌고, Supabase CLI 로그인으로 DB 를 읽고 씁니다.
//   node analyze.mjs pull            끝난 인터뷰 중 분석 안 한 것을 임시 폴더에 두고 지시문을 만듭니다
//   node analyze.mjs deep <폴더>      <번호>.conclusion.json 을 검사하고 다음 지시문을 만듭니다
//   node analyze.mjs save <폴더> [--check]  검사해서 저장합니다. --check 는 검사만 합니다
// 답변, 이름은 화면에 출력하지 않습니다.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync, readdirSync, realpathSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inputHash } from '../../../supabase/functions/tde/handler.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
export const BRAIN = process.env.TDE_BRAIN || path.join(homedir(), '.tde', 'brain.mjs');
const UUID = /^[0-9a-f-]{36}$/i;
// 값은 모두 base64 로 감싸 넣어서 답변 속 글자가 SQL 로 읽히지 않게 합니다
const lit = v => `convert_from(decode('${Buffer.from(String(v), 'utf8').toString('base64')}','base64'),'utf8')`;
const json = v => (v == null ? 'null' : lit(JSON.stringify(v)) + '::jsonb');

function cliQuery(sql, write) {
  const cli = process.env.SUPABASE_CLI || [path.join(homedir(), '.local/supabase-cli/supabase')].find(existsSync) || 'supabase';
  const ref = readFileSync(path.join(ROOT, 'wlp/config.js'), 'utf8').match(/https:\/\/([a-z0-9]+)\.supabase\.co/)[1];
  const file = path.join(tmpdir(), `tde-sql-${randomUUID()}.sql`);
  writeFileSync(file, sql, { mode: 0o600 });
  try {
    const out = execFileSync(cli, ['db', 'query', `--remote=${ref}`, '-o', 'json', write ? '--yes' : '--read-only', '-f', file], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 64 * 1024 * 1024 });
    const start = out.search(/[[{]/);
    if (start < 0) return [];
    const v = JSON.parse(out.slice(start));
    return Array.isArray(v) ? v : v.rows || [];
  } catch (e) {
    throw new Error('DB 요청이 실패했습니다. Supabase 로그인(supabase login)을 확인해 주세요.');
  } finally { rmSync(file, { force: true }); }
}

async function brain() {
  if (!existsSync(BRAIN)) throw new Error('AI 지시문 파일이 없습니다: ' + BRAIN);
  return import(pathToFileURL(BRAIN).href);
}

export function toThreads(answers, DOMAINS) {
  return Object.fromEntries(DOMAINS.map(d => [d.code, answers.filter(a => a.domain_code === d.code)
    .map(a => ({ role: 'a', kind: 'answer', k: a.question_key, q: a.question, text: a.answer }))]));
}

const read = f => { try { return JSON.parse(readFileSync(f, 'utf8').replace(/^\s*```(json)?|```\s*$/g, '')); } catch { return null; } };
const put = (dir, name, text) => writeFileSync(path.join(dir, name), text, { mode: 0o600 });
function safeDir(dir) {
  const real = realpathSync(dir);
  if (path.dirname(real) !== realpathSync(tmpdir()) || !path.basename(real).startsWith('tde-')) throw new Error('pull 이 만든 폴더가 아닙니다.');
  return real;
}
const numbers = dir => readdirSync(dir).map(f => f.match(/^(\d+)\.input\.json$/)?.[1]).filter(Boolean);

export async function pull(query = cliQuery) {
  const B = await brain();
  const [row] = query(`select coalesce(json_agg(json_build_object(
      'id', i.id, 'name', i.name,
      'answers', (select coalesce(json_agg(a order by a.id), '[]') from tde_answers a where a.interview_id = i.id),
      'reports', (select coalesce(json_agg(json_build_object('hash', r.input_hash, 'status', r.status)), '[]') from tde_reports r where r.interview_id = i.id)
    )), '[]')::text as d from tde_interviews i where i.finished_at is not null`, false);
  const todo = [];
  for (const p of JSON.parse(row?.d || '[]')) {
    if (!p.answers.length) continue;
    const hash = await inputHash(p.answers);
    if (!p.reports.some(r => r.hash === hash && r.status === 'ok')) todo.push({ id: p.id, name: p.name, hash, answers: p.answers });
  }
  if (!todo.length) return { dir: null, count: 0 };
  const dir = mkdtempSync(path.join(tmpdir(), 'tde-'));
  todo.forEach((p, i) => {
    put(dir, `${i + 1}.input.json`, JSON.stringify(p));
    put(dir, `${i + 1}.conclusion.prompt.txt`, B.conclusionPrompt(toThreads(p.answers, B.DOMAINS), ''));
  });
  return { dir, count: todo.length };
}

export async function deep(dir) {
  const B = await brain();
  dir = safeDir(dir);
  const bad = [];
  for (const n of numbers(dir)) {
    const p = read(path.join(dir, `${n}.input.json`)), threads = toThreads(p.answers, B.DOMAINS);
    const c = B.readConclusion(read(path.join(dir, `${n}.conclusion.json`)), threads);
    if (!c) { bad.push(`${n}.conclusion.json`); continue; }
    put(dir, `${n}.deep.prompt.txt`, B.deepPrompt(threads, '', c));
    put(dir, `${n}.ledger.prompt.txt`, B.reportPrompt(threads));
  }
  return { bad };
}

export async function save(dir, { check = false } = {}, query = cliQuery) {
  const B = await brain();
  dir = safeDir(dir);
  const bad = [], ready = [];
  for (const n of numbers(dir)) {
    const p = read(path.join(dir, `${n}.input.json`)), threads = toThreads(p.answers, B.DOMAINS);
    const conclusion = B.readConclusion(read(path.join(dir, `${n}.conclusion.json`)), threads);
    const more = B.readDeep(read(path.join(dir, `${n}.deep.json`)), threads);
    const ledger = B.settleReport(read(path.join(dir, `${n}.ledger.json`)), B.buildBase(threads, p.name, new Date().toISOString().slice(0, 10)), threads);
    const missing = [!conclusion && 'conclusion', !more && 'deep', !ledger && 'ledger'].filter(Boolean);
    if (missing.length || !UUID.test(p.id)) bad.push(`${n}: ${missing.join(', ')}`);
    else ready.push({ p, conclusion, more, ledger });
  }
  if (!check) for (const { p, conclusion, more, ledger } of ready) {
    const id = `'${p.id}'::uuid`;
    const asks = more.ask.map(q => `insert into tde_questions(interview_id, question_key, domain_code, question, source)
      select ${id}, 'x${createHash('sha256').update(q.question).digest('hex').slice(0, 12)}', ${lit(q.code)}, ${lit(q.question)}, 'ai'
      where exists (select 1 from tde_interviews where id = ${id}) on conflict (interview_id, question_key) do nothing;`);
    query(`begin;
      insert into tde_reports(interview_id, input_hash, conclusion, deep, ledger, status, model)
      select ${id}, ${lit(p.hash)}, ${json(conclusion)}, ${json(more)}, ${json(ledger)}, 'ok', 'claude-code'
      where exists (select 1 from tde_interviews where id = ${id})
      on conflict (interview_id, input_hash) do update set conclusion = excluded.conclusion, deep = excluded.deep, ledger = excluded.ledger, status = 'ok', error = null, model = excluded.model, created_at = now();
      ${asks.join('\n')}
      update tde_interviews set status = 'analyzed' where id = ${id} and status <> 'published';
      commit;`, true);
  }
  // 모두 저장했을 때만 임시 파일(답변)을 지웁니다
  if (!check && !bad.length) rmSync(dir, { recursive: true, force: true });
  return { ready: ready.length, bad, questions: ready.reduce((n, r) => n + r.more.ask.length, 0), removed: !check && !bad.length };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, dir, flag] = process.argv.slice(2);
  const run = { pull: () => pull(), deep: () => deep(dir), save: () => save(dir, { check: flag === '--check' }) }[cmd];
  if (!run) { console.error('사용법: node analyze.mjs pull | deep <폴더> | save <폴더> [--check]'); process.exit(1); }
  run().then(r => console.log(JSON.stringify(r)), e => { console.error(e.message); process.exit(1); });
}
