// 저장 계층 테스트 (가짜 데이터만)
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyDB, toRows, fromRows, exportJSON, importJSON, localAdapter, serverAdapter, createPersist, isEmptyDB, TABLE } from '../lib/store.mjs';

const sample = () => {
  const DB = emptyDB();
  DB.cfg.members = ['홍길동'];
  DB.rules['홍길동 PT'] = { cat: 'pt', member: '홍길동' };
  DB.alias['길동'] = '홍길동';
  DB.months['2026-11'] = { members: { 홍길동: { openReg: '10', memo: 'a' } }, ov: { 'u1@1': { cat: 'ot', ded: false } } };
  return DB;
};

test('처음 상태는 비어 있고 회원 명단도 비어 있다', () => {
  const DB = emptyDB();
  assert.deepEqual(DB.cfg.members, []);
  assert.equal(isEmptyDB(DB), true);
  assert.equal(DB.cfg.nsDefaultDed, true);
});

test('행 변환은 왕복해도 같다', () => {
  const DB = sample();
  assert.deepEqual(fromRows(toRows(DB)), DB);
});

test('기록 파일 내보내기·가져오기', () => {
  const DB = sample();
  assert.deepEqual(importJSON(exportJSON(DB)), DB);
  assert.throws(() => importJSON('not json'), /읽지 못/);
  assert.throws(() => importJSON('{"a":1}'), /기록 파일이 아니/);
  assert.throws(() => importJSON(JSON.stringify({ format: 'timesaver', version: 99, data: {} })), /새로운 버전/);
});

test('브라우저 저장 어댑터', async () => {
  const mem = new Map(); const ls = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const a = localAdapter(ls);
  assert.equal(isEmptyDB(await a.load()), true);
  await a.save(sample());
  assert.deepEqual(await a.load(), sample());
});

function fakeSb() {
  const rows = []; const calls = [];
  const sb = { rows, calls, fail: false, from(t) {
    assert.equal(t, TABLE);
    return {
      select: () => ({ eq: (c, v) => ({ range: async (a, b) => ({ data: rows.filter(r => r.owner_id === v).slice(a, b + 1), error: null }) }) }),
      upsert: async (list) => { calls.push(list); if (sb.fail) return { error: { message: '실패' } }; list.forEach(x => { const i = rows.findIndex(r => r.owner_id === x.owner_id && r.key === x.key); if (i >= 0) rows[i] = x; else rows.push(x); }); return { error: null }; },
      delete: () => ({ eq: (c1, v1) => ({ eq: async (c2, v2) => { const i = rows.findIndex(r => r.owner_id === v1 && r.key === v2); if (i >= 0) rows.splice(i, 1); return { error: null }; } }) }),
    };
  } };
  return sb;
}

test('서버 어댑터는 본인 행만 읽고 쓴다', async () => {
  const sb = fakeSb(); const mine = serverAdapter(sb, 'me'), other = serverAdapter(sb, 'you');
  await mine.saveRows(toRows(sample()));
  await other.saveRows([{ key: 'cfg', data: { members: ['남의회원'] } }]);
  const r = await mine.load();
  assert.deepEqual(r.DB, sample()); assert.equal(r.count, 4);
  assert.ok(sb.calls.every(c => c.every(x => x.owner_id))); // 모든 행에 소유자
  await mine.removeKeys(['m:2026-11']);
  assert.equal((await mine.load()).count, 3);
});

test('저장 관리자: 바뀐 키만 서버로 보내고, 실패하면 다시 시도할 수 있게 남긴다', async () => {
  const sb = fakeSb(), server = serverAdapter(sb, 'me'); let DB = sample(); const statuses = [];
  const saved = []; const local = { save: async d => { saved.push(d); } };
  const p = createPersist({ local, server, getDB: () => DB, onStatus: s => statuses.push(s), setTimer: f => f, clearTimer: () => {} });
  p.touch('rules'); p.touch('alias');
  await p.flush();
  assert.deepEqual(sb.calls[0].map(x => x.key).sort(), ['alias', 'rules']);
  assert.equal(saved.length, 1);
  sb.fail = true; p.touch('cfg'); await p.flush();
  assert.equal(p.status(), 'error'); assert.equal(p.dirtySize(), 1);
  sb.fail = false; await p.flush();
  assert.equal(p.status(), 'server'); assert.equal(p.dirtySize(), 0);
});

test('서버가 없으면 브라우저에만 저장한다', async () => {
  const saved = []; const p = createPersist({ local: { save: async d => saved.push(d) }, server: null, getDB: () => sample(), setTimer: f => f, clearTimer: () => {} });
  p.touch('rules'); await p.flush();
  assert.equal(saved.length, 1); assert.equal(p.status(), 'local');
});
