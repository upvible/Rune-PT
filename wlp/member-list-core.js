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
  const noteMode = p => (p && p.note_mode === 'member' ? 'member' : 'exercise');   // 모르는 값·빈 값은 기존 방식
  return { RENEW_AT, needRenew, bar, linkText, eligible, noteMode };
})();
if (typeof module !== 'undefined') module.exports = WLP_MLIST;
