import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// lifts.js 는 브라우저 파일이라, 가짜 화면 환경에서 불러와 계산 부분만 확인해요
const ctx = { WLP_EX: { leg0: { name: '스쿼트' }, leg8: { name: '핵 스쿼트 머신' }, leg2: { name: '루마니안 데드리프트' }, leg3: { name: '런지' } } }; ctx.window = ctx;
vm.createContext(ctx); vm.runInContext(readFileSync(new URL('../lifts.js', import.meta.url), 'utf8'), ctx);
const T = ctx.WLP_LIFTS._t;
const row = (person_id, day, ex_id, top_w, more) => Object.assign({ person_id, day, ex_id, top_w, top_r: 8, sets_done: 3 }, more);

test('목록 운동과 직접 적은 운동을 종목으로 묶어요', () => {
  assert.equal(T.variantOf('sq', { ex_id: 'leg0' }), '바벨');
  assert.equal(T.variantOf('sq', { ex_id: 'leg8' }), '핵');
  assert.equal(T.variantOf('sq', { ex_id: null, ex_name: '맨몸 스쿼트' }), '기타');
  assert.equal(T.variantOf('dl', { ex_id: 'leg2' }), '루마니안');
  assert.equal(T.variantOf('dl', { ex_id: null, ex_name: 'RDL' }), '루마니안');
  assert.equal(T.variantOf('sq', { ex_id: 'leg3' }), null);
});
test('체크한 세트가 없거나 취소·노쇼인 수업은 빼요', () => {
  const r = T.build([row('a', '2026-12-01', 'leg0', 40, { sets_done: 0 }), row('a', '2026-12-02', 'leg0', 40, { wlp_lessons: { status: '노쇼' } })], 'sq', '', '', '2026-12-31');
  assert.equal(r.length, 0);
});
test('최고 무게와 변화량은 같은 변형끼리만 비교해요', () => {
  const [a] = T.build([row('a', '2026-12-01', 'leg0', 50), row('a', '2026-12-08', 'leg0', 60), row('a', '2026-12-15', 'leg8', 100)], 'sq', '', '', '2026-12-31');
  assert.equal(a.best.w, 60); assert.equal(a.delta, 10); assert.equal(a.last, '2026-12-15'); assert.equal(a.n, 3);
});
test('기간 밖 기록은 빼고, 최근에 한 회원이 먼저예요', () => {
  const rows = [row('a', '2026-11-30', 'leg0', 50), row('b', '2026-12-03', 'leg0', 30), row('c', '2026-12-09', 'leg0', 30)];
  assert.equal(T.build(rows, 'sq', '', T.since('month', '2026-12-23'), '2026-12-23').map(x => x.pid).join(), 'c,b');
});
test('3개월은 해를 넘겨도 맞아요', () => {
  assert.equal(T.since('q', '2027-01-15'), '2026-11-01'); assert.equal(T.since('all', '2027-01-15'), '');
});
test('다른 종목에는 스쿼트·데드리프트가 없어요', () => {
  assert.equal(T.others([row('a', '2026-12-01', 'leg0', 50), row('a', '2026-12-01', 'leg3', 10)]).map(x => x.name).join(), '런지');
});
test('무게가 없는 기록은 양으로 보여요', () => {
  assert.equal(T.amount({ w: null, qty: 15, qu: '회', load: null, sets: 3 }), '15회');
  assert.equal(T.amount({ w: 60, r: 8 }), '60kg × 8');
});
