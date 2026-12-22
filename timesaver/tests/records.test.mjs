import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// records.js 는 브라우저 파일이라, 가짜 화면 환경에서 불러와 계산 부분만 확인해요
function load() {
  const ctx = { WLP_EX: { sq: { name: '스쿼트' } }, document: { getElementById: () => null } }; ctx.window = ctx;
  vm.createContext(ctx); vm.runInContext(readFileSync(new URL('../records.js', import.meta.url), 'utf8'), ctx);
  return ctx.WLP_REC._t;
}
const T = load();
const J = x => JSON.parse(JSON.stringify(x));

test('수업 기록 행을 종목별 점으로 바꿔요 (무게가 없으면 빼요)', () => {
  const r = J(T.fromWlp([
    { ex_id: 'sq', ex_name: 'x', day: '2026-11-03', e1rm: 100, top_w: 80, top_r: 5, volume: 800, pr: [{ type: 'e1rm' }] },
    { ex_id: 'sq', day: '2026-11-10', e1rm: null, top_w: 0, volume: 0, pr: [] }]));
  assert.equal(r.length, 1); assert.equal(r[0].name, '스쿼트'); assert.equal(r[0].pr, true); assert.equal(r[0].src, 'wlp');
});
test('룬PT 기록은 워밍업을 빼고 최고 무게·추정 1RM·볼륨을 구해요', () => {
  const r = J(T.fromRune([{ day: '2026-11-05', items: [{ id: 'sq', sets: [{ t: 'W', w: 20, r: 10 }, { t: 'M', w: 60, r: 10 }, { t: 'M', w: 80, r: 3 }] }] }]));
  assert.equal(r[0].top_w, 80); assert.equal(r[0].volume, 60 * 10 + 80 * 3); assert.equal(Math.round(r[0].e1rm), 88); assert.equal(r[0].src, 'rune');
});
test('종목 목록은 기록 많은 순이에요', () => {
  const p = [{ id: 'a', name: 'A', src: 'wlp' }, { id: 'b', name: 'B', src: 'wlp' }, { id: 'b', name: 'B', src: 'rune' }];
  assert.equal(T.exList(p)[0].id, 'b');
});
test('월별은 최고값(볼륨은 합), 수업과 룬PT 는 따로 둬요', () => {
  const p = [
    { id: 'a', day: '2026-11-03', e1rm: 90, volume: 100, src: 'wlp' }, { id: 'a', day: '2026-11-20', e1rm: 95, volume: 50, src: 'wlp', pr: true },
    { id: 'a', day: '2026-12-01', e1rm: 100, volume: 70, src: 'wlp' }, { id: 'a', day: '2026-12-02', e1rm: 70, volume: 10, src: 'rune' }];
  const m = J(T.series(p, 'a', 'e1rm', 'month')); assert.equal(m.wlp.length, 2); assert.equal(m.wlp[0].v, 95); assert.equal(m.wlp[0].pr, true); assert.equal(m.rune.length, 1);
  assert.equal(J(T.series(p, 'a', 'volume', 'month')).wlp[0].v, 150);
  assert.equal(J(T.series(p, 'a', 'e1rm', 'visit')).wlp.length, 3);
});
test('변화 요약: 처음→최근 %, 1번뿐이면 없어요', () => {
  assert.equal(J(T.summary({ wlp: [{ v: 100 }, { v: 110 }], rune: [] })).pct, 10);
  assert.equal(T.summary({ wlp: [{ v: 100 }], rune: [] }), null);
});
test('그래프 SVG 가 만들어져요', () => {
  const s = { wlp: [{ day: '2026-11-03', v: 90, pr: false }, { day: '2026-11-10', v: 100, pr: true }], rune: [{ day: '2026-11-05', v: 80, pr: false }] };
  const h = T.chart(s, 'e1rm', 'visit'); assert.match(h, /<svg/); assert.match(h, /polyline/); assert.match(h, /#D9731A/);
  assert.equal(T.chart({ wlp: [], rune: [] }, 'e1rm', 'visit'), '');
});

test('날짜별 목록은 서명·밀림·루틴을 같은 시간끼리 모아 최근 순으로 둬요', () => {
  const r = J(T.dayList(
    [{ day: '2026-12-15', start_min: 600, slots: [{ id: 'sq', sets: [{ w: 1, r: 1 }] }] }, { day: '2026-12-01', start_min: 600, slots: [] }],
    [{ class_day: '2026-12-15', class_start_min: 600 }],
    [{ it: { day: '2026-12-19', start_min: 600 } }]));
  assert.deepEqual(r.map(x => [x.day, !!x.sig, !!x.missing, !!x.lesson]), [['2026-12-19', false, true, false], ['2026-12-15', true, false, true]]);
});
