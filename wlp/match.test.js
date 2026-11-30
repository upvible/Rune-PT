/* 연결 규칙 테스트 (작업서 10장 표). 실행: node wlp/match.test.js  (Node 없으면 match.js 뒤에 이어 붙여 jsc 로 실행) */
(function () {
  const M = typeof WLP_MATCH !== 'undefined' ? WLP_MATCH : require('./match.js');
  const log = typeof print === 'function' ? print : console.log;
  const P = (id, name, hour, o) => Object.assign({ id, name, usual_slots: hour == null ? {} : { [hour]: 10 } }, o || {});
  const T = (m) => m * 60;
  const cases = [
    ['김하늘(06)·정하늘(18) / 06:00 하늘', [P('a', '김하늘', '06'), P('b', '정하늘', '18')], '하늘', T(6), r => r.action === 'auto' && r.person.id === 'a'],
    ['김하늘(06)·정하늘(18) / 18:00 하늘', [P('a', '김하늘', '06'), P('b', '정하늘', '18')], '하늘', T(18), r => r.action === 'auto' && r.person.id === 'b'],
    ['김하늘(06)·정하늘(18) / 12:00 하늘 → 고르기', [P('a', '김하늘', '06'), P('b', '정하늘', '18')], '하늘', T(12), r => r.action === 'pick' && r.cands.length === 2],
    ['김하늘(06) / 06:00 김하늘', [P('a', '김하늘', '06')], '김하늘', T(6), r => r.action === 'auto'],
    ['김하늘(06) / 21:00 하늘 → 확인', [P('a', '김하늘', '06')], '하늘', T(21), r => r.action === 'ask' && r.why === '평소 6시, 이번엔 21시'],
    ['하늘(임시) / 06:00 김하늘 → 자동+이름 보완', [P('a', '하늘', null, { temp: true })], '김하늘', T(6), r => r.action === 'auto' && r.rename === '김하늘'],
    ['(없음) / 07:00 박지성 → 임시 카드', [], '박지성', T(7), r => r.action === 'new' && r.makeTemp === true],
    ['김하늘 둘(06) / 06:00 김하늘 → 고르기', [P('a', '김하늘', '06'), P('b', '김하늘', '06')], '김하늘', T(6), r => r.action === 'pick'],
    ['이름 정리: OT 김하늘님', [P('a', '김하늘', '06')], 'OT 김하늘님', T(6), r => r.action === 'auto' && M.parseName('OT 김하늘님').ot === true],
  ];
  let fail = 0;
  cases.forEach(c => { const r = M.decide({ name: c[2], startMin: c[3] }, c[1]), ok = !!c[4](r); if (!ok) fail++; log((ok ? '통과 ' : '실패 ') + c[0] + (ok ? '' : ' → ' + JSON.stringify(r))); });
  log(fail ? fail + '개 실패' : '전부 통과 (' + cases.length + '개)');
})();
