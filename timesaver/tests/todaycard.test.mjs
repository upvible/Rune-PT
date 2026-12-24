import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.WLP_TKVIEW = require('../../wlp/ticket-view-core.js');
const G = require('../gauge.js'), C = require('../today-card.js');

const tk = (id, date, n, left) => ({ ticket_id: id, paid_on: date, paid_sessions: n, amount: 0, remaining_paid: left });

test('칸 수는 남아 있는 수업권의 등록 횟수, 채운 칸은 잔여', () => {
  assert.deepEqual(G.calc(3, [tk(1, '2026-10-01', 10, 0), tk(2, '2026-12-01', 10, 3)], [{ ticket_id: 2 }]), { left: 3, total: 10 });
  assert.equal(G.calc(5, [], []), null);
  assert.equal(G.calc(null, [tk(1, '2026-12-01', 10, 5)], []), null);
});
test('색: 51%↑ 연두, 31~50 노랑, 11~30 주황, 10↓ 빨강', () => {
  assert.deepEqual([100, 51, 50, 31, 30, 11, 10, 0].map(G.color), ['#a3e635', '#a3e635', '#facc15', '#facc15', '#fb923c', '#fb923c', '#f87171', '#f87171']);
});
test('완료 구분 · 평점순 · 미발송', () => {
  const items = [{ id: 1, kind: 'PT', status: '예정', start_min: 360 }, { id: 2, kind: 'PT', status: '완료', start_min: 420 }, { id: 3, kind: 'PT', status: '완료', start_min: 480 }, { id: 4, kind: 'PT', status: '노쇼', start_min: 540 }];
  const x = { 2: { rating: 2 }, 3: { rating: 5, hw_sent: true, video_sent: true } };
  const ids = f => C.pick(items, x, Object.assign({ view: 'all', sort: '', unsent: false }, f)).map(i => i.id);
  assert.deepEqual(ids({ view: 'open' }), [1]);
  assert.deepEqual(ids({ view: 'done' }), [2, 3]);
  assert.deepEqual(ids({ sort: 'low' }), [2, 3, 1, 4]);
  assert.deepEqual(ids({ sort: 'high' }), [3, 2, 1, 4]);
  assert.deepEqual(ids({ unsent: true }), [1, 2]);
});
