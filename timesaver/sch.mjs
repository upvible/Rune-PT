// 스케줄러 화면: 월간·주간·일별 전환, 일정 수정, 룬PT·WLP 가져오기, 다른 선생님의 일일 스케줄(시간 블록만).
// 저장은 lib/cellstore.mjs(브라우저/서버 어댑터)에 맡긴다. 이 파일은 화면과 이벤트만 다룬다.
import { DAY, KST, WD, esc, hm } from './lib/core.mjs';
import { weekGridHTML, monthGridHTML, monthDotsHTML, weekStart } from './ui/calendar.mjs';
import { KINDS, STATUSES, hmOf, parseHM, dayMs, dayOf, addDays, fromRune, fromWlp, mergeEvents, onlyNew, nameSuggestions, applyEdit, newEvent, submitState, isPaidKind } from './lib/cell.mjs';
import { cellLocal, cellServer, cellLink, readRune, readWlp } from './lib/cellstore.mjs';
import { ic } from './ui/icons.mjs';
import { normalizeFeedUrl } from './lib/feed.mjs';
import { feedApi, runSync } from './lib/feedstore.mjs';

const today = () => dayOf(Date.now() + KST);
const mobile = () => typeof matchMedia === 'function' && matchMedia('(max-width:640px)').matches;
const kindName = k => (KINDS.find(x => x[0] === k) || [k, k])[1];
const SUB_TXT = { done: '제출됨', due: '곧 제출', wait: '입력 중 · 3시간 뒤 자동 제출' };
const label = (mode, day) => {
  const d = new Date(dayMs(day));
  if (mode === 'month') return d.getUTCFullYear() + '년 ' + (d.getUTCMonth() + 1) + '월';
  if (mode === 'day') return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 (' + WD[d.getUTCDay()] + ')';
  const ws = weekStart(dayMs(day)), we = ws + 6 * DAY, a = new Date(ws), b = new Date(we);
  return (a.getUTCMonth() + 1) + '/' + a.getUTCDate() + ' ~ ' + (b.getUTCMonth() + 1) + '/' + b.getUTCDate();
};
const view = e => { const b = dayMs(e.day); return { id: e.id, title: e.title || e.member || '(제목 없음)', start: b + e.startMin * 6e4, end: b + e.endMin * 6e4, cat: e.kind, member: e.member, status: e.status === 'planned' || e.status === 'done' ? 'done' : e.status, conf: true }; };

export function createScheduler(ctx) {
  const { $, getSb, getLink, note, mergeNames, getDB, touch, useForSettle } = ctx;
  const SC = { open: false, mode: 'week', day: today(), events: [], loaded: false, store: null, err: '', sel: null, form: null, imp: null, feed: null, busyOn: false, busy: [], staff: {}, center: false, viewOwner: null, busyDay: null };
  const readOnly = () => !!SC.viewOwner;
  const own = () => SC.events;

  async function ensure() {
    if (SC.loaded) return;
    const s = getSb(), lk = getLink && getLink(); let store = null;
    if (lk) {
      try { const l = cellLink(lk.sb, lk.token); await l.autoSubmit(); SC.events = await l.all(); store = l; }
      catch (e) { SC.err = '링크가 올바르지 않거나 꺼졌어요 · 센터에서 새 링크를 받아 주세요'; store = null; }
    }
    if (!store && s) {
      try {
        const srv = cellServer(s.sb, s.uid); await srv.autoSubmit(); SC.events = await srv.all(); store = srv;
        try { const c = await s.sb.rpc('wlp_is_center'); SC.center = !c.error && c.data === true; } catch (e) { /* 센터 권한 확인 실패는 무시 */ }
        try { const r = await s.sb.rpc('wlp_sched_staff'); (r.data || []).forEach(x => { SC.staff[x.user_id] = x.name; }); } catch (e) { /* 이름을 못 읽어도 시간 블록은 보인다 */ }
      } catch (e) { SC.err = '공통 셀 테이블이 아직 없어요 · 이 기기에만 저장 (schema-2.sql 실행 필요)'; store = null; }
    }
    if (!store) { store = cellLocal(window.localStorage); await store.autoSubmit(); SC.events = await store.all(); }
    SC.store = store; SC.loaded = true;
  }
  async function reload() { SC.events = await SC.store.all(); }

  // 보고 있는 기간(월·주·일)의 완료된 PT·OT 수
  function summary() {
    const base = dayMs(SC.day), t = dayMs(today());
    let from, to, label;
    if (SC.mode === 'month') { const d = new Date(base); from = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1); to = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1); label = t >= from && t < to ? '이번 달' : (d.getUTCMonth() + 1) + '월'; }
    else if (SC.mode === 'week') { from = weekStart(base); to = from + 7 * DAY; label = t >= from && t < to ? '이번 주' : label0(from) + ' 주'; }
    else { from = base; to = base + DAY; label = base === t ? '오늘' : label0(base); }
    let pt = 0, ot = 0;
    own().forEach(e => { const b = dayMs(e.day); if (b < from || b >= to || e.status !== 'done') return; if (e.kind === 'pt') pt++; else if (e.kind === 'ot') ot++; });
    return { label, pt, ot };
  }
  const label0 = ms => { const d = new Date(ms); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate(); };

  /* ---------- 그리기 ---------- */
  function calendar() {
    const base = dayMs(SC.day), V = own().map(view);
    if (SC.mode === 'month') {
      const d = new Date(base), rs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), re = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
      if (mobile()) {
        const list = V.filter(e => e.start >= rs - 7 * DAY && e.start < re + 7 * DAY), ds = dayMs(SC.day), L = V.filter(e => e.start >= ds && e.start < ds + DAY).sort((a, b) => a.start - b.start);
        return '<div class="scroll" style="padding:1px">' + monthDotsHTML({ rs, re, list, day: SC.day }) + '</div><div class="dlist"><div class="bar" style="margin:10px 2px 6px"><b>' + label('day', SC.day) + '</b><span class="muted">' + L.length + '건</span></div>'
          + (L.length ? L.map(e => '<button type="button" class="li k-' + e.cat + (SC.sel === e.id ? ' sel' : '') + '" data-sel="' + esc(e.id) + '"><b>' + hm(e.start) + '–' + hm(e.end) + '</b><span>' + esc(e.title) + '</span><small>' + esc(kindName(e.cat)) + '</small></button>').join('') : '<span class="muted" style="margin:0 2px">일정이 없어요</span>') + '</div>';
      }
      return '<div class="scroll" style="padding:1px">' + monthGridHTML({ rs, re, list: V.filter(e => e.start >= rs - 7 * DAY && e.start < re + 7 * DAY), sel: SC.sel }) + '</div>';
    }
    if (SC.mode === 'day') { const L = V.filter(e => e.start >= base && e.start < base + DAY); return '<div class="scroll">' + weekGridHTML({ wk: base, all: L, list: L, rs: base, re: base + DAY, sel: SC.sel, days: 1 }) + '</div>'; }
    const wk = weekStart(base), L = V.filter(e => e.start >= wk && e.start < wk + 7 * DAY);
    return '<div class="scroll">' + weekGridHTML({ wk, all: L, list: L, rs: wk, re: wk + 7 * DAY, sel: SC.sel }) + '</div>';
  }
  const opt = (list, cur) => list.map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('');
  function formHTML() {
    const f = SC.form; if (!f) return '';
    const e = f.ev, ro = readOnly() ? ' disabled' : '', n = e.note || {};
    const sub = f.isNew ? '' : '<span class="sub ' + submitState(e, Date.now()) + '">' + SUB_TXT[submitState(e, Date.now())] + (e.rev > 1 ? ' · 수정 ' + (e.rev - 1) + '회' : '') + '</span>';
    return '<button type="button" class="scrim" data-sch="close" aria-label="닫기"></button><div class="card sheet" style="background:var(--bg)"><div class="bar" style="margin-bottom:8px"><b>' + (f.isNew ? '새 일정' : esc(e.title || e.member || '일정')) + '</b><span class="sp"></span>' + sub + '</div><div class="form">'
      + '<label class="v full">1. 수업 내용<textarea id="sf-memo" rows="4"' + ro + '>' + esc(n.memo || '') + '</textarea></label>'
      + '<label class="v full">2. 과제<textarea id="sf-task" rows="3"' + ro + '>' + esc(n.task || '') + '</textarea></label>'
      + '<label class="v full">3. 다음 도전<textarea id="sf-next" rows="3"' + ro + '>' + esc(n.next || '') + '</textarea></label></div>'
      + '<details class="info"' + (f.isNew ? ' open' : '') + '><summary>일정 정보 · ' + esc(e.day.slice(5).replace('-', '/') + ' ' + hmOf(e.startMin) + '–' + hmOf(e.endMin === 1440 ? 1439 : e.endMin) + ' ' + kindName(e.kind)) + '</summary><div class="form" style="margin-top:8px">'
      + '<label class="v">날짜<input type="date" id="sf-day" value="' + esc(e.day) + '"' + ro + '></label>'
      + '<label class="v">종류<select id="sf-kind"' + ro + '>' + opt(KINDS, e.kind) + '</select></label>'
      + '<label class="v">시작<input type="time" id="sf-start" value="' + hmOf(e.startMin) + '"' + ro + '></label>'
      + '<label class="v">종료<input type="time" id="sf-end" value="' + hmOf(e.endMin === 1440 ? 1439 : e.endMin) + '"' + ro + '></label>'
      + '<label class="v">회원<input type="text" id="sf-member" list="dl-members" value="' + esc(e.member) + '"' + ro + '></label>'
      + '<label class="v">상태<select id="sf-status"' + ro + '>' + opt(STATUSES, e.status) + '</select></label>'
      + '<label class="v full">제목<input type="text" id="sf-title" value="' + esc(e.title) + '"' + ro + '></label></div></details>'
      + '<div class="bar" style="margin-top:10px;gap:8px">' + (readOnly() ? '' : '<button type="button" class="pri" data-sch="save">' + ic('check') + '저장</button>' + (f.isNew ? '' : '<button type="button" class="sm" data-sch="del">삭제</button>'))
      + '<button type="button" class="sm" data-sch="close">' + ic('x', 14) + '닫기</button></div></div>';
  }
  function busyHTML() {
    if (!SC.busyOn) return '';
    const day = SC.day, rows = SC.busy.filter(b => String(b.day).slice(0, 10) === day), by = {};
    rows.forEach(b => (by[b.owner_id] || (by[b.owner_id] = [])).push(b));
    const H0 = 360, H1 = 1380, pct = m => Math.max(0, Math.min(100, (m - H0) / (H1 - H0) * 100));
    const ids = Object.keys(SC.staff).length ? Object.keys(SC.staff) : Object.keys(by);
    const line = id => '<div class="busy"><span>' + esc(SC.staff[id] || '선생님 ' + (ids.indexOf(id) + 1)) + '</span><div class="strip2">' + (by[id] || []).map(b => '<i title="' + hmOf(b.start_min) + '–' + hmOf(b.end_min) + '" style="left:' + pct(b.start_min) + '%;width:' + Math.max(1.5, pct(b.end_min) - pct(b.start_min)) + '%"></i>').join('') + '</div></div>';
    return '<div class="card" style="background:var(--bg);margin-top:10px"><div class="bar" style="margin-bottom:8px"><b>선생님 일일 스케줄</b><span class="sp"></span><span class="muted">06–23시 · 수업 중인 시간</span></div><div style="display:flex;flex-direction:column;gap:6px">'
      + (ids.length ? ids.map(line).join('') : '<span class="muted">불러온 스케줄이 없어요</span>') + '</div></div>';
  }
  function importHTML() {
    const I = SC.imp; if (!I) return '';
    let h = '<div class="card" style="background:var(--bg)"><div class="bar" style="margin-bottom:8px"><b>룬PT·WLP 가져오기</b><span class="sp"></span><button type="button" class="sm" data-sch="impx">' + ic('x', 14) + '닫기</button></div>';
    if (I.busy) return h + '<span class="muted">읽는 중</span></div>';
    if (I.err) return h + '<div class="msg err">' + ic('alert') + '<span>' + esc(I.err) + '</span></div></div>';
    h += '<div class="bar" style="gap:6px;margin-bottom:8px"><span class="badge c-pt">룬PT ' + I.rune + '</span><span class="badge c-ot">WLP ' + I.wlp + '</span><span class="badge c-other">겹침 ' + I.merged + '</span><span class="badge c-sv">새로 ' + I.fresh.length + '</span>' + (I.skipped ? '<span class="badge c-warn">시간 없음 ' + I.skipped + '</span>' : '') + '</div>'
      + '<button type="button" class="pri" data-sch="impgo"' + (I.fresh.length ? '' : ' disabled') + '>' + ic('download') + '가져오기</button></div>';
    return h;
  }
  function feedHTML() {
    const F = SC.feed; if (!F) return '';
    let h = '<div class="card" style="background:var(--bg)"><div class="bar" style="margin-bottom:8px"><b>내 캘린더 연결</b><span class="sp"></span><button type="button" class="sm" data-sch="feedx">' + ic('x', 14) + '닫기</button></div>';
    if (F.busy) return h + '<span class="muted">' + esc(F.busy) + '</span></div>';
    if (F.err) h += '<div class="msg err" style="margin-bottom:8px">' + ic('alert') + '<span>' + esc(F.err) + '</span></div>';
    if (F.ok) h += '<div class="msg" style="margin-bottom:8px">' + ic('check') + '<span>' + esc(F.ok) + '</span></div>';
    if (F.info) {
      h += '<div class="bar" style="gap:6px;margin-bottom:8px"><span class="badge c-pt">연결됨 ' + esc(F.info.host) + '</span><span class="muted">' + (F.info.last_sync ? '마지막 ' + esc(String(F.info.last_sync).slice(5, 16).replace('T', ' ')) : '아직 가져오지 않았어요') + '</span></div>'
        + '<div class="bar" style="gap:6px"><button type="button" class="pri" data-sch="feedsync">' + ic('download') + '지금 가져오기</button><button type="button" class="sm" data-sch="feedoff">연결 끊기</button></div>';
    } else {
      h += '<label class="v full">캘린더 공유 주소(ICS)<input type="url" id="feed-url" placeholder="https://calendar.google.com/…/basic.ics" autocomplete="off"></label>'
        + '<div class="bar" style="margin-top:8px"><button type="button" class="pri" data-sch="feedon">' + ic('check') + '연결</button></div>';
    }
    return h + '</div>';
  }
  function feedCtx() { const l = getLink && getLink(), s = getSb(); return l ? { sb: l.sb, token: l.token } : s ? { sb: s.sb, token: null } : null; }
  async function feedOpen() {
    const c = feedCtx(); SC.feed = { busy: '확인하는 중' }; draw();
    if (!c) { SC.feed = { err: '전용 링크나 로그인으로 열면 쓸 수 있어요' }; draw(); return; }
    try { SC.feed = { info: await feedApi(c.sb, c.token).get() }; } catch (e) { SC.feed = { err: '확인하지 못했어요 · schema-5 설정이 필요할 수 있어요' }; }
    draw();
  }
  async function feedSync(msg) {
    const c = feedCtx(); if (!c) return;
    const info = SC.feed && SC.feed.info; SC.feed = { info, busy: '가져오는 중' }; draw();
    try {
      const r = await runSync(feedApi(c.sb, c.token), SC.store, SC.events, today());
      await reload(); const f = feedApi(c.sb, c.token);
      SC.feed = { info: await f.get(), ok: (msg || '') + '새 일정 ' + r.add + ' · 변경 ' + r.update + ' · 취소 ' + r.cancel };
    } catch (e) { SC.feed = { info, err: String((e && e.message) || '가져오지 못했어요') }; }
    draw();
  }
  async function feedOn() {
    const c = feedCtx(), el = $('feed-url'), v = normalizeFeedUrl(el && el.value);
    if (!c) return; if (!v.ok) { SC.feed = { err: v.error }; draw(); return; }
    try { await feedApi(c.sb, c.token).set(v.url); SC.feed = { info: await feedApi(c.sb, c.token).get() }; } catch (e) { SC.feed = { err: String((e && e.message) || '연결하지 못했어요') }; draw(); return; }
    await feedSync('연결했어요 · ');
  }
  async function feedOff() {
    const c = feedCtx(); if (!c || !window.confirm('연결을 끊을까요? 가져온 일정은 그대로 남아요.')) return;
    try { await feedApi(c.sb, c.token).clear(); SC.feed = { info: null, ok: '연결을 끊었어요' }; } catch (e) { SC.feed = { err: '끊지 못했어요' }; }
    draw();
  }
  function suggestHTML() {
    const names = own().filter(e => isPaidKind(e.kind) && e.member).map(e => e.member), DB = getDB();
    const L = nameSuggestions(names, (DB.cfg.apart || []), DB.alias).slice(0, 30); if (!L.length) return '';
    return '<details style="margin-top:10px"><summary>같은 사람인가요? <span class="cnt">' + L.length + '</span></summary><div style="display:flex;flex-direction:column;gap:6px;margin-top:8px">'
      + L.map((s, i) => '<div class="bar" style="gap:8px"><b>' + esc(s.a) + '</b> <span class="muted">' + s.na + '</span> ↔ <b>' + esc(s.b) + '</b> <span class="muted">' + s.nb + '</span><span class="badge c-warn">' + s.why + '</span><span class="sp"></span>'
        + '<button type="button" class="sm" data-sch="join" data-i="' + i + '">' + ic('merge', 14) + '합치기</button><button type="button" class="sm" data-sch="apart" data-i="' + i + '">분리</button></div>').join('') + '</div></details>';
  }
  SC.sug = () => { const DB = getDB(); return nameSuggestions(own().filter(e => isPaidKind(e.kind) && e.member).map(e => e.member), DB.cfg.apart || [], DB.alias).slice(0, 30); };

  function draw() {
    const box = $('sch'); box.hidden = !SC.open; if (!SC.open) return;
    if (!SC.loaded) { box.innerHTML = '<span class="muted">불러오는 중</span>'; return; }
    const sum = summary();
    const ro = readOnly(), canImp = !!getSb(), owner = SC.center && Object.keys(SC.staff).length ? '<label class="v own" style="flex-direction:row;align-items:center;gap:6px">선생님<select id="sch-owner"><option value="">내 셀</option>' + Object.entries(SC.staff).filter(([id]) => id !== (getSb() || {}).uid).map(([id, n]) => '<option value="' + id + '"' + (SC.viewOwner === id ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select></label>' : '';
    const bBusy = cls => '<button type="button" class="' + cls + (SC.busyOn ? ' pri' : '') + '" data-sch="busy">' + ic('calendar', 14) + '선생님 스케줄</button>', bSettle = '<button type="button" class="pri" data-sch="settle">' + ic('check') + '정산에 사용</button>';
    let h = '<div class="sch-top"><h2 style="margin:0">스케줄러</h2>'
      + '<div class="seg" role="group" aria-label="보기">' + [['month', '월'], ['week', '주'], ['day', '일']].map(([m, l]) => '<button type="button" data-sch="mode" data-m="' + m + '" class="' + (SC.mode === m ? 'on' : '') + '">' + l + '</button>').join('') + '</div>'
      + '<div class="sch-nav"><button type="button" class="sm" data-sch="prev" aria-label="이전">‹</button><b class="lbl">' + label(SC.mode, SC.day) + '</b><button type="button" class="sm" data-sch="next" aria-label="다음">›</button><button type="button" class="sm" data-sch="today">오늘</button></div>'
      + owner + '<span class="sp"></span>'
      + '<div class="dsk">' + (ro ? '' : '<button type="button" class="sm" data-sch="new">' + ic('plus', 14) + '새 일정</button>' + (canImp ? '<button type="button" class="sm" data-sch="imp">' + ic('download', 14) + '가져오기</button>' : '')) + (ro ? '' : '<button type="button" class="sm" data-sch="feed">' + ic('calendar', 14) + '캘린더 연결</button>') + bBusy('sm') + bSettle + '</div>'
      + '<details class="menu mob"><summary aria-label="더 보기">' + ic('more', 18) + '</summary><div class="menu-p">' + (ro || !canImp ? '' : '<button type="button" data-sch="imp">' + ic('download', 14) + '가져오기</button>') + (ro ? '' : '<button type="button" data-sch="feed">' + ic('calendar', 14) + '캘린더 연결</button>') + bBusy('') + bSettle + '</div></details></div>'
      + '<div class="bar" style="gap:6px;margin-bottom:8px"><b>' + sum.label + '</b><span class="badge c-pt">PT 완료 ' + sum.pt + '</span><span class="badge c-ot">OT 완료 ' + sum.ot + '</span>'
      + '<span class="muted">' + (SC.store.kind === 'link' ? '내 링크로 연결됨' : SC.store.kind === 'server' ? '공통 셀(서버)' : '이 기기에만 저장') + '</span></div>'
      + (SC.err ? '<div class="msg warn" style="margin-bottom:8px">' + ic('alert') + '<span>' + esc(SC.err) + '</span></div>' : '')
      + '<div class="wk-wrap"><div>' + calendar() + suggestHTML() + '</div><div class="wk-p">' + importHTML() + feedHTML() + formHTML() + busyHTML() + '</div></div>'
      + (!ro && !SC.form ? '<button type="button" class="fab" data-sch="new" aria-label="새 일정">' + ic('plus', 24) + '</button>' : '');
    box.innerHTML = h;
  }

  /* ---------- 동작 ---------- */
  const step = n => {
    const d = new Date(dayMs(SC.day));
    if (SC.mode === 'month') { d.setUTCMonth(d.getUTCMonth() + n, 1); SC.day = dayOf(d.getTime()); } else SC.day = addDays(SC.day, n * (SC.mode === 'week' ? 7 : 1));
  };
  const openForm = (ev, isNew) => { SC.form = { ev: JSON.parse(JSON.stringify(ev)), isNew: !!isNew }; SC.sel = isNew ? null : ev.id; };
  async function loadBusy() { try { const d = new Date(dayMs(SC.day)); SC.busy = SC.store.kind !== 'local' ? await SC.store.busy(SC.day, SC.day) : []; } catch (e) { SC.busy = []; SC.err = '다른 선생님 스케줄을 불러오지 못했어요'; } }
  function readForm() {
    const f = SC.form, g = id => { const el = document.getElementById(id); return el ? el.value : ''; };
    const st = parseHM(g('sf-start')), en = parseHM(g('sf-end'));
    if (st == null) { note('시작 시각을 확인해 주세요', 1); return null; }
    const memo = g('sf-memo').trim(), task = g('sf-task').trim(), nx = g('sf-next').trim();
    const note0 = { memo, task, next: nx }; Object.keys(note0).forEach(k => { if (!note0[k]) delete note0[k]; });
    return { day: g('sf-day') || f.ev.day, startMin: st, endMin: en != null && en > st ? en : undefined, kind: g('sf-kind'), status: g('sf-status'), member: g('sf-member').trim(), title: g('sf-title').trim(), note: note0 };
  }
  async function save() {
    const p = readForm(); if (!p) return;
    const f = SC.form, cur = f.ev;
    let ev;
    if (f.isNew) ev = newEvent(Object.assign({}, p, { startMin: p.startMin, endMin: p.endMin }));
    else {
      const patch = Object.assign({}, p), memoNote = p.note; delete patch.note;
      if (patch.endMin === cur.endMin || (cur.endMin === 1440 && patch.endMin === 1439)) delete patch.endMin; // 시작만 옮기면 수업 길이는 그대로
      if (patch.endMin == null) delete patch.endMin;
      if (patch.kind === cur.kind) delete patch.kind;                                                          // 종류를 건드리지 않았으면 추정 그대로
      ev = applyEdit(cur, patch); ev.note = memoNote;                                                           // 지운 칸은 비우기
    }
    if (!ev.title) ev.title = ev.member || '';
    try { await SC.store.upsert([ev]); await reload(); SC.form = null; SC.sel = ev.id; note('저장했어요'); } catch (e) { note('저장하지 못했어요', 1); }
    draw();
  }
  async function doImport() {
    const I = SC.imp, s = getSb(); if (!I || !s) return;
    try { await SC.store.upsert(I.fresh); await reload(); note('일정 ' + I.fresh.length + '건을 가져왔어요'); SC.imp = null; } catch (e) { note('가져오지 못했어요', 1); }
    draw();
  }
  async function startImport() {
    const s = getSb(); SC.imp = { busy: true }; draw();
    if (!s) { SC.imp = { err: '룬PT에 로그인하면 가져올 수 있어요' }; draw(); return; }
    try {
      const [rr, wr] = await Promise.all([readRune(s.sb, s.uid), readWlp(s.sb, s.uid).catch(() => [])]);
      const r = fromRune(rr), w = fromWlp(wr), m = mergeEvents([...r.events, ...w]);
      SC.imp = { rune: r.events.length, wlp: w.length, merged: m.merged, skipped: r.skipped, fresh: onlyNew(m.events, SC.events) };
    } catch (e) { SC.imp = { err: '읽지 못했어요 · 로그인 상태를 확인해 주세요' }; }
    draw();
  }

  async function click(b) {
    const d = b.dataset;
    if (d.sel) { const e = own().find(x => x.id === d.sel); if (e) { openForm(e, false); draw(); } return true; }
    if (!d.sch) return false;
    const a = d.sch;
    if (a === 'mode') { SC.mode = d.m; draw(); }
    else if (a === 'prev') { step(-1); draw(); if (SC.busyOn) { await loadBusy(); draw(); } }
    else if (a === 'next') { step(1); draw(); if (SC.busyOn) { await loadBusy(); draw(); } }
    else if (a === 'today') { SC.day = today(); draw(); if (SC.busyOn) { await loadBusy(); draw(); } }
    else if (a === 'new') { openForm(newEvent({ day: SC.mode === 'month' && !mobile() ? today() : SC.day, startMin: 540 }), true); draw(); }
    else if (a === 'save') await save();
    else if (a === 'del') { const f = SC.form; if (f && window.confirm('이 일정을 지울까요?')) { try { await SC.store.remove(f.ev.id); await reload(); SC.form = null; SC.sel = null; note('지웠어요'); } catch (e) { note('지우지 못했어요', 1); } draw(); } }
    else if (a === 'close') { SC.form = null; SC.sel = null; draw(); }
    else if (a === 'imp') await startImport();
    else if (a === 'feed') await feedOpen();
    else if (a === 'feedx') { SC.feed = null; draw(); }
    else if (a === 'feedon') await feedOn();
    else if (a === 'feedsync') await feedSync('');
    else if (a === 'feedoff') await feedOff();
    else if (a === 'impx') { SC.imp = null; draw(); }
    else if (a === 'impgo') await doImport();
    else if (a === 'busy') { SC.busyOn = !SC.busyOn; if (SC.busyOn) await loadBusy(); draw(); }
    else if (a === 'settle') { useForSettle(own()); }
    else if (a === 'join' || a === 'apart') {
      const s = SC.sug()[+d.i]; if (!s) return true;
      if (a === 'join') { const [from, to] = s.na <= s.nb ? [s.a, s.b] : [s.b, s.a]; if (mergeNames(from, to)) note(from + ' → ' + to + ' 합쳤어요'); }
      else { const DB = getDB(); (DB.cfg.apart || (DB.cfg.apart = [])).push([s.a, s.b].sort().join('|')); touch('cfg'); }
      draw();
    }
    return true;
  }
  async function dayClick(el) { const day = el.dataset.day; if (!day) return false; SC.day = day; if (!(SC.mode === 'month' && mobile())) SC.mode = 'day'; SC.form = null; SC.sel = null; draw(); if (SC.busyOn) { await loadBusy(); draw(); } return true; }
  async function change(t) {
    if (t.id === 'sch-owner') {
      SC.viewOwner = t.value || null; SC.form = null; SC.sel = null;
      try { SC.events = SC.viewOwner ? await SC.store.listOf(SC.viewOwner) : await SC.store.all(); } catch (e) { note('불러오지 못했어요', 1); }
      draw(); return true;
    }
    return false;
  }
  if (typeof matchMedia === 'function') { let was = mobile(); matchMedia('(max-width:640px)').addEventListener('change', () => { if (was !== mobile()) { was = mobile(); draw(); } }); }
  async function autoFeed() {
    const c = feedCtx(); if (!c || !SC.store || SC.store.kind === 'local' || SC.autoFed) return; SC.autoFed = true;
    try {
      const i = await feedApi(c.sb, c.token).get();
      if (i && (!i.last_sync || Date.now() - Date.parse(i.last_sync) > 6 * 36e5)) { await runSync(feedApi(c.sb, c.token), SC.store, SC.events, today()); await reload(); draw(); }
    } catch (e) { /* 조용히 건너뜀: 설정 전이거나 주소 오류 */ }
  }
  // 좌우로 밀면 다음·이전 기간(월·주·일)으로 넘어간다
  const box0 = $('sch');
  if (box0 && box0.addEventListener) {
    let tx = null;
    box0.addEventListener('touchstart', e => { if (e.touches.length !== 1 || e.target.closest('.sheet,input,textarea,select,.menu')) { tx = null; return; } const t = e.touches[0]; tx = { x: t.clientX, y: t.clientY, t: Date.now() }; }, { passive: true });
    box0.addEventListener('touchend', async e => {
      if (!tx) return; const t = e.changedTouches[0], dx = t.clientX - tx.x, dy = t.clientY - tx.y, ok = Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && Date.now() - tx.t < 700; tx = null;
      if (!ok || SC.form) return; step(dx < 0 ? 1 : -1); SC.sel = null; draw(); if (SC.busyOn) { await loadBusy(); draw(); }
    }, { passive: true });
  }
  async function openPanel() { SC.open = !SC.open; if (SC.open && !SC.loaded) { draw(); await ensure(); } draw(); if (SC.open) autoFeed(); }
  return { SC, draw, click, dayClick, change, openPanel, ensure, events: own };
}
