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

test('캘린더에서 시간을 바꾸면 같은 일정으로 보고 시간만 따라간다 (메모는 그대로)', () => {
  const a = feedEvents(ics(), '2026-12-01', '2026-12-31').items;
  const ex = planSync([], a, '2026-12-01', '2026-12-31').add;
  const moved = ics().replace('T100000', 'T140000').replace('T110000', 'T150000');
  const b = feedEvents(moved, '2026-12-01', '2026-12-31').items;
  const p = planSync(ex, b, '2026-12-01', '2026-12-31');
  assert.equal(p.add.length, 0); assert.equal(p.cancel.length, 0); assert.equal(p.update.length, 1);
  assert.equal(p.update[0].startMin, 840); assert.equal(p.update[0].srcKey, b[0].key);
  // 메모를 적어 둔 일정도 앱에서 시간을 옮기지 않았다면 시간은 따라가고 메모는 남는다
  const memo = [Object.assign({}, ex[0], { note: Object.assign({}, ex[0].note, { memo: '무릎' }) })];
  const pm = planSync(memo, b, '2026-12-01', '2026-12-31');
  assert.equal(pm.add.length, 0); assert.equal(pm.update[0].startMin, 840); assert.equal(pm.update[0].note.memo, '무릎');
  // 앱에서 직접 옮기거나 고친 일정은 건드리지 않는다 (새로 만들지도 않는다)
  const edited = [Object.assign({}, ex[0], { startMin: 660, title: '내가 고침' })];
  const p2 = planSync(edited, b, '2026-12-01', '2026-12-31');
  assert.equal(p2.cancel.length, 0); assert.equal(p2.add.length, 0); assert.equal(p2.update.length, 0);
  const done = [Object.assign({}, ex[0], { status: 'done' })];
  assert.equal(planSync(done, [], '2026-12-01', '2026-12-31').cancel.length, 0);
});

test('반복 일정의 한 회차만 옮기면 새 줄이 생기지 않고 그 회차가 옮겨진다', () => {
  const base = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:r1\r\nDTSTART;TZID=Asia/Seoul:20261207T180000\r\nDTEND;TZID=Asia/Seoul:20261207T190000\r\nRRULE:FREQ=WEEKLY;COUNT=4\r\nSUMMARY:이은경 PT\r\nEND:VEVENT\r\n';
  const ex = planSync([], feedEvents(base + 'END:VCALENDAR', '2026-12-01', '2026-12-31').items, '2026-12-01', '2026-12-31').add;
  assert.equal(ex.length, 4);
  const ov = base + 'BEGIN:VEVENT\r\nUID:r1\r\nRECURRENCE-ID;TZID=Asia/Seoul:20261214T180000\r\nDTSTART;TZID=Asia/Seoul:20261214T175000\r\nDTEND;TZID=Asia/Seoul:20261214T185000\r\nSUMMARY:이은경 PT\r\nEND:VEVENT\r\nEND:VCALENDAR';
  const p = planSync(ex, feedEvents(ov, '2026-12-01', '2026-12-31').items, '2026-12-01', '2026-12-31');
  assert.equal(p.add.length, 0); assert.equal(p.cancel.length, 0); assert.equal(p.update.length, 1); assert.equal(p.update[0].startMin, 1070);
});

test('다른 곳에서 이미 들어온 같은 수업은 새로 만들지 않고 이어 붙인다', () => {
  const items = feedEvents(ics(), '2026-12-01', '2026-12-31').items;
  const twin = { id: 'w1', day: '2026-12-10', startMin: 600, endMin: 660, kind: 'pt', status: 'planned', title: '김수진', member: '김수진', note: {}, source: 'wlp', srcKey: '77', srcKeys: [{ src: 'wlp', key: '77' }], kindSure: true };
  const p = planSync([twin], items, '2026-12-01', '2026-12-31');
  assert.equal(p.add.length, 0); assert.equal(p.update.length, 1); assert.equal(p.update[0].id, 'w1');
  assert.ok(p.update[0].srcKeys.some(k => k.src === 'ics' && k.key === items[0].key));
  // 다음에 또 가져와도 그대로 (늘지 않음)
  const again = planSync(p.update, items, '2026-12-01', '2026-12-31');
  assert.equal(again.add.length, 0); assert.equal(again.remove.length, 0);
});

test('이미 둘로 들어온 같은 수업은 내용 없는 쪽을 지우고 하나로 합친다', () => {
  const items = feedEvents(ics(), '2026-12-01', '2026-12-31').items;
  const mine = planSync([], items, '2026-12-01', '2026-12-31').add[0];
  const twin = { id: 'w1', day: '2026-12-10', startMin: 600, endMin: 660, kind: 'pt', status: 'planned', title: '김수진', member: '김수진', note: {}, source: 'wlp', srcKey: '77', srcKeys: [{ src: 'wlp', key: '77' }], kindSure: true };
  const p = planSync([mine, twin], items, '2026-12-01', '2026-12-31');
  assert.equal(p.remove.length, 1); assert.equal(p.remove[0].id, mine.id);
  assert.equal(p.update.length, 1); assert.equal(p.update[0].id, 'w1'); assert.ok(p.update[0].srcKeys.some(k => k.src === 'ics'));
  // 이은경처럼 한쪽에 메모가 있으면 그쪽을 남긴다
  const m2 = Object.assign({}, mine, { note: Object.assign({}, mine.note, { memo: '적어둠' }) });
  const q = planSync([m2, twin], items, '2026-12-01', '2026-12-31');
  assert.equal(q.remove.length, 1); assert.equal(q.remove[0].id, 'w1');
  // 둘 다 내용이 있으면 아무것도 지우지 않는다
  const t2 = Object.assign({}, twin, { note: { memo: '다른 메모' } });
  assert.equal(planSync([m2, t2], items, '2026-12-01', '2026-12-31').remove.length, 0);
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
