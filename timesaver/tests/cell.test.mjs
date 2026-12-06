// 공통 셀 테스트 (가짜 이름·가짜 일정만 쓴다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { fromRune, fromWlp, mergeEvents, onlyNew, applyEdit, newEvent, submitState, dueForSubmit, toRow, fromRow, toTS, cellOv, nameSuggestions, sameName, dayMs, addDays, hmOf, AUTO_SUBMIT_MS } from '../lib/cell.mjs';
import { cellLocal } from '../lib/cellstore.mjs';
import { emptyCfg } from '../lib/classify.mjs';
import { analyze } from '../lib/sensors.mjs';
import { computeAll } from '../lib/settle.mjs';

const runeRows = () => [
  { key: 'tm:r1', data: { v: { id: 'r1', name: '가나다' }, ts: 1 } },
  { key: 'tp:2026-11-03', data: { v: [{ id: 'a1', time: '10:00', name: '가나다', mid: 'r1', done: true, memo: '무릎 괜찮음' }, { id: 'a2', time: '', name: '시간없음' }, { id: 'a3', time: '14:00', mid: 'r1' }], ts: 1 } },
  { key: 'tp:2026-11-04', data: { v: [{ id: 'b1', time: '09:00', name: '라마바 오티', done: false }], ts: 1 } },
];
const wlpRows = () => [{ id: 7, day: '2026-11-03', start_min: 600, kind: 'PT', member_name: '가나다', status: '완료', memo: '' }, { id: 8, day: '2026-11-03', start_min: 720, kind: '식사', member_name: null, status: '예정' }, { id: 9, day: '2026-11-04', start_min: 810, kind: 'OT1', member_name: '사아자', status: '노쇼' }];

test('룬PT 일정 읽기: 시간 없는 줄은 빼고, 이름은 회원 번호로 채운다', () => {
  const r = fromRune(runeRows());
  assert.equal(r.events.length, 3); assert.equal(r.skipped, 1);
  const e = r.events.find(x => x.srcKey === '2026-11-03|a3'); assert.equal(e.member, '가나다'); assert.equal(e.startMin, 840); assert.equal(e.endMin, 900);
  const a = r.events.find(x => x.srcKey === '2026-11-03|a1'); assert.equal(a.status, 'done'); assert.equal(a.note.memo, '무릎 괜찮음'); assert.equal(a.kindSure, false);
  assert.equal(r.events.find(x => x.title.startsWith('라마바')).kind, 'ot');
});
test('WLP 일정 읽기: 종류와 상태를 옮긴다', () => {
  const w = fromWlp(wlpRows());
  assert.deepEqual(w.map(x => [x.kind, x.status, x.kindSure]), [['pt', 'done', true], ['meal', 'planned', true], ['ot', 'noshow', true]]);
  assert.equal(w[1].member, '');
});
test('두 곳을 합치면 같은 수업은 한 건, 같은 곳끼리는 합치지 않는다', () => {
  const m = mergeEvents([...fromRune(runeRows()).events, ...fromWlp(wlpRows())]);
  const d3 = m.events.filter(e => e.day === '2026-11-03' && e.member === '가나다' && e.startMin === 600);
  assert.equal(d3.length, 1); assert.equal(m.merged, 1);
  assert.equal(d3[0].kind, 'pt'); assert.equal(d3[0].status, 'done'); assert.equal(d3[0].note.memo, '무릎 괜찮음'); assert.equal(d3[0].srcKeys.length, 2);
  const twice = mergeEvents(fromRune([{ key: 'tp:2026-11-05', data: { v: [{ id: 'x', time: '10:00', name: '가나다' }, { id: 'y', time: '10:00', name: '가나다' }] } }]).events);
  assert.equal(twice.events.length, 2);
});
test('다시 가져와도 이미 있는 것은 건너뛴다', () => {
  const m = mergeEvents([...fromRune(runeRows()).events, ...fromWlp(wlpRows())]).events;
  assert.equal(onlyNew(m, []).length, m.length);
  assert.equal(onlyNew(mergeEvents([...fromRune(runeRows()).events, ...fromWlp(wlpRows())]).events, m).length, 0);
});
test('일정을 옮겨도 수업 내용은 남고 길이는 그대로', () => {
  const e = newEvent({ day: '2026-11-03', startMin: 600, member: '가나다', title: '가나다', note: { memo: '스쿼트' }, updatedAt: '2026-11-03T01:00:00Z' });
  const moved = applyEdit(e, { startMin: 630 });
  assert.equal(moved.startMin, 630); assert.equal(moved.endMin, 690); assert.equal(moved.note.memo, '스쿼트'); assert.equal(moved.id, e.id); assert.equal(moved.rev, 2);
  const next = applyEdit(moved, { day: addDays('2026-11-03', 1) });
  assert.equal(next.day, '2026-11-04'); assert.equal(next.note.memo, '스쿼트');
  const kind = applyEdit(e, { kind: 'ot' }); assert.equal(kind.kindSure, true);
});
test('3시간 지나면 자동 제출, 고치면 다시 대기', () => {
  const t0 = Date.parse('2026-11-03T01:00:00Z');
  const e = { id: 'a', submittedAt: null, updatedAt: new Date(t0).toISOString() };
  assert.equal(submitState(e, t0 + AUTO_SUBMIT_MS - 1), 'wait'); assert.equal(submitState(e, t0 + AUTO_SUBMIT_MS), 'due');
  assert.equal(submitState(Object.assign({}, e, { submittedAt: 'x' }), t0), 'done');
});
test('행 변환은 왕복해도 같다', () => {
  const e = newEvent({ day: '2026-11-03', startMin: 600, member: '가나다', title: '가나다', note: { memo: 'a', task: 'b' }, source: 'wlp', srcKey: '7', srcKeys: [{ src: 'wlp', key: '7' }] });
  const back = fromRow(Object.assign(toRow(e), { owner_id: 'u', submitted_at: null, rev: 1, updated_at: null }));
  assert.equal(back.startMin, 600); assert.equal(back.member, '가나다'); assert.deepEqual(back.note, { memo: 'a', task: 'b' }); assert.deepEqual(back.srcKeys, [{ src: 'wlp', key: '7' }]);
  assert.ok(!('submitted_at' in toRow(e)) && !('rev' in toRow(e)) && !('updated_at' in toRow(e)));
});
test('이름 제안: 성 빠진 이름, 성만 다른 이름, 한 글자 차이. 분리·합침은 다시 묻지 않는다', () => {
  const L = nameSuggestions(['정순', '김정순', '이정순', '박수진', '김수진', '조항진'], [], {});
  const pairs = L.map(x => x.a + '|' + x.b + '|' + x.why);
  assert.ok(pairs.some(p => p.startsWith('김정순|정순')) || pairs.some(p => p.startsWith('정순|김정순')));
  assert.ok(pairs.some(p => /성만/.test(p)));
  assert.equal(nameSuggestions(['정순', '김정순'], ['김정순|정순'], {}).length, 0);
  assert.equal(nameSuggestions(['정순', '김정순'], [], { 정순: '김정순' }).length, 0);
  assert.ok(sameName('정순님', '김정순')); assert.ok(!sameName('이정순', '김정순'));
});
test('브라우저 저장: 수정 횟수가 늘고, 3시간 뒤 자동 제출', async () => {
  const mem = new Map(), ls = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) }, st = cellLocal(ls);
  const e = newEvent({ day: '2026-11-03', startMin: 600, member: '가나다', title: '가나다' }), t0 = Date.parse('2026-11-03T01:00:00Z');
  await st.upsert([e], t0);
  assert.equal(await st.autoSubmit(t0 + AUTO_SUBMIT_MS - 1000), 0);
  assert.equal(await st.autoSubmit(t0 + AUTO_SUBMIT_MS + 1000), 1);
  assert.ok((await st.all())[0].submittedAt);
  await st.upsert([applyEdit((await st.all())[0], { startMin: 630 })], t0 + AUTO_SUBMIT_MS + 2000);
  const after = (await st.all())[0]; assert.equal(after.submittedAt, null); assert.ok(after.rev >= 2);
  assert.equal((await st.list('2026-11-04', '2026-11-30')).length, 0);
});
test('스케줄러 일정으로 정산: 확정 종류는 그대로, 추정은 센서가 판단', () => {
  const events = mergeEvents([...fromRune(runeRows()).events, ...fromWlp(wlpRows())]).events;
  const ts = events.map(toTS), DB = { rules: {}, alias: {} }, st = { members: {}, ov: cellOv(events) };
  const r = analyze(ts, DB, st, emptyCfg(), true).res;
  const by = Object.fromEntries(r.map(e => [e.title + '@' + hmOf(Math.round((e.start % 864e5) / 6e4)), e]));
  assert.equal(by['가나다@10:00'].cat, 'pt'); assert.equal(by['가나다@10:00'].status, 'done');
  assert.equal(r.find(e => e.title === '사아자').status, 'noshow'); assert.equal(r.find(e => e.title === '사아자').cat, 'ot');
  const rows = computeAll(r, [], { members: {}, ov: {} }, {});
  assert.equal(rows.find(x => x.name === '가나다').c.pt, 2);
});
