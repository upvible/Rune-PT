/* 희망 시간 요약 테스트. 실행: node wlp/ot-time.test.js  (Node 없으면 ot-time.js 뒤에 이어 붙여 jsc 로 실행) */
(function () {
  const T = typeof WLP_OTTIME !== 'undefined' ? WLP_OTTIME : require('./ot-time.js');
  const log = typeof print === 'function' ? print : console.log;
  let fail = 0; const ok = (name, cond, extra) => { if (!cond) fail++; log((cond ? '통과 ' : '실패 ') + name + (cond ? '' : ' → ' + extra)) };
  const S = c => { const r = T.summarize(c); return r.chips.join(' / ') + (r.more ? ' +' + r.more : '') + (r.none ? '[없음]' : '') };
  ok('평일만 (월·수 저녁)', S({ answers: { days: ['월', '수'], slots: ['저녁'] } }) === '평일 저녁', S({ answers: { days: ['월', '수'], slots: ['저녁'] } }));
  ok('주말만 (토 오전)', S({ answers: { days: ['토'], slots: ['오전'] } }) === '주말 오전', '');
  ok('평일+주말 → 칩 2개', S({ answers: { days: ['화', '일'], slots: ['저녁'] } }) === '평일 저녁 / 주말 저녁', S({ answers: { days: ['화', '일'], slots: ['저녁'] } }));
  ok('시간대 여러 개 → 2개까지 + 남은 수', S({ answers: { days: ['월'], slots: ['저녁', '오전', '점심', '오후'] } }) === '평일 오전·점심 +2', S({ answers: { days: ['월'], slots: ['저녁', '오전', '점심', '오후'] } }));
  ok('빈 값 → 없음', S({ answers: {} }) === '[없음]' && S({}) === '[없음]' && S(null) === '[없음]', S({}));
  ok('답은 없고 시트 글만 (읽을 수 있음)', S({ pref_time: '평일 저녁' }) === '평일 저녁', S({ pref_time: '평일 저녁' }));
  ok('시트 글: 주말 오전', S({ pref_time: '주말 오전 가능' }) === '주말 오전', S({ pref_time: '주말 오전 가능' }));
  ok('시트 글을 못 읽으면 그대로 (10자까지)', S({ pref_time: '언제든 가능해요 정말로요' }) === '언제든 가능해요 정…', S({ pref_time: '언제든 가능해요 정말로요' }));
  ok('설문이 있으면 설문 우선', S({ answers: { days: ['토'], slots: ['오전'] }, pref_time: '평일 저녁' }) === '주말 오전', '');
  ok('요일만 있고 시간대 없음', S({ answers: { days: ['월', '화'], slots: [] } }) === '평일', S({ answers: { days: ['월', '화'], slots: [] } }));
  ok('시간대만 있고 요일 없음', S({ answers: { days: [], slots: ['저녁'] } }) === '저녁', '');
  ok('늦은 저녁은 밤으로', S({ pref_time: '평일 늦은 저녁' }) === '평일 밤', S({ pref_time: '평일 늦은 저녁' }));
  ok('표: 설문 칸 7+4', T.tableOf({ answers: { days: ['월'], slots: ['저녁'] } }).days.length === 7 && T.tableOf({ answers: { days: ['월'], slots: ['저녁'] } }).hasSurvey === true, '');
  ok('표: 설문 없음', T.tableOf({}).hasSurvey === false, '');
  log(fail ? fail + '개 실패' : '전부 통과');
})();
