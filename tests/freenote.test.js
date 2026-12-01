/* freenote.js 시험. 실행: node --test tests/ */
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../freenote.js');

let n = 0; const newId = () => 'r' + (++n);
const exName = id => ({ squat: '스쿼트', bench: '벤치프레스', dead: '데드리프트' }[id] || id);
const S = (w, r, extra) => Object.assign({ t: 'M', w, r, done: true }, extra);
const slot = (id, sets, extra) => Object.assign({ id, sets }, extra);
const six = (...a) => { const o = a.slice(); while (o.length < 6) o.push(null); return o; };

/* ---------- parseLine: 작업서 3.2 표 11줄 ---------- */
const P = (t, terms) => F.parseLine(t, terms);
const sum = p => p.sets.map(s => [s.load && (s.load.txt != null ? s.load.txt : s.load.v + s.load.u), s.qty && s.qty.v + s.qty.u]);

test('parseLine 표 11줄', () => {
  let p = P('스쿼트 20kg 10회 3세트');
  assert.equal(p.name, '스쿼트'); assert.deepEqual(sum(p), Array(3).fill(['20kg', '10회']));
  p = P('스쿼트 20 10 3');
  assert.equal(p.name, '스쿼트'); assert.deepEqual(sum(p), Array(3).fill(['20kg', '10회']));
  p = P('벤치 40x8, 45x6, 50x4');
  assert.equal(p.name, '벤치'); assert.deepEqual(sum(p), [['40kg', '8회'], ['45kg', '6회'], ['50kg', '4회']]);
  p = P('셔틀런 3왕복');
  assert.equal(p.name, '셔틀런'); assert.deepEqual(sum(p), [[null, '3왕복']]);
  p = P('트랙 걷기 3바퀴');
  assert.equal(p.name, '트랙 걷기'); assert.deepEqual(sum(p), [[null, '3바퀴']]);
  p = P('플랭크 40초 3세트');
  assert.equal(p.name, '플랭크'); assert.deepEqual(sum(p), Array(3).fill([null, '40초']));
  p = P('밴드 로우 빨강 15회 2세트');
  assert.equal(p.name, '밴드 로우'); assert.deepEqual(sum(p), Array(2).fill(['빨강', '15회']));
  p = P('계단 5층 x2');
  assert.equal(p.name, '계단'); assert.deepEqual(sum(p), Array(2).fill([null, '5층']));
  p = P('러닝머신 6km/h 10분');
  assert.equal(p.name, '러닝머신'); assert.deepEqual(sum(p), [['6km/h', '10분']]);
  p = P('케틀벨 스윙 16kg 20회 3라운드');
  assert.equal(p.name, '케틀벨 스윙'); assert.deepEqual(sum(p), Array(3).fill(['16kg', '20회']));
  p = P('워밍업 자전거');
  assert.deepEqual(p, { type: 'text', text: '워밍업 자전거' });
});

test('parseLine 그 밖의 읽기', () => {
  assert.equal(F.parseLine('   '), null);
  assert.equal(P('# 서킷 A 3라운드').type, 'text');
  assert.equal(P('- 무릎 시큰 2').type, 'text');
  assert.equal(P('20kg 10회').type, 'text');                       // 이름이 없으면 글 줄
  assert.deepEqual(sum(P('스쿼트 20kg 10회 x3')), Array(3).fill(['20kg', '10회']));
  assert.deepEqual(sum(P('스쿼트 20 10 x3')), Array(3).fill(['20kg', '10회']));
  assert.deepEqual(sum(P('스쿼트 40 x 8')), [['40kg', '8회']]);     // 부하 × 횟수
  assert.deepEqual(sum(P('데드 100lb 5회')), [['100lb', '5회']]);
  assert.deepEqual(sum(P('데드 100 lb 5회')), [['100lb', '5회']]);
  assert.deepEqual(sum(P('푸시업 15')), [[null, '15회']]);          // 숫자 1개 = 회
  assert.deepEqual(sum(P('스쿼트 20kg10회')), [['20kg', '10회']]);
  assert.equal(P('스쿼트 99세트 99').sets.length <= F.MAX_SETS, true);
});

test('parseLine 모르는 단위는 받아서 돌려줌', () => {
  let p = P('줄넘기 3세트 50번');
  assert.deepEqual(p.newUnits, ['번']); assert.equal(p.sets[0].qty.u, '번');
  p = P('줄넘기 50번', { unit: [{ text: '번' }] });
  assert.deepEqual(p.newUnits, []);
});

test('previewLine', () => {
  assert.equal(F.previewLine(P('스쿼트 20kg 10회 3세트')), '스쿼트 | 20kg × 10회 | 3세트');
  assert.equal(F.previewLine(P('셔틀런 3왕복')), '셔틀런 | 3왕복');
  assert.equal(F.previewLine(P('벤치 40x8, 45x6')), '벤치 | 40kg × 8회 / 45kg × 6회');
  assert.equal(F.previewLine(P('밴드 로우 빨강 15회 2세트')), '밴드 로우 | 부하 빨강 × 15회 | 2세트');
});

/* ---------- 전환 ---------- */
const opts = () => ({ exName, newId });

test('클래식 → 프리: 운동 줄 2개, kg×회 그대로', () => {
  const slots = six(slot('squat', [S(60, 8), S(60, 8)]), slot('bench', [S(40, 10)]));
  const rows = F.slotsToRows(slots, opts());
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].sets.map(s => [s.load.v, s.load.u, s.qty.v, s.qty.u]), [[60, 'kg', 8, '회'], [60, 'kg', 8, '회']]);
  assert.equal(rows[1].name, '벤치프레스'); assert.equal(rows[1].ex_id, 'bench');
});

test('프리 → 클래식: 스쿼트 칸 1개, 셔틀런·글 줄은 자유 기록', () => {
  const rows = [
    { id: 'a', type: 'text', text: '워밍업', star: false },
    { id: 'b', type: 'ex', name: '스쿼트', ex_id: 'squat', sets: [{ t: 'M', load: { v: 60, u: 'kg' }, qty: { v: 8, u: '회' }, done: true }] },
    { id: 'c', type: 'ex', name: '셔틀런', ex_id: null, sets: [{ t: 'M', load: null, qty: { v: 3, u: '왕복' }, done: true }] },
  ];
  const c = F.rowsToClassic(rows);
  assert.equal(c.slots.filter(Boolean).length, 1);
  assert.equal(c.slots[0].id, 'squat'); assert.equal(c.slots[0].rid, 'b');
  assert.deepEqual(c.free.map(r => r.id), ['a', 'c']);
});

test('프리 줄 8개(모두 kg×회·목록) → 클래식 6칸 + 2줄 자유 기록', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ id: 'x' + i, type: 'ex', name: 'e' + i, ex_id: 'squat', sets: [{ t: 'M', load: { v: 10, u: 'kg' }, qty: { v: 5, u: '회' }, done: true }] }));
  const c = F.rowsToClassic(rows);
  assert.equal(c.slots.length, 6); assert.equal(c.slots.filter(Boolean).length, 6);
  assert.deepEqual(c.free.map(r => r.id), ['x6', 'x7']);
});

test('lb 는 kg 로 환산해 w 에 넣고 원래 값은 줄에 남는다', () => {
  const rows = [{ id: 'l', type: 'ex', name: '데드', ex_id: 'dead', sets: [{ t: 'M', load: { v: 100, u: 'lb' }, qty: { v: 5, u: '회' }, done: true }] }];
  const c = F.rowsToClassic(rows);
  assert.equal(c.slots[0].sets[0].w, 45.36);
  const r = F.syncFromSlots({ v: 2, mode: 'free', rows }, c.slots, opts());
  assert.deepEqual(r.note.rows[0].sets[0].load, { v: 100, u: 'lb' });   // 값이 안 바뀌면 lb 그대로
  const edited = JSON.parse(JSON.stringify(c.slots)); edited[0].sets[0].w = 50;
  const r2 = F.syncFromSlots({ v: 2, mode: 'free', rows }, edited, opts());
  assert.deepEqual(r2.note.rows[0].sets[0].load, { v: 50, u: 'kg' });
});

test('프리 ↔ 클래식 10번 왕복: 줄 수·값·순서 그대로', () => {
  const rows0 = [
    { id: 'a', type: 'text', text: '워밍업', star: true },
    { id: 'b', type: 'ex', name: '스쿼트', ex_id: 'squat', star: true, feel: '좋아요', pd: 3, se: 5, sets: [{ t: 'M', load: { v: 60, u: 'kg' }, qty: { v: 8, u: '회' }, done: true, rpe: 8, vas: 5, ghost: false, star: false }] },
    { id: 'c', type: 'ex', name: '셔틀런', ex_id: null, raw: '셔틀런 3왕복', sets: [{ t: 'M', load: null, qty: { v: 3, u: '왕복' }, done: true }] },
    { id: 'd', type: 'ex', name: '벤치', ex_id: 'bench', sets: [{ t: 'M', load: { v: 40, u: 'kg' }, qty: { v: 10, u: '회' }, done: true }] },
  ];
  let rows = JSON.parse(JSON.stringify(rows0));
  for (let i = 0; i < 10; i++) {
    const c = F.rowsToClassic(rows);
    const back = F.syncFromSlots({ v: 2, mode: 'free', rows }, c.slots, opts());
    rows = back.note.rows;
  }
  assert.deepEqual(rows.map(r => r.id), ['a', 'b', 'c', 'd']);
  assert.equal(rows[0].star, true); assert.equal(rows[1].star, true);
  assert.deepEqual(rows[1].sets[0].load, { v: 60, u: 'kg' });
  assert.equal(rows[1].sets[0].rpe, 8); assert.equal(rows[1].sets[0].vas, 5);
  assert.equal(rows[1].pd, 3); assert.equal(rows[1].se, 5); assert.equal(rows[1].feel, '좋아요');
  assert.deepEqual(rows[2].sets[0].qty, { v: 3, u: '왕복' });
});

test('클래식에서 칸 하나 비우기: 그 줄만 사라지고 자유 기록 줄은 그대로', () => {
  const rows = [
    { id: 'a', type: 'ex', name: '스쿼트', ex_id: 'squat', sets: [{ t: 'M', load: { v: 60, u: 'kg' }, qty: { v: 8, u: '회' }, done: true }] },
    { id: 'c', type: 'ex', name: '셔틀런', ex_id: null, sets: [{ t: 'M', load: null, qty: { v: 3, u: '왕복' }, done: true }] },
    { id: 'd', type: 'ex', name: '벤치', ex_id: 'bench', sets: [{ t: 'M', load: { v: 40, u: 'kg' }, qty: { v: 10, u: '회' }, done: true }] },
  ];
  const c = F.rowsToClassic(rows);
  const slots = c.slots.slice(); slots[0] = null;       // 스쿼트 칸 비움
  const r = F.syncFromSlots({ v: 2, mode: 'classic', rows }, slots, opts());
  assert.deepEqual(r.note.rows.map(x => x.id), ['c', 'd']);
});

test('클래식에서 새 칸 추가: 앞 칸의 줄 바로 뒤에 들어가고 rid 가 붙는다', () => {
  const rows = [
    { id: 'a', type: 'ex', name: '스쿼트', ex_id: 'squat', sets: [{ t: 'M', load: { v: 60, u: 'kg' }, qty: { v: 8, u: '회' }, done: true }] },
    { id: 'c', type: 'ex', name: '셔틀런', ex_id: null, sets: [{ t: 'M', load: null, qty: { v: 3, u: '왕복' }, done: true }] },
  ];
  const c = F.rowsToClassic(rows);
  const slots = c.slots.slice(); slots[1] = slot('bench', [S(40, 10)]);
  const r = F.syncFromSlots({ v: 2, mode: 'classic', rows }, slots, opts());
  assert.deepEqual(r.note.rows.map(x => x.ex_id || x.name), ['squat', 'bench', '셔틀런']);
  assert.ok(r.slots[1].rid); assert.equal(r.note.rows[1].id, r.slots[1].rid);
});

test('옛 항목(note 없음): 열어 보기만 해서는 원본이 안 바뀐다 · 고치면 note 가 생긴다', () => {
  const slots = six(slot('squat', [S(60, 8, { tmp: 0 })], { star: 1 }));
  const before = JSON.stringify(slots);
  const rows = F.slotsToRows(slots, opts());
  assert.equal(JSON.stringify(slots), before);
  assert.equal(rows.length, 1);
  const edited = JSON.parse(before); edited[0].sets.push(S(60, 8));
  const r = F.syncFromSlots(null, edited, opts());
  assert.equal(r.note.v, 2); assert.equal(r.note.rows[0].sets.length, 2);
  assert.ok(r.slots[0].rid);
  const back = F.rowsToClassic(r.note.rows).slots[0];       // 클래식 칸의 다른 값(star, tmp)도 살아 있다
  assert.equal(back.star, 1); assert.equal(back.sets[0].tmp, 0);
});

/* ---------- 하이라이트 · 프리 단위 PR · 흐름 ---------- */
const exRow = (name, qty, u, extra) => Object.assign({ id: 'r' + Math.random(), type: 'ex', name, ex_id: null, sets: [{ t: 'M', load: null, qty: { v: qty, u }, done: true }] }, extra);
const item = (id, time, rows, extra) => Object.assign({ id, time, name: '김하늘', mid: 'm1', slots: Array(6).fill(null), note: { v: 2, mode: 'free', rows }, sent: true }, extra);

test('프리 단위 흐름: 셔틀런 3 → 4 → 5왕복 · 3회째 PR', () => {
  const plans = {
    '2026-11-17': [item('a', '06:00', [exRow('셔틀런', 3, '왕복')])],
    '2026-11-24': [item('b', '06:00', [exRow('셔틀런', 4, '왕복')])],
    '2026-11-28': [item('c', '06:00', [exRow('셔틀런', 5, '왕복')])],
  };
  const h = F.highlightsOf(plans, 'm1', '2026-12-01 06:00', 3);
  assert.deepEqual(h.all.filter(x => x.kind === 'pr').map(x => x.text), ['셔틀런 5왕복']);
  assert.deepEqual(h.all.filter(x => x.type === 'rise').map(x => x.values), [[3, 4, 5]]);
});

test('낮을수록 좋은 운동은 반대로', () => {
  const terms = { ex: [{ key: '1km달리기', text: '1km 달리기', better: 'low' }] };
  const plans = {
    '2026-11-20': [item('a', '06:00', [exRow('1km 달리기', 300, '초')])],
    '2026-11-28': [item('b', '06:00', [exRow('1km달리기', 280, '초')])],
  };
  const h = F.highlightsOf(plans, 'm1', '2026-12-01 06:00', 2, { terms });
  assert.equal(h.all.some(x => x.kind === 'pr'), true);
  const h2 = F.highlightsOf(plans, 'm1', '2026-12-01 06:00', 2);
  assert.equal(h2.all.some(x => x.kind === 'pr'), false);
});

test('정체와 공백', () => {
  const sq = w => item('i' + w + Math.random(), '06:00', [], { note: null, slots: six(slot('squat', [S(w, 5)])) });
  const plans = { '2026-10-01': [sq(60)], '2026-10-10': [sq(60)], '2026-10-20': [sq(60)] };
  const h = F.highlightsOf(plans, 'm1', '2026-12-01 06:00', 3, { exName });
  assert.deepEqual(h.all.find(x => x.type === 'plateau').text, '스쿼트 3회째 60kg 그대로');
  assert.deepEqual(h.all.find(x => x.type === 'gap').days, 42);
});

test('하이라이트: 통증·☆·목표·과제·PR 순서, 접혀도 경고 개수, 2회 연속', () => {
  const painful = (v, extra) => item('p' + v, '06:00', [
    { id: 'q1', type: 'ex', name: '스쿼트', ex_id: 'squat', sets: [{ t: 'M', load: { v: 60, u: 'kg' }, qty: { v: 5, u: '회' }, done: true, vas: v }] },
    { id: 'q2', type: 'text', text: '힙힌지 먼저', star: true },
    exRow('셔틀런', 5, '왕복'),
  ], extra);
  const plans = {
    '2026-11-21': [item('o', '06:00', [{ id: 'q0', type: 'ex', name: '스쿼트', ex_id: 'squat', sets: [{ t: 'M', load: { v: 60, u: 'kg' }, qty: { v: 5, u: '회' }, done: true, vas: 4 }] }, exRow('셔틀런', 3, '왕복')])],
    '2026-11-28': [painful(5, { goal: '데드 50', hw: '스트레칭 매일' })],
  };
  const h = F.highlightsOf(plans, 'm1', '2026-12-01 06:00', 2);
  assert.deepEqual(h.all.map(x => x.kind), ['warn', 'star', 'goal', 'hw', 'pr']);
  assert.equal(h.warnCount, 1);
  assert.match(h.lines[0].text, /스쿼트 통증 5 · 2회 연속/);
  assert.equal(h.lessons[0].date, '2026-11-28');
});

test('하이라이트: 지난 기록 없음 · 노쇼/미작성 건너뜀 · 다른 회원 제외', () => {
  assert.equal(F.highlightsOf({}, 'm1', '2026-12-01 06:00', 1), null);
  const plans = {
    '2026-11-28': [item('n', '06:00', [exRow('셔틀런', 5, '왕복')], { memo: '노쇼' })],
    '2026-11-27': [item('e', '06:00', [], { note: null, sent: false, done: false })],
    '2026-11-26': [item('o', '06:00', [exRow('셔틀런', 5, '왕복')], { mid: 'm2' })],
    '2026-11-25': [item('k', '06:00', [exRow('셔틀런', 4, '왕복')])],
  };
  const h = F.highlightsOf(plans, 'm1', '2026-12-01 06:00', 1);
  assert.equal(h.lessons[0].id, 'k');
  assert.equal(F.highlightsOf(plans, 'm1', '2026-11-25 06:00', 1), null);   // 그 시각 이전만
});

test('하이라이트: 6줄까지만 보이고 나머지는 더 보기', () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({ id: 's' + i, type: 'text', text: '표시' + i, star: true }));
  const h = F.highlightsOf({ '2026-11-28': [item('a', '06:00', rows)] }, 'm1', '2026-12-01 06:00', 1);
  assert.equal(h.lines.length, 6); assert.equal(h.more, 2);
});

test('기록 모양에 함수가 원본을 바꾸지 않는다', () => {
  const rows = [{ id: 'a', type: 'ex', name: '스쿼트', ex_id: 'squat', sets: [{ t: 'M', load: { v: 60, u: 'kg' }, qty: { v: 8, u: '회' }, done: true }] }];
  const snap = JSON.stringify(rows);
  const c = F.rowsToClassic(rows); c.slots[0].sets[0].w = 99;
  F.syncFromSlots({ v: 2, mode: 'free', rows }, c.slots, opts());
  assert.equal(JSON.stringify(rows), snap);
});
