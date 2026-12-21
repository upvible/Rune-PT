/* 회원 수업권 보기 계산 (화면 없이 테스트 가능): 장별 기준·현재 잔여 · 재등록 예상 시점
   - 기준 = 11월 말 이월처럼 "기준일 잔여", 현재 = 지금 화면의 잔여. 오래된 장부터 먼저 쓴 걸로 나눠요.
   - 재등록 예상 = 캘린더에 예약된 PT 에서 잔여가 다 쓰이는 날. 예약이 모자라면 지난달 소진 횟수를 주당으로 바꿔 이어 계산해요. */
const WLP_TKVIEW = (() => {
  'use strict';
  const DAY = 86400000;
  const ms = d => Date.parse(d + 'T00:00:00Z');
  const iso = t => new Date(t).toISOString().slice(0, 10);
  const addDays = (d, n) => iso(ms(d) + n * DAY);
  const daysIn = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();   // m: 1~12
  const prevMonth = d => { const y = +d.slice(0, 4), m = +d.slice(5, 7); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
  const weekLabel = d => { const m = +d.slice(5, 7), day = +d.slice(8, 10); return d.slice(0, 4) + '년 ' + m + '월 ' + Math.ceil(day / 7) + '주'; };

  /* 장 목록: tickets = wlp_ticket_person().tickets, uses = 같은 결과의 uses, left = 회원 카드 화면의 현재 잔여(없으면 null) */
  function rows(tickets, uses, left) {
    const used = {}; (uses || []).forEach(u => { if (!u.is_service) used[u.ticket_id] = (used[u.ticket_id] || 0) + 1; });
    const list = (tickets || []).filter(t => !t.voided).slice().sort((a, b) => (a.paid_on < b.paid_on ? -1 : a.paid_on > b.paid_on ? 1 : a.ticket_id - b.ticket_id)).map(t => ({
      id: t.ticket_id, date: t.paid_on, total: t.paid_sessions, price: t.paid_sessions ? Math.floor(Number(t.amount) / t.paid_sessions) : 0,
      base: t.remaining_paid + (used[t.ticket_id] || 0), cur: t.remaining_paid, service: t.remaining_service || 0
    }));
    const baseSum = list.reduce((a, r) => a + r.base, 0), anyUse = (uses || []).some(u => !u.is_service);
    if (!anyUse && left != null) {                       // 서버가 아직 차감하지 않으면, 화면 잔여만큼을 오래된 장부터 쓴 걸로 나눠요
      let eat = Math.max(0, baseSum - left);
      list.forEach(r => { const x = Math.min(r.base, eat); r.cur = r.base - x; eat -= x; });
    }
    const first = list.find(r => r.cur > 0);
    list.forEach(r => { r.first = !!first && first.id === r.id; });
    return { list, base: baseSum, cur: list.reduce((a, r) => a + r.cur, 0), service: list.reduce((a, r) => a + r.service, 0) };
  }

  /* 재등록 예상: booked = 오늘 이후 예약된 PT 날짜(오름차순), pace = 지난달 소진 횟수, today = 'YYYY-MM-DD'
     → null(숨김) | {state:'out'} | {state:'ok'|'soon', date, label} */
  function forecast(left, booked, pace, today, renewAt) {
    if (left == null) return null;
    const lim = renewAt == null ? 3 : renewAt;
    if (left <= 0) return { state: 'out' };
    const b = (booked || []).filter(d => d >= today).sort();
    let date;
    if (b.length >= left) date = b[left - 1];
    else {
      const pm = prevMonth(today), dim = daysIn(+pm.slice(0, 4), +pm.slice(5, 7));
      const perWeek = (Number(pace) || 0) * 7 / dim;
      if (!(perWeek > 0)) return null;                   // 예약도 부족하고 지난달 수업도 없으면 알림을 숨겨요
      const from = b.length ? b[b.length - 1] : today;
      date = addDays(from, Math.ceil((left - b.length) / perWeek * 7));
    }
    return { state: left <= lim ? 'soon' : 'ok', date, label: weekLabel(date) };
  }

  /* 예약·수업 기록에 적힌 이름 → 회원 카드. 본이름·구글 표기·성을 뺀 이름, 한 명으로 정해질 때만 */
  const keys = p => { const k = new Set([p.name].concat(p.aliases || [])); if (p.name && p.name.length === 3) k.add(p.name.slice(1)); return [...k].map(s => String(s).replace(/\s+/g, '')).filter(Boolean); };
  function nameMap(people) {
    const m = {}; people.forEach(p => keys(p).forEach(k => { (m[k] = m[k] || new Set()).add(p.id); }));
    const out = {}; Object.keys(m).forEach(k => { if (m[k].size === 1) out[k] = [...m[k]][0]; });
    return out;
  }
  return { rows, forecast, nameMap, weekLabel, prevMonth, addDays };
})();
if (typeof module !== 'undefined') module.exports = WLP_TKVIEW;
