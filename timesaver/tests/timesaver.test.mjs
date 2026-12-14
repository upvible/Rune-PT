// 실행: node --test timesaver/tests/   (가짜 이름·가짜 일정만 쓴다)
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseICS, instances, countAllDay, monthRange, hm, ymd, parseCSV, toCSV, parseDT } from '../lib/core.mjs';
import { emptyCfg, findPerson, suggest, statusOf, resolveAll, buildClusters, buildGroups, clusterPatch, clusterKeepBoth, aliasOf, setAlias, mergeWarning, unnamed, titleKey, similarTitleSets } from '../lib/classify.mjs';
import { computeAll, summaryLine, summaryCSV, carryCSV, pureCSV, reportText, updatedListCSV, guessColumns, fillOpening, importReport } from '../lib/settle.mjs';

let uidN = 0;
const ev = (o) => {
  const L = ['BEGIN:VEVENT', 'UID:' + (o.uid || 'u' + (++uidN)), 'DTSTART' + (o.tz ? ';TZID=' + o.tz : '') + ':' + o.s];
  if (o.e) L.push('DTEND' + (o.tz ? ';TZID=' + o.tz : '') + ':' + o.e);
  if (o.title != null) L.push('SUMMARY:' + o.title);
  if (o.rr) L.push('RRULE:' + o.rr);
  if (o.ex) L.push('EXDATE:' + o.ex);
  if (o.rid) L.push('RECURRENCE-ID:' + o.rid);
  if (o.status) L.push('STATUS:' + o.status);
  if (o.desc) L.push('DESCRIPTION:' + o.desc);
  L.push('END:VEVENT'); return L.join('\r\n');
};
const ics = (...es) => 'BEGIN:VCALENDAR\r\n' + es.join('\r\n') + '\r\nEND:VCALENDAR\r\n';
const NOV = monthRange('2026-11'), DEC = monthRange('2026-12');
const month = (text, m = NOV, warns) => instances(parseICS(text), m[0], m[1], warns);
const cfg = Object.assign(emptyCfg(), { members: ['홍길동', '김가람', '이가람', '박나래'] });
const DBx = () => ({ rules: {}, alias: {} });
const st0 = () => ({ members: {}, ov: {} });
const run = (text, { db = DBx(), st = st0(), c = cfg, m = NOV } = {}) => resolveAll(month(text, m), db, st, c);

test('Z 시각은 한국 시간으로, 시간대 없는 시각은 한국 시각으로 읽는다', () => {
  const a = parseICS(ics(ev({ s: '20261103T010000Z', e: '20261103T020000Z', title: 'x' })))[0];
  assert.equal(hm(a.start), '10:00');
  const b = parseICS(ics(ev({ s: '20261103T100000', e: '20261103T110000', title: 'x' })))[0];
  assert.equal(hm(b.start), '10:00');
});

test('다른 시간대(TZID)는 한국 시간으로 변환한다', () => {
  // 뉴욕 11/3 09:00 (표준시, UTC-5) = 한국 11/3 23:00
  const a = parseICS(ics(ev({ s: '20261103T090000', e: '20261103T100000', tz: 'America/New_York', title: 'x' })))[0];
  assert.equal(ymd(a.start) + ' ' + hm(a.start), '2026-11-03 23:00');
  assert.equal(parseDT('20261103T090000', 'TZID=Asia/Seoul').t, Date.UTC(2026, 10, 3, 9, 0));
});

test('종일 일정은 수업에서 빠지고 건수를 알려 준다', () => {
  const raw = parseICS(ics(ev({ s: '20261103', e: '20261104', title: '휴가' }), ev({ s: '20261103T100000', e: '20261103T110000', title: '홍길동 PT' })));
  assert.equal(countAllDay(raw), 1);
  assert.equal(instances(raw, NOV[0], NOV[1]).length, 1);
});

test('반복 일정: 매주, 예외 날짜, 한 번만 옮긴 인스턴스', () => {
  const text = ics(
    ev({ uid: 'w', s: '20261102T100000', e: '20261102T110000', title: '홍길동 PT', rr: 'FREQ=WEEKLY;BYDAY=MO' }),
    ev({ uid: 'w', s: '20261110T150000', e: '20261110T160000', title: '홍길동 PT', rid: '20261109T100000' }),
  ).replace('RRULE:FREQ=WEEKLY;BYDAY=MO', 'RRULE:FREQ=WEEKLY;BYDAY=MO\r\nEXDATE:20261116T100000');
  const out = month(text);
  // 11/2, (11/9은 11/10로 이동), (11/16 제외), 11/23, 11/30
  assert.deepEqual(out.map(e => ymd(e.start).slice(5) + ' ' + hm(e.start)), ['11-02 10:00', '11-10 15:00', '11-23 10:00', '11-30 10:00']);
});

test('반복 일정: COUNT, INTERVAL, UNTIL, 매일, 매월 일자, 매년', () => {
  assert.equal(month(ics(ev({ s: '20261101T100000', title: 'a', rr: 'FREQ=DAILY;COUNT=3' }))).length, 3);
  assert.equal(month(ics(ev({ s: '20261101T100000', title: 'a', rr: 'FREQ=WEEKLY;INTERVAL=2' }))).length, 3); // 1,15,29
  assert.equal(month(ics(ev({ s: '20261101T100000', title: 'a', rr: 'FREQ=DAILY;UNTIL=20261105T235959Z' }))).length, 5);
  assert.equal(month(ics(ev({ s: '20260915T100000', title: 'a', rr: 'FREQ=MONTHLY' }))).length, 1);
  assert.equal(month(ics(ev({ s: '20251120T100000', title: 'a', rr: 'FREQ=YEARLY' }))).length, 1);
});

test('지원하지 않는 반복 규칙(N번째 요일)과 5000일 한도는 경고한다', () => {
  const w = [];
  month(ics(ev({ s: '20261102T100000', title: 'a', rr: 'FREQ=MONTHLY;BYDAY=1MO' })), NOV, w);
  assert.equal(w.length, 1); assert.match(w[0].why, /N번째 요일/);
  const w2 = [];
  month(ics(ev({ s: '19900101T100000', title: 'b', rr: 'FREQ=DAILY' })), NOV, w2);
  assert.match(w2[0].why, /5000일/);
});

test('월 경계: 시작 시각이 속한 달에 넣는다', () => {
  const text = ics(
    ev({ s: '20261130T233000', e: '20261201T003000', title: '홍길동 PT' }), // 11월 말 시작, 자정 넘김
    ev({ s: '20261201T001000', e: '20261201T011000', title: '박나래 PT' }), // 12월 새벽
    ev({ s: '20261201T100000', e: '20261201T110000', title: '이가람 PT' }));
  assert.deepEqual(month(text, NOV).map(e => e.title), ['홍길동 PT']);
  assert.deepEqual(month(text, DEC).map(e => e.title), ['박나래 PT', '이가람 PT']);
});

test('상태: 노쇼·취소 키워드, 둘 다 있으면 노쇼 우선, STATUS:CANCELLED', () => {
  const s = t => statusOf({ title: t }, cfg);
  assert.equal(s('홍길동 PT'), 'done');
  assert.equal(s('홍길동 취소'), 'cancel');
  assert.equal(s('홍길동 노쇼'), 'noshow');
  assert.equal(s('홍길동 노쇼 취소'), 'noshow');
  assert.equal(s('홍길동 No Show'.toLowerCase()), 'noshow');
  assert.equal(statusOf({ title: '홍길동', cancelled: true }, cfg), 'cancel');
});

test('이름 찾기 우선순위: 명단 → OO님 → 3글자 → 수업 표기 2~4글자', () => {
  assert.equal(findPerson('홍길동 PT', cfg).how, '명단');
  assert.equal(findPerson('다은님 PT', emptyCfg()).how, '님');
  assert.equal(findPerson('최지우 PT', emptyCfg()).how, '3글자');
  assert.deepEqual(findPerson('유나 OT', emptyCfg()), { name: '유나', how: '수업표기' });
  assert.equal(findPerson('유나', emptyCfg()), null);
});

test('식사·가정·운동명 단어는 이름으로 보지 않는다', () => {
  for (const t of ['점심 식사', '아이 등원', '스쿼트 루틴', '팀 회의', '상담']) assert.equal(findPerson(t, emptyCfg()), null, t);
  assert.equal(suggest({ title: '점심 식사' }, cfg).cat, 'meal');
  assert.equal(suggest({ title: '아이 하원' }, cfg).cat, 'family');
  assert.equal(suggest({ title: '직원 회의' }, cfg).cat, 'other');
  assert.equal(suggest({ title: '???' }, cfg).cat, 'unk');
});

test('불용어 설정으로 이름 오탐을 막는다', () => {
  assert.equal(findPerson('다이어트 PT', emptyCfg()).name, '다이어트');
  const c = Object.assign(emptyCfg(), { notName: ['다이어트'] });
  assert.equal(findPerson('다이어트 PT', c), null);
});

test('유형 구분: 표기가 우선, 서비스/OT/PT, 추정 표시', () => {
  assert.equal(suggest({ title: '홍길동 서비스' }, cfg).cat, 'sv');
  assert.equal(suggest({ title: '홍길동 OT' }, cfg).cat, 'ot');
  assert.equal(suggest({ title: '홍길동' }, cfg).cat, 'pt');
  assert.equal(suggest({ title: '홍길동' }, cfg).guess, false);
  assert.equal(suggest({ title: '최지우 PT' }, emptyCfg()).guess, true);
});

test('이름 없는 일정에 회원명을 적으면 수업으로 들어간다', () => {
  const text = ics(ev({ s: '20261103T100000', e: '20261103T110000', title: '오전 운동' }));
  const db = DBx(), c = cfg;
  let res = run(text, { db });
  assert.equal(unnamed(res).length, 1);
  assert.equal(computeAll(res, [], st0()).length, 0);
  db.rules[titleKey('오전 운동')] = { cat: 'pt', member: '홍길동' };
  res = run(text, { db });
  assert.equal(unnamed(res).length, 0);
  assert.equal(computeAll(res, [], st0())[0].c.pt, 1);
});

test('규칙 키는 공백을 정리하고, 비슷한 제목 묶음을 제안한다', () => {
  assert.equal(titleKey('  홍길동   PT '), '홍길동 PT');
  const text = ics(ev({ s: '20261103T100000', title: '홍길동 PT' }), ev({ s: '20261104T100000', title: '홍길동PT' }));
  const g = buildGroups(run(text));
  assert.equal(g.length, 2);
  assert.deepEqual(similarTitleSets(g)[0].sort(), ['홍길동 PT', '홍길동PT']);
});

test('중복: 시간 겹침, 같은 회원 90분 이내, 90분 초과는 별개, 둘 다 유지', () => {
  const text = ics(
    ev({ s: '20261103T100000', e: '20261103T110000', title: '홍길동 PT' }),
    ev({ s: '20261103T100000', e: '20261103T110000', title: '홍길동 PT 데드리프트 루틴', desc: '스쿼트 3x10' }),
    ev({ s: '20261104T100000', e: '20261104T110000', title: '박나래 PT' }),
    ev({ s: '20261104T113000', e: '20261104T123000', title: '박나래 PT' }),   // 90분 이내
    ev({ s: '20261105T090000', e: '20261105T100000', title: '이가람 PT' }),
    ev({ s: '20261105T170000', e: '20261105T180000', title: '이가람 PT' }));  // 따로
  const res = run(text), cl = buildClusters(res, st0());
  assert.equal(cl.length, 2);
  const c1 = cl.find(c => c.items[0].member === '홍길동');
  assert.equal(res.find(e => e.id === c1.keep).title, '홍길동 PT 데드리프트 루틴'); // 설명·제목이 긴 쪽
  const st = st0();
  Object.assign(st.ov, clusterPatch(c1, c1.keep));
  const after = resolveAll(month(text), DBx(), st, cfg);
  assert.equal(computeAll(after, [], st).find(r => r.name === '홍길동').c.pt, 1);
  // 둘 다 유지
  const c2 = cl.find(c => c.items[0].member === '박나래'), st2 = st0();
  Object.assign(st2.ov, clusterKeepBoth(c2));
  const after2 = resolveAll(month(text), DBx(), st2, cfg);
  assert.equal(buildClusters(after2, st2).filter(c => c.items[0].member === '박나래').length, 0);
  assert.equal(computeAll(after2, [], st2).find(r => r.name === '박나래').c.pt, 2);
});

test('별칭: 통합, 체인 제한, 순환 방지', () => {
  const a = {};
  assert.ok(setAlias(a, '주연', '이주연').ok);
  assert.equal(aliasOf('주연', a), '이주연');
  assert.equal(setAlias(a, '이주연', '주연').ok, false); // 순환
  assert.equal(setAlias(a, '가', '가').ok, false);
  // 이미 합쳐진 이름을 다른 곳으로 합치면 체인이 짧게 유지된다
  setAlias(a, '이주연', '이주연님');
  assert.equal(a['주연'], '이주연님');
  // 사람이 만든 긴 체인도 6단계에서 멈춘다
  const chain = { a: 'b', b: 'c', c: 'd', d: 'e', e: 'f', f: 'g', g: 'h' };
  assert.equal(aliasOf('a', chain), 'g');
  const cyc = { a: 'b', b: 'a' };
  assert.ok(['a', 'b'].includes(aliasOf('a', cyc))); // 무한 반복 없이 끝난다
});

test('비슷한 이름 경고: 성이 다르거나 한 글자 차이', () => {
  assert.match(mergeWarning('김가람', '이가람'), /성이 달라요/);
  assert.match(mergeWarning('박나래', '박나례'), /글자 하나/);
  assert.equal(mergeWarning('홍길동', '박나래'), null);
});

test('성이 다른 비슷한 이름은 따로 집계하고 서로 유사 표시한다', () => {
  const text = ics(ev({ s: '20261103T100000', title: '김가람 PT' }), ev({ s: '20261104T100000', title: '이가람 PT' }));
  const rows = computeAll(run(text), [], st0());
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.find(r => r.name === '김가람').similar, ['이가람']);
});

test('정산: 월초 잔여에서 PT·서비스·차감 노쇼를 빼고 조정을 반영해 월말 잔여를 낸다', () => {
  const text = ics(
    ev({ s: '20261102T100000', title: '홍길동 PT' }), ev({ s: '20261109T100000', title: '홍길동 PT' }),
    ev({ s: '20261116T100000', title: '홍길동 PT 노쇼' }), ev({ s: '20261123T100000', title: '홍길동 취소' }),
    ev({ s: '20261124T100000', title: '홍길동 서비스' }), ev({ s: '20261125T100000', title: '홍길동 오티' }));
  const st = st0(); st.members['홍길동'] = { openReg: '10', openSvc: '2', adjReg: '1', adjSvc: '-1', memo: '보강 예정' };
  const [r] = computeAll(run(text), [], st);
  assert.deepEqual([r.c.pt, r.c.ot, r.c.sv, r.c.ns, r.c.nsPT, r.c.cancel], [2, 1, 1, 1, 1, 1]);
  assert.equal(r.n, 4);
  assert.equal(r.settle, 3);                 // PT 2 + 차감 노쇼 1
  assert.equal(r.closeReg, 10 - 2 - 1 + 1);  // 8
  assert.equal(r.closeSvc, 2 - 1 + -1);      // 0
  assert.match(summaryLine(r, '12월'), /총 4회 진행 \[PT 2 \/ OT 1 \/ 서비스 1\].*12월 잔여 정규 8회 \/ 서비스 0회.*특이사항: 보강 예정/);
});

test('정산: 앱에서 취소로 바꾼 기록(차감 2·보상 1)은 월말 정규에서 빼고 서비스에 더한다. 기록이 없으면 취소는 차감하지 않는다', () => {
  const text = ics(ev({ s: '20261102T100000', title: '홍길동 PT' }), ev({ s: '20261123T100000', title: '홍길동 취소' }), ev({ s: '20261124T100000', title: '홍길동 취소' }));
  const st = st0(); st.members['홍길동'] = { openReg: '10', openSvc: '2' };
  const [a] = computeAll(run(text), [], st);
  assert.deepEqual([a.closeReg, a.closeSvc, a.c.cancelDed], [9, 2, 0]);
  const [b] = computeAll(run(text), [], st, { cancels: { '홍길동': { ded: 2, comp: 1 } } });
  assert.deepEqual([b.closeReg, b.closeSvc, b.c.cancelDed, b.c.cancelComp], [7, 3, 2, 1]);
  assert.match(summaryLine(b, '12월'), /취소 2회\(차감 2 · 보상 1\)/);
});

test('노쇼 차감은 기본 차감이고 일정별로 끌 수 있다. 서비스 노쇼는 서비스 잔여에서', () => {
  const text = ics(ev({ s: '20261102T100000', title: '홍길동 PT 노쇼' }), ev({ s: '20261103T100000', title: '박나래 서비스 노쇼' }));
  const res = run(text);
  const st = st0(); st.members['홍길동'] = { openReg: '5' }; st.members['박나래'] = { openSvc: '3' };
  let rows = computeAll(res, [], st);
  assert.equal(rows.find(r => r.name === '홍길동').closeReg, 4);
  assert.equal(rows.find(r => r.name === '박나래').closeSvc, 2);
  st.ov[res.find(e => e.member === '홍길동').id] = { ded: false };
  rows = computeAll(res, [], st);
  assert.equal(rows.find(r => r.name === '홍길동').closeReg, 5);
  rows = computeAll(res, [], st, { nsDefaultDed: false });
  assert.equal(rows.find(r => r.name === '박나래').closeSvc, 3);
  assert.equal(computeAll(res, [], st, { nsInPT: false }).find(r => r.name === '홍길동').settle, 0);
});

test('PT 1~2회 회원은 검토 대상, 확인하면 해제', () => {
  const text = ics(ev({ s: '20261102T100000', title: '홍길동 PT' }), ev({ s: '20261103T100000', title: '박나래 PT' }), ev({ s: '20261110T100000', title: '박나래 PT' }), ev({ s: '20261111T100000', title: '박나래 PT' }));
  const st = st0();
  let rows = computeAll(run(text), [], st);
  assert.equal(rows.find(r => r.name === '홍길동').needReview, true);
  assert.equal(rows.find(r => r.name === '박나래').needReview, false);
  st.members['홍길동'] = { ok: true };
  rows = computeAll(run(text), [], st);
  assert.equal(rows.find(r => r.name === '홍길동').needReview, false);
});

test('일정별 수정(ov)이 규칙·추정보다 우선하고 PT→OT 전환이 반영된다', () => {
  const text = ics(ev({ s: '20261102T100000', title: '홍길동 PT' }));
  const res0 = run(text), st = st0();
  st.ov[res0[0].id] = { cat: 'ot' };
  assert.equal(computeAll(run(text, { st }), [], st)[0].c.ot, 1);
});

test('CSV 4종: BOM이 붙고 쉼표·따옴표·줄바꿈이 보존된다', () => {
  const text = ics(ev({ s: '20261102T100000', e: '20261102T110000', title: '홍길동 PT, "특별"' }));
  const res = run(text), st = st0(); st.members['홍길동'] = { openReg: '10', memo: '메모,쉼표' };
  const calc = computeAll(res, [], st);
  for (const csv of [summaryCSV(calc), carryCSV(calc, '2026-11'), pureCSV(res), updatedListCSV({ rows: [['이름', '정규'], ['홍길동', '10']], nameCol: 0, regCol: 1, svcCol: -1 }, calc)]) {
    assert.equal(csv.charCodeAt(0), 0xFEFF);
    assert.ok(parseCSV(csv).length >= 2);
  }
  assert.ok(parseCSV(pureCSV(res))[1].includes('홍길동 PT, "특별"'));
  assert.equal(parseCSV(carryCSV(calc, '2026-12'))[0][1], '1월 시작 정규 잔여'); // 12월 → 1월
  assert.match(reportText(calc, '2026-11'), /^홍길동: 11\/2\(월\) \(1일\)/);
});

test('회원목록 CSV: 열 추정, 월초 채우기, 갱신본, 이름 불일치 보고', () => {
  const rows = parseCSV('﻿이름,정규 잔여,서비스 잔여\r\n홍길동,10,2\r\n박나래,5,0\r\n');
  const imp = guessColumns(rows);
  assert.deepEqual([imp.nameCol, imp.regCol, imp.svcCol], [0, 1, 2]);
  const text = ics(ev({ s: '20261102T100000', title: '홍길동 PT' }), ev({ s: '20261103T100000', title: '박나례 PT' }));
  const res = run(text), st = st0();
  let calc = computeAll(res, [], st);
  assert.equal(fillOpening(imp, calc, st), 1);
  calc = computeAll(res, [], st);
  assert.equal(calc.find(r => r.name === '홍길동').closeReg, 9);
  const out = parseCSV(updatedListCSV(imp, calc));
  assert.deepEqual(out[1], ['홍길동', '9', '2']);
  assert.match(importReport(imp, calc), /비슷해 확인 필요: 박나례 ↔ 박나래/);
});

test('대용량: 수천 건 .ics도 빠르게 처리한다', () => {
  const es = []; for (let i = 0; i < 4000; i++) es.push(ev({ s: '20261103T100000', e: '20261103T110000', title: '홍길동 PT ' + i }));
  const t0 = Date.now(), res = run(ics(...es));
  assert.equal(res.length, 4000);
  assert.ok(Date.now() - t0 < 5000);
});
