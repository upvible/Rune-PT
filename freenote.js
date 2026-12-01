/* ===== freenote.js · 프리 노트 / 클래식 노트 순수 함수 묶음 =====
 * 화면·저장·네트워크를 전혀 건드리지 않는 순수 함수만 둔다. node 로도, 브라우저(window.Freenote)로도 돌아간다.
 * WLP 쪽 wlp/freenote.js 와 같은 코드로 맞춘다. 한쪽을 고치면 다른 쪽도 같이 고칠 것.
 *
 * 기록 모양 (수업 항목 it.note):
 *   { v:2, mode:'classic'|'free', rows:[ 글 줄 | 운동 줄 ] }
 *   글 줄  { id, type:'text', text, star }
 *   운동 줄 { id, type:'ex', name, ex_id, raw, sets:[세트], feel, pd, se, star, extra }
 *   세트   { t, load:{v,u}|{txt}|null, qty:{v,u}|null, done, rpe, vas, ghost, star, extra }
 *   extra 는 클래식 칸·세트가 원래 가지고 있던 다른 값을 그대로 보관하는 곳(왕복해도 값이 안 사라지게).
 */
(function (root) {
  'use strict';

  /* ---------- 공통 ---------- */
  var MAX_ROWS = 40, MAX_SETS = 20, SLOT_N = 6, LB = 0.45359237;
  var COLORS = ['빨강', '노랑', '파랑', '초록', '검정', '주황', '보라', '회색', '하양', '가볍게', '무겁게'];
  var LOAD_U = ['km/h', 'kg', 'lb', '단계', '%'];
  var QTY_U = ['왕복', '바퀴', '걸음', 'cal', '회', '초', '분', '층', '개', 'km', 'm'];
  var SET_U = ['세트', '라운드'];
  var KNOWN_KO = ['라운드', '세트', '왕복', '바퀴', '걸음', '단계', '회', '초', '분', '층', '개'];
  var KNOWN_EN = ['km/h', 'kg', 'lb', 'cal', 'km', 'm', '%'];

  var seq = 0;
  function newId() { seq++; return 'r_' + Date.now().toString(36) + seq.toString(36) + Math.random().toString(36).slice(2, 5); }
  function clone(o) { return o == null ? o : JSON.parse(JSON.stringify(o)); }
  function nameKey(s) { return String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase(); }
  function num(v) { v = +v; return isFinite(v) ? v : 0; }
  function round2(v) { return Math.round(v * 100) / 100; }
  function lbToKg(v) { return round2(num(v) * LB); }
  function blankSet() { return { t: 'M', load: null, qty: null, done: true, rpe: null, vas: null, ghost: false, star: false }; }
  function mkSet(load, qty) { var s = blankSet(); s.load = load || null; s.qty = qty || null; return s; }

  /* ---------- 1. 한 줄 읽기 ---------- */
  function unitKind(u, custom) {
    var l = u.toLowerCase();
    if (LOAD_U.indexOf(l) >= 0) return 'load';
    if (SET_U.indexOf(l) >= 0) return 'set';
    if (QTY_U.indexOf(l) >= 0) return 'qty';
    for (var i = 0; i < custom.length; i++) if (custom[i] === l) return 'qty';
    return null;
  }
  function stdUnit(u) { var l = u.toLowerCase(); return /^[a-z\/%]+$/.test(l) ? l : u; }

  /* 숫자 바로 뒤에 붙은 단위를 읽는다. 돌려주는 값: {u, len} 또는 null */
  function readUnit(s, custom) {
    var m = /^(km\/h|[A-Za-z]+|%)/.exec(s);
    if (m) {
      var run = m[1];
      if (run === '%') return { u: '%', len: 1 };
      var l = run.toLowerCase();
      if (KNOWN_EN.indexOf(l) >= 0 || custom.indexOf(l) >= 0) return { u: stdUnit(run), len: run.length };
      return { u: run.slice(0, 6), len: Math.min(run.length, 6) };
    }
    m = /^[가-힣]+/.exec(s);
    if (m) {
      var h = m[0], best = null, all = custom.concat(KNOWN_KO).sort(function (a, b) { return b.length - a.length; });
      for (var i = 0; i < all.length; i++) if (h.indexOf(all[i]) === 0) { best = all[i]; break; }
      if (best) return { u: best, len: best.length };
      return { u: h.slice(0, 6), len: Math.min(h.length, 6) };
    }
    return null;
  }

  function customUnits(terms) {
    var out = [];
    ((terms && terms.unit) || []).forEach(function (x) { if (x && x.text && !x.hidden) out.push(String(x.text).toLowerCase()); });
    return out;
  }

  function parseLine(text, terms) {
    var raw = String(text == null ? '' : text).trim();
    if (!raw) return null;
    var asText = { type: 'text', text: raw };
    if (/^[#\-]/.test(raw) || !/\d/.test(raw)) return asText;
    var custom = customUnits(terms), newUnits = [];

    var idx = raw.search(/\d/), head = raw.slice(0, idx).trim(), rest = raw.slice(idx);
    var words = head ? head.split(/\s+/) : [], txtLoad = null;
    while (words.length && COLORS.indexOf(words[words.length - 1]) >= 0) txtLoad = words.pop() + (txtLoad ? ' ' + txtLoad : '');
    var name = words.join(' ').trim();
    if (!name || name.length > 40) return asText;

    /* 뒤쪽 색·강도 글자도 부하로 받는다 */
    rest = rest.replace(/(^|\s)(빨강|노랑|파랑|초록|검정|주황|보라|회색|하양|가볍게|무겁게)(?=\s|$)/g, function (_, a, c) { if (!txtLoad) txtLoad = c; return a; });

    var sets = [], k;

    /* (가) 40x8, 45x6, 50x4 — 세트마다 부하 × 횟수 */
    var tail = 1, tm = /(\d+)\s*(세트|라운드)\s*$/.exec(rest);
    var segSrc = tm ? rest.slice(0, tm.index) : rest;
    var segs = segSrc.split(/[,，;]/).map(function (x) { return x.trim(); }).filter(Boolean);
    var LXR = /^(\d+(?:\.\d+)?)\s*(kg|lb)?\s*[x×]\s*(\d+)\s*(회)?$/i, ok = segs.length > 0;
    segs.forEach(function (sg) { if (!LXR.test(sg)) ok = false; });
    if (ok) {
      if (tm) tail = Math.min(MAX_SETS, Math.max(1, +tm[1]));
      segs.forEach(function (sg) {
        var m = LXR.exec(sg), u = m[2] ? m[2].toLowerCase() : 'kg';
        for (k = 0; k < (segs.length === 1 ? tail : 1); k++) sets.push(mkSet({ v: +m[1], u: u }, { v: +m[3], u: '회' }));
      });
      return done();
    }

    /* (나) 맨 끝 x3 / ×3 = 세트 수 */
    var setsN = 0, xm = /^(.*?)(\s*)[x×]\s*(\d+)\s*$/i.exec(rest);
    if (xm) {
      var left = xm[1].trim(), numsLeft = (left.match(/\d+(?:\.\d+)?/g) || []).length;
      if (left && ((/\D$/.test(left) && !/\d\s*$/.test(left)) || (xm[2] && numsLeft >= 2))) { setsN = Math.min(MAX_SETS, Math.max(1, +xm[3])); rest = left; }
    }

    /* (다) 숫자와 단위 낱개 읽기 */
    var re = /(\d+(?:\.\d+)?)/g, m2, pos = 0, tokens = [];
    while ((m2 = re.exec(rest))) {
      var after = rest.slice(re.lastIndex), unit = null;
      var att = readUnit(after, custom);
      if (att) unit = { u: att.u, len: att.len, off: 0 };
      else {
        var sp = /^[ \t]+/.exec(after);
        if (sp) {
          var att2 = readUnit(after.slice(sp[0].length), custom);
          if (att2 && unitKind(att2.u, custom) && att2.len === (after.slice(sp[0].length).match(/^(km\/h|[A-Za-z]+|%|[가-힣]+)/) || [''])[0].length) unit = { u: att2.u, len: att2.len, off: sp[0].length };
        }
      }
      if (unit) re.lastIndex += unit.off + unit.len;
      tokens.push({ v: +m2[1], u: unit ? unit.u : null, kind: unit ? unitKind(unit.u, custom) : null });
      pos = re.lastIndex;
    }

    var load = txtLoad ? { txt: txtLoad } : null, qty = null, setN = setsN || 0, bare = [];
    tokens.forEach(function (t) {
      if (!t.u) { bare.push(t.v); return; }
      if (t.kind === 'load') { if (!load || load.txt) load = { v: t.v, u: stdUnit(t.u) }; }
      else if (t.kind === 'set') { if (!setN) setN = Math.min(MAX_SETS, Math.max(1, Math.round(t.v))); }
      else {
        if (!t.kind) { var lu = t.u.toLowerCase(); if (custom.indexOf(lu) < 0 && newUnits.indexOf(t.u) < 0) newUnits.push(t.u); }
        if (!qty) qty = { v: t.v, u: stdUnit(t.u) };
      }
    });
    /* 단위 없는 숫자: 1개=회, 2개=kg·회, 3개=kg·회·세트 */
    var order;
    if (load && !load.txt) order = ['qty', 'set'];
    else if (qty) order = ['set', 'load'];
    else if (bare.length === 1) order = ['qty'];
    else order = ['load', 'qty', 'set'];
    bare.forEach(function (v, i) {
      var slot = order[i]; if (!slot) return;
      if (slot === 'qty' && !qty) qty = { v: v, u: '회' };
      else if (slot === 'load' && (!load || load.txt)) load = { v: v, u: 'kg' };
      else if (slot === 'set' && !setN) setN = Math.min(MAX_SETS, Math.max(1, Math.round(v)));
    });
    if (!load && !qty && !setN) return asText;
    var n = setN || 1;
    for (k = 0; k < n; k++) sets.push(mkSet(load && clone(load), qty && clone(qty)));
    return done();

    function done() { return { type: 'ex', name: name, raw: raw, sets: sets, newUnits: newUnits }; }
  }

  function fmtLoad(l) { return !l ? '' : l.txt != null ? '부하 ' + l.txt : l.v + l.u; }
  function fmtQty(q) { return !q ? '' : q.v + q.u; }
  function setLabel(s) {
    var a = fmtLoad(s.load), b = fmtQty(s.qty);
    return a && b ? a + ' × ' + b : a || b || '';
  }
  /* 입력 중 보여 줄 미리보기: "스쿼트 | 20kg × 10회 | 3세트" */
  function previewLine(p) {
    if (!p) return '';
    if (p.type === 'text') return p.text;
    var same = p.sets.every(function (s) { return setLabel(s) === setLabel(p.sets[0]); });
    if (same) return p.name + (setLabel(p.sets[0]) ? ' | ' + setLabel(p.sets[0]) : '') + (p.sets.length > 1 ? ' | ' + p.sets.length + '세트' : '');
    return p.name + ' | ' + p.sets.map(setLabel).join(' / ');
  }
  /* 읽은 결과 → 줄 */
  function toRow(p, opts) {
    opts = opts || {};
    if (!p) return null;
    var id = (opts.newId || newId)();
    if (p.type === 'text') return { id: id, type: 'text', text: p.text, star: false };
    return { id: id, type: 'ex', name: p.name, ex_id: opts.ex_id || null, raw: p.raw, sets: p.sets, feel: null, pd: null, se: null, star: false };
  }

  /* ---------- 2. 클래식 칸 ↔ 줄 ---------- */
  var SET_KEYS = { t: 1, w: 1, r: 1, done: 1, rpe: 1, vas: 1 };
  var SLOT_KEYS = { id: 1, sets: 1, pd: 1, se: 1, rid: 1 };
  function pickExtra(o, keys) { var e = {}, any = false; Object.keys(o).forEach(function (k) { if (!keys[k]) { e[k] = clone(o[k]); any = true; } }); return any ? e : null; }

  function slotSetToSet(s) {
    var o = blankSet();
    o.t = s.t || 'M';
    o.load = num(s.w) > 0 ? { v: num(s.w), u: 'kg' } : null;
    o.qty = { v: num(s.r), u: '회' };
    o.done = !!s.done;
    o.rpe = s.rpe == null ? null : s.rpe;
    o.vas = s.vas == null ? null : s.vas;
    var ex = pickExtra(s, SET_KEYS); if (ex) o.extra = ex;
    return o;
  }
  function slotToRow(x, opts) {
    opts = opts || {};
    return {
      id: x.rid || (opts.newId || newId)(), type: 'ex',
      name: (opts.exName && opts.exName(x.id)) || String(x.id), ex_id: x.id, raw: '',
      sets: (x.sets || []).map(slotSetToSet),
      feel: x.feel == null ? null : x.feel, pd: x.pd == null ? null : x.pd, se: x.se == null ? null : x.se,
      star: false, extra: pickExtra(x, { id: 1, sets: 1, pd: 1, se: 1, rid: 1, feel: 1 })
    };
  }
  /* 클래식 칸 → 줄. 칸에 rid 가 없으면 새 id (저장은 syncFromSlots 가 한다) */
  function slotsToRows(slots, opts) {
    var rows = [];
    (slots || []).forEach(function (x) { if (x) rows.push(slotToRow(x, opts)); });
    return rows;
  }

  function rowFitsClassic(r) {
    if (!r || r.type !== 'ex' || !r.ex_id) return false;
    return (r.sets || []).every(function (s) {
      if (s.load && s.load.txt != null) return false;
      if (s.load && s.load.u !== 'kg' && s.load.u !== 'lb') return false;
      if (s.qty && s.qty.u !== '회') return false;
      return true;
    });
  }
  function rowToSlot(r) {
    var x = r.extra ? clone(r.extra) : {};
    x.id = r.ex_id;
    x.sets = (r.sets || []).map(function (s) {
      var o = s.extra ? clone(s.extra) : {};
      o.t = s.t || 'M';
      o.w = s.load ? (s.load.u === 'lb' ? lbToKg(s.load.v) : num(s.load.v)) : 0;
      o.r = s.qty ? num(s.qty.v) : 0;
      o.done = !!s.done;
      if (s.rpe != null) o.rpe = s.rpe;
      if (s.vas != null) o.vas = s.vas;
      return o;
    });
    if (r.pd != null) x.pd = r.pd;
    if (r.se != null) x.se = r.se;
    if (r.feel != null) x.feel = r.feel;
    x.rid = r.id;
    return x;
  }
  /* 줄 → 클래식 칸(최대 6칸) + 자유 기록(못 옮기는 줄). 순서는 줄 순서 그대로 */
  function rowsToClassic(rows) {
    var slots = [], free = [];
    (rows || []).forEach(function (r) {
      if (slots.length < SLOT_N && rowFitsClassic(r)) slots.push(rowToSlot(r));
      else free.push(r);
    });
    while (slots.length < SLOT_N) slots.push(null);
    return { slots: slots, free: free };
  }

  /* 클래식 칸 하나의 값을 줄에 반영. lb 로 적은 부하는 kg 환산값이 같으면 원래 값을 그대로 둔다 */
  function applySlotToRow(row, x, opts) {
    var nr = slotToRow(Object.assign({}, x, { rid: row.id }), opts);
    var sameEx = row.ex_id === x.id;
    nr.name = sameEx ? row.name : nr.name;
    nr.raw = sameEx ? row.raw : '';
    nr.star = row.star;
    nr.sets = nr.sets.map(function (ns, i) {
      var old = row.sets && row.sets[i];
      if (!old || !sameEx) return ns;
      var keepLoad = old.load && old.load.u === 'lb' && num(ns.load && ns.load.v) === lbToKg(old.load.v);
      var o = Object.assign({}, old, { t: ns.t, done: ns.done, rpe: ns.rpe, vas: ns.vas });
      o.load = keepLoad ? old.load : ns.load;
      o.qty = ns.qty;
      if (ns.extra) o.extra = ns.extra; else delete o.extra;
      return o;
    });
    return nr;
  }

  /* 클래식에서 고친 뒤 줄을 맞춘다. 돌려주는 값: {note, slots}(slots 에는 rid 가 붙음) */
  function syncFromSlots(note, slots, opts) {
    opts = opts || {};
    var nt = note ? clone(note) : { v: 2, mode: 'classic', rows: [] };
    if (!nt.rows) nt.rows = [];
    var prevRids = {}; rowsToClassic(nt.rows).slots.forEach(function (x) { if (x) prevRids[x.rid] = 1; });
    var byId = {}; nt.rows.forEach(function (r) { byId[r.id] = r; });
    var outSlots = (slots || []).map(function (x) { return x ? clone(x) : null; });
    var keep = {}, lastRowId = null, ins = [];

    outSlots.forEach(function (x) {
      if (!x) return;
      var row = x.rid && byId[x.rid];
      if (row) {
        var nr = applySlotToRow(row, x, opts);
        nt.rows[nt.rows.indexOf(row)] = nr; byId[nr.id] = nr; keep[nr.id] = 1; lastRowId = nr.id;
      } else {
        var fresh = slotToRow(x, opts); x.rid = fresh.id;
        ins.push({ row: fresh, after: lastRowId }); keep[fresh.id] = 1; lastRowId = fresh.id;
      }
    });
    ins.forEach(function (it) {
      var at = it.after ? nt.rows.findIndex(function (r) { return r.id === it.after; }) + 1 : 0;
      nt.rows.splice(at, 0, it.row);
    });
    nt.rows = nt.rows.filter(function (r) { return !(prevRids[r.id] && !keep[r.id]); });
    nt.mode = nt.mode || 'classic';
    return { note: nt, slots: outSlots };
  }

  /* ---------- 3. 지난 수업 하이라이트 ---------- */
  function normTime(t) { var m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? (m[1].length < 2 ? '0' + m[1] : m[1]) + ':' + m[2] : '00:00'; }
  function keyOf(date, it) { return date + ' ' + normTime(it && it.time); }
  function isNoShow(it) {
    var t = (((it && it.review) || '') + ' ' + ((it && it.memo) || '')).toLowerCase();
    return /노\s*쇼|no[\s-]*show/.test(t) || /(수업|예약)\s*취소/.test(t);
  }
  function itemRows(it, opts) {
    if (it && it.note && it.note.rows) return it.note.rows;
    return slotsToRows((it && it.slots) || [], opts);
  }
  function hasRecord(it, opts) { return !!(it && (it.sent || it.done || itemRows(it, opts).length)); }
  function sameMember(it, mid, name) { return mid ? it.mid === mid : (!it.mid && name && String(it.name || '').trim() === name); }
  function rowKey(r) { return r.ex_id ? 'id:' + r.ex_id : 'n:' + nameKey(r.name); }
  function topLoad(r) { var m = 0; (r.sets || []).forEach(function (s) { if (s.load && s.load.v != null) m = Math.max(m, s.load.u === 'lb' ? lbToKg(s.load.v) : num(s.load.v)); }); return m; }
  function topQty(r) { var m = 0, u = ''; (r.sets || []).forEach(function (s) { if (s.qty) { m = Math.max(m, num(s.qty.v)); u = s.qty.u; } }); return { v: m, u: u }; }
  function sameQtyUnit(r) { var us = {}; (r.sets || []).forEach(function (s) { if (s.qty) us[s.qty.u] = 1; }); return Object.keys(us); }
  /* 줄의 대표 값: kg × 회 줄이면 가장 무거운 부하(kg), 그 밖은 가장 큰 양(단위) */
  function rowMetric(r) {
    var us = sameQtyUnit(r), tl = topLoad(r);
    if (tl > 0 && (!us.length || (us.length === 1 && us[0] === '회'))) return { v: tl, u: 'kg', kind: 'load' };
    var q = topQty(r); return q.v > 0 ? { v: q.v, u: q.u, kind: 'qty' } : null;
  }
  function betterOf(terms, r) {
    var ex = (terms && terms.ex) || [], k = nameKey(r.name);
    for (var i = 0; i < ex.length; i++) if ((ex[i].key || nameKey(ex[i].text)) === k || (r.ex_id && ex[i].ex_id === r.ex_id)) return ex[i].better === 'low' ? 'low' : 'high';
    return 'high';
  }

  function pastLessons(plansByDate, mid, beforeKey, n, opts) {
    opts = opts || {};
    var skip = opts.skip || isNoShow, list = [];
    Object.keys(plansByDate || {}).forEach(function (d) {
      (plansByDate[d] || []).forEach(function (it) {
        if (!it || !sameMember(it, mid, opts.name)) return;
        var k = keyOf(d, it);
        if (k >= beforeKey || skip(it) || !hasRecord(it, opts)) return;
        list.push({ key: k, date: d, it: it });
      });
    });
    list.sort(function (a, b) { return a.key < b.key ? 1 : -1; });
    var seen = {}; list = list.filter(function (x) { if (x.it.id && seen[x.it.id]) return false; if (x.it.id) seen[x.it.id] = 1; return true; });
    return list.slice(0, n);
  }

  function painOf(rows) {
    var out = [];
    rows.forEach(function (r) {
      if (r.type !== 'ex') return;
      var top = null; (r.sets || []).forEach(function (s) { var v = num(s.vas); if (s.vas != null && v >= 4 && (!top || v > top)) top = v; });
      if (top != null) out.push({ key: rowKey(r), name: r.name, vas: top });
    });
    return out;
  }

  /* 같은 회원 · 같은 이름 · 같은 단위에서 양 신기록(같은 양이면 부하 신기록). 낮을수록 좋은 운동은 반대 */
  function freePRs(rows, prior, terms) {
    var out = [];
    rows.forEach(function (r) {
      if (r.type !== 'ex' || (r.ex_id && rowFitsClassic(r))) return;
      var key = nameKey(r.name), low = betterOf(terms, r) === 'low', cur = bestOf(r), best = null;
      if (!cur) return;
      prior.forEach(function (pr) { pr.forEach(function (o) {
        if (nameKey(o.name) !== key || o.type !== 'ex') return;
        var b = bestOf(o); if (!b || b.u !== cur.u) return;
        if (!best || beats(b, best, low)) best = b;
      }); });
      if (best && beats(cur, best, low)) out.push({ name: r.name, v: cur.v, u: cur.u });
    });
    return out;
  }
  function bestOf(r) {
    var best = null;
    (r.sets || []).forEach(function (s) {
      if (!s.qty || !(num(s.qty.v) > 0)) return;
      var c = { v: num(s.qty.v), u: s.qty.u, load: s.load && s.load.v != null ? num(s.load.v) : 0 };
      if (!best || c.v > best.v || (c.v === best.v && c.load > best.load)) best = c;
    });
    return best;
  }
  function beats(a, b, low) { if (a.v !== b.v) return low ? a.v < b.v : a.v > b.v; return a.load > b.load; }

  /* highlightsOf(plansByDate, mid, beforeKey, n, opts)
   *   beforeKey 'YYYY-MM-DD HH:MM'. 같은 회원(mid, 없으면 opts.name)의 그 이전 n회를 본다.
   *   opts: {terms, exName, skip(it), prFn(it)→[{name,text}]}  (prFn = 앱의 기존 PR 판정 결과를 꽂는 자리)
   *   돌려주는 값: null(지난 기록 없음) 또는 {lessons, warnCount, lines(≤6), more, all} */
  function highlightsOf(plansByDate, mid, beforeKey, n, opts) {
    opts = opts || {};
    var L = pastLessons(plansByDate, mid, beforeKey, n || 1, opts);
    if (!L.length) return null;
    var last = L[0], it = last.it, rows = itemRows(it, opts), all = [];

    /* 경고 */
    var pain = painOf(rows);
    var prevPain = L[1] ? painOf(itemRows(L[1].it, opts)) : [];
    pain.forEach(function (p) {
      var twice = prevPain.some(function (q) { return q.key === p.key; });
      all.push({ kind: 'warn', text: p.name + ' 통증 ' + p.vas + (twice ? ' · 2회 연속' : ''), name: p.name, vas: p.vas, twice: twice });
    });
    if (it.special) all.push({ kind: 'warn', text: String(it.special), field: 'special' });
    /* 별표 */
    rows.forEach(function (r) {
      if (r.star || (r.sets || []).some(function (s) { return s.star; })) all.push({ kind: 'star', text: r.type === 'text' ? r.text : r.name, rowId: r.id, exId: r.ex_id || null });
    });
    ((it.stars) || []).forEach(function (s) { if (s && it[s.field]) all.push({ kind: 'star', text: String(it[s.field]), field: s.field }); });
    /* 목표·과제 */
    if (it.goal) all.push({ kind: 'goal', text: String(it.goal) });
    if (it.hw) all.push({ kind: 'hw', text: String(it.hw), date: last.date });
    /* PR */
    var prior = L.slice(1).map(function (x) { return itemRows(x.it, opts); });
    if (opts.prFn) { try { (opts.prFn(it) || []).forEach(function (p) { all.push({ kind: 'pr', text: p.text || p.name }); }); } catch (e) { /* 앱 쪽 판정 실패는 무시 */ } }
    freePRs(rows, prior, opts.terms).forEach(function (p) { all.push({ kind: 'pr', text: p.name + ' ' + p.v + p.u }); });
    /* 느낌 */
    rows.forEach(function (r) { if (r.type === 'ex' && (r.feel === '꺼려져요' || r.feel === '좋아요')) all.push({ kind: 'feel', text: r.name, feel: r.feel, exId: r.ex_id || null }); });
    /* 흐름 (정체·상승) — 최근 3~4회 */
    var flows = flowOf(L.slice(0, 4).reverse().map(function (x) { return itemRows(x.it, opts); }), opts.terms);
    flows.forEach(function (f) { all.push(f); });
    var gap = daysBetween(last.date, beforeKey.slice(0, 10));
    if (gap >= 10) all.push({ kind: 'flow', type: 'gap', days: gap, text: '지난 수업 후 ' + gap + '일' });

    var order = { warn: 0, star: 1, goal: 2, hw: 3, pr: 4, feel: 5, flow: 6 };
    all = all.map(function (x, i) { x._i = i; return x; }).sort(function (a, b) { return order[a.kind] - order[b.kind] || a._i - b._i; });
    all.forEach(function (x) { delete x._i; });
    var warnCount = all.filter(function (x) { return x.kind === 'warn'; }).length;
    return { lessons: L.map(function (x) { return { date: x.date, time: x.it.time, id: x.it.id }; }), warnCount: warnCount, lines: all.slice(0, 6), more: Math.max(0, all.length - 6), all: all };
  }

  function daysBetween(a, b) {
    var pa = a.split('-'), pb = b.split('-');
    return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
  }

  /* 오래된 회차부터 순서대로 들어온 줄 묶음에서 같은 운동의 대표 값 흐름을 본다 */
  function flowOf(rowsByLesson, terms) {
    var series = {}, order = [];
    rowsByLesson.forEach(function (rows) {
      rows.forEach(function (r) {
        if (r.type !== 'ex') return;
        var m = rowMetric(r); if (!m) return;
        var k = rowKey(r) + '|' + m.u;
        if (!series[k]) { series[k] = { name: r.name, u: m.u, kind: m.kind, vals: [], low: betterOf(terms, r) === 'low' }; order.push(k); }
        series[k].vals.push(m.v);
      });
    });
    var out = [];
    order.forEach(function (k) {
      var s = series[k], v = s.vals.slice(-3);
      if (v.length < 3) return;
      var unit = s.u === 'kg' ? 'kg' : s.u;
      if (v[0] === v[1] && v[1] === v[2]) out.push({ kind: 'flow', type: 'plateau', name: s.name, values: v, unit: unit, text: s.name + ' 3회째 ' + v[2] + unit + ' 그대로' });
      else if (s.low ? (v[0] > v[1] && v[1] > v[2]) : (v[0] < v[1] && v[1] < v[2])) out.push({ kind: 'flow', type: 'rise', name: s.name, values: v, unit: unit, text: s.name + ' ' + v.join(' → ') + unit });
    });
    return out;
  }

  var api = {
    parseLine: parseLine, previewLine: previewLine, toRow: toRow, fmtLoad: fmtLoad, fmtQty: fmtQty,
    slotsToRows: slotsToRows, rowsToClassic: rowsToClassic, syncFromSlots: syncFromSlots, rowFitsClassic: rowFitsClassic,
    highlightsOf: highlightsOf, nameKey: nameKey, lbToKg: lbToKg, newId: newId,
    MAX_ROWS: MAX_ROWS, MAX_SETS: MAX_SETS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Freenote = api;
})(typeof window !== 'undefined' ? window : globalThis);
