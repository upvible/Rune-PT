// 내 컴퓨터에서 화면을 확인하는 서버. 가짜 DB 를 쓰며 끄면 모두 사라집니다.
// 실행: node tests/tde-dev-server.mjs  →  http://localhost:4178/TDE/
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHandler } from '../supabase/functions/tde/handler.mjs';
import { memoryDb } from './tde-memory-db.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
// 관리자 로그인은 흉내만 냅니다. 'dev-owner' 가 주인
const db = memoryDb();
// TDE_FAKE_AI=1 이면 가짜 AI 로 되묻기·분석 화면을 확인합니다(진짜 API 는 부르지 않아요)
const sample = JSON.parse(await readFile(path.join(root, 'tests/tde-sample-report.json'), 'utf8'));
const wait = ms => new Promise(r => setTimeout(r, ms));
const fake = async (v, id, purpose) => { await wait(1500); await db.insertCall({ interview_id: id, purpose, input_tokens: 4000, output_tokens: 800 }); return v; };
const ai = process.env.TDE_FAKE_AI === '1' ? {
  follow: id => fake('(가짜) 그때 회원은 뭐라고 했나요?', id, 'follow'),
  conclusion: id => fake({ value: sample.conclusion }, id, 'conclusion'),
  deep: id => fake({ value: sample.deep }, id, 'deep'),
  ledger: id => fake({ value: sample.ledger }, id, 'ledger')
} : null;
const send = body => handle(new Request('http://localhost/api/tde', { method: 'POST', headers: { 'x-tde-job': 'dev-job' }, body: JSON.stringify(body) }));
const handle = createHandler({ db, ipSalt: 'dev', ownerId: 'owner', verifyUser: async jwt => (jwt === 'dev-owner' ? 'owner' : null), ai, jobKey: 'dev-job', kick: send, background: p => p });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png' };
const isFile = p => stat(p).then(s => s.isFile(), () => false);
let failSave = false; // /__fail?on=1 로 저장 실패를 흉내 냅니다

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/__fail') { failSave = url.searchParams.get('on') === '1'; return res.end(String(failSave)); }
  // 지어낸 결론을 넣어 관리자 화면을 확인합니다
  if (url.pathname === '/__report') {
    for (const p of db.tables.interviews) {
      db.tables.reports.push({ interview_id: p.id, input_hash: 'x', status: 'ok', created_at: new Date().toISOString(), ...JSON.parse(await readFile(path.join(root, 'tests/tde-sample-report.json'), 'utf8')) });
      p.status = 'analyzed';
    }
    return res.end('ok');
  }
  if (url.pathname === '/api/tde') {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString();
    if (failSave && body.includes('"action":"save"')) { res.writeHead(500, { 'content-type': 'application/json' }); return res.end('{"error":"server"}'); }
    const out = await handle(new Request('http://localhost/api/tde', { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined }));
    res.writeHead(out.status, Object.fromEntries(out.headers));
    return res.end(await out.text());
  }
  const rel = path.normalize(decodeURIComponent(url.pathname)).replace(/^[/\\]+/, '');
  let file = path.join(root, rel);
  if (!file.startsWith(root) || rel.startsWith('.')) { res.writeHead(403); return res.end(); }
  if (url.pathname.endsWith('/')) file = path.join(file, 'index.html');
  else if (!(await isFile(file)) && (await isFile(file + '.html'))) file += '.html';
  let status = 200;
  if (!(await isFile(file))) { status = 404; file = path.join(root, '404.html'); }
  res.writeHead(status, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
  res.end(await readFile(file));
}).listen(4178, '127.0.0.1');
