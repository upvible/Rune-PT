import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarks, marksOf } from '../lib/signs.mjs';

const E = (kind, startMin, extra) => Object.assign({ day: '2026-12-17', startMin, kind, status: 'planned' }, extra);

test('수업 기록의 운동 칸과 완료 상태에서 루틴·서명 값을 만든다', () => {
  const m = buildMarks([
    { day: '2026-12-17', start_min: 420, status: '완료', kind: 'PT', slots: [{ id: 'a' }, null] },
    { day: '2026-12-17', start_min: 480, status: '예정', kind: 'PT', slots: [{ id: 'b' }] },
    { day: '2026-12-17', start_min: 540, status: '예정', kind: 'PT', slots: [] },
    { day: '2026-12-17', start_min: 600, status: '완료', kind: 'OT1', slots: null }
  ], []);
  assert.deepEqual(marksOf(m, E('pt', 420)), { rt: true, sg: true });
  assert.deepEqual(marksOf(m, E('pt', 480)), { rt: true, sg: false });
  assert.deepEqual(marksOf(m, E('pt', 540)), { rt: false, sg: false });
  assert.deepEqual(marksOf(m, E('ot', 600)), { rt: false, sg: null });   // OT 완료는 서명이 아니라서 서명 표시를 안 한다
});

test('룬PT 수업 칸에만 루틴이 있어도 입력됨으로 본다 (시간이 같은 칸)', () => {
  const m = buildMarks([], [
    { key: 'tp:2026-12-17', data: { v: [{ time: '09:00', slots: [{ id: 'x', sets: [] }, null] }, { time: '10:00', slots: [null, null] }] } },
    { key: 'tm:abc', data: { v: { name: '가나' } } }
  ]);
  assert.equal(marksOf(m, E('pt', 540)).rt, true);
  assert.equal(marksOf(m, E('pt', 600)).rt, false);
  assert.equal(marksOf(m, E('pt', 540)).sg, false);   // 서명은 완료 기록이 있어야만
});

test('수업이 아니거나 취소·노쇼, 기록을 못 읽은 경우는 표시하지 않는다', () => {
  const m = buildMarks([{ day: '2026-12-17', start_min: 420, status: '완료', kind: 'PT', slots: [{ id: 'a' }] }], []);
  assert.equal(marksOf(m, E('meal', 420)), null);
  assert.equal(marksOf(m, E('other', 420)), null);
  assert.equal(marksOf(m, E('pt', 420, { status: 'cancel' })), null);
  assert.equal(marksOf(m, E('pt', 420, { status: 'noshow' })), null);
  assert.equal(marksOf(null, E('pt', 420)), null);   // 읽기 실패(null)면 "아직"으로 잘못 보이지 않게 아예 안 보인다
});

test('다른 날·다른 시각의 기록과 섞이지 않는다', () => {
  const m = buildMarks([{ day: '2026-12-18', start_min: 420, status: '완료', kind: 'PT', slots: [{ id: 'a' }] }], []);
  assert.deepEqual(marksOf(m, E('pt', 420)), { rt: false, sg: false });
});

test('서명만 보관된 수업(회원 연결 전)은 서명 표시가 찍히고 sp 로 구분된다', () => {
  const m = buildMarks([], [], [{ class_day: '2026-12-18', class_start_min: 660 }]);
  assert.deepEqual(marksOf(m, E('pt', 660, { day: '2026-12-18' })), { rt: false, sg: true, sp: true });
});
