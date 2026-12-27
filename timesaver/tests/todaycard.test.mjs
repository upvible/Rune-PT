import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
globalThis.WLP_TKVIEW = require('../../wlp/ticket-view-core.js');
const G = require('../gauge.js'), C = require('../today-card.js');

const tk = (id, date, n, left) => ({ ticket_id: id, paid_on: date, paid_sessions: n, amount: 0, remaining_paid: left });

test('칸 수는 남아 있는 수업권의 등록 횟수, 채운 칸은 잔여', () => {
  assert.deepEqual(G.calc(3, [tk(1, '2026-10-01', 10, 0), tk(2, '2026-12-01', 10, 3)], [{ ticket_id: 2 }]), { left: 3, total: 10 });
  assert.deepEqual(G.calc(3, [], []), { left: 3, total: 3, guess: true });   // 수업권이 없으면 잔여 수만큼
  assert.equal(G.calc(0, [], []), null);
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

test('칸 나누기: 지난달 → 이번 달 → 서명 대기 → 남은 것', () => {
  assert.deepEqual(G.split({ left: 6, total: 10 }, { month: 0, wait: 3 }), { prev: 4, cur: 0, wait: 3, rest: 3 });
  assert.deepEqual(G.split({ left: 5, total: 10 }, { month: 9, wait: 9 }), { prev: 0, cur: 5, wait: 5, rest: 0 });
  const h = G.html({ left: 6, total: 10 }, { wait: 3, today: '2026-01-05' });
  assert.equal((h.match(/class="tsg-w"/g) || []).length, 3);
  assert.match(h, /지난달 12월/);
  assert.match(h, /10회 중 3회 남음, 서명 대기 3회/);
});

test('서명 대기는 루틴이 있는 밀린 수업만, 이번 달 횟수는 차감된 것만', () => {
  const p = { id: 'a' }, list = [{ it: { id: 1 }, p }, { it: { id: 2 }, p }];
  assert.deepEqual(G.group(list, [{ schedule_id: 1, slots: [null, { id: 'leg0' }] }, { schedule_id: 2, slots: [] }]).a.map(x => x.it.id), [1]);
  const l = (day, status, at) => ({ person_id: 'a', day, status, status_set_at: at });
  assert.deepEqual(G.monthUsed([l('2026-11-30', '완료'), l('2026-12-02', '완료'), l('2026-12-03', '노쇼', '2026-12-03T10:00:00+09:00'), l('2026-12-04', '취소', '2026-12-03T10:00:00+09:00')], [{ id: 'a', pass_base_day: '2026-11-01' }], '2026-12-24'), { a: 2 });
});
