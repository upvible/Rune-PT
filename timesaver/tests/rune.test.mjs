import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// rune.js 는 브라우저 파일이라, 가짜 sb 를 넣고 같은 방식으로 불러와 확인해요
function load(sb) {
  const ctx = { sb, WLP_EX: { a: { name: '벤치프레스' } } }; ctx.window = ctx;
  vm.createContext(ctx); vm.runInContext(readFileSync(new URL('../rune.js', import.meta.url), 'utf8'), ctx);
  return ctx.WLP_RUNE;
}
const q = (rows, log, tag) => { const o = { then: (res, rej) => Promise.resolve({ data: rows, error: null }).then(res, rej) };
  ['select', 'eq', 'limit'].forEach(m => o[m] = () => o); o.maybeSingle = () => Promise.resolve({ data: rows, error: null });
  o.update = v => { log.push([tag + '.update', v]); return o; }; o.insert = v => { log.push([tag + '.insert', v]); return o; }; o.single = () => Promise.resolve({ data: { id: 'g1' }, error: null }); return o; };

const slots = [{ id: 'a', sets: [{ t: 'M', w: 40, r: 10, done: true }] }, { id: 'b', sets: [{ t: 'M', w: 20, r: 5, done: true }] }];
const it = { id: 7, day: '2026-12-15', start_min: 420 };

test('연결된 회원이 없으면 보내지 않아요', async () => {
  assert.equal(await load({}).send(it, { id: 'p' }), 'none');
});
test('루틴이 없으면 보낼 게 없어요', async () => {
  const log = []; const sb = { from: t => q(t === 'wlp_lessons' ? { slots: [], hw: '', goal: '' } : [], log, t) };
  assert.equal(await load(sb).send(it, { id: 'p', member_id: 'm1' }), 'none');
});
test('처음이면 같은 제목·모양으로 새로 보내요', async () => {
  const log = []; const sb = { from: t => q(t === 'wlp_lessons' ? { slots, hw: '스쿼트', goal: '목표', seq: 3 } : [], log, t) };
  assert.equal(await load(sb).send(it, { id: 'p', member_id: 'm1' }), 'ok');
  const [, row] = log.find(x => x[0] === 'routine_gifts.insert');
  assert.equal(row.member_id, 'm1'); assert.equal(row.gift_date, '2026-12-15'); assert.equal(row.title, '12/15 07:00 수업 루틴');
  assert.equal(row.payload.no, 3); assert.equal(row.payload.slots.length, 2); assert.equal(JSON.stringify(row.payload.core), '["a","b"]'); assert.equal(row.payload.hw, '스쿼트');
});
test('같은 제목을 이미 보냈으면 덮어써요', async () => {
  const log = []; const sb = { from: t => q(t === 'wlp_lessons' ? { slots } : [{ id: 'g9' }], log, t) };
  assert.equal(await load(sb).send(it, { id: 'p', member_id: 'm1' }), 'upd');
  assert.ok(log.some(x => x[0] === 'routine_gifts.update')); assert.ok(!log.some(x => x[0] === 'routine_gifts.insert'));
});
test('룬PT 기록은 운동 있는 날만, 준비 세트는 빼고 보여요', async () => {
  const sb = { rpc: async () => ({ data: [{ session_date: '2026-12-10', session_no: 2, items: [{ id: 'a', sets: [{ t: 'W', w: 20, r: 10 }, { t: 'M', w: 40, r: 8 }] }] }, { session_date: '2026-12-09', session_no: 1, items: [] }], error: null }) };
  const R = load(sb), l = await R.sessions('m1');
  assert.equal(l.length, 1);
  const h = R.html(l, x => x); assert.match(h, /벤치프레스/); assert.match(h, /40×8/); assert.doesNotMatch(h, /20×10/);
});
test('수락된 회원만 연결 목록에 나와요', async () => {
  const sb = { rpc: async () => ({ data: [{ member_id: 'm1', nickname: '민수', status: 'active' }, { member_id: 'm2', nickname: '대기', status: 'pending' }], error: null }) };
  assert.equal(JSON.stringify(await load(sb).members()), JSON.stringify([{ id: 'm1', name: '민수' }]));
});
