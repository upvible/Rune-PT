/* WLP 회원 연결 규칙 — 스케줄 칸의 이름 → 회원 카드 (순수 함수: 화면·가져오기 둘 다 씀)
   바탕: 룬PT gcCands(이름 후보) + gcOdd(평소 시간과 비교). 여기에 '수업 시간대 점수'를 더했어요.

   회원 카드(person) 모양: { id, name, temp, usual_slots:{"06":12,"18":1}, usual_dows:{"2":5} (선택) }
     usual_slots = 최근 8주 완료 수업의 시작 '시' 별 횟수 (합이 2 미만이면 '시간대 모름')

   결과: { action, person?, cands?, why?, rename?, makeTemp? }
     auto  → 자동 연결 (person)
     ask   → 확인 요청 (person, why 문구)
     pick  → 고르기 (cands: [{person, score}] + 새 회원)
     new   → 후보 없음. makeTemp=true 면 2~3글자 이름이라 임시 카드를 만들고 연결 */
const WLP_MATCH = (() => {
  'use strict';
  const STOP = ['고객', '회원', '선생', '사장', '대표', '원장', '관장', '코치', '회장', '부장', '과장', '팀장', '이사', '어머', '아버', '할머', '할아', '엄마', '아빠', '사모', '손님', '학생', '여러분', '어르신', '트레이너', '센터', '담당'];

  /* 스케줄에 적힌 말에서 이름만 꺼내요. 'OT 김하늘', '김하늘님 체험' → {name:'김하늘', ot:true/false} */
  function parseName(raw) {
    let s = String(raw == null ? '' : raw).trim(), ot = false;
    if (/(^|[^A-Za-z])ot\d?([^A-Za-z]|$)/i.test(s) || /오티/.test(s)) ot = true;
    s = s.replace(/(^|[^A-Za-z])ot\d?(?=[^A-Za-z]|$)/gi, ' ').replace(/오티|체험|상담|님/g, ' ').replace(/[()\[\]{}·,/]/g, ' ').replace(/\s+/g, ' ').trim();
    const m = /[가-힣]{2,4}/.exec(s);
    const name = m ? m[0] : s;
    if (STOP.indexOf(name) >= 0) return { name: '', ot };
    return { name, ot };
  }

  const okName = n => !!n && n.length >= 2 && n.length <= 3;

  /* 5.1 이름 후보 (룬PT gcCands 와 같음): 정확히 같은 이름 → 2글자면 성 뺀 이름이 같은 3글자 → 3글자면 2글자 임시 카드 */
  function candidates(name, people) {
    const ps = people.filter(p => !p.merged_into);
    let c = ps.filter(p => p.name === name);
    if (c.length) return { list: c, exact: true };
    if (name.length === 2) c = ps.filter(p => p.name.length === 3 && p.name.slice(1) === name);
    if (!c.length && name.length === 3) c = ps.filter(p => p.temp && p.name.length === 2 && p.name === name.slice(1));
    return { list: c, exact: false };
  }

  const hh = m => Math.floor(m / 60);
  const total = p => Object.keys(p.usual_slots || {}).reduce((a, k) => a + (+p.usual_slots[k] || 0), 0);

  /* 5.2 시간대 점수: 같은 시 3 · ±1시간 2 · ±2시간 1 · 그 밖 0 (+같은 요일 1). 수업이 2회 미만이면 null(모름) */
  function timeScore(p, startMin, dow) {
    if (total(p) < 2) return null;
    const h = hh(startMin), sl = p.usual_slots;
    let best = 0;
    Object.keys(sl).forEach(k => {
      if (!(+sl[k] > 0)) return;
      const d = Math.abs(+k - h), sc = d === 0 ? 3 : d === 1 ? 2 : d === 2 ? 1 : 0;
      if (sc > best) best = sc;
    });
    if (best > 0 && dow != null && p.usual_dows && +p.usual_dows[dow] > 0) best += 1;
    return best;
  }

  /* 평소 시간 문구: "평소 6시, 이번엔 21시" (룬PT gcOdd 와 같은 문구) */
  function oddText(p, startMin) {
    const sl = p.usual_slots || {};
    const top = Object.keys(sl).sort((a, b) => sl[b] - sl[a]).slice(0, 2).map(v => +v + '시').join('·');
    return '평소 ' + top + ', 이번엔 ' + hh(startMin) + '시';
  }

  /* 칸 하나를 어떻게 연결할지 정해요.
     slot: { name: 스케줄에 적힌 이름(원문 그대로 OK), startMin, dow(0=일..6=토, 선택) } */
  function decide(slot, people) {
    const nm = parseName(slot.name).name;
    if (!nm) return { action: 'new', makeTemp: false, why: '이름이 없어요' };
    const { list, exact } = candidates(nm, people);
    if (!list.length) return { action: 'new', makeTemp: okName(nm), name: nm };
    const sc = list.map(p => ({ person: p, score: timeScore(p, slot.startMin, slot.dow) }));
    const rename = p => (p.temp && p.name.length === 2 && nm.length === 3 && nm.slice(1) === p.name ? nm : null);   // 하늘(임시) → 김하늘 이름 보완

    if (list.length === 1) {
      const c = sc[0], p = c.person;
      if (exact || c.score == null || c.score >= 2) return { action: 'auto', person: p, rename: rename(p) };
      if (c.score === 0) return { action: 'ask', person: p, why: oddText(p, slot.startMin), rename: rename(p) };
      return { action: 'auto', person: p, rename: rename(p) };   // 1점(±2시간)은 크게 다르지 않다고 봐요
    }
    // 후보 여러 명: 1등이 2점 이상이고 2등보다 2점 이상 높을 때만 자동
    const v = c => (c.score == null ? -1 : c.score), s = sc.slice().sort((a, b) => v(b) - v(a));
    if (v(s[0]) >= 2 && v(s[0]) - v(s[1]) >= 2) return { action: 'auto', person: s[0].person, rename: rename(s[0].person) };
    return { action: 'pick', cands: s };
  }

  /* 사람 카드의 usual_slots 를 수업 목록에서 다시 계산 (최근 8주 완료 수업) lessons: [{day:'YYYY-MM-DD', start_min, status}] */
  function usualFrom(lessons, today) {
    const t = new Date(today + 'T00:00:00Z').getTime(), slots = {}, dows = {};
    lessons.forEach(l => {
      if (l.status !== '완료') return;
      const age = (t - new Date(l.day + 'T00:00:00Z').getTime()) / 864e5;
      if (age < 0 || age > 56) return;
      const k = String(hh(l.start_min)).padStart(2, '0'), d = new Date(l.day + 'T00:00:00Z').getUTCDay();
      slots[k] = (slots[k] || 0) + 1; dows[d] = (dows[d] || 0) + 1;
    });
    return { usual_slots: slots, usual_dows: dows };
  }

  return { parseName, candidates, timeScore, oddText, decide, usualFrom };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WLP_MATCH;
