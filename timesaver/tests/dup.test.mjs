import test from 'node:test';
import assert from 'node:assert';
import '../routine-core.js';
import { toSlots } from '../lib/tpdoc.mjs';
const C = globalThis.WLP_RTC;

test('같은 운동 두 번째 칸은 따로 된 이름', () => {
  const l = [{ id: 'a' }, { id: 'b' }];
  assert.equal(C.freeKey('a', l), 'a#2'); assert.equal(C.freeKey('c', l), 'c');
});
test('저장한 순서대로 칸 이름을 되살려요', () => {
  const l = C.setKeys([{ id: 'a' }, { id: 'b' }, { id: 'a' }], null);
  assert.deepEqual(l.map(C.kx), ['a', 'b', 'a#2']);
  assert.deepEqual(C.dupOf(l), { a: ['a', 'a#2'] });
  assert.deepEqual(C.setKeys([{ id: 'a' }, { id: 'b' }], { a: ['a#2'] }).map(C.kx), ['a#2', 'b']);   // 첫 칸을 뺀 뒤
  assert.deepEqual(C.setKeys([{ id: 'a' }, { id: 'a' }], { a: ['a#2'] }).map(C.kx), ['a#2', 'a']);
});
test('룬PT 칸에도 두 번 담겨요', () => {
  const s = toSlots([{ id: 'a', name: 'A', sets: [] }, { id: 'b', name: 'B', sets: [] }, { id: 'a', name: 'A', sets: [] }], [{ id: 'a', rid: 1 }, { id: 'b' }, { id: 'a', rid: 2 }]);
  assert.deepEqual(s.slice(0, 3).map(x => [x.id, x.rid]), [['a', 1], ['b', undefined], ['a', 2]]);
});
