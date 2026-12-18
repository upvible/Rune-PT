import test from 'node:test';
import assert from 'node:assert/strict';
import { kstStamp, buildSignList, signListText } from '../lib/signlist.mjs';

test('서명 시각은 한국 시간으로 초 단위까지 나온다', () => {
  assert.equal(kstStamp('2026-11-18T01:52:07.123Z'), '11/18 10:52:07');
  assert.equal(kstStamp('2026-11-30T15:30:00Z'), '12/01 00:30:00');   // 날짜가 넘어가도 한국 날짜
  assert.equal(kstStamp('x'), '');
});

test('수업 날짜·시각 순으로 늘어놓고 이름을 붙인다', () => {
  const rows = [
    { schedule_id: 2, person_id: 'b', class_day: '2026-11-20', class_start_min: 600, completed_at: '2026-11-20T02:00:09Z', status: 'done', duration_ms: 4200, signature_path: '2026/11/2.png' },
    { schedule_id: 1, person_id: 'a', class_day: '2026-11-03', class_start_min: 540, completed_at: '2026-11-05T01:00:00Z', status: 'pending', signature_path: '2026/11/1.png' }
  ];
  const l = buildSignList(rows, [{ id: 'a', name: '박지훈' }, { id: 'b', name: '김영희' }]);
  assert.deepEqual(l.map(x => [x.id, x.name, x.time, x.pending]), [[1, '박지훈', '09:00', true], [2, '김영희', '10:00', false]]);
  assert.equal(l[0].signedAt, '11/05 10:00:00');   // 서명은 수업 이틀 뒤에 받았어도 받은 시각이 그대로 나온다
  assert.equal(l[1].secs, 4);
});

test('보관기간이 지나 파일을 지운 서명은 이미지 경로가 없다', () => {
  const l = buildSignList([{ schedule_id: 3, person_id: 'a', class_day: '2024-01-02', class_start_min: 0, completed_at: '2024-01-02T00:00:00Z', signature_path: '2024/01/3.png', signature_purged_at: '2026-01-05T00:00:00Z' }], []);
  assert.equal(l[0].path, ''); assert.equal(l[0].purged, true);
});

test('복사용 글에 건수와 보관 표시가 들어간다', () => {
  const t = signListText([{ day: '2026-11-03', time: '09:00', name: '박지훈', signedAt: '11/05 10:00:00', pending: true }], '2026-11');
  assert.match(t, /^2026-11 서명 1건\n11\/03 09:00 박지훈 · 서명 11\/05 10:00:00 · 보관/);
});
