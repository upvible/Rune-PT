/* 실행: node wlp/admin-sign.test.js */
global.window = {}; global.document = { getElementById: () => null };
require('./admin-sign.js'); let fail = 0;
const ok = (n, c) => { if (!c) fail++; console.log((c ? '통과 ' : '실패 ') + n) };
const sm = window.WLP_ASIGN._startMin;
ok('18:30 → 1110분', sm('18:30') === 1110);
ok('9:05 → 545분', sm('9:05') === 545);
ok('시간이 없으면 null', sm('') === null && sm(undefined) === null);
(async () => {
  global.sb = null; let msg = ''; global.toast = m => { msg = m };
  const r = await window.WLP_ASIGN.open({ id: 'a', time: '10:00', name: '김영희' }, '2026-12-18');
  ok('로그인 전에는 서명판을 열지 않는다', r === null && /로그인/.test(msg));
  global.sb = {}; msg = '';
  const r2 = await window.WLP_ASIGN.open({ id: 'a', time: '10:00', name: '김영희', sg: 'done' }, '2026-12-18');
  ok('이미 서명받은 수업은 다시 열지 않는다', r2 === null && /이미/.test(msg));
  process.exit(fail ? 1 : 0);
})();
