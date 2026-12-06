/* 리오티 마법사 판정·카드 테스트. 실행: node wlp/reot.test.js */
globalThis.window = globalThis;
require('./reot-config.js'); require('./reot-core.js'); require('./reot-demo.js');
const P = window.REOT, D = window.REOT_DEMO, keys = Object.keys(D);
const log = console.log;
let fail = 0;
const t = (name, ok, extra) => { if (!ok) fail++; log((ok ? '통과 ' : '실패 ') + name + (ok ? '' : ' → ' + extra)); };
const run = (a) => { const pa = P.prune(JSON.parse(JSON.stringify(a))); const R = P.analyze(pa); return { pa, R, cards: P.cards(pa, R) }; };
const ids = (c) => c.cards.map(x => x.id);
const A = run(D[keys[0]]), B = run(D[keys[1]]), C = run(D[keys[2]]);

// 실기 있음
t('A 짐작과 다른 곳 1곳(균형 과신)', A.R.gapN === 1 && A.R.over === 1 && A.R.tests.find(x => x.k === 'bal').gap > 0, JSON.stringify([A.R.gapN, A.R.over]));
t('A 회원 처방 하체 힘 · 일치', A.R.n1k === 'lstr' && A.R.match === true, A.R.n1k + A.R.match);
t('A 하체 맹점 · 스스로 찾음', A.R.blind && A.R.found, A.R.blind + ' ' + A.R.found);
t('A 유지 대화 우세 · 선택지 주며 · 근거형', A.R.talk === 'keep' && A.R.stKey === 'auto' && A.R.basis === 'reason', [A.R.talk, A.R.stKey, A.R.basis]);
t('A 첫 카드 = 나중에 나온 이야기', ids(A)[0] === 'later', ids(A));
t('B 짐작과 다른 곳 2곳(하체 움직임 과신, 상체 과소)', B.R.gapN === 2 && B.R.over === 1 && B.R.under === 1 && B.R.tests.find(x => x.k === 'lmov').gap > 0 && B.R.tests.find(x => x.k === 'push').gap < 0, B.R.gapN);
t('B 회원 처방 상체 미는 힘 · 불일치', B.R.n1k === 'push' && B.R.match === false, B.R.n1k + B.R.match);
t('B 하체 맹점 · 단서만', B.R.blind && !B.R.found, B.R.blind + ' ' + B.R.found);
t('B 양가 · 짚어 주며 · 신뢰형', B.R.talk === 'ambi' && B.R.stKey === 'guide' && B.R.basis === 'trust', [B.R.talk, B.R.stKey, B.R.basis]);
t('B 첫 카드 = 말 거는 법', ids(B)[0] === 'talk', ids(B));
t('C 짐작과 다른 곳 0곳', C.R.gapN === 0, C.R.gapN);
t('C 회원 처방 몸통 버티기 · 불일치', C.R.n1k === 'core' && C.R.match === false, C.R.n1k + C.R.match);
t('C 하체 맹점 없음', !C.R.blind, C.R.blind);
t('C 실행 준비 · 선택지 주며 · 둘 다', C.R.talk === 'ready' && C.R.stKey === 'auto' && C.R.basis === 'both', [C.R.talk, C.R.stKey, C.R.basis]);
t('C 첫 카드 = 안전', ids(C)[0] === 'safe', ids(C));
t('B 푸시업 자세 저장', B.R.tests.find(x => x.k === 'push').pos === 1 && P.optName(B.R.tests.find(x => x.k === 'push')).includes('벤치'), '');

// 실기 비움
const want = { 0: ['shld', 'cardio', 'lstr'], 1: ['push', 'core', 'bal'], 2: ['lstr', 'core'] };
keys.forEach((k, i) => {
  const a = JSON.parse(JSON.stringify(D[k])); a.pick = [];
  const r = run(a), cid = ids(r), rec = P.recommend(r.pa).all;
  t(k.slice(0, 4) + ' 실기 비움: 처방·맹점·재인식·본 것 카드 없음', !['presc', 'blind', 'change', 'regard', 'seen'].some(x => cid.includes(x)), cid);
  t(k.slice(0, 4) + ' 실기 비움: 실기 추천 카드', cid.includes('rec'), cid);
  t(k.slice(0, 4) + ' 추천 목록 ' + want[i].join('·'), JSON.stringify(rec) === JSON.stringify(want[i]), rec);
  t(k.slice(0, 4) + ' 실기 비움: 짐작 차이 계산 안 함', r.R.gapN === 0 && r.R.weak === null && r.R.match === null, '');
});

// 파트 A 없이 시작
const nA = run({ pick: ['bal'], rate: { bal: 1 }, t_bal: { v: 1 }, noA: true });
t('파트 A 없음: A 값 계산·카드 없음', !nA.R.hasA && nA.R.talk === undefined && !ids(nA).includes('talk') && !ids(nA).includes('safe') && !nA.R.blind, ids(nA));
// 빈 답은 지운다
t('prune: 빈 답 삭제', JSON.stringify(P.prune({ a: '', b: [], c: {}, d: 0, e: { f: null }, g: false })) === '{"d":0}', '');
// 나중에 나온 이야기 안전 취급
const hn = run({ ...D[keys[1]], later: [{ t: '무릎 수술했다고 하심', at: '2026-12-05T00:00:00Z' }] });
t('나중에 나온 건강 이야기는 hot + 안전 문구', hn.cards.find(x => x.id === 'later').hot === true, '');
// 판정 문구에 꼬리표 없음
const all = [A, B, C].map(r => P.trainerHTML(r.pa, r.R) + P.memberHTML(r.pa, r.R)).join('');
t('"이 회원은" 문장 없음', !all.includes('이 회원은'), '');
t('회원 화면에 내부 용어 없음', !/유지 대화|정체|과신|맹점/.test([A, B, C].map(r => P.memberHTML(r.pa, r.R)).join('')), '');
t('요약 line 예시 형태', A.R && /^리오티 · 4단계 · 유지 대화 우세 · 지루함 · 하체 맹점\(스스로 찾음\)$/.test(P.summary(A.pa, A.R).line), P.summary(A.pa, A.R).line);
log(fail ? fail + '개 실패' : '전부 통과');
process.exit(fail ? 1 : 0);
