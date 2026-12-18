import test from 'node:test';
import assert from 'node:assert/strict';
import { pickItem, toEditor, toSlots, applyTo, nextTs, readItem, writeItem } from '../lib/tpdoc.mjs';

const slot = (id, sets, extra) => Object.assign({ id, nm: id, sets: sets || [{ t: 'M', w: 40, r: 10, done: true }] }, extra);
const day = () => [
  { id: 'p1', time: '07:00', name: '가나다', mid: 'm1', memo: '메모', hw: '과제', slots: [slot('chest0', null, { star: true, rid: 'r1' }), null, null, null, null, null], sent: true },
  { id: 'p2', time: '09:00', name: '라마바', mid: 'm2', memo: '', hw: '', slots: Array(6).fill(null) }
];

test('수업 고르기: 이름이 같고 90분 안, 없으면 이름 없는 같은 시각 칸', () => {
  assert.equal(pickItem(day(), '07:10', '가나다님').id, 'p1');
  assert.equal(pickItem(day(), '12:00', '가나다'), null);
  const l = day(); l.push({ id: 'p3', time: '15:00', name: '', slots: [] });
  assert.equal(pickItem(l, '15:00', '새회원').id, 'p3');
});

test('입력창 ↔ 룬PT 칸 변환: 같은 운동의 별표·rid 는 이어 가고 항상 6칸', () => {
  const ed = toEditor(day()[0].slots, id => id === 'chest0' ? '벤치프레스' : '');
  assert.deepEqual(ed, [{ id: 'chest0', name: '벤치프레스', sets: [{ t: 'M', w: 40, r: 10, done: true }] }]);
  ed[0].sets.push({ t: 'W', w: 20, r: null });
  const out = toSlots(ed, day()[0].slots);
  assert.equal(out.length, 6);
  assert.equal(out[0].star, true); assert.equal(out[0].rid, 'r1');
  assert.deepEqual(out[0].sets[1], { t: 'W', w: 20, r: null, done: false });
  assert.equal(out[1], null);
});

test('저장해도 다른 수업·메모·과제는 그대로, 원본은 안 바뀜', () => {
  const v = day(), snap = JSON.stringify(v);
  const out = applyTo(v, { time: '07:00', name: '가나다', list: [{ id: 'back1', name: '랫풀다운', sets: [{ t: 'M', w: 30, r: 12 }] }] });
  assert.equal(JSON.stringify(v), snap);
  assert.equal(out.length, 2);
  const a = out.find(x => x.id === 'p1');
  assert.equal(a.memo, '메모'); assert.equal(a.hw, '과제'); assert.equal(a.sent, true);
  assert.equal(a.slots[0].id, 'back1');
  assert.deepEqual(out.find(x => x.id === 'p2'), v[1]);
});

test('룬PT 에 없는 수업이면 같은 모양으로 새로 만들어요', () => {
  const out = applyTo(day(), { time: '05:00', name: '새회원', mid: 'm9', now: 123, list: [{ id: 'leg0', name: '스쿼트', sets: [{ t: 'M', w: 50, r: 8 }] }] });
  assert.equal(out[0].time, '05:00'); assert.equal(out[0].id, 'p123'); assert.equal(out[0].mid, 'm9');
  assert.equal(out[0].slots.length, 6); assert.equal(out[0].sent, false);
});

test('시각은 항상 이전보다 커요', () => { assert.equal(nextTs(500, 100), 501); assert.equal(nextTs(5, 100), 100); });

// 가짜 서버
function fakeSb(init) {
  const rows = new Map(init ? [['tp:2026-12-16', init]] : []);
  const q = { eq() { return q; }, like() { return q; }, limit() { return q; }, async maybeSingle() { const d = rows.get('tp:2026-12-16'); return { data: d ? { data: d } : null, error: null } } };
  return { rows, from: () => ({ select: () => q, async upsert(r) { rows.set(r.key, r.data); return { error: null } } }) };
}
test('서버 읽기·쓰기: 읽은 뒤 바꾼 칸만 쓰고 시각을 올려요', async () => {
  const sb = fakeSb({ v: day(), ts: 1000 });
  const got = await readItem(sb, 'u', '2026-12-16', '07:00', '가나다');
  assert.equal(got.item.slots[0].id, 'chest0');
  const ts = await writeItem(sb, 'u', '2026-12-16', { time: '07:00', name: '가나다', now: 900, list: [{ id: 'back1', name: 'x', sets: [] }] });
  assert.equal(ts, 1001);
  const d = sb.rows.get('tp:2026-12-16');
  assert.equal(d.ts, 1001); assert.equal(d.v.find(x => x.id === 'p1').slots[0].id, 'back1'); assert.equal(d.v.length, 2);
});
test('문서가 아직 없으면 새로 만들어요', async () => {
  const sb = fakeSb(null);
  await writeItem(sb, 'u', '2026-12-16', { time: '10:00', name: '가', now: 50, list: [] });
  assert.equal(sb.rows.get('tp:2026-12-16').v.length, 1);
});

test('통증·힘든 정도·난이도·자신감도 오가고, 지우면 지워져요', () => {
  const slots = [{ id: 'chest0', nm: 'x', sets: [{ t: 'M', w: 40, r: 10, done: true, vas: 3, rpe: 8.5 }, { t: 'M', w: 40, r: 8, done: true }], pd: 6, se: 4 }, null, null, null, null, null];
  const ed = toEditor(slots, () => 'n');
  assert.equal(ed[0].pd, 6); assert.equal(ed[0].se, 4); assert.equal(ed[0].sets[0].vas, 3); assert.equal(ed[0].sets[0].rpe, 8.5); assert.equal('vas' in ed[0].sets[1], false);
  const back = toSlots(ed, slots);
  assert.equal(back[0].pd, 6); assert.equal(back[0].sets[0].rpe, 8.5); assert.equal(back[0].sets[0].vas, 3);
  delete ed[0].pd; delete ed[0].sets[0].vas;
  const b2 = toSlots(ed, slots);
  assert.equal('pd' in b2[0], false); assert.equal('vas' in b2[0].sets[0], false); assert.equal(b2[0].se, 4);
});

test('실천 체크: 체크한 세트만 완료로 오가고, 적어 두기만 한 세트는 미완료로 남아요', () => {
  const slots = [{ id: 'chest0', nm: 'x', sets: [{ t: 'M', w: 40, r: 10, done: false }, { t: 'M', w: 40, r: 8, done: true }, { t: 'M', w: null, r: null }] }, null, null, null, null, null];
  const ed = toEditor(slots, () => 'n');
  assert.deepEqual(ed[0].sets.map(s => s.done), [false, true, false]);
  const back = toSlots(ed, slots);
  assert.deepEqual(back[0].sets.map(s => s.done), [false, true, false]);
  ed[0].sets[0].done = true; ed[0].sets[1].done = false;
  assert.deepEqual(toSlots(ed, slots)[0].sets.map(s => s.done), [true, false, false]);
});

test('체크 값이 없는 옛 임시 저장은 예전 규칙(무게·횟수가 있으면 완료)으로 이어 가요', () => {
  const out = toSlots([{ id: 'chest0', name: 'x', sets: [{ t: 'M', w: 40, r: 10 }, { t: 'M', w: 40, r: null }] }], []);
  assert.deepEqual(out[0].sets.map(s => s.done), [true, false]);
});

test('푸시업 자세·유산소 단위·덤벨 좌우 값은 저장해도 지워지지 않아요', () => {
  const sl = [
    slot('pu', [{ t: 'M', w: 66, r: 12, done: true, v: 'inc40' }]),
    slot('cd1', [{ t: 'M', w: 3, r: 20, done: false, car: 'km' }]),
    slot('db', [{ t: 'M', w: 10, r: 8, done: true, lr: 1, w2: 12, r2: 9 }])
  ];
  const ed = toEditor(sl);
  assert.equal(ed[0].sets[0].v, 'inc40');
  assert.equal(ed[1].sets[0].car, 'km');
  assert.deepEqual([ed[2].sets[0].lr, ed[2].sets[0].w2, ed[2].sets[0].r2], [1, 12, 9]);
  ed[0].sets[0].v = 'dec30';   // 자세만 바꿔도 나머지는 그대로
  const back = toSlots(ed, sl);
  assert.equal(back[0].sets[0].v, 'dec30');
  assert.equal(back[1].sets[0].car, 'km');
  assert.deepEqual([back[2].sets[0].lr, back[2].sets[0].w2, back[2].sets[0].r2], [1, 12, 9]);
});

test('일반 세트에는 특수 값이 새로 생기지 않아요', () => {
  const back = toSlots(toEditor([slot('chest0')]), []);
  assert.deepEqual(Object.keys(back[0].sets[0]).sort(), ['done', 'r', 't', 'w']);
});
