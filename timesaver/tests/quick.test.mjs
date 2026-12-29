import test from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'node:module';
const { gaps, arrange, toMin, hm } = createRequire(import.meta.url)('../quick.js');

test('1시간 이상 비는 구간만 빈 시간 칸', () => {
  assert.deepEqual(gaps([900, 960, 1200]), [{ from: 1020, to: 1200 }]);
  assert.deepEqual(gaps([600]), []);
});
test('수업·임시·빈 시간이 시각 순서로', () => {
  const h = arrange([{ start: 1200, html: 'C' }, { start: 900, html: 'A' }], [{ start: 1080, html: 'T' }], g => '[' + hm(g.from) + ']', [900, 1200]);
  assert.equal(h, 'A[16:00]T[19:00]C');
});
test('시각 읽기', () => { assert.equal(toMin('05:00'), 300); assert.equal(toMin('17:30'), 1050); assert.equal(toMin(''), null); });
