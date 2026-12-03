// 센서 테스트 (가짜 이름·가짜 일정만 쓴다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseICS, instances, monthRange } from '../lib/core.mjs';
import { emptyCfg } from '../lib/classify.mjs';
import { computeAll, isOTOnly, suggestShift } from '../lib/settle.mjs';
import { analyze, learnAliases, otSignal, hasPhone, seqNum, sequenceCheck } from '../lib/sensors.mjs';

let n = 0;
const ev = (s, e, title) => ['BEGIN:VEVENT', 'UID:t' + (++n), 'DTSTART:' + s, 'DTEND:' + e, 'SUMMARY:' + title, 'END:VEVENT'].join('\r\n');
const ics = (...es) => 'BEGIN:VCALENDAR\r\n' + es.join('\r\n') + '\r\nEND:VCALENDAR\r\n';
const NOV = monthRange('2026-11');
const evs = (...es) => instances(parseICS(ics(...es)), NOV[0], NOV[1], []);
const T = (d, h, m = 0) => '202611' + String(d).padStart(2, '0') + 'T' + String(h).padStart(2, '0') + String(m).padStart(2, '0') + '00';
const L = (d, h, title, len = 60) => ev(T(d, h), T(d, h + Math.floor(len / 60), len % 60), title);
const cfg = emptyCfg(), DB = () => ({ rules: {}, alias: {} }), st = () => ({ members: {}, ov: {} });
const run = (list, on = true) => analyze(list, DB(), st(), cfg, on);
const pt = r => r.res.filter(e => e.cat === 'pt').length;

test('같은 시각·같은 사람의 두 줄은 한 건으로 합친다', () => {
  const r = run(evs(L(3, 6, '조항진님'), L(3, 6, '[PT] 조항진 회원님'), L(4, 6, '조항진님')));
  assert.equal(pt(r), 2); assert.equal(r.sim.stats.dup, 1);
  assert.equal(r.sim.stats.pt0, 3); assert.equal(r.sim.stats.pt1, 2);
});
test('시각이 다른 겹침은 합치지 않고 검토로 남긴다', () => {
  const r = run(evs(L(3, 6, '조항진님'), ev(T(3, 6, 30), T(3, 7, 30), '[PT] 조항진 회원님')));
  assert.equal(r.sim.stats.dup, 0); assert.equal(r.sim.review.clusters.length, 1);
});
test('성 없는 이름은 [PT] 줄의 전체 이름으로 자동 연결한다', () => {
  const list = evs(L(3, 9, '[PT] 김정순 회원님'), L(5, 9, '정순님'));
  const a = learnAliases(analyze(list, DB(), st(), cfg, false).res, {});
  assert.deepEqual(a.alias, { 정순: '김정순' });
  const r = run(list);
  assert.deepEqual([...new Set(r.res.map(e => e.member))], ['김정순']);
});
test('성 후보가 둘이면 자동 연결하지 않고 물어본다', () => {
  const a = learnAliases(analyze(evs(L(3, 9, '[PT] 김정순 회원님'), L(4, 9, '[PT] 이정순 회원님'), L(5, 9, '정순님')), DB(), st(), cfg, false).res, {});
  assert.deepEqual(a.alias, {}); assert.equal(a.ambiguous.length, 1);
});
test('OT: 글자와 전화번호는 자동, 같은 겹침 안에 OT 단서가 있으면 OT', () => {
  assert.ok(otSignal('이정자님 ot1차시')); assert.ok(otSignal('현진님 오티 2차')); assert.ok(!otSignal('bottom 운동'));
  assert.ok(hasPhone('김인순님 010-2464-1234')); assert.ok(hasPhone('임재순님 01090197')); assert.ok(!hasPhone('제이코치님 상담 17001800'));
  const r = run(evs(L(5, 7, '[PT] 이현진 회원님'), L(5, 7, '현진님 오티 2차')));
  assert.equal(r.res.filter(e => e.cat === 'ot').length, 1); assert.equal(pt(r), 0);
});
test('잔노이즈: 10분 메모·청소·비교·반복 제목은 수업에서 뺀다', () => {
  const r = run(evs(ev(T(2, 13, 50), T(2, 14), '탈의실 수건 채우기'), L(3, 10, '동진님비교 명숙님비교'), L(1, 15, '히히호호'), L(8, 15, '히히호호'), L(15, 15, '히히호호'), L(22, 15, '히히호호'), L(4, 9, '이옥자님')));
  assert.equal(pt(r), 1); assert.equal(r.sim.stats.noise, 6);
});
test('사람 이름이 있는 제목은 4번 반복돼도 수업으로 둔다', () => {
  const r = run(evs(L(2, 6, '[PT] 조항진 회원님'), L(9, 6, '[PT] 조항진 회원님'), L(16, 6, '[PT] 조항진 회원님'), L(23, 6, '[PT] 조항진 회원님')));
  assert.equal(pt(r), 4); assert.equal(r.sim.stats.noise, 0);
});
test('내가 확정한 분류는 센서가 바꾸지 않는다', () => {
  const list = evs(L(3, 10, '동진님비교'));
  const s = st(); s.ov[list[0].id] = { cat: 'pt' };
  const r = analyze(list, DB(), s, cfg, true);
  assert.equal(r.res[0].cat, 'pt'); assert.equal(r.sim.stats.noise, 0);
});
test('센서를 끄면 기존 분류 그대로', () => {
  const r = run(evs(L(3, 6, '조항진님'), L(3, 6, '[PT] 조항진 회원님')), false);
  assert.equal(r.sim, null); assert.equal(pt(r), 2);
});
test('회차 번호 점검: 사이에 빠진 수업이 있으면 알려 준다', () => {
  const ok = analyze(evs(L(4, 14, '은자님 24회차'), L(6, 14, '은자님'), L(11, 14, '은자님 26회차')), DB(), st(), cfg, false).res;
  assert.equal(sequenceCheck(ok).length, 0);
  const bad = analyze(evs(L(4, 14, '은자님 24회차'), L(11, 14, '은자님 26회차')), DB(), st(), cfg, false).res;
  const q = sequenceCheck(bad); assert.equal(q.length, 1); assert.equal(q[0].expect, 2); assert.equal(q[0].actual, 1);
  assert.equal(seqNum('15차시'), 15); assert.equal(seqNum('28/33'), 28); assert.equal(seqNum('밥600'), null);
});
test('OT 후보: 한 달 1~3번, 회차 표시 없는 이름만 제안', () => {
  const r = run(evs(L(3, 9, '지태님'), L(10, 9, '주연님'), L(11, 9, '주연님 5회차'), L(12, 9, '주연님'), L(13, 9, '주연님'), L(14, 9, '주연님')));
  assert.deepEqual(r.sim.review.otCand.map(x => x.member), ['지태']);
});
test('PT→서비스 전환: 마지막 N회를 서비스로 바꾸고 잔여에 반영', () => {
  const r = run(evs(L(2, 9, '홍길동님'), L(9, 9, '홍길동님'), L(16, 9, '홍길동님'), L(23, 9, '홍길동님')), false);
  const s = { members: { 홍길동: { openReg: '3', openSvc: '2', svShift: '1' } }, ov: {} };
  const row = computeAll(r.res, [], s, {})[0];
  assert.equal(row.c.pt, 3); assert.equal(row.c.sv, 1); assert.equal(row.closeReg, 0); assert.equal(row.closeSvc, 1);
  assert.equal(row.list.filter(e => e.shifted).length, 1);
  const over = computeAll(r.res, [], { members: { 홍길동: { svShift: '9' } }, ov: {} }, {})[0];
  assert.equal(over.c.sv, 4);
  const need = computeAll(r.res, [], { members: { 홍길동: { openReg: '3', openSvc: '2' } }, ov: {} }, {})[0];
  assert.equal(need.closeReg, -1); assert.equal(suggestShift(need), 1);
});
test('OT만 있는 회원 판정', () => {
  const r = run(evs(L(3, 9, '지태님 오티'), L(4, 9, '홍길동님')), false);
  const rows = computeAll(r.res, [], st(), {});
  assert.deepEqual(rows.filter(isOTOnly).map(x => x.name), ['지태']);
});
