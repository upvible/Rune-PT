// 일정 표시 컴포넌트(주간·월간). 정산 로직을 모르고 "일정 목록"만 받는다. 이후 일정 화면 3종에서 재사용한다.
import { DAY, KST, WD, pad, hm, mdw, dayStart, esc } from '../lib/core.mjs';
import { CATN, PAID } from '../lib/classify.mjs';
import { ic } from './icons.mjs';

// 루틴 입력됨·서명 받음 표시. mk = {rt, sg}, sg 가 null 이면 서명 대상이 아니라서 루틴만 보여요
const mkHTML = (mk, small) => {
  if (!mk) return '';
  const one = (on, icon, name) => '<span class="mk' + (on ? ' on' : '') + '" role="img" aria-label="' + name + (on ? ' 완료' : ' 아직') + '">' + ic(icon, small ? 10 : 18) + '</span>';
  return '<span class="mks' + (small ? ' sm' : '') + '">' + one(mk.rt, 'clipboard-list', '루틴') + (mk.sg === null ? '' : one(mk.sg, 'pen-line', '서명')) + '</span>';
};

export const HOURPX = 46;
export const weekStart = t => dayStart(t) - new Date(t).getUTCDay() * DAY;

// 겹친 일정을 옆으로 나란히 놓기 위한 칸 계산
export function layoutDay(list) {
  const info = new Map(); let cl = [], end = 0;
  const flush = () => {
    const lanes = [];
    cl.forEach(e => { let i = lanes.findIndex(x => x <= e.start); if (i < 0) { i = lanes.length; lanes.push(0); } lanes[i] = e.end; info.set(e.id, { lane: i }); });
    cl.forEach(e => { info.get(e.id).lanes = lanes.length; }); cl = []; end = 0;
  };
  list.forEach(e => { if (cl.length && e.start >= end) flush(); cl.push(e); end = Math.max(end, e.end); });
  flush(); return info;
}

// opts: {wk, all(그 주 전체, 시간대 계산용), list(보여 줄 것), rs, re, sel, dayBadge(ds)=>html}
export function weekGridHTML(o) {
  const { wk, all, list: L, rs, re, sel } = o, N = o.days || 7;
  let h0 = 6, h1 = 22;
  all.forEach(e => { h0 = Math.min(h0, new Date(e.start).getUTCHours()); const eh = Math.ceil((Math.min(e.end, dayStart(e.start) + DAY) - dayStart(e.start)) / 36e5); h1 = Math.max(h1, eh); });
  h1 = Math.min(24, h1);
  let grid = '<div class="wk" style="--hp:' + HOURPX + 'px;--n:' + N + (N < 7 ? ';min-width:0' : '') + '"><div class="wk-h"></div>';
  const todayK = dayStart(Date.now() + KST);
  for (let d = 0; d < N; d++) {
    const ds = wk + d * DAY, dt = new Date(ds), inM = ds >= rs && ds < re;
    grid += '<div class="wk-h' + (ds === todayK ? ' today' : '') + (inM ? '' : ' out') + '" data-day="' + dt.toISOString().slice(0, 10) + '">' + WD[dt.getUTCDay()] + ' <b>' + (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate() + '</b>' + (o.dayBadge ? o.dayBadge(ds) : '') + '</div>';
  }
  let gut = '<div class="wk-g" style="height:' + (h1 - h0) * HOURPX + 'px">';
  for (let h = h0; h < h1; h++) gut += '<span style="top:' + (h - h0) * HOURPX + 'px">' + pad(h) + '</span>';
  grid += gut + '</div>';
  for (let d = 0; d < N; d++) {
    const ds = wk + d * DAY, list = L.filter(e => dayStart(e.start) === ds).sort((a, b) => a.start - b.start), lay = layoutDay(list);
    let col = '<div class="wk-c" data-slot="' + new Date(ds).toISOString().slice(0, 10) + '" data-h0="' + h0 + '" style="height:' + (h1 - h0) * HOURPX + 'px">';
    list.forEach(e => {
      const i = lay.get(e.id), top = ((e.start - ds) / 6e4 - h0 * 60) * HOURPX / 60, hgt = Math.max(20, ((Math.min(e.end, ds + DAY) - e.start) / 6e4) * HOURPX / 60 - 2);
      const cls = 'blk k-' + (e.cat || 'pt') + (e.gone ? ' gone' : '') + (e.status === 'noshow' ? ' ns' : e.status === 'cancel' ? ' cx' : '') + (sel === e.id ? ' sel' : '') + (e.conf === false ? ' unc' : '') + (i.lanes > 1 ? ' nar' : '');
      col += '<button class="' + cls + '" data-sel="' + esc(e.id) + '" title="' + esc(hm(e.start) + ' ' + (e.title || '') + ' · ' + (CATN[e.cat] || '') + (e.member ? ' · ' + e.member : '')) + '" style="top:' + top + 'px;height:' + hgt + 'px;left:' + (i.lane / i.lanes * 100) + '%;width:calc(' + (100 / i.lanes) + '% - 2px)">'
        + '<b>' + esc(hm(e.start)) + '</b> ' + esc(e.title || '(제목 없음)') + (e.member && PAID(e.cat) ? '<br><i>' + esc(e.member) + '</i>' : '') + mkHTML(e.mk, true) + '</button>';
    });
    grid += col + '</div>';
  }
  return grid + '</div>';
}

// opts: {rs, re, list, sel}
export function monthGridHTML(o) {
  const { rs, re, list: SE, sel } = o, first = weekStart(rs), last = weekStart(re - 1) + 7 * DAY;
  let g = '<div class="mgrid">' + WD.map(w => '<div class="mh">' + w + '</div>').join('');
  for (let d = first; d < last; d += DAY) {
    const dt = new Date(d), inM = d >= rs && d < re, L = SE.filter(e => dayStart(e.start) === d);
    g += '<div class="mcell' + (inM ? '' : ' out') + '" data-day="' + dt.toISOString().slice(0, 10) + '"><b>' + dt.getUTCDate() + '</b>'
      + L.slice(0, 3).map(e => '<button class="mchip k-' + e.cat + (e.gone ? ' gone' : '') + (e.status === 'noshow' ? ' ns' : e.status === 'cancel' ? ' cx' : '') + (sel === e.id ? ' sel' : '') + '" data-sel="' + esc(e.id) + '" title="' + esc(e.title) + '">' + esc(hm(e.start) + ' ' + (e.member || e.title || '')) + '</button>').join('')
      + (L.length > 3 ? '<span class="more">+' + (L.length - 3) + '</span>' : '') + '</div>';
  }
  return g + '</div>';
}
// 휴대폰용 월 보기: 날짜 숫자 + 일정 종류별 점. 날짜를 누르면 그날 목록이 아래에 나온다. opts: {rs, re, list, day(선택한 날 YYYY-MM-DD)}
export function monthDotsHTML(o) {
  const { rs, re, list: SE, day } = o, first = weekStart(rs), last = weekStart(re - 1) + 7 * DAY, todayK = dayStart(Date.now() + KST);
  let g = '<div class="mdots">' + WD.map(w => '<div class="mh">' + w + '</div>').join('');
  for (let d = first; d < last; d += DAY) {
    const dt = new Date(d), ds = dt.toISOString().slice(0, 10), inM = d >= rs && d < re, L = SE.filter(e => dayStart(e.start) === d), kinds = [];
    L.forEach(e => { const k = e.cat || 'pt'; if (!kinds.includes(k) && kinds.length < 3) kinds.push(k); });
    g += '<div class="mdc' + (inM ? '' : ' out') + (d === todayK ? ' today' : '') + (ds === day ? ' sel' : '') + '" data-day="' + ds + '"><span class="n">' + dt.getUTCDate() + '</span><span class="dots">'
      + kinds.map(k => '<i class="k-' + k + '"></i>').join('') + '</span>' + (L.length ? '<span class="cn">' + L.length + '</span>' : '') + '</div>';
  }
  return g + '</div>';
}
export { mdw };

// 부드러운 하루 보기(타임라인): 위에 그 주 날짜 칩, 아래에 시간순 일정 카드. 일정 누르기는 data-sel 그대로라 기존 수정 창이 열려요.
// opts: {day:'YYYY-MM-DD', week:[그 주 전체 일정], list:[그날 일정], sel}
export function dayTimelineHTML(o) {
  const base = Date.parse(o.day + 'T00:00:00Z'), ws = weekStart(base), todayK = dayStart(Date.now() + KST);
  let strip = '<div class="tl-strip" role="group" aria-label="날짜">';
  for (let d = 0; d < 7; d++) {
    const ds = ws + d * DAY, dt = new Date(ds), has = o.week.some(e => dayStart(e.start) === ds);
    strip += '<div class="tl-d' + (ds === base ? ' on' : '') + (ds === todayK ? ' today' : '') + '" data-day="' + dt.toISOString().slice(0, 10) + '" role="button" tabindex="0">' + WD[dt.getUTCDay()] + '<b>' + dt.getUTCDate() + '</b><i' + (has ? ' class="has"' : '') + '></i></div>';
  }
  strip += '</div>';
  const L = o.list.slice().sort((a, b) => a.start - b.start);
  if (!L.length) return strip + '<div class="tl-empty">이 날은 일정이 없어요</div>';
  return strip + '<div class="tl">' + L.map(e => {
    const cat = e.cat || 'pt', lab = e.conf === false ? '확인 필요' : (CATN[cat] || ''), st = e.status === 'noshow' ? ' ns' : e.status === 'cancel' ? ' cx' : '', sub = [lab, e.gone ? '구글에 없음' : '', e.member && PAID(cat) && e.member !== e.title ? e.member : ''].filter(Boolean).join(' · ');
    return '<div class="tl-it"><span class="tl-tm">' + esc(hm(e.start)) + '</span><button type="button" class="tl-bx k-' + cat + st + (e.gone ? ' gone' : '') + (o.sel === e.id ? ' sel' : '') + (e.conf === false ? ' unc' : '') + '" data-sel="' + esc(e.id) + '"><b>' + esc(e.title || '(제목 없음)') + '</b><small>' + esc(hm(e.start) + '–' + hm(e.end) + (sub ? ' · ' + sub : '')) + '</small>' + mkHTML(e.mk, false) + '</button></div>';
  }).join('') + '</div>';
}
