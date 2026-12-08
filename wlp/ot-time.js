/* WLP OT 희망 운동 시간 요약 (순수 함수 — 화면 없이 테스트 가능)
   설문(answers.days 월~일 · answers.slots 오전·점심·오후·저녁)과 시트의 글(pref_time)을 짧은 칩으로 줄여요.
   summarize(c) → { chips:['평일 저녁','주말 오전'], more:0, none:false, text:'시트에 적힌 글' } */
const WLP_OTTIME = (() => {
  'use strict';
  const WEEKDAY = ['월', '화', '수', '목', '금'], WEEKEND = ['토', '일'];
  const SLOTS = ['새벽', '오전', '점심', '오후', '저녁', '밤'];          // 보여 줄 순서
  const SLOT_ALIAS = { '늦은 저녁': '밤', '늦은저녁': '밤', '야간': '밤', '아침': '오전', '퇴근 후': '저녁', '퇴근후': '저녁' };
  const clip = (s, n) => (s.length > n ? s.slice(0, n) + '…' : s);

  /* 시트에 적힌 글에서 평일·주말·시간대 말만 찾기 (못 찾으면 글 그대로) */
  function fromText(t) {
    const s = String(t || ''), found = { days: [], slots: [] };
    if (/평일/.test(s) || /월\s*[~\-]\s*금/.test(s)) found.days.push('월');
    if (/주말/.test(s) || /토\s*[·,/]?\s*일/.test(s)) found.days.push('토');
    Object.keys(SLOT_ALIAS).forEach(k => { if (s.indexOf(k) >= 0 && found.slots.indexOf(SLOT_ALIAS[k]) < 0) found.slots.push(SLOT_ALIAS[k]) });
    SLOTS.forEach(k => { if (s.indexOf(k) >= 0 && found.slots.indexOf(k) < 0 && !(k === '저녁' && found.slots.indexOf('밤') >= 0 && /늦은\s*저녁/.test(s))) found.slots.push(k) });
    return found;
  }
  function summarize(c) {
    const a = (c && c.answers) || {}, text = String((c && c.pref_time) || '').trim();
    let days = Array.isArray(a.days) ? a.days : [], slots = Array.isArray(a.slots) ? a.slots : [], viaText = false;
    if (!days.length && !slots.length && text) {
      if (/\d/.test(text)) return { chips: [clip(text, 12)], more: 0, none: false, text: text };   // 시트의 '오후 8:00' 같은 시각은 그대로
      const f = fromText(text); days = f.days; slots = f.slots; viaText = true;
    }
    if (!days.length && !slots.length) {
      if (text) return { chips: [clip(text, 10)], more: 0, none: false, text: text };     // 읽을 수 없는 글은 그대로
      return { chips: [], more: 0, none: true, text: '' };
    }
    const groups = [];
    if (days.some(d => WEEKDAY.indexOf(d) >= 0)) groups.push('평일');
    if (days.some(d => WEEKEND.indexOf(d) >= 0)) groups.push('주말');
    const sl = SLOTS.filter(k => slots.indexOf(k) >= 0).concat(slots.filter(k => SLOTS.indexOf(k) < 0));
    const shown = sl.slice(0, 2), more = Math.max(0, sl.length - 2), st = shown.join('·');
    const chips = groups.length ? groups.map(g => (st ? g + ' ' + st : g)) : (st ? [st] : []);
    return { chips: chips.slice(0, 2), more: more, none: !chips.length, text: viaText ? text : text };
  }
  /* 설문 그대로 보여 줄 때: 요일 칸 7개 × 시간대 */
  function tableOf(c) {
    const a = (c && c.answers) || {};
    return { days: ['월', '화', '수', '목', '금', '토', '일'].map(d => ({ d: d, on: (a.days || []).indexOf(d) >= 0 })), slots: ['오전', '점심', '오후', '저녁'].map(s => ({ s: s, on: (a.slots || []).indexOf(s) >= 0 })), hasSurvey: !!((a.days && a.days.length) || (a.slots && a.slots.length)) };
  }
  return { summarize, tableOf, fromText };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WLP_OTTIME;
