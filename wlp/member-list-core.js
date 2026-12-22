/* 회원 목록 보조 계산 (화면 없이 테스트 가능): 잔여 막대 · 재등록 안내 · 링크 상태 문구 */
const WLP_MLIST = (() => {
  'use strict';
  const RENEW_AT = 3;                                   // 잔여 3회 이하면 재등록 안내
  const needRenew = left => left != null && left <= RENEW_AT;
  /* 막대: total 은 처음 넣은 잔여(pass_left)와 현재 잔여 중 큰 값 */
  function bar(left, total) {
    if (left == null) return null;
    const t = Math.max(Number(total) || 0, left, 1);
    return { pct: Math.round(Math.max(0, Math.min(1, left / t)) * 100), warn: needRenew(left) };
  }
  function linkText(st) {                               // st: null(모름) | {active, last_used_at}
    if (!st) return '';
    if (!st.active) return '링크 없음';
    return st.last_used_at ? '링크 사용 중' : '링크 보냄';
  }
  const eligible = p => !!p && !p.temp && !p.merged_into && p.kind !== 'OT';
  const noteMode = p => (p && p.mv_mode === 'member' ? 'member' : 'exercise');   // 모르는 값·빈 값은 기존 방식
  /* 루틴이 작성됐는지: 첫 운동(s0)이 있거나, 무브먼트 노트에 도전 이름·메모가 있으면 */
  function hasRoutine(l) {
    if (l.s0) return true;
    const mv = l.mv; if (!mv) return false;
    return (mv.chal || []).some(c => c && c.name) || Object.values(mv.memo || {}).some(v => String(v || '').trim());
  }
  /* 마지막 수업일: 루틴 작성이나 서명 중 하나가 있는 가장 최근 날짜. 취소·노쇼와 앞날 수업은 빼요 → { person_id: 'YYYY-MM-DD' } */
  function lastDates(lessons, signs, today) {
    const out = {}, put = (id, d) => { if (id && d && d <= today && !(out[id] >= d)) out[id] = d; };
    (lessons || []).forEach(l => { if (l.status !== '취소' && l.status !== '노쇼' && hasRoutine(l)) put(l.person_id, l.day); });
    (signs || []).forEach(s => put(s.person_id, s.class_day));
    return out;
  }
  /* 회원 정렬: 'name' 은 받은 순서 그대로, 'recent' 최근 수업순, 'old' 오래된 순. 날짜 없는 회원은 늘 맨 아래 */
  function sortByLast(people, last, mode) {
    if (mode !== 'recent' && mode !== 'old') return people.slice();
    const dir = mode === 'recent' ? -1 : 1;
    return people.slice().sort((a, b) => {
      const x = last[a.id], y = last[b.id];
      if (x === y) return 0;
      if (!x || !y) return x ? -1 : 1;
      return (x < y ? -1 : 1) * dir;
    });
  }
  return { RENEW_AT, needRenew, bar, linkText, eligible, noteMode, lastDates, sortByLast };
})();
if (typeof module !== 'undefined') module.exports = WLP_MLIST;
