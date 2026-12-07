// 링크 저장(로그인 없이 열쇠로 셀 읽고 쓰기) 테스트 — 가짜 서버만 쓴다
import test from 'node:test';
import assert from 'node:assert/strict';
import { cellLink } from '../lib/cellstore.mjs';
import { newEvent } from '../lib/cell.mjs';

function fakeSb(rowsFor) {
  const calls = [];
  const sb = { calls, rpc(name, args) {
    calls.push([name, args]);
    const res = name === 'ts_cell_list' ? rowsFor(args) : { data: name === 'ts_cell_auto_submit' ? 2 : null, error: null };
    const b = { range(a, z) { return Promise.resolve(res.error ? res : { data: res.data.slice(a, z + 1), error: null }); }, then(f, g) { return Promise.resolve(res).then(f, g); } };
    return b;
  } };
  return sb;
}
const row = i => ({ id: 'id' + i, owner_id: 'u', day: '2026-12-0' + (1 + i % 9) + 'T00:00:00', start_min: 600, end_min: 660, kind: 'pt', status: 'planned', title: 't' + i, member_name: 'm' + i, note: {}, source: 'manual', src_key: null, src_keys: [], kind_sure: true, submitted_at: null, rev: 1, updated_at: null });

test('링크 저장: 열쇠를 함께 보내고 500건씩 이어서 읽는다', async () => {
  const all = Array.from({ length: 1203 }, (_, i) => row(i)), sb = fakeSb(() => ({ data: all, error: null })), st = cellLink(sb, 'KEY');
  const got = await st.all();
  assert.equal(got.length, 1203); assert.equal(got[0].day, '2026-12-01'); assert.equal(got[0].startMin, 600);
  assert.ok(sb.calls.every(c => c[1].p_token === 'KEY')); assert.equal(sb.calls.length, 3);
});
test('링크 저장: 쓰기는 owner 없이 보내고(서버가 열쇠로 정함), 지우기·자동 제출·시간 블록도 열쇠로', async () => {
  const sb = fakeSb(() => ({ data: [], error: null })), st = cellLink(sb, 'KEY'), e = newEvent({ day: '2026-12-07', startMin: 600, member: '가나다', title: '가나다' });
  assert.equal(await st.upsert([e]), 1);
  const [name, args] = sb.calls[0]; assert.equal(name, 'ts_cell_upsert'); assert.equal(args.p_rows[0].member_name, '가나다'); assert.ok(!('owner_id' in args.p_rows[0]));
  await st.remove('x'); assert.deepEqual(sb.calls[1], ['ts_cell_remove', { p_token: 'KEY', p_id: 'x' }]);
  assert.equal(await st.autoSubmit(), 2);
  await st.busy('2026-12-07', '2026-12-07'); assert.equal(sb.calls[3][0], 'ts_cell_busy');
});
test('링크 저장: 꺼진 링크는 오류로 알려 준다', async () => {
  const sb = fakeSb(() => ({ data: null, error: new Error('링크가 올바르지 않거나 꺼졌어요') })), st = cellLink(sb, 'OLD');
  await assert.rejects(() => st.all(), /꺼졌어요/);
});
