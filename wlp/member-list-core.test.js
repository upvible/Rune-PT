const M = require('./member-list-core.js'); let f = 0; const ok = (n, c) => { if (!c) { f++; console.log('실패', n) } else console.log('통과', n) };
ok('3회 이하 재등록', M.needRenew(3) && M.needRenew(0) && !M.needRenew(4) && !M.needRenew(null));
ok('막대 비율', M.bar(6, 12).pct === 50 && !M.bar(6, 12).warn);
ok('막대 경고', M.bar(2, 10).warn === true);
ok('총합보다 잔여가 크면 100%', M.bar(15, 10).pct === 100);
ok('잔여 없음은 막대 없음', M.bar(null, 10) === null);
ok('0회', M.bar(0, 0).pct === 0);
ok('링크 문구', M.linkText(null) === '' && M.linkText({ active: false }) === '링크 없음' && M.linkText({ active: true }) === '링크 보냄' && M.linkText({ active: true, last_used_at: 'x' }) === '링크 사용 중');
ok('대상: 정식 PT만', M.eligible({ kind: 'PT', temp: false }) && !M.eligible({ kind: 'PT', temp: true }) && !M.eligible({ kind: 'OT', temp: false }));
ok('노트 방식 기본값', M.noteMode(null) === 'exercise' && M.noteMode({}) === 'exercise' && M.noteMode({ mv_mode: 'x' }) === 'exercise' && M.noteMode({ mv_mode: 'member' }) === 'member');
const ls = [{ person_id: 'a', day: '2026-12-01', status: '완료', s0: 'sq' }, { person_id: 'a', day: '2026-12-10', status: '예정', s0: null, mv: null },
  { person_id: 'a', day: '2026-12-12', status: '취소', s0: 'sq' }, { person_id: 'a', day: '2026-12-30', status: '예정', s0: 'sq' },
  { person_id: 'b', day: '2026-12-05', status: '예정', mv: { chal: [{ name: '' }], memo: { x: ' ' } } }, { person_id: 'c', day: '2026-11-05', status: '완료', mv: { chal: [{ name: '스쿼트' }] } }];
const ld = M.lastDates(ls, [{ person_id: 'd', class_day: '2026-12-18' }, { person_id: 'a', class_day: '2026-11-20' }], '2026-12-22');
ok('루틴 있는 가장 최근 날짜, 빈 일지·취소·앞날은 제외', ld.a === '2026-12-01');
ok('빈 무브먼트 노트는 안 셈', ld.b === undefined);
ok('무브먼트 도전도 루틴', ld.c === '2026-11-05');
ok('서명만 있어도 표시', ld.d === '2026-12-18');
const P = ['a', 'b', 'c', 'd'].map(id => ({ id }));
ok('최근 수업순, 없으면 맨 아래', M.sortByLast(P, ld, 'recent').map(p => p.id).join('') === 'dacb');
ok('오래된 순, 없으면 맨 아래', M.sortByLast(P, ld, 'old').map(p => p.id).join('') === 'cadb');
ok('이름순은 그대로', M.sortByLast(P, ld, 'name').map(p => p.id).join('') === 'abcd');
console.log(f ? '실패 ' + f : '모두 통과'); process.exit(f ? 1 : 0);
