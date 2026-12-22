/* 실행: node wlp/sign-core.test.js */
const S = require('./sign-core.js'); let fail = 0;
const ok = (n, c, x) => { if (!c) fail++; console.log((c ? '통과 ' : '실패 ') + n + (c ? '' : ' → ' + JSON.stringify(x))) };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const pt = { kind: 'PT' }, ot = { kind: 'OT1' };
ok('임시 이름 PT = red', S.light(pt, { temp: true }) === 'red');
ok('사람 없음 = red', S.light(pt, null) === 'red');
ok('정식 이름 PT = blue', S.light(pt, { temp: false }) === 'blue');
ok('OT = yellow', S.light(ot, { temp: false }) === 'yellow');
ok('red 는 서명 불가', !S.canSign(pt, { temp: true }));
ok('yellow 는 서명 불가', !S.canSign(ot, { temp: false }));
ok('이미 완료면 서명 불가', !S.canSign({ kind: 'PT', status: '완료' }, { temp: false }));
ok('blue 예정은 서명 가능', S.canSign({ kind: 'PT', status: '예정' }, { temp: false }));
ok('임시 이름 PT 도 서명 보관 가능', S.canCollect({ kind: 'PT', status: '예정' }, { temp: true }));
ok('사람 없으면 보관 불가', !S.canCollect(pt, null));
ok('OT 는 보관 불가', !S.canCollect(ot, { temp: true }));
ok('완료 수업은 보관 불가', !S.canCollect({ kind: 'PT', status: '완료' }, { temp: true }));
ok('경로', S.sigPath('2026-12-09', 77) === '2026/12/77.png');
const p = { kind: 'PT', pass_left: 10, pass_n: 2, pass_base_day: '2026-12-01' };
const L = (status, day, id) => ({ kind: 'PT', status, day, schedule_id: id });
ok('완료 3건(기존 2건 포함) → 1회 차감 = 9', S.remain(p, [L('완료', '2026-11-20', 1), L('완료', '2026-11-25', 2), L('완료', '2026-12-02', 3)]).left === 9);
ok('노쇼는 차감', S.remain(p, [L('노쇼', '2026-12-03', 4)]).left === 9);
ok('취소도 차감', S.remain(p, [L('취소', '2026-12-03', 5)]).left === 9);
ok('기준일 이전 취소는 안 셈', S.remain(p, [L('취소', '2026-11-30', 6)]).left === 10);
ok('waive = 차감 안 함', S.remain(p, [L('노쇼', '2026-12-03', 7)], { 7: 'waive' }).left === 10);
ok('bonus = 차감 안 함 + 1', S.remain(p, [L('취소', '2026-12-03', 8)], { 8: 'bonus' }).left === 11);
ok('0 아래로 안 내려감', S.remain({ kind: 'PT', pass_left: 1, pass_n: 0, pass_base_day: '2026-12-01' }, [L('완료', 'a', 1), L('완료', 'b', 2)]).left === 0);
const LS = (status, day, id, set_at, comp) => ({ kind: 'PT', status, day, schedule_id: id, set_at, comp });
ok('전날 밤 12시 전에 바꾼 취소는 차감 안 함', S.remain(p, [LS('취소', '2026-12-10', 20, '2026-12-09T14:59:00Z')]).left === 10);
ok('전날 밤 12시 이후(수업 당일 새벽) 취소는 차감', S.remain(p, [LS('취소', '2026-12-10', 21, '2026-12-09T15:01:00Z')]).left === 9);
ok('전날 밤 12시 전에 바꾼 노쇼도 차감 안 함', S.remain(p, [LS('노쇼', '2026-12-10', 22, '2026-12-08T03:00:00Z')]).left === 10);
ok('취소 + 보상 = 잔여 −1, 서비스권 +1', eq([S.remain(p, [LS('취소', '2026-12-10', 23, '2026-12-10T01:00:00Z', true)]).left, S.remain(p, [LS('취소', '2026-12-10', 23, '2026-12-10T01:00:00Z', true)]).svcBonus], [9, 1]));
ok('노쇼는 보상 없음', S.remain(p, [LS('노쇼', '2026-12-10', 24, '2026-12-10T01:00:00Z', true)]).svcBonus === 0);
ok('미리 바꾼 취소는 보상도 없음', S.remain(p, [LS('취소', '2026-12-10', 25, '2026-12-08T01:00:00Z', true)]).svcBonus === 0);
ok('처리 시각이 없는 옛 취소는 차감', S.remain(p, [LS('취소', '2026-12-10', 26, null, false)]).left === 9);
ok('OT 회원은 null', S.remain({ kind: 'OT', pass_left: 3 }, []).left === null);
ok('잔여 미입력은 null', S.remain({ kind: 'PT' }, []).left === null);
ok('서비스 수업은 안 셈', S.remain(p, [{ kind: 'SERVICE', status: '완료', day: '2026-12-05', schedule_id: 9 }]).left === 10);
ok('N일 후', S.daysUntil('2026-12-15', '2026-12-11') === 4);
ok('날짜 글', S.dayLabel('2026-12-15') === '12월 15일 (화)', S.dayLabel('2026-12-15'));
ok('시각 글', S.timeLabel(19 * 60) === '저녁 7시' && S.timeLabel(6 * 60 + 30) === '오전 6시 30분', [S.timeLabel(19 * 60), S.timeLabel(390)]);
ok('토큰 형식', S.tokenFrom('#' + 'a'.repeat(22)) === 'a'.repeat(22) && S.tokenFrom('#짧음') === null && S.tokenFrom('') === null);
if (fail) { console.log(fail + '건 실패'); process.exit(1) } else console.log('모두 통과');

{
  const assert = require('node:assert/strict');
  const S = require('./sign-core.js');
  const people = [{ id: 'a', name: '가', pass_base_day: '2026-12-10' }, { id: 'b', name: '나', aliases: ['나나'] }];
  const row = (id, day, name, status = '예정', start_min = 600) => ({ id, day, member_name: name, status, start_min, kind: 'PT' });
  const rows = [row(1, '2026-12-20', '가'), row(2, '2026-12-09', '가'), row(3, '2026-12-20', '나나'), row(4, '2026-12-19', '나', '노쇼'),
    row(5, '2026-12-18', '나'), row(6, '2026-12-22', '나', '예정', 900), row(7, '2026-12-17', '나'), row(8, '2026-12-17', '나', '완료'),
    row(9, '2026-12-16', '모름'), row(10, '2026-12-15', '나'), row(11, '2026-12-15', '나')];
  const got = S.backlog(rows, [{ schedule_id: 5 }], people, { from: '2026-11-21', today: '2026-12-22', nowMin: 600 }).map(x => x.it.id);
  // 잔여 입력 전(2)·노쇼(4)·서명함(5)·아직 안 지남(6)·같은 시간 완료 칸이 있음(7)·회원 모름(9)·중복(11)은 빠져요
  assert.deepEqual(got, [1, 3, 10]);
  console.log('ok backlog');
}
