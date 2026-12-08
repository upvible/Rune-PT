import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFeedUrl, feedEvents, planSync, sigOf } from '../lib/feed.mjs';

const ics = (extra = '') => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a1\r\nDTSTART;TZID=Asia/Seoul:20261210T100000\r\nDTEND;TZID=Asia/Seoul:20261210T110000\r\nSUMMARY:김수진 PT\r\nEND:VEVENT\r\n${extra}END:VCALENDAR\r\n`;

test('주소: webcal 은 https 로, 모르는 곳은 막는다', () => {
  assert.equal(normalizeFeedUrl('webcal://p01-caldav.icloud.com/x.ics').ok, true);
  assert.match(normalizeFeedUrl('webcal://p01-caldav.icloud.com/x.ics').url, /^https:/);
  assert.equal(normalizeFeedUrl('https://calendar.google.com/calendar/ical/a/private-x/basic.ics').ok, true);
  assert.equal(normalizeFeedUrl('https://evil.example.com/a.ics').ok, false);
  assert.equal(normalizeFeedUrl('http://calendar.google.com/a.ics').ok, false);
  assert.equal(normalizeFeedUrl('').ok, false);
});

test('ICS → 일정 변환', () => {
  const { items } = feedEvents(ics(), '2026-12-01', '2026-12-31');
  assert.equal(items.length, 1);
  assert.equal(items[0].day, '2026-12-10'); assert.equal(items[0].startMin, 600); assert.equal(items[0].endMin, 660);
});

test('새 일정은 추가, 같은 걸 또 가져오면 중복 없음', () => {
  const { items } = feedEvents(ics(), '2026-12-01', '2026-12-31');
  const p1 = planSync([], items, '2026-12-01', '2026-12-31');
  assert.equal(p1.add.length, 1); assert.equal(p1.add[0].source, 'ics'); assert.equal(p1.add[0].kindSure, false);
  const p2 = planSync(p1.add, items, '2026-12-01', '2026-12-31');
  assert.deepEqual([p2.add.length, p2.update.length, p2.cancel.length], [0, 0, 0]);
});

test('캘린더에서 시간을 바꾸면 손대지 않은 일정만 따라간다', () => {
  const a = feedEvents(ics(), '2026-12-01', '2026-12-31').items;
  const ex = planSync([], a, '2026-12-01', '2026-12-31').add;
  const moved = ics().replace('T100000', 'T140000').replace('T110000', 'T150000');
  const b = feedEvents(moved, '2026-12-01', '2026-12-31').items; // 시작이 바뀌면 키도 바뀜 → 옛 건 취소, 새 건 추가
  const p = planSync(ex, b, '2026-12-01', '2026-12-31');
  assert.equal(p.add.length, 1); assert.equal(p.cancel.length, 1);
  // 직접 고친 일정은 건드리지 않는다
  const edited = [Object.assign({}, ex[0], { note: Object.assign({}, ex[0].note, { content: '메모' }), title: '내가 고침' })];
  const p2 = planSync(edited, b, '2026-12-01', '2026-12-31');
  assert.equal(p2.cancel.length, 0);
  const done = [Object.assign({}, ex[0], { status: 'done' })];
  assert.equal(planSync(done, [], '2026-12-01', '2026-12-31').cancel.length, 0);
});

test('캘린더에서 사라지면 취소로 남긴다(기간 밖은 그대로)', () => {
  const a = feedEvents(ics(), '2026-12-01', '2026-12-31').items;
  const ex = planSync([], a, '2026-12-01', '2026-12-31').add;
  assert.equal(planSync(ex, [], '2026-12-01', '2026-12-31').cancel[0].status, 'cancel');
  assert.equal(planSync(ex, [], '2027-01-01', '2027-01-31').cancel.length, 0);
  assert.ok(sigOf(ex[0]));
});

import { runSync, feedApi } from '../lib/feedstore.mjs';
test('runSync: 서버에서 받아 저장소에 넣고, 두 번째는 변화 없음', async () => {
  const saved = [];
  const api = { fetch: async () => ics() };
  const store = { upsert: async l => { saved.push(...l); return l.length; } };
  const r1 = await runSync(api, store, [], '2026-12-07');
  assert.equal(r1.add, 1); assert.equal(saved.length, 1);
  const r2 = await runSync(api, store, saved, '2026-12-07');
  assert.deepEqual([r2.add, r2.update, r2.cancel], [0, 0, 0]);
});
test('feedApi: 열쇠를 같이 보내고 오류는 던진다', async () => {
  const calls = [];
  const sb = { rpc: async (fn, a) => { calls.push([fn, a]); return fn === 'feed_get' ? { data: [{ host: 'x' }] } : { error: new Error('no') }; } };
  const api = feedApi(sb, 'TK');
  assert.equal((await api.get()).host, 'x'); assert.equal(calls[0][1].p_token, 'TK');
  await assert.rejects(api.fetch());
  assert.equal(feedApi(sb, null).set.length, 1);
});
