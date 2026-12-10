/* nexttopic.js 시험. 실행: node --test tests/ */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const N = require('../nexttopic.js');

const base = { text: '하체', from: '2026-12-03', lid: 'a', at: 1, t: '10:00' };

test('룬PT와 WLP 파일이 똑같다', () => {
  assert.equal(fs.readFileSync(path.join(__dirname, '../nexttopic.js'), 'utf8'), fs.readFileSync(path.join(__dirname, '../wlp/nexttopic.js'), 'utf8'));
});
test('clean: 공백 정리, 40자 제한', () => {
  assert.equal(N.clean('  하체   위주 '), '하체 위주');
  assert.equal(N.clean('가'.repeat(60)).length, 40);
  assert.equal(N.clean(null), '');
});
test('apply: 새로 쓰면 덮어쓴다', () => {
  const nt = N.apply(base, { text: '상체', from: '2026-12-10', lid: 'b', at: 2, t: '10:00' });
  assert.equal(nt.text, '상체'); assert.equal(nt.lid, 'b');
});
test('apply: 비우고 제출하면 이전 주제를 지운다', () => {
  assert.equal(N.apply(base, { text: '  ', from: '2026-12-10', lid: 'b', at: 2, t: '10:00' }), null);
});
test('apply: 노쇼 수업이 비운 채 제출되면 이월', () => {
  assert.deepEqual(N.apply(base, { text: '', from: '2026-12-10', lid: 'b', at: 2, t: '10:00', noshow: true }), base);
});
test('apply: 더 나중 수업의 주제는 옛 수업이 못 덮는다', () => {
  const later = { text: '등', from: '2026-12-10', lid: 'b', at: 5, t: '10:00' };
  assert.equal(N.apply(later, { text: '옛', from: '2026-12-03', lid: 'a', at: 6, t: '10:00' }), later);
  assert.equal(N.apply(later, { text: '', from: '2026-12-03', lid: 'a', at: 6, t: '10:00' }), later);
});
test('apply: 같은 수업이 고쳐 쓰면 덮어쓰고 비우면 지운다', () => {
  assert.equal(N.apply(base, { text: '수정', from: base.from, lid: 'a', at: 9, t: '10:00' }).text, '수정');
  assert.equal(N.apply(base, { text: '', from: base.from, lid: 'a', at: 9, t: '10:00' }), null);
});
test('apply: 주제가 없던 회원에게 비워 제출해도 null', () => {
  assert.equal(N.apply(null, { text: '', from: '2026-12-10', lid: 'b', at: 1 }), null);
  assert.equal(N.apply(undefined, { text: '', from: '2026-12-10', lid: 'b', at: 1, noshow: true }), null);
});
test('visible: 작성한 수업 자신은 안 보이고, 다음 수업부터 보인다', () => {
  assert.equal(N.visible(base, { id: 'a', day: '2026-12-03', t: '10:00' }), false);
  assert.equal(N.visible(base, { id: 'c', day: '2026-12-10', t: '09:00' }), true);
  assert.equal(N.visible(base, { id: 'd', day: '2026-12-01', t: '09:00' }), false);   // 이전 날짜
  assert.equal(N.visible(base, { id: 'e', day: '2026-12-03', t: '14:00' }), true);    // 같은 날 뒤 시간
  assert.equal(N.visible(base, { id: 'f', day: '2026-12-03', t: '08:00' }), false);   // 같은 날 앞 시간
  assert.equal(N.visible(null, { id: 'c', day: '2026-12-10' }), false);
});
test('visible: 일정에 없던 먼 미래 수업에도 붙는다', () => {
  assert.equal(N.visible(base, { id: 'z', day: '2027-03-01', t: '10:00' }), true);
});
test('revoke: 이 수업이 쓴 주제만 걷어낸다', () => {
  assert.equal(N.revoke(base, 'a'), null);
  assert.equal(N.revoke(base, 'x'), base);
});
test('recent: 최근순 · 중복 없이 · 3개', () => {
  const l = [{ day: '2026-11-01', t: '10:00', text: 'A' }, { day: '2026-12-01', t: '10:00', text: 'B' }, { day: '2026-11-20', t: '10:00', text: 'A' },
    { day: '2026-11-25', t: '10:00', text: 'C' }, { day: '2026-10-01', t: '10:00', text: 'D' }, { day: '2026-12-02', t: '10:00', text: ' ' }];
  assert.deepEqual(N.recent(l, 3), ['B', 'C', 'A']);
});
test('label', () => { assert.equal(N.label(base), '12/3 수업에서 정함'); });
