// 스케줄러 화면: 월간·주간·일별 전환, 일정 수정, 룬PT·WLP 가져오기, 다른 선생님의 일일 스케줄(시간 블록만).
// 저장은 lib/cellstore.mjs(브라우저/서버 어댑터)에 맡긴다. 이 파일은 화면과 이벤트만 다룬다.
import { DAY, KST, WD, esc, hm } from './lib/core.mjs';
import { weekGridHTML, monthGridHTML, monthDotsHTML, weekStart, dayTimelineHTML } from './ui/calendar.mjs?v=46';
import { KINDS, STATUSES, CAT_CHIPS, catOf, catPatch, hmOf, parseHM, dayMs, dayOf, addDays, fromRune, fromWlp, mergeEvents, onlyNew, nameSuggestions, applyEdit, newEvent, submitState, isPaidKind } from './lib/cell.mjs';
import { cellLocal, cellServer, cellLink, readRune, readWlp } from './lib/cellstore.mjs';
import { ic } from './ui/icons.mjs';
import { planBatch, undoPlan } from './lib/pend.mjs?v=46';
import { buildMarks, marksOf } from './lib/signs.mjs?v=46';
import { decide, livePeople, hasPass, similarOf } from './lib/people-match.mjs?v=46';
import { HOURPX } from './ui/calendar.mjs?v=46';
import { HOLD_MS, SNAP_MIN, dropTarget, sameSpot, edgeScroll } from './lib/drag.mjs';
import { normalizeFeedUrl, guessKind, sigOf } from './lib/feed.mjs';
import { feedApi, runSync } from './lib/feedstore.mjs?v=46';

const today = () => dayOf(Date.now() + KST);
const mobile = () => typeof matchMedia === 'function' && matchMedia('(max-width:640px)').matches;
const kindName = k => (KINDS.find(x => x[0] === k) || CAT_CHIPS.find(x => x[0] === k) || [k, k])[1];
const MODE_KEY = 'ts_sch_mode';
const savedMode = () => { try { const m = window.localStorage.getItem(MODE_KEY); return m === 'month' || m === 'week' || m === 'day' ? m : 'day'; } catch (e) { return 'day'; } };
const SUB_TXT = { done: '제출됨', due: '곧 제출', wait: '입력 중 · 3시간 뒤 자동 제출' };
const label = (mode, day) => {
  const d = new Date(dayMs(day));
  if (mode === 'month') return d.getUTCFullYear() + '년 ' + (d.getUTCMonth() + 1) + '월';
  if (mode === 'day') return (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 (' + WD[d.getUTCDay()] + ')';
  const ws = weekStart(dayMs(day)), we = ws + 6 * DAY, a = new Date(ws), b = new Date(we);
  return (a.getUTCMonth() + 1) + '/' + a.getUTCDate() + ' ~ ' + (b.getUTCMonth() + 1) + '/' + b.getUTCDate();
};
const view = e => { const b = dayMs(e.day); return { id: e.id, title: (isPaidKind(e.kind) && e.member) || e.title || '(제목 없음)', start: b + e.startMin * 6e4, end: b + e.endMin * 6e4, cat: catOf(e), member: e.member, status: e.status === 'planned' || e.status === 'done' ? 'done' : e.status, gone: !!(e.note && e.note._gone && e.status === 'planned'), conf: !(e.source === 'ics' && !e.kindSure && isPaidKind(e.kind)) }; };

export function createScheduler(ctx) {
  const { $, getSb, getLink, note, mergeNames, getDB, touch, useForSettle } = ctx;
  const SC = { open: false, mode: savedMode(), day: today(), events: [], loaded: false, store: null, err: '', sel: null, form: null, imp: null, feed: null, busyOn: false, busy: [], staff: {}, center: false, viewOwner: null, busyDay: null, people: null, info: null, syncing: false, lastAuto: 0 };
  const readOnly = () => !!SC.viewOwner;
  const own = () => SC.events;

  let loading = null;
  function ensure() {   // 동시에 여러 번 불러도 한 번만 읽어요
    if (SC.loaded) return Promise.resolve();
    return loading || (loading = load().finally(() => { loading = null; }));
  }
  async function load() {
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
    loadPeople().then(autoResolve);   // 회원 목록은 따로 불러와요 (화면을 먼저 보여 주려고 기다리지 않아요)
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
    const base = dayMs(SC.day), V = own().map(e => { const v = view(e); v.mk = marksOf(SC.marks, e); return v; });
    if (SC.mode === 'month') {
      const d = new Date(base), rs = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1), re = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
      if (mobile()) {
        const list = V.filter(e => e.start >= rs - 7 * DAY && e.start < re + 7 * DAY), ds = dayMs(SC.day), L = V.filter(e => e.start >= ds && e.start < ds + DAY).sort((a, b) => a.start - b.start);
        return '<div class="scroll" style="padding:1px">' + monthDotsHTML({ rs, re, list, day: SC.day }) + '</div><div class="dlist"><div class="bar" style="margin:10px 2px 6px"><b>' + label('day', SC.day) + '</b><span class="muted">' + L.length + '건</span></div>'
          + (L.length ? L.map(e => '<button type="button" class="li k-' + e.cat + (SC.sel === e.id ? ' sel' : '') + '" data-sel="' + esc(e.id) + '"><b>' + hm(e.start) + '–' + hm(e.end) + '</b><span>' + esc(e.title) + '</span><small>' + esc(kindName(e.cat)) + '</small></button>').join('') : '<span class="muted" style="margin:0 2px">일정이 없어요</span>') + '</div>';
      }
      return '<div class="scroll" style="padding:1px">' + monthGridHTML({ rs, re, list: V.filter(e => e.start >= rs - 7 * DAY && e.start < re + 7 * DAY), sel: SC.sel }) + '</div>';
    }
    if (SC.mode === 'day') { const wk = weekStart(base), L = V.filter(e => e.start >= base && e.start < base + DAY); return dayTimelineHTML({ day: SC.day, week: V.filter(e => e.start >= wk && e.start < wk + 7 * DAY), list: L, sel: SC.sel }); }
    const wk = weekStart(base), L = V.filter(e => e.start >= wk && e.start < wk + 7 * DAY);
    return '<div class="scroll">' + weekGridHTML({ wk, all: L, list: L, rs: wk, re: wk + 7 * DAY, sel: SC.sel }) + '</div>';
  }
  /* ---------- 회원 확인 (가져온 일정 → 어느 회원인지) ---------- */
  async function loadPeople() {
    const s = getSb(); if (!s || SC.peopleBusy) return; SC.peopleBusy = true;
    try {
      const [r, l] = await Promise.all([s.sb.from('wlp_people').select('*').eq('owner_id', s.uid), s.sb.from('wlp_lessons').select('person_id,kind,status').eq('staff_id', s.uid).eq('status', '완료').limit(4000)]);
      if (!r.error) {   // 남은 횟수 = 입력한 잔여 − (그 뒤로 완료한 수업 수). 입력한 숫자만 보면 이미 다 쓴 회원도 수업권이 있는 걸로 보여요
        const done = {}; ((l && l.data) || []).forEach(x => { if (x.kind !== 'OT') done[x.person_id] = (done[x.person_id] || 0) + 1; });
        SC.people = (r.data || []).map(p => Object.assign({}, p, { left: p.pass_left == null ? null : Math.max(p.pass_left - Math.max((done[p.id] || 0) - (p.pass_n || 0), 0), 0) }));
      }
    } catch (e) { /* 못 읽으면 카드를 띄우지 않아요 (모두 모르는 사람으로 묻지 않게) */ }
    SC.peopleBusy = false;
  }
  const pendRaw = () => {
    const t = today(), lo = addDays(t, -7), hi = addDays(t, 30);
    return own().filter(e => e.source === 'ics' && e.status === 'planned' && !e.kindSure && isPaidKind(e.kind) && e.day >= lo && e.day <= hi)
      .sort((a, b) => a.day.localeCompare(b.day) || a.startMin - b.startMin).map(e => ({ e, d: decide(e.title, SC.people || []) })).filter(x => x.d.state !== 'none');
  };
  async function autoResolve() {   // 수업권 있는 회원이 딱 한 명이면 물어보지 않고 연결해요
    if (readOnly() || !SC.people || !SC.people.length || !SC.store || SC.store.kind === 'local' || SC.resolving) return; SC.resolving = true;
    try {
      const ups = pendRaw().filter(x => x.d.state === 'auto').map(x => applyEdit(x.e, { kind: x.e.kind, member: x.d.person.name }));
      if (ups.length) { await SC.store.upsert(ups); await reload(); draw(); }
    } catch (e) { /* 다음에 다시 시도 */ }
    SC.resolving = false;
  }
  // ---- 확인이 필요한 일정: 옵션을 고르고 오른쪽 체크박스로 모아서 한 번에 적용 ----
  const PS = () => SC.ps || (SC.ps = { pick: {}, chk: {}, done: {}, undo: null, q: Promise.resolve(), seq: 0 });
  const pendVisible = () => pendRaw().filter(x => x.d.state !== 'auto').slice(0, 6);
  const pendWhen = e => e.day.slice(5).replace('-', '/') + ' ' + hmOf(e.startMin);
  const pendOpts = d => d.state === 'pick'
    ? d.picks.map(p => ({ op: 'p:' + p.id, l: p.name, sub: '수업권 있음 · 잔여 ' + (Number(p.left != null ? p.left : p.pass_left) || 0) + '회' }))
    : d.picks.map(p => ({ op: 'p:' + p.id, l: p.name, sub: '수업권 없음' })).concat([{ op: 'ot', l: 'OT 회원', sub: '' }]);
  const pendLabel = op => {
    if (op === 'ot') return 'OT 회원'; if (op === 'no') return '수업 아님';
    const p = (SC.people || []).find(x => x.id === op.slice(2)); return p ? p.name + ' · ' + (hasPass(p) ? '수업권 있음' : '수업권 없음') : '';
  };
  const pendPatch = (e, op) => {
    if (op === 'ot') return { kind: 'ot', member: decide(e.title, SC.people || []).name };
    if (op === 'no') return { kind: 'other' };
    const p = (SC.people || []).find(x => x.id === op.slice(2));
    return p ? { kind: (p.kind === 'OT' || e.kind === 'ot') ? 'ot' : e.kind === 'sv' ? 'sv' : 'pt', member: p.name } : {};
  };
  const pendPicks = () => { const P = PS(); return pendVisible().filter(x => P.pick[x.e.id] && P.chk[x.e.id]).map(x => ({ id: x.e.id, op: P.pick[x.e.id], patch: pendPatch(x.e, P.pick[x.e.id]), ev: x.e })); };
  function pendHTML() {
    if (readOnly() || !getSb() || !SC.people || !SC.store || SC.store.kind === 'local') return '';
    const P = PS(), all0 = pendRaw().filter(x => x.d.state !== 'auto'), L = all0.slice(0, 6), dn = Object.values(P.done);
    if (!L.length && !dn.length) return '';
    const all = livePeople(SC.people).slice().sort((a, b) => a.name.localeCompare(b.name, 'ko'));
    const opts = cur => '<option value="">회원 직접 고르기</option>' + all.map(p => '<option value="' + esc(p.id) + '"' + (cur === 'p:' + p.id ? ' selected' : '') + '>' + esc(p.name) + (hasPass(p) ? ' (잔여 ' + (Number(p.left != null ? p.left : p.pass_left) || 0) + '회)' : '') + '</option>').join('');
    const rowH = ({ e, d }) => {
      const op = P.pick[e.id], on = !!(op && P.chk[e.id]);
      const q = d.sim ? esc(d.name) + '님은 이 회원인가요? (이름이 조금 달라요)' : d.state === 'pick' || d.picks.length ? esc(d.name) + '님은 누구인가요?' : esc(d.name) + '님은 OT 회원인가요?';
      const chips = pendOpts(d).concat([{ op: 'no', l: '수업 아님', sub: '' }]).map(o => '<button type="button" class="sm pd-c' + (op === o.op ? ' on' : '') + '" data-sch="pk" data-id="' + esc(e.id) + '" data-op="' + esc(o.op) + '" aria-pressed="' + (op === o.op) + '">' + esc(o.l) + (o.sub ? '<small>' + esc(o.sub) + '</small>' : '') + '</button>').join('');
      return '<div class="pend-i pd' + (on ? ' on' : '') + '"><div class="pd-main"><div><b>' + esc(pendWhen(e)) + '</b> <span class="muted">' + esc(e.title) + '</span></div><div class="pend-q">' + q + '</div>'
        + '<div class="bar" style="gap:6px">' + chips + '<select class="pend-sel" data-id="' + esc(e.id) + '" aria-label="회원 직접 고르기">' + opts(op) + '</select></div></div>'
        + '<button type="button" class="pd-ck' + (on ? ' on' : '') + '" data-sch="pck" data-id="' + esc(e.id) + '" aria-pressed="' + on + '" aria-label="' + (op ? (on ? '체크 끄기' : '체크 켜기') : '옵션을 먼저 고르세요') + '"' + (op ? '' : ' disabled') + '>' + ic('check', 20) + '</button></div>';
    };
    const rows = L.map(rowH);
    dn.slice().sort((a, b) => a.idx - b.idx).forEach(x => rows.splice(Math.min(x.idx, rows.length), 0, '<div class="pend-i pd-done">' + ic('check', 18) + '<span><b>' + esc(x.when) + '</b> <span class="muted">' + esc(x.title) + '</span><br><b>' + esc(x.text) + '</b></span></div>'));
    const picks = L.length ? pendPicks() : [], n = picks.length, extra = picks.some(p => p.op === 'no') ? planBatch(own(), picks, applyEdit).extra : 0;
    const head = ic('alert', 14) + '확인이 필요한 일정</b><span class="badge c-warn">' + all0.length + '</span>';
    const line = '<button type="button" class="pend-line" data-sch="popen" aria-haspopup="dialog"><b>' + head + '</button>';   // 목록은 팝업으로
    if (!SC.pendOpen) return line;
    return line + '<button type="button" class="scrim" data-sch="pclose" aria-label="닫기"></button><div class="card sheet pend pend-sheet" role="dialog" aria-label="확인이 필요한 일정"><div class="bar" style="margin-bottom:8px"><b>' + head + '<span class="sp"></span><button type="button" class="sm" data-sch="pclose" aria-label="닫기">' + ic('x', 16) + '</button></div>'
      + rows.join('') + (all0.length > 6 ? '<span class="muted">외 ' + (all0.length - 6) + '개</span>' : '')
      + (P.undo ? '<div class="pend-undo"><span>' + P.undo.n + '개 정했어요</span><button type="button" class="sm" data-sch="pundo">' + ic('undo', 14) + '되돌리기</button></div>' : '')
      + (L.length ? '<div class="pend-foot"><span><b>' + n + '개 선택</b>' + (extra ? '<br><small class="pd-warn">수업 아님은 같은 제목 ' + extra + '개를 함께 바꿔요</small>' : '') + '</span><button type="button" class="pri" data-sch="papply"' + (n ? '' : ' disabled') + '>' + n + '개 적용</button></div>' : '') + '</div>';
  }
  function pendPick(id, op, keep) {   // 옵션 고르기 (저장은 "적용"을 눌러야 해요). 고른 걸 다시 누르면 해제
    const P = PS();
    if (!op || (!keep && P.pick[id] === op)) { delete P.pick[id]; delete P.chk[id]; } else { P.pick[id] = op; P.chk[id] = true; }
    draw();
  }
  function pendTick(id) { const P = PS(); if (!P.pick[id]) return; P.chk[id] = !P.chk[id]; draw(); }
  async function pendApply() {
    const P = PS(), vis = pendVisible(), picks = pendPicks(); if (!picks.length) return;
    const plan = planBatch(own(), picks, applyEdit), batch = ++P.seq, DB = getDB(), ex = DB && DB.cfg ? (DB.cfg.exclude || (DB.cfg.exclude = [])) : null;
    const hadExclude = plan.exclude.filter(k => ex && ex.includes(k)), u = { batch, ids: picks.map(p => p.id), prev: plan.prev, exclude: plan.exclude, hadExclude, alias: [], n: picks.length };
    const wm = new Map(plan.writes.map(e => [e.id, e])); SC.events = own().map(e => wm.get(e.id) || e);   // 바로 화면에 반영하고 저장은 뒤에서 순서대로
    picks.forEach(p => { P.done[p.id] = { id: p.id, batch, idx: vis.findIndex(v => v.e.id === p.id), when: pendWhen(p.ev), title: p.ev.title, text: pendLabel(p.op) }; delete P.pick[p.id]; delete P.chk[p.id]; });
    if (ex) { plan.exclude.forEach(k => { if (!ex.includes(k)) ex.push(k); }); if (plan.exclude.length) touch('cfg'); }
    P.undo = u; draw();
    setTimeout(() => { Object.keys(P.done).forEach(id => { if (P.done[id].batch === batch) delete P.done[id]; }); if (P.undo && P.undo.batch === batch) P.undo = null; draw(); }, 10000);
    P.q = P.q.then(async () => {
      try {
        await SC.store.upsert(plan.writes);
        const sb0 = getSb();
        for (const p of picks) {   // 비슷한 이름(문회숙→문희숙)을 골랐으면 다음부터 그 표기도 이 회원으로 알아봐요
          if (p.op.indexOf('p:') !== 0 || !sb0) continue;
          const pe = (SC.people || []).find(x => x.id === p.op.slice(2)), gn = nameOf0(p.ev.title);
          if (pe && gn && gn !== pe.name && similarOf(gn, [pe]).length && !(pe.aliases || []).includes(gn)) {
            const prevAl = pe.aliases || [], al = prevAl.concat(gn), r0 = await sb0.sb.from('wlp_people').update({ aliases: al, updated_at: new Date().toISOString() }).eq('id', pe.id);
            if (!r0.error) { pe.aliases = al; u.alias.push({ pid: pe.id, prev: prevAl }); }
          }
        }
        window.dispatchEvent(new CustomEvent('ts-synced'));   // 오늘 수업도 다시 읽어요
      } catch (er) {   // 저장하지 못하면 원래대로
        const pm = new Map(plan.prev.map(e => [e.id, e])); SC.events = own().map(e => pm.get(e.id) || e);
        if (ex) plan.exclude.filter(k => !hadExclude.includes(k)).forEach(k => { const i = ex.indexOf(k); if (i >= 0) ex.splice(i, 1); }); if (plan.exclude.length) touch('cfg');
        picks.forEach(p => { delete P.done[p.id]; }); if (P.undo && P.undo.batch === batch) P.undo = null;
        note('저장하지 못해서 원래대로 돌렸어요', 1); draw();
      }
    });
  }
  async function pendUndo() {
    const P = PS(), u = P.undo; if (!u) return; P.undo = null;
    const DB = getDB(), ex = DB && DB.cfg ? (DB.cfg.exclude || (DB.cfg.exclude = [])) : [], up = undoPlan(u, ex);
    const pm = new Map(up.writes.map(e => [e.id, e])); SC.events = own().map(e => pm.get(e.id) || e);
    up.dropExclude.forEach(k => { const i = ex.indexOf(k); if (i >= 0) ex.splice(i, 1); }); if (up.dropExclude.length) touch('cfg');
    u.ids.forEach(id => { delete P.done[id]; }); draw();
    P.q = P.q.then(async () => {
      try {
        await SC.store.upsert(up.writes);
        const sb0 = getSb();
        if (sb0) for (const a of u.alias) { const r0 = await sb0.sb.from('wlp_people').update({ aliases: a.prev, updated_at: new Date().toISOString() }).eq('id', a.pid); if (!r0.error) { const pe = (SC.people || []).find(x => x.id === a.pid); if (pe) pe.aliases = a.prev; } }
        window.dispatchEvent(new CustomEvent('ts-synced')); note('되돌렸어요');
      } catch (er) { note('되돌리지 못했어요', 1); try { await reload(); } catch (e2) { /* 다음에 다시 읽어요 */ } draw(); }
    });
  }
  async function pendDo(id, op) {
    const e = own().find(x => x.id === id); if (!e && op.indexOf('g:') !== 0) return;
    let patch, targets = [e];
    if (op === 'no') {
      patch = { kind: 'other' };
      const k = String(e.title || '').trim().toLowerCase(), DB = getDB();   // 같은 제목은 다음부터 묻지 않아요
      if (k && DB && DB.cfg) { const ex = DB.cfg.exclude || (DB.cfg.exclude = []); if (!ex.includes(k)) { ex.push(k); touch('cfg'); } }
      targets = own().filter(x => x.source === 'ics' && x.status === 'planned' && !x.kindSure && String(x.title || '').trim().toLowerCase() === k);
    } else if (op.indexOf('g:') === 0) {   // 구글에는 있는데 앱에 없는 일정을 직접 넣기
      const it = (SC.gItems || []).find(x => x.key === op.slice(2)); if (!it) return;
      const g = guessKind(it.title, syncNo()), ne = newEvent({ day: it.day, startMin: it.startMin, endMin: it.endMin, title: it.title, kind: g.sure ? 'pt' : g.kind, member: nameOf0(it.title) || '', source: 'ics', srcKey: it.key, kindSure: false, note: { _sig: sigOf(it) } });
      try { await SC.store.upsert([ne]); await reload(); note('넣었어요'); } catch (er) { note('넣지 못했어요: ' + String((er && er.message) || er).slice(0, 50), 1); }
      draw(); return;
    } else if (op === 'lesson') { patch = { kind: 'pt', member: nameOf0(e.title) || e.member || '' };
    } else if (op === 'ot') { patch = { kind: 'ot', member: decide(e.title, SC.people || []).name }; }
    else if (op.indexOf('p:') === 0) {
      const p = (SC.people || []).find(x => x.id === op.slice(2)); if (!p) return;
      patch = { kind: (p.kind === 'OT' || e.kind === 'ot') ? 'ot' : e.kind === 'sv' ? 'sv' : 'pt', member: p.name };
      const gn = nameOf0(e.title), sb0 = getSb();   // 비슷한 이름(문회숙→문희숙)을 골랐으면 다음부터 그 표기도 이 회원으로 알아봐요
      if (gn && gn !== p.name && similarOf(gn, [p]).length && !(p.aliases || []).includes(gn) && sb0) {
        const al = (p.aliases || []).concat(gn), r0 = await sb0.sb.from('wlp_people').update({ aliases: al, updated_at: new Date().toISOString() }).eq('id', p.id);
        if (!r0.error) p.aliases = al;
      }
    } else return;
    try { await SC.store.upsert(targets.map(x => applyEdit(x, patch))); await reload(); note('정했어요'); } catch (er) { note('저장하지 못했어요', 1); }
    draw();
  }
  const nameOf0 = t => decide(t, []).name;
  const syncNo = () => { const DB = getDB(); return (DB && DB.cfg && DB.cfg.exclude) || []; };
  const lastTxt = () => {
    const t = SC.info && SC.info.last_sync && Date.parse(SC.info.last_sync); if (!t) return '';
    const d = new Date(t + KST), p2 = n => String(n).padStart(2, '0'), same = d.toISOString().slice(0, 10) === dayOf(Date.now() + KST);
    return (same ? '' : (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + ' ') + p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes()) + ' 가져옴';
  };
  async function quickSync(force) {   // 구글 캘린더 최신으로 맞추기. 자동은 5분에 한 번만
    const c = feedCtx(); if (SC.syncing) return;
    SC.noFeed = !c ? '로그인 정보를 확인하지 못해 구글 캘린더를 가져오지 못했어요' : !SC.store ? '' : SC.store.kind === 'local' ? '이 기기에만 저장되는 상태라 구글 캘린더를 가져오지 않았어요' : readOnly() ? '보기 전용이라 구글 캘린더를 가져오지 않았어요' : '';
    if (!c || !SC.store || SC.store.kind === 'local' || readOnly()) { window.dispatchEvent(new Event('ts-info')); return; }
    if (!force && Date.now() - SC.lastAuto < 5 * 60e3) return;
    SC.lastAuto = Date.now(); SC.syncing = true; if (force) draw();
    try {
      const api = feedApi(c.sb, c.token), i0 = await api.get();
      if (!i0) { SC.info = null; SC.noFeed = '구글 캘린더가 연결되어 있지 않아요. 그래서 구글에 있는 수업이 앱에 들어오지 않아요'; }
      else {
        SC.noFeed = '';
        const r = await runSync(api, SC.store, SC.events, today(), { no: syncNo() });
        SC.changes = (SC.changes || []).concat(r.changes || []).slice(-60);
        await reload(); SC.info = await api.get(); SC.gItems = r.items; SC.gMeta = r.meta; SC.syncErr = r.failed ? '일정 ' + r.failed + '개를 저장하지 못했어요: ' + r.err : '';
        if (r.add + r.update + r.cancel > 0) window.dispatchEvent(new CustomEvent('ts-synced'));
        if (force) note('가져왔어요 · 새 일정 ' + r.add + ' · 변경 ' + r.update + ' · 취소 ' + r.cancel);
      }
    } catch (e) { SC.syncErr = '가져오지 못했어요: ' + String((e && e.message) || e).slice(0, 80); if (force) note(SC.syncErr, 1); }
    SC.syncing = false; await autoResolve(); draw(); window.dispatchEvent(new Event('ts-info'));
  }
  const opt = (list, cur) => list.map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('');
  function formHTML() {
    const f = SC.form; if (!f) return '';
    const e = f.ev, ro = readOnly() ? ' disabled' : '', n = e.note || {}, dr = f.draft || {}, cur = catOf(e);
    const chips = '<div class="chips" role="group" aria-label="카테고리">' + CAT_CHIPS.map(([c, l]) => '<button type="button" class="chip k-' + c + (cur === c ? ' on' : '') + '" data-sch="cat" data-c="' + c + '"' + ro + '>' + l + '</button>').join('') + '</div>';
    const sub = f.isNew ? '' : '<span class="sub ' + submitState(e, Date.now()) + '">' + SUB_TXT[submitState(e, Date.now())] + (e.rev > 1 ? ' · 수정 ' + (e.rev - 1) + '회' : '') + '</span>';
    return '<button type="button" class="scrim" data-sch="close" aria-label="닫기"></button><div class="card sheet" style="background:var(--bg)"><div class="bar" style="margin-bottom:8px"><b>' + (f.isNew ? '새 일정' : esc(e.title || e.member || '일정')) + '</b><span class="sp"></span>' + sub + '</div>' + (n._gone && e.status === 'planned' && !f.isNew ? '<div class="gone-bar" role="status"><b>구글 캘린더에 없는 일정</b>' + (readOnly() ? '' : '<button type="button" class="sm" data-sch="gonecx">취소로 바꾸기</button><button type="button" class="sm" data-sch="gonekeep">그대로 두기</button>') + '</div>' : '') + chips + '<div class="form">'
      + '<div class="nb g"><textarea id="sf-memo" rows="2" placeholder="1. 수업 내용"' + ro + '>' + esc(dr.memo !== undefined ? dr.memo : n.memo || '') + '</textarea></div>'
      + '<div class="nb r"><textarea id="sf-task" rows="2" placeholder="2. 과제"' + ro + '>' + esc(dr.task !== undefined ? dr.task : n.task || '') + '</textarea></div>'
      + '<div class="nb y"><textarea id="sf-next" rows="2" placeholder="3. 다음 도전"' + ro + '>' + esc(dr.next !== undefined ? dr.next : n.next || '') + '</textarea></div></div>'
      + rtHTML(f) + '<details class="info"' + (f.isNew ? ' open' : '') + '><summary>일정 정보 · ' + esc(e.day.slice(5).replace('-', '/') + ' ' + hmOf(e.startMin) + '–' + hmOf(e.endMin === 1440 ? 1439 : e.endMin) + ' ' + kindName(e.kind)) + '</summary><div class="form" style="margin-top:8px">'
      + '<label class="v">날짜<input type="date" id="sf-day" value="' + esc(e.day) + '"' + ro + '></label>'
      + '<label class="v">종류<select id="sf-kind"' + ro + '>' + opt(KINDS, e.kind) + '</select></label>'
      + '<label class="v">시작<input type="time" id="sf-start" value="' + hmOf(e.startMin) + '"' + ro + '></label>'
      + '<label class="v">종료<input type="time" id="sf-end" value="' + hmOf(e.endMin === 1440 ? 1439 : e.endMin) + '"' + ro + '></label>'
      + '<label class="v">회원<input type="text" id="sf-member" list="dl-members" value="' + esc(e.member) + '"' + ro + '></label>'
      + '<label class="v">상태<select id="sf-status"' + ro + '>' + opt(STATUSES, e.status) + '</select></label>'
      + '<label class="v full">제목<input type="text" id="sf-title" value="' + esc(e.title) + '"' + ro + '></label></div></details>'
      + '<div class="acts">' + (readOnly() ? '' : '<button type="button" class="pri big" style="flex:2" data-sch="save">' + ic('check') + '저장</button>' + (f.isNew ? '' : '<button type="button" class="big dng" data-sch="del">삭제</button>'))
      + '<button type="button" class="big" data-sch="close">' + ic('x', 14) + '닫기</button></div></div>';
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
      if (F.rune) h += '<div class="bar" style="margin-bottom:8px"><button type="button" class="pri" data-sch="feedrune">' + ic('calendar') + '룬PT에 저장된 주소로 연결</button></div>';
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
    if (SC.feed.info === null) SC.feed.rune = !!(await runeUrl(c));
    draw();
  }
  async function runeUrl(c) {   // 룬PT 에 저장해 둔 구글 주소 (로그인 상태일 때만, 내 것만 읽어요)
    if (!c || c.token) return '';
    try {
      const u = await c.sb.auth.getUser(), id = u && u.data && u.data.user && u.data.user.id; if (!id) return '';
      const r = await c.sb.from('app_state').select('data').eq('owner_id', id).eq('key', 'gcal').maybeSingle();
      const url = r && r.data && r.data.data && r.data.data.v && r.data.data.v.url, v = normalizeFeedUrl(url);
      return v.ok ? v.url : '';
    } catch (e) { return ''; }
  }
  async function feedRune() {
    const c = feedCtx(), url = await runeUrl(c);
    if (!url) { SC.feed = { err: '룬PT에 저장된 주소를 찾지 못했어요' }; draw(); return; }
    try { await feedApi(c.sb, c.token).set(url); } catch (e) { SC.feed = { err: String((e && e.message) || '연결하지 못했어요') }; draw(); return; }
    await feedSync('룬PT 주소로 연결했어요 · ');
  }
  async function feedSync(msg) {
    const c = feedCtx(); if (!c) return;
    const info = SC.feed && SC.feed.info; SC.feed = { info, busy: '가져오는 중' }; draw();
    try {
      const r = await runSync(feedApi(c.sb, c.token), SC.store, SC.events, today(), { no: syncNo() }); SC.gItems = r.items; SC.gMeta = r.meta; SC.syncErr = r.failed ? '일정 ' + r.failed + '개를 저장하지 못했어요: ' + r.err : '';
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
      + (SC.info ? '<button type="button" class="sm" data-sch="refresh"' + (SC.syncing ? ' disabled' : '') + '>' + ic('download', 14) + (SC.syncing ? '가져오는 중' : esc(lastTxt() || '지금 가져오기')) + '</button>' : '')
      + '<span class="muted">' + (SC.store.kind === 'link' ? '내 링크로 연결됨' : SC.store.kind === 'server' ? '공통 셀(서버)' : '이 기기에만 저장') + '</span></div>'
      + (SC.err ? '<div class="msg warn" style="margin-bottom:8px">' + ic('alert') + '<span>' + esc(SC.err) + '</span></div>' : '')
      + pendHTML()
      + '<div class="wk-wrap"><div>' + calendar() + suggestHTML() + '</div><div class="wk-p">' + importHTML() + feedHTML() + formHTML() + busyHTML() + '</div></div>'
      + (!ro && !SC.form ? '<button type="button" class="fab" data-sch="new" aria-label="새 일정">' + ic('plus', 24) + '</button>' : '');
    const py = (box.querySelector('.pend-sheet') || {}).scrollTop || 0;
    box.innerHTML = h;
    const ps = box.querySelector('.pend-sheet'); if (ps) ps.scrollTop = py;
    box.querySelectorAll('.nb textarea').forEach(t => { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; });
    ensureMarks();
  }

  // 루틴 입력됨·서명 받음 표시용 기록: 보고 있는 주의 수업 기록(wlp_lessons)과 룬PT 수업 칸(tp:날짜)을 한 번에 읽어요
  // 읽기에 실패하면 표시를 아예 숨겨요 ("아직"으로 잘못 보이지 않게)
  function ensureMarks() {
    if (!SC.open || !SC.loaded || SC.mode === 'month' || SC.marksBusy) return;
    const s = getSb(); if (!s || !s.sb || !s.uid) return;
    const from = weekStart(dayMs(SC.day)), key = dayOf(from) + '|' + (SC.viewOwner || '');
    if (SC.marksFor === key && Date.now() - SC.marksAt < 60000) return;
    SC.marksBusy = true;
    const days = Array.from({ length: 7 }, (_, i) => dayOf(from + i * DAY)), owner = SC.viewOwner || s.uid;
    Promise.all([
      s.sb.from('wlp_lessons').select('day,start_min,status,kind,slots').eq('staff_id', owner).gte('day', days[0]).lte('day', days[6]),
      s.sb.from('app_state').select('key,data').eq('owner_id', owner).in('key', days.map(d => 'tp:' + d)),
      s.sb.from('wlp_class_done').select('class_day,class_start_min').eq('staff_id', owner).eq('status', 'pending').gte('class_day', days[0]).lte('class_day', days[6])   // 서명 보관(회원 연결 전)
    ]).then(([a, b, c]) => {
      if (a.error) throw a.error;
      SC.marks = buildMarks(a.data || [], b.error ? [] : (b.data || []), c && !c.error ? (c.data || []) : []);
      SC.marksFor = key; SC.marksAt = Date.now();
    }).catch(() => { SC.marks = null; SC.marksFor = key; SC.marksAt = Date.now(); })
      .finally(() => { SC.marksBusy = false; if (SC.open) draw(); });
  }

  /* ---------- 동작 ---------- */
  const step = n => {
    const d = new Date(dayMs(SC.day));
    if (SC.mode === 'month') { d.setUTCMonth(d.getUTCMonth() + n, 1); SC.day = dayOf(d.getTime()); } else SC.day = addDays(SC.day, n * (SC.mode === 'week' ? 7 : 1));
  };
  const openForm = (ev, isNew) => { SC.form = { ev: JSON.parse(JSON.stringify(ev)), isNew: !!isNew }; SC.sel = isNew ? null : ev.id; if (!isNew) loadRoutine(); };
  // 일정 창에서 그 수업의 루틴(운동·세트)을 읽어 보여 줘요. 읽기만 하고 기록은 바꾸지 않아요. 수업 기록(wlp_lessons)에 없으면 룬PT 수업 칸(tp:날짜)에서 읽어요
  async function loadRoutine() {
    const f = SC.form, s = getSb(); if (!f || !s || !s.sb || !s.uid) return;
    const e = f.ev, owner = SC.viewOwner || s.uid, has = sl => Array.isArray(sl) && sl.some(x => x && x.id), nm = x => x.name || x.nm || (typeof WLP_EX !== 'undefined' && WLP_EX[x.id] && WLP_EX[x.id].name) || '';
    try {
      let list = null;
      const r = await s.sb.from('wlp_lessons').select('slots').eq('staff_id', owner).eq('day', e.day).eq('start_min', e.startMin).limit(1);
      if (r.data && r.data[0] && has(r.data[0].slots)) list = r.data[0].slots.filter(x => x && x.id);
      if (!list) {
        const t = await s.sb.from('app_state').select('data').eq('owner_id', owner).eq('key', 'tp:' + e.day).maybeSingle();
        const d = t.data && t.data.data, arr = d && typeof d === 'object' && 'v' in d ? d.v : d;
        const it = Array.isArray(arr) && arr.find(x => x && /^(\d{1,2}):(\d{2})/.test(String(x.time || '')) && +RegExp.$1 * 60 + +RegExp.$2 === e.startMin && has(x.slots));
        if (it) { const m = await import('./lib/tpdoc.mjs?v=46'); list = m.toEditor(it.slots, id => (typeof WLP_EX !== 'undefined' && WLP_EX[id] && WLP_EX[id].name) || '') }
      }
      if (SC.form === f) { f.rt = (list || []).map(x => ({ name: nm(x), sets: Array.isArray(x.sets) ? x.sets : [] })); draw(); }
    } catch (err) { if (SC.form === f) f.rt = null; }
  }
  function rtHTML(f) {
    if (f.isNew || !Array.isArray(f.rt)) return '';
    const sum = x => { const s0 = x.sets[0] || {}; return x.sets.length + '세트' + (s0.w != null || s0.r != null ? ' · ' + (s0.w != null ? s0.w + 'kg' : '') + (s0.r != null ? '×' + s0.r : '') : ''); };
    return '<div class="rtb"><div class="bar" style="margin-bottom:6px"><b>루틴 기록</b></div>' + (f.rt.length ? f.rt.map(x => '<div class="rtr"><span>' + esc(x.name) + '</span><span class="muted">' + esc(sum(x)) + '</span></div>').join('') : '<span class="muted">아직 루틴 기록이 없어요</span>')
      + (f.rt.length && !readOnly() ? '<div class="acts" style="margin-top:8px"><button type="button" class="big" data-sch="rtfill">' + ic('check') + '수업 내용에 넣기</button></div>' : '') + '</div>';
  }
  async function loadBusy() { try { const d = new Date(dayMs(SC.day)); SC.busy = SC.store.kind !== 'local' ? await SC.store.busy(SC.day, SC.day) : []; } catch (e) { SC.busy = []; SC.err = '다른 선생님 스케줄을 불러오지 못했어요'; } }
  function readForm() {
    const f = SC.form, g = id => { const el = document.getElementById(id); return el ? el.value : ''; };
    const st = parseHM(g('sf-start')), en = parseHM(g('sf-end'));
    if (st == null) { note('시작 시각을 확인해 주세요', 1); return null; }
    const memo = g('sf-memo').trim(), task = g('sf-task').trim(), nx = g('sf-next').trim();
    const note0 = Object.assign({}, f.ev.note, { memo, task, next: nx }); ['memo', 'task', 'next'].forEach(k => { if (!note0[k]) delete note0[k]; });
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

  const readDraft = () => { const g = id => { const el = document.getElementById(id); return el ? el.value : undefined; }; return { memo: g('sf-memo'), task: g('sf-task'), next: g('sf-next') }; };
  // 칩 한 번으로 카테고리 전환. 이미 있는 일정은 바로 저장하고, 쓰던 글은 그대로 둔다.
  async function setCat(c) {
    const f = SC.form; if (!f || readOnly()) return;
    f.draft = readDraft();
    const ev = applyEdit(f.ev, catPatch(f.ev, c));
    if (f.isNew) { f.ev = ev; draw(); return; }
    try { await SC.store.upsert([ev]); await reload(); f.ev = JSON.parse(JSON.stringify(own().find(x => x.id === ev.id) || ev)); } catch (e) { note('바꾸지 못했어요', 1); }
    draw();
  }
  // 빈 시간칸을 누르면 그 날짜·시각(30분 단위)으로 새 일정 시트
  function slotClick(col, ev) {
    if (readOnly() || SC.form) return false;
    const h0 = +col.dataset.h0, y = ev.clientY - col.getBoundingClientRect().top, start = Math.max(0, Math.min(1380, Math.floor((h0 * 60 + y * 60 / HOURPX) / SNAP_MIN) * SNAP_MIN));
    openForm(newEvent({ day: col.dataset.slot, startMin: start, endMin: Math.min(1440, start + 60) }), true); draw(); return true;
  }
  // 회원 수업을 누르면 일정 창 대신 루틴 창을 바로 열어요. 못 열면(수업 칸·회원 카드 없음, 지난달 일정 등) false
  window.addEventListener('ts-moved', () => { if (SC.loaded) reload().then(draw); });
  async function openRoutine(e) {
    const s = getSb(), R = window.WLP_ROUTINE;
    if (!R || !R.openAt || !s || !s.sb || readOnly() || !isPaidKind(e.kind) || e.status === 'cancel' || (e.note && e.note._gone)) return false;
    if (SC.opening) return true; SC.opening = true;
    try {
      const r = await s.sb.from('cell_events').select('wlp_id').eq('id', e.id).maybeSingle();
      if (r.error || !r.data || !r.data.wlp_id) return false;
      return await R.openAt(r.data.wlp_id, () => { openForm(own().find(x => x.id === e.id) || e, false); draw(); });   // 이름을 바꿨으면 새로 읽은 일정으로
    } catch (err) { return false; } finally { SC.opening = false; }
  }
  async function click(b) {
    const d = b.dataset;
    if (d.sel && SC.dragUntil > Date.now()) return true;
    if (d.sel) { const e = own().find(x => x.id === d.sel); if (e && !(await openRoutine(e))) { openForm(e, false); draw(); } return true; }
    if (!d.sch) return false;
    const a = d.sch;
    if (a === 'mode') { SC.mode = d.m; try { window.localStorage.setItem(MODE_KEY, d.m); } catch (e) { /* 저장 못 해도 진행 */ } draw(); }
    else if (a === 'prev') { step(-1); draw(); if (SC.busyOn) { await loadBusy(); draw(); } }
    else if (a === 'next') { step(1); draw(); if (SC.busyOn) { await loadBusy(); draw(); } }
    else if (a === 'today') { SC.day = today(); draw(); if (SC.busyOn) { await loadBusy(); draw(); } }
    else if (a === 'new') { openForm(newEvent({ day: SC.mode === 'month' && !mobile() ? today() : SC.day, startMin: 540 }), true); draw(); }
    else if (a === 'cat') await setCat(d.c);
    else if (a === 'popen') { SC.pendOpen = true; draw(); }
    else if (a === 'pclose') { SC.pendOpen = false; draw(); }
    else if (a === 'rtfill') { const f = SC.form; if (f && Array.isArray(f.rt)) { f.draft = readDraft(); const txt = f.rt.map(x => x.name + ' ' + (x.sets.length) + '세트').join('\n'); f.draft.memo = (f.draft.memo ? f.draft.memo + '\n' : '') + txt; draw(); } }
    else if (a === 'save') await save();
    else if (a === 'del') { const f = SC.form; if (f && window.confirm('이 일정을 지울까요?')) { try { await SC.store.remove(f.ev.id); await reload(); SC.form = null; SC.sel = null; note('지웠어요'); } catch (e) { note('지우지 못했어요', 1); } draw(); } }
    else if (a === 'gonecx' || a === 'gonekeep') {   // 구글에 없는 일정: 취소로 바꾸거나(기록은 그대로) 그대로 두기
      const f = SC.form; if (f) {
        const ev = Object.assign({}, f.ev, { note: Object.assign({}, f.ev.note) }); delete ev.note._gone;
        if (a === 'gonecx') { ev.status = 'cancel'; ev.note._gc = 1; } else ev.note._keep = 1;
        try { await SC.store.upsert([ev]); await reload(); SC.form = null; SC.sel = null; note(a === 'gonecx' ? '취소로 바꿨어요' : '그대로 두었어요'); window.dispatchEvent(new CustomEvent('ts-synced')); } catch (e) { note('저장하지 못했어요', 1); }
        draw();
      }
    }
    else if (a === 'close') { SC.form = null; SC.sel = null; draw(); }
    else if (a === 'imp') await startImport();
    else if (a === 'feed') await feedOpen();
    else if (a === 'feedx') { SC.feed = null; draw(); }
    else if (a === 'feedon') await feedOn();
    else if (a === 'feedrune') await feedRune();
    else if (a === 'feedsync') await feedSync('');
    else if (a === 'refresh') await quickSync(true);
    else if (a === 'pk') pendPick(d.id, d.op);
    else if (a === 'pck') pendTick(d.id);
    else if (a === 'papply') await pendApply();
    else if (a === 'pundo') await pendUndo();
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
    if (t.classList && t.classList.contains('pend-sel')) { pendPick(t.dataset.id, t.value ? 'p:' + t.value : '', true); return true; }
    if (t.id === 'sch-owner') {
      SC.viewOwner = t.value || null; SC.form = null; SC.sel = null;
      try { SC.events = SC.viewOwner ? await SC.store.listOf(SC.viewOwner) : await SC.store.all(); } catch (e) { note('불러오지 못했어요', 1); }
      draw(); return true;
    }
    return false;
  }
  if (typeof matchMedia === 'function') { let was = mobile(); matchMedia('(max-width:640px)').addEventListener('change', () => { if (was !== mobile()) { was = mobile(); draw(); } }); }

  // 일정 길게 눌러 끌어서 옮기기(주·일 보기). 짧게 누르면 상세, 평소 밀기는 스크롤.
  function attachDrag(box) {
    let st = null;
    const col = (x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest ? el.closest('#sch .wk-c[data-slot]') : null; };
    const stop = () => { if (!st) return; clearTimeout(st.timer); clearInterval(st.tick); if (st.ghost) st.ghost.remove(); st.el.classList.remove('drag'); SC.dragging = false; st = null; };
    const update = () => {
      if (!st || !st.active) return;
      const c = col(st.last.x, st.last.y) || st.col; if (!c) return; st.col = c;
      const r = c.getBoundingClientRect(), h0 = +c.dataset.h0;
      st.target = dropTarget({ ev: st.ev, day: c.dataset.slot, y: st.last.y - r.top, grab: st.grab, h0, hourPx: HOURPX });
      if (!st.ghost) { st.ghost = document.createElement('div'); st.ghost.className = 'ghost'; }
      if (st.ghost.parentNode !== c) c.appendChild(st.ghost);
      st.ghost.style.top = (st.target.startMin - h0 * 60) * HOURPX / 60 + 'px'; st.ghost.style.height = Math.max(20, (st.target.endMin - st.target.startMin) * HOURPX / 60 - 2) + 'px';
      st.ghost.textContent = hmOf(st.target.startMin) + '–' + hmOf(st.target.endMin === 1440 ? 1439 : st.target.endMin);
    };
    const begin = (el, x, y) => {
      if (st || readOnly() || SC.form) return;
      const ev = own().find(e => e.id === el.dataset.sel); if (!ev) return;
      st = { el, ev, x0: x, y0: y, last: { x, y }, active: false };
      st.timer = setTimeout(() => {
        if (!st) return; st.active = true; SC.dragging = true; el.classList.add('drag'); if (navigator.vibrate) navigator.vibrate(15);
        st.grab = Math.max(0, st.last.y - el.getBoundingClientRect().top);
        st.tick = setInterval(() => { const d = edgeScroll(st.last.y, 60, window.innerHeight - 60); if (d) { window.scrollBy(0, d); update(); } }, 16);
        update();
      }, HOLD_MS);
    };
    const move = (x, y, e) => {
      if (!st) return;
      if (!st.active) { if (Math.abs(x - st.x0) > 8 || Math.abs(y - st.y0) > 8) stop(); return; }
      if (e && e.cancelable) e.preventDefault();
      st.last = { x, y }; update();
    };
    const finish = async () => {
      if (!st) return; const s0 = st; const was = s0.active, t = s0.target, ev = s0.ev; stop();
      if (!was) return; SC.dragUntil = Date.now() + 500;
      if (!t || sameSpot(ev, t)) return;
      const old = { day: ev.day, startMin: ev.startMin, endMin: ev.endMin };
      try { await SC.store.upsert([applyEdit(ev, t)]); await reload(); draw(); undoToast('옮겼어요', async () => { const cur = own().find(x => x.id === ev.id) || ev; await SC.store.upsert([applyEdit(cur, old)]); await reload(); draw(); }); }
      catch (e) { note('옮기지 못했어요', 1); await reload().catch(() => { }); draw(); }
    };
    box.addEventListener('touchstart', e => { const b = e.target.closest && e.target.closest('.blk'); if (b && e.touches.length === 1) begin(b, e.touches[0].clientX, e.touches[0].clientY); else stop(); }, { passive: true });
    box.addEventListener('touchmove', e => { if (st && e.touches[0]) move(e.touches[0].clientX, e.touches[0].clientY, e); }, { passive: false });
    box.addEventListener('touchend', () => { finish(); }, { passive: true });
    box.addEventListener('touchcancel', () => { stop(); }, { passive: true });
    box.addEventListener('contextmenu', e => { if (e.target.closest && e.target.closest('.blk')) e.preventDefault(); });
    box.addEventListener('mousedown', e => { const b = e.target.closest && e.target.closest('.blk'); if (b && e.button === 0) begin(b, e.clientX, e.clientY); });
    document.addEventListener('mousemove', e => move(e.clientX, e.clientY, e));
    document.addEventListener('mouseup', () => { finish(); });
  }
  function undoToast(text, fn) {
    const old = document.getElementById('undo-toast'); if (old) old.remove();
    const el = document.createElement('div'); el.id = 'undo-toast'; el.className = 'undo';
    el.innerHTML = '<span>' + esc(text) + '</span><button type="button">되돌리기</button>';
    el.querySelector('button').addEventListener('click', async () => { el.remove(); try { await fn(); } catch (e) { note('되돌리지 못했어요', 1); } });
    document.body.appendChild(el); setTimeout(() => el.remove(), 6000);
  }
  const boxD = $('sch'); if (boxD && boxD.addEventListener) attachDrag(boxD);
  // 메모 칸은 쓰는 만큼 늘어난다
  if (boxD && boxD.addEventListener) boxD.addEventListener('input', e => { const t = e.target; if (t && t.matches && t.matches('.nb textarea')) { t.style.height = 'auto'; t.style.height = Math.min(t.scrollHeight, 160) + 'px'; } });
  const autoFeed = () => quickSync(false);
  // 좌우로 밀면 다음·이전 기간(월·주·일)으로 넘어간다
  const box0 = $('sch');
  if (box0 && box0.addEventListener) {
    let tx = null;
    box0.addEventListener('touchstart', e => { if (e.touches.length !== 1 || e.target.closest('.sheet,input,textarea,select,.menu')) { tx = null; return; } const t = e.touches[0]; tx = { x: t.clientX, y: t.clientY, t: Date.now() }; }, { passive: true });
    box0.addEventListener('touchend', async e => {
      if (!tx) return; const t = e.changedTouches[0], dx = t.clientX - tx.x, dy = t.clientY - tx.y, ok = Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) && Date.now() - tx.t < 700; tx = null;
      if (!ok || SC.form || SC.dragging) return; step(dx < 0 ? 1 : -1); SC.sel = null; draw(); if (SC.busyOn) { await loadBusy(); draw(); }
    }, { passive: true });
  }
  window.addEventListener('ts-synced', () => { SC.marksAt = 0; });
  async function show() { if (!SC.open) await openPanel(); }
  async function addNext({ day, startMin, member, kind }) {   // 오늘 수업의 '다음 일정 약속' → 캘린더 일정. 같은 시간·이름이 있으면 만들지 않아요
    await ensure();
    if (SC.viewOwner) throw new Error('다른 선생님 일정을 보는 중이에요');
    if (SC.events.some(e => e.day === day && e.startMin === startMin && e.member === member && e.status !== 'cancel')) return false;
    await SC.store.upsert([newEvent({ day, startMin, endMin: Math.min(1440, startMin + 60), kind, member, title: member })]); await reload(); draw(); return true;
  }
  function hide() { SC.open = false; draw(); }
  async function openPanel() { SC.marksAt = 0; SC.open = !SC.open; if (SC.open && !SC.loaded) { draw(); await ensure(); } draw(); if (SC.open) autoFeed(); }
  return { SC, draw, click, dayClick, slotClick, change, openPanel, show, hide, addNext, ensure, events: own, refresh: quickSync, pendDo, lastTxt };
}
