/* 루틴 창의 순수 계산: 운동 이름 검색, 큐잉 갈래, 회원별 저장 칸. 시험: timesaver/tests/routine-core.test.mjs */
(function (root) {
  'use strict';
  /* 검색 비교용: 랫=렛, 덤벨=덤밸처럼 ㅔ/ㅐ, ㅖ/ㅒ 를 같게 보고 빈칸·기호는 없애요 */
  const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/\u1166/g, '\u1162').replace(/\u1168/g, '\u1164').normalize('NFC').replace(/[\s()\[\]·\/,._+-]/g, '');
  // 한 낱말이 통째로 없으면 '머신숄더'처럼 붙여 쓴 것으로 보고 두 글자 이상씩 나눠 봐요
  const has = (hay, t) => { if (hay.includes(t)) return true; for (let i = 2; i <= t.length - 2; i++) if (hay.includes(t.slice(0, i)) && has(hay, t.slice(i))) return true; return false };
  /* list 에서 q 의 낱말이 순서 상관없이 모두 들어 있는 것. textOf(e): 이름·별칭·도구·부위, rank(e): 했던 종목일수록 작은 수 */
  function search(list, q, textOf, rank) {
    const words = String(q || '').split(/\s+/).map(norm).filter(Boolean); if (!words.length) return [];
    const score = e => (words.every(w => has(norm(e.name), w)) ? 0 : 1);   // 이름에 다 있는 것 먼저, 그다음 짧은 이름
    return list.filter(e => { const hay = norm(textOf(e)); return words.every(w => has(hay, w)) })
      .sort((a, b) => rank(a) - rank(b) || score(a) - score(b) || a.name.length - b.name.length || (a.sort || 0) - (b.sort || 0));
  }

  const CATS = { push: '상체 밀기', pull: '상체 당기기', leg: '하체', etc: '기타' };
  /* 부위와 이름으로 큐잉 갈래를 정해요. 입력칸에서 다른 갈래를 고를 수 있어요 */
  function cueCat(part, name) {
    const n = norm(name);
    if (part === 'leg' || n.includes(norm('데드리프트'))) return 'leg';
    if (part === 'core' || part === 'cardio') return 'etc';
    if (part === 'back' || /로우|풀|컬|슈러그|리버스/.test(n) && !/푸시|프레스/.test(n)) return 'pull';
    return 'push';
  }

  const CAP = { cue: 5, hw: 6, ch: 5 };
  const empty = () => ({ cue: { push: [], pull: [], leg: [], etc: [] }, hw: [], ch: [] });
  function fix(d) {   // 저장된 문서가 비었거나 일부만 있어도 같은 모양으로
    const out = empty(); if (!d) return out;
    Object.keys(out.cue).forEach(k => { out.cue[k] = ((d.cue && d.cue[k]) || []).slice(0, CAP.cue) });
    out.hw = (d.hw || []).slice(0, CAP.hw); out.ch = (d.ch || []).slice(0, CAP.ch); return out;
  }
  const listOf = (lib, type, cat) => (type === 'cue' ? lib.cue[cat] : lib[type]);
  /* 새 문장은 맨 앞에. 칸이 꽉 차면 가장 오래된 것이 밀려나요 */
  function add(lib, type, cat, text) {
    const t = String(text || '').trim(); if (!t) return lib;
    const l = listOf(lib, type, cat); const i = l.indexOf(t); if (i >= 0) l.splice(i, 1); l.unshift(t); l.length = Math.min(l.length, CAP[type]); return lib;
  }
  function remove(lib, type, cat, text) { const l = listOf(lib, type, cat), i = l.indexOf(text); if (i >= 0) l.splice(i, 1); return lib }
  /* 저장한 적 없는 회원은 지난 수업 기록으로 처음 칸을 채워요. logs: 최신 수업부터 [{cat, t, text}] */
  function seed(logs) {
    const lib = empty();
    logs.slice().reverse().forEach(e => { if (e.t === 'cue') add(lib, 'cue', e.cat, e.text); else if (e.t === 'hw') add(lib, 'hw', null, e.text); else if (e.t === 'res') add(lib, 'ch', null, e.text) });
    return lib;
  }
  /* '3세트 15회' → 세트 3칸, 15회. 안 적으면 1칸 */
  function dose(s) {
    const a = /(\d+)\s*세트/.exec(s || ''), b = /(\d+)\s*회/.exec(s || '');
    return { sets: Math.min(10, Math.max(1, a ? +a[1] : 1)), reps: b ? +b[1] : null };
  }
  root.WLP_RTC = { norm, search, CATS, cueCat, CAP, fix, listOf, add, remove, seed, dose };
})(typeof window !== 'undefined' ? window : globalThis);
