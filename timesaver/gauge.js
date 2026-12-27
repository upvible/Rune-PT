/* 잔여 칸 게이지: 오늘 수업 카드와 회원 카드가 함께 써요.
   칸 수 = 아직 다 안 쓴 수업권들의 등록 횟수 합(다 썼으면 가장 최근 것), 채운 칸 = 현재 잔여.
   수업권 정보가 없으면 잔여 수만큼만 그려요(guess). 잔여도 모르면 회색 10칸. */
(function (root) {
  'use strict';
  function calc(left, tickets, uses) {
    const V = typeof WLP_TKVIEW !== 'undefined' ? WLP_TKVIEW : root.WLP_TKVIEW;   // const 라 window 에는 없어요
    if (left == null) return null;
    const list = V && tickets && tickets.length ? V.rows(tickets, uses, left).list : [];
    if (!list.length) return left > 0 ? { left, total: left, guess: true } : null;
    const live = list.filter(r => r.cur > 0), sum = (live.length ? live : list.slice(-1)).reduce((a, r) => a + (Number(r.total) || 0), 0);
    const total = Math.max(sum, left);
    return total > 0 ? { left: Math.max(left, 0), total } : null;
  }
  const color = pct => pct > 50 ? '#a3e635' : pct > 30 ? '#facc15' : pct > 10 ? '#fb923c' : '#f87171';
  /* 칸 나누기: 지난달까지 쓴 것 → 이번 달에 쓴 것 → 서명 대기 → 남은 것 */
  function split(g, x) {
    const used = g.total - g.left, cur = Math.min((x && x.month) || 0, used), wait = Math.min((x && x.wait) || 0, g.left);
    return { prev: used - cur, cur, wait, rest: g.left - wait };
  }
  const EMPTY = 'rgba(127,127,127,.3)', BLUE = '#2563eb';
  /* x = { month: 이번 달에 쓴 횟수, wait: 서명 대기 수, today: 'YYYY-MM-DD' } */
  function html(g, x) {
    const total = g ? g.total : 10, c = g ? split(g, x) : { prev: 0, cur: 0, wait: 0, rest: 0 };
    const fill = g ? color(Math.round(c.rest / total * 100)) : '';
    let cells = '';
    for (let i = 0; i < total; i++) {
      const wait = i >= c.prev + c.cur && i < c.prev + c.cur + c.wait;
      cells += `<i${wait ? ' class="tsg-w"' : ''} style="flex:1;background-color:${i < c.prev ? BLUE : i < c.prev + c.cur ? fill : wait ? '#fafafa' : EMPTY}"></i>`;
    }
    const at = c.prev / total * 100, last = ((Number(String((x && x.today) || '').slice(5, 7)) + 10) % 12) + 1;
    const line = c.prev && x && x.today
      ? `<i aria-hidden="true" style="position:absolute;top:-4px;bottom:-4px;left:${at}%;width:3px;margin-left:-1.5px;border-radius:2px;background:#60a5fa"></i>` : '';
    const label = line ? `<div style="position:relative;height:14px;font-size:11px;font-weight:700;color:#3b82f6"><span style="position:absolute;left:${at}%;white-space:nowrap;transform:translateX(-${at < 15 ? 0 : at > 85 ? 100 : 50}%)">지난달 ${last}월</span></div>` : '';
    const aria = g ? `${g.guess ? '' : total + '회 중 '}${c.rest}회 남음${c.wait ? `, 서명 대기 ${c.wait}회` : ''}` : '수업권 정보 없음';
    return `${CSS}<div style="position:relative"><div role="img" aria-label="${aria}" style="display:flex;gap:${total > 30 ? 1 : total > 15 ? 2 : 3}px;height:12px;border-radius:99px;overflow:hidden">${cells}</div>${line}</div>${label}`;
  }
  const CSS = '<style>@keyframes tsg-w{0%,49%{background-color:#fafafa}50%,100%{background-color:#a855f7}}.tsg-w{animation:tsg-w 1.2s linear infinite;box-shadow:inset 0 0 0 1px #a855f7}@media (prefers-reduced-motion:reduce){.tsg-w{animation:none}}</style>';

  /* 이번 달에 쓴 횟수: 완료 + 차감되는 노쇼·취소(수업 전날까지 바꾼 것은 빼요) */
  function monthUsed(rows, people, today) {
    const from = today.slice(0, 8) + '01', base = {}, out = {};
    (people || []).forEach(p => { base[p.id] = String(p.pass_base_day || '9999-12-31').slice(0, 10) });
    (rows || []).forEach(l => {
      const day = String(l.day).slice(0, 10);
      if (day < from || day > today) return;
      const late = l.status_set_at && Date.parse(l.status_set_at) >= Date.parse(day + 'T00:00:00+09:00');
      if (l.status === '완료' || ((l.status === '노쇼' || l.status === '취소') && late && day > (base[l.person_id] || '9999-12-31'))) out[l.person_id] = (out[l.person_id] || 0) + 1;
    });
    return out;
  }
  const hasRoutine = l => (l.slots || []).some(s => s && s.id);
  /* 서명 대기 = 밀린 서명 중 루틴이 입력된 수업. 회원 id 별로 묶어요 */
  function group(list, lessons) {
    const ok = new Set((lessons || []).filter(hasRoutine).map(l => String(l.schedule_id))), out = {};
    (list || []).forEach(x => { if (ok.has(String(x.it.id))) (out[x.p.id] = out[x.p.id] || []).push(x) });
    return out;
  }
  async function load(me, people) {   // → { today, month: {회원: 횟수}, wait: {회원: [{it,p}]} }
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const [a, list] = await Promise.all([
      sb.from('wlp_lessons').select('person_id,day,status,status_set_at').eq('staff_id', me).eq('kind', 'PT').gte('day', today.slice(0, 8) + '01').lte('day', today).limit(2000),
      root.WLP_BACKLOG.load(me)]);
    if (a.error) throw a.error;
    const ids = list.map(x => x.it.id);
    const b = ids.length ? await sb.from('wlp_lessons').select('schedule_id,slots').in('schedule_id', ids) : { data: [] };
    if (b.error) throw b.error;
    return { today, month: monthUsed(a.data, people, today), wait: group(list, b.data) };
  }
  const api = { calc, color, split, html, monthUsed, group, load };
  root.TS_GAUGE = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
