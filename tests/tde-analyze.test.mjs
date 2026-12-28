/* /tde-analyze 시험. 지시문 파일(~/.tde/brain.mjs)이 없는 컴퓨터에서는 건너뜁니다. 지어낸 데이터만 씁니다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { BRAIN, pull, deep, save } from '../.claude/skills/tde-analyze/analyze.mjs';

const skip = !existsSync(BRAIN) && '지시문 파일 없음';
const sample = JSON.parse(readFileSync(new URL('./tde-sample-report.json', import.meta.url)));
const person = { id: '00000000-0000-4000-8000-000000000001', name: '가짜', reports: [], answers: [
  { id: 1, question_key: '04a', domain_code: '04', question: 'q1', answer: '회원에게 다시 보여 줬어요. 정규 20회 143만 원.' },
  { id: 2, question_key: '04b', domain_code: '04', question: 'q2', answer: "설명만 했어요'; drop table tde_answers; --" }
] };

test('없는 인용은 빠지고, 답변 글자는 SQL 로 들어가지 않으며, 저장하면 임시 파일이 지워진다', { skip }, async () => {
  const sqls = [], query = (sql, write) => { sqls.push({ sql, write }); return write ? [] : [{ d: JSON.stringify([person]) }]; };
  const { dir, count } = await pull(query);
  assert.equal(count, 1);
  const c = structuredClone(sample.conclusion);
  c.cases.push({ who: '없는 사람', did: '지어냄', result: 'worked', quote: '답변에 없는 말' });
  const w = (n, v) => writeFileSync(path.join(dir, n), JSON.stringify(v));
  w('1.conclusion.json', c);
  assert.deepEqual((await deep(dir)).bad, []);
  w('1.deep.json', sample.deep);
  w('1.ledger.json', { four_self_ledger: {}, domains: [], gaps: [] });
  assert.deepEqual((await save(dir, { check: true }, query)).bad, []);
  assert.equal(sqls.filter(s => s.write).length, 0, '--check 는 저장하지 않는다');
  const out = await save(dir, {}, query);
  assert.equal(out.ready, 1);
  assert.equal(existsSync(dir), false);
  const sql = sqls.find(s => s.write).sql;
  assert.ok(!sql.includes('drop table'));
  const stored = [...sql.matchAll(/decode\('([^']+)','base64'\)/g)].map(m => Buffer.from(m[1], 'base64').toString());
  assert.ok(!stored.some(s => s.includes('답변에 없는 말')));
});

test('pull 폴더가 아니면 지우지 않는다', { skip }, async () => {
  await assert.rejects(save(process.cwd(), {}, () => []), /pull/);
});
