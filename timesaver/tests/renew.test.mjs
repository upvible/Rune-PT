// 재등록 예상 테스트 (가짜 이름·가짜 표만 쓴다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readXlsx } from '../lib/xlsx.mjs';
import { pickSheet, guessCols, parseMembers, forecast, addMonths, renewCSV, snapshot, ALERT_TEXT } from '../lib/renew.mjs';

const load = async () => {
  const { sheets } = await readXlsx(readFileSync(new URL('./fixtures/fake.xlsx', import.meta.url)));
  const i = pickSheet(sheets); return { sheets, i, rows: sheets[i].rows };
};
const members = async () => { const { rows } = await load(); return parseMembers(rows, guessCols(rows[0])); };

test('엑셀을 읽고, 열이 더 많은 시트를 고른다', async () => {
  const { sheets, i } = await load();
  assert.deepEqual(sheets.map(s => s.name), ['요약', 'PT 회원 정산']);
  assert.equal(sheets[i].name, 'PT 회원 정산');
  assert.equal(sheets[i].rows[1][0], '가나다'); assert.equal(sheets[i].rows[1][13], 6);
});
test('회원 줄만 읽고 비고 줄은 건너뛴다', async () => {
  const m = await members();
  assert.deepEqual(m.map(x => x.name), ['가나다', '라마바', '사아자', '차카타', '파하갑']);
  assert.deepEqual([m[0].reg, m[0].svc, m[0].used], [6, null, 4]);
  assert.deepEqual([m[1].reg, m[1].svc, m[1].used], [0, 2, 3]);
});
test('월말 잔여가 비어 있으면 월초+조정−소진으로 채운다', async () => {
  const m = (await members())[2];
  assert.equal(m.reg, 13); assert.equal(m.calc, true);
});
test('재등록 시점: 이번 달 / 1달 뒤 / 2달 뒤 / 3달 이상 / 판정 불가', async () => {
  const f = Object.fromEntries(forecast(await members(), '2026-11', {}).map(r => [r.name, r]));
  assert.equal(f['라마바'].remain, 2); assert.equal(f['라마바'].bucket, 'now');
  assert.equal(f['가나다'].bucket, 'm1');
  assert.equal(f['차카타'].bucket, 'later');
  assert.equal(f['파하갑'].bucket, 'unk');
  const two = forecast([{ name: 'x', reg: 5, svc: 0, used: 2 }], '2026-11', {})[0]; assert.equal(two.bucket, 'm2');
});
test('수업이 다 떨어졌으면 이번 달 대상', () => {
  const r = forecast([{ name: 'x', reg: 0, svc: 0, used: 4 }], '2026-11', {})[0];
  assert.equal(r.bucket, 'now'); assert.equal(r.alert, false);
});
test('소진 속도는 최근 3개월 평균, 기록이 없으면 정산표 달만', () => {
  const m = [{ name: 'x', reg: 12, svc: 0, used: 6 }];
  assert.equal(forecast(m, '2026-11', {})[0].avg, 6);
  const r = forecast(m, '2026-11', { '2026-10': { x: 4 }, '2026-09': { x: 2 }, '2026-08': { x: 99 } })[0];
  assert.equal(r.avg, 4); assert.equal(r.months, 3);
  assert.equal(addMonths('2026-01', -2), '2025-11'); assert.equal(addMonths('2026-11', 2), '2027-01');
});
test('주당 소진으로 3주 안에 다 쓸 것 같으면 중간점검 알림', () => {
  const near = forecast([{ name: 'a', reg: 2, svc: 0, used: 4 }], '2026-11', {})[0];
  assert.equal(near.alert, true);
  const far = forecast([{ name: 'b', reg: 20, svc: 0, used: 4 }], '2026-11', {})[0];
  assert.equal(far.alert, false);
});
test('서비스를 합쳐서 계산하고, CSV와 저장용 기록을 만든다', () => {
  const r = forecast([{ name: 'a', reg: 3, svc: 5, used: 4, memo: '' }], '2026-11', {});
  assert.equal(r[0].remain, 8); assert.equal(r[0].bucket, 'm2');
  assert.ok(renewCSV(r).includes('2달 뒤 재등록 예상'));
  assert.deepEqual(snapshot(r), { used: { a: 4 }, bal: { a: { reg: 3, svc: 5 } } });
  assert.ok(renewCSV(forecast([{ name: 'a', reg: 2, svc: 0, used: 4 }], '2026-11', {})).includes(ALERT_TEXT));
});
