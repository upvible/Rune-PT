/* 잔여 칸 게이지: 오늘 수업 카드와 회원 카드가 함께 써요.
   칸 수 = 아직 다 안 쓴 수업권들의 등록 횟수 합(다 썼으면 가장 최근 것), 채운 칸 = 현재 잔여. 수업권 정보가 없으면 회색이에요. */
(function (root) {
  'use strict';
  function calc(left, tickets, uses) {
    const V = typeof WLP_TKVIEW !== 'undefined' ? WLP_TKVIEW : root.WLP_TKVIEW;   // const 라 window 에는 없어요
    if (left == null || !V || !tickets || !tickets.length) return null;
    const list = V.rows(tickets, uses, left).list;
    if (!list.length) return null;
    const live = list.filter(r => r.cur > 0), sum = (live.length ? live : list.slice(-1)).reduce((a, r) => a + (Number(r.total) || 0), 0);
    const total = Math.max(sum, left);
    return total > 0 ? { left: Math.max(left, 0), total } : null;
  }
  const color = pct => pct > 50 ? '#a3e635' : pct > 30 ? '#facc15' : pct > 10 ? '#fb923c' : '#f87171';
  function html(g) {
    const total = g ? g.total : 10, left = g ? g.left : 0, fill = g ? color(Math.round(left / total * 100)) : '';
    const off = 'rgba(127,127,127,.3)';
    let cells = '';
    for (let i = 0; i < total; i++) cells += `<i style="flex:1;background:${i < left ? fill : off}"></i>`;
    return `<div role="img" aria-label="${g ? total + '회 중 ' + left + '회 남음' : '수업권 정보 없음'}" style="display:flex;gap:${total > 30 ? 1 : total > 15 ? 2 : 3}px;height:12px;border-radius:99px;overflow:hidden">${cells}</div>`;
  }
  const api = { calc, color, html };
  root.TS_GAUGE = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
