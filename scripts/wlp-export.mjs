/* WLP 주 1회 내보내기: DB 표 + 서명 파일을 wlp-backup/날짜/ 폴더로 저장해요.
   센터 관리자 계정으로 로그인해서 읽어요 (service_role 키는 쓰지 않아요).
   실행: WLP_EMAIL=... WLP_PASSWORD=... node scripts/wlp-export.mjs [--purge]
   --purge : 정산 후 24개월이 지난 서명 파일을 보관함에서 지워요 (백업을 받은 뒤에만)
   주소·키는 wlp/config.js 에서 읽어요. 화면에 찍지 않아요. */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = readFileSync(join(root, 'wlp/config.js'), 'utf8');
const URL_ = /SB_URL:\s*'([^']+)'/.exec(cfg)?.[1], KEY = /SB_KEY:\s*'([^']+)'/.exec(cfg)?.[1];
const { WLP_EMAIL: email, WLP_PASSWORD: password } = process.env;
if (!URL_ || !KEY || !email || !password) { console.error('WLP_EMAIL, WLP_PASSWORD 환경 변수와 wlp/config.js 가 필요해요'); process.exit(1) }

const login = await fetch(URL_ + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
if (!login.ok) { console.error('로그인 실패 (' + login.status + ')'); process.exit(1) }
const tok = (await login.json()).access_token;
const H = { apikey: KEY, Authorization: 'Bearer ' + tok };

const day = new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10), out = join(root, 'wlp-backup', day);
mkdirSync(join(out, 'signatures'), { recursive: true });

async function all(table) {            // 1000줄씩 이어서 읽기
  const rows = [];
  for (let from = 0; ; from += 1000) {
    const r = await fetch(`${URL_}/rest/v1/${table}?select=*&order=created_at.asc.nullsfirst`, { headers: { ...H, Range: `${from}-${from + 999}`, 'Range-Unit': 'items' } });
    if (!r.ok) throw new Error(table + ' 읽기 실패 ' + r.status);
    const part = await r.json(); rows.push(...part); if (part.length < 1000) break;
  }
  return rows;
}
const tables = ['wlp_people', 'wlp_lessons', 'wlp_class_done', 'wlp_lesson_adj', 'wlp_homework'];
for (const t of tables) { const rows = await all(t); writeFileSync(join(out, t + '.json'), JSON.stringify(rows)); console.log(t, rows.length + '건') }

const done = JSON.parse(readFileSync(join(out, 'wlp_class_done.json'), 'utf8')).filter(c => !c.signature_purged_at);
let ok = 0, fail = 0;
for (const c of done) {
  const dest = join(out, 'signatures', c.signature_path.replace(/\//g, '_'));
  const r = await fetch(`${URL_}/storage/v1/object/signatures/${c.signature_path}`, { headers: H });
  if (r.ok) { writeFileSync(dest, Buffer.from(await r.arrayBuffer())); ok++ } else fail++;
}
console.log(`서명 파일 ${ok}개 저장, 실패 ${fail}개 → ${out}`);

if (process.argv.includes('--purge')) {
  if (fail) { console.error('저장 실패가 있어 지우기를 건너뛰어요'); process.exit(1) }
  const l = await fetch(URL_ + '/rest/v1/rpc/wlp_sig_purge_list', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: '{}' });
  const list = await l.json(); if (!Array.isArray(list)) { console.error('지울 목록을 못 읽었어요'); process.exit(1) }
  if (list.length) {
    const d = await fetch(`${URL_}/storage/v1/object/signatures`, { method: 'DELETE', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefixes: list.map(x => x.signature_path) }) });
    if (!d.ok) { console.error('파일 삭제 실패 ' + d.status); process.exit(1) }
    await fetch(URL_ + '/rest/v1/rpc/wlp_sig_purged', { method: 'POST', headers: { ...H, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_ids: list.map(x => x.id) }) });
  }
  console.log('24개월 지난 서명 ' + list.length + '개 삭제');
}
