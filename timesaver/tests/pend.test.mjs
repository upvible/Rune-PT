import test from 'node:test';
import assert from 'node:assert/strict';
import { planBatch, sameTitleTargets, undoPlan } from '../lib/pend.mjs';

const ev = (id, title, extra) => Object.assign({ id, day: '2026-12-17', startMin: 600, endMin: 660, kind: 'pt', status: 'planned', title, member: '', source: 'ics', kindSure: false, note: {} }, extra);
const edit = (e, p) => Object.assign({}, e, p, 'kind' in p ? { kindSure: true } : {});

test('고른 줄만 바뀌고, 안 고른 줄은 그대로', () => {
  const E = [ev('a', '가나'), ev('b', '다라'), ev('c', '마바')];
  const r = planBatch(E, [{ id: 'a', op: 'ot', patch: { kind: 'ot', member: '가나' } }], edit);
  assert.deepEqual(r.writes.map(e => e.id), ['a']); assert.equal(r.writes[0].kind, 'ot'); assert.equal(r.writes[0].kindSure, true);
  assert.deepEqual(r.prev.map(e => e.id), ['a']); assert.equal(r.prev[0].kind, 'pt'); assert.equal(r.prev[0].kindSure, false);   // 되돌릴 때 쓸 원본
  assert.equal(r.extra, 0); assert.deepEqual(r.exclude, []);
});

test('"수업 아님"은 같은 제목의 확정 안 된 일정도 함께 바꾸고, 제목을 비수업으로 기억한다', () => {
  const E = [ev('a', '회식 '), ev('b', '회식'), ev('c', '회식', { kindSure: true }), ev('d', '회식', { status: 'done' }), ev('e', '회식', { source: 'wlp' })];
  const r = planBatch(E, [{ id: 'a', op: 'no' }], edit);
  assert.deepEqual(r.writes.map(e => e.id).sort(), ['a', 'b']);   // 확정된 것·진행한 것·다른 곳에서 온 것은 건드리지 않는다
  assert.equal(r.extra, 1); assert.deepEqual(r.exclude, ['회식']);
  assert.ok(r.writes.every(e => e.kind === 'other'));
});

test('직접 고른 줄이 "수업 아님" 묶음보다 먼저다 (한 일정은 한 번만 바뀐다)', () => {
  const E = [ev('a', '같은제목'), ev('b', '같은제목'), ev('c', '같은제목')];
  const r = planBatch(E, [{ id: 'a', op: 'no' }, { id: 'b', op: 'ot', patch: { kind: 'ot', member: '같은제목' } }], edit);
  assert.equal(r.writes.length, 3);
  assert.equal(r.writes.find(e => e.id === 'b').kind, 'ot');      // 직접 고른 것이 이긴다
  assert.equal(r.writes.find(e => e.id === 'c').kind, 'other');   // 안 고른 같은 제목은 함께
  assert.equal(r.extra, 1);
  assert.equal(new Set(r.writes.map(e => e.id)).size, r.writes.length);
});

test('"수업 아님"을 두 줄에서 골라도 같은 제목은 한 번만 기억하고 중복 저장하지 않는다', () => {
  const E = [ev('a', '식사'), ev('b', '식사')];
  const r = planBatch(E, [{ id: 'a', op: 'no' }, { id: 'b', op: 'no' }], edit);
  assert.deepEqual(r.exclude, ['식사']); assert.equal(r.writes.length, 2); assert.equal(r.extra, 0);
});

test('되돌리기: 원본으로 다시 저장하고, 이번에 새로 넣은 비수업 제목만 뺀다', () => {
  const E = [ev('a', '식사'), ev('b', '약속')];
  const r = planBatch(E, [{ id: 'a', op: 'no' }, { id: 'b', op: 'no' }], edit);
  const u = undoPlan({ prev: r.prev, exclude: r.exclude, hadExclude: ['약속'] }, ['약속', '식사']);   // '약속'은 원래부터 있던 규칙
  assert.deepEqual(u.writes.map(e => e.kind), ['pt', 'pt']);
  assert.deepEqual(u.dropExclude, ['식사']);
});

test('같은 제목 찾기는 제목이 비어 있으면 아무것도 고르지 않는다', () => {
  assert.deepEqual(sameTitleTargets([ev('a', '')], ''), []);
});
