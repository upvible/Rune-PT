import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { renameIn } from '../lib/tpdoc.mjs';
const W = createRequire(import.meta.url)('../who.js');

test('4주 안에 수업했으면 묻지 않아요', () => {
  assert.equal(W.needsAsk('2026-12-01', '2026-12-29'), false);
  assert.equal(W.needsAsk('2026-11-30', '2026-12-29'), true);
  assert.equal(W.needsAsk(null, '2026-12-29'), true);
});
test('룬PT 칸은 같은 이름만 새 이름으로, 회원 연결은 끊어요', () => {
  const v = [{ time: '13:00', name: '김지영', mid: 'm1', slots: [1] }];
  assert.deepEqual(renameIn(v, '13:00', '김지영', '박지영'), [{ time: '13:00', name: '박지영', mid: null, slots: [1] }]);
  assert.equal(renameIn(v, '13:00', '지영', '박지영'), null);
  assert.equal(v[0].name, '김지영');
});
test('옮길 회원 후보: 지금 회원은 빼고, 정식 회원 먼저', () => {
  const people = [{ id: 'a', name: '장지영' }, { id: 'c', name: '박수진', temp: true }, { id: 'b', name: '황지영' }];
  assert.deepEqual(W.pick(people, 'a', '').map(x => x.id), ['b', 'c']);
  assert.deepEqual(W.pick(people, 'a', '황').map(x => x.id), ['b']);
});
