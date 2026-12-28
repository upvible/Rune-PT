import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../routine-core.js';
import { createRequire } from 'node:module';
const M = createRequire(import.meta.url)('../merge.js');

test('임시 카드와 이름이 겹치는 정식 카드가 하나면 권해요', () => {
  const people = [{ id: 'a', name: '민수', temp: true }, { id: 'b', name: '김민수' }, { id: 'c', name: '박지영' }];
  assert.equal(M.suggest(people, people[0]).id, 'b');
  assert.equal(M.suggest(people, people[1]), null);
  assert.equal(M.suggest(people.concat({ id: 'd', name: '이민수' }), people[0]), null);
});
test('저장 문장은 남는 카드 것을 먼저 두고 빈칸만 채워요', () => {
  const r = M.mergeLib(globalThis.WLP_RTC, { hw: ['a', 'b', 'c', 'd', 'e'] }, { hw: ['b', 'f', 'g'], cue: { leg: ['x'] } });
  assert.deepEqual(r.hw, ['a', 'b', 'c', 'd', 'e', 'f']);
  assert.deepEqual(r.cue.leg, ['x']);
});
