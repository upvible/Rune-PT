/* WLP 프리 노트 · 클래식 노트 기록 모델 (순수 함수 — 화면 없이 테스트 가능)
   하나의 기록(note.rows)을 클래식 화면과 프리 화면이 다르게 보여 줄 뿐이에요. 전환해도 아무것도 지우지 않아요.
   서버 wlp-schema-9b.sql 의 wlp_slots_to_rows · wlp_rows_to_slots · wlp_row_classic · wlp_row_brief 와 같은 규칙이에요.

   줄(row) 모양:
     운동 줄 {id, type:'ex', name, ex_id|null, raw, sets:[{t:'M', load:{v,u}|{txt}|null, qty:{v,u}|null, done, rpe, vas, ghost}], feel, pd, se}
     글 줄   {id, type:'text', text}
   note = {v:2, mode:'classic'|'free', rows:[…]} */
const WLP_FREE = (() => {
  'use strict';

  /* ---------- 단위 사전 ---------- */
  const LOAD_UNITS = ['kg', 'lb', 'km/h', '단계', '%'];                         // 부하(얼마나 무겁게/세게)
  const QTY_UNITS = ['회', '초', '분', 'm', 'km', '왕복', '바퀴', '층', '개', '걸음', 'cal'];   // 양(얼마나 많이)
  const ALIAS = { rep: '회', reps: '회', sec: '초', min: '분', set: '세트', sets: '세트', 라운드: '세트' };
  const KNOWN = LOAD_UNITS.concat(QTY_UNITS, ['세트']);
  const roleOfKnown = u => (u === '세트' ? 'sets' : LOAD_UNITS.indexOf(u) >= 0 ? 'load' : 'qty');
  const canon = u => { const l = String(u).toLowerCase(); return ALIAS[l] || l };
  /* 이름 뒤에 붙는 글자 부하 (밴드 색, 강도 말) */
  const LOAD_WORDS = ['빨강', '노랑', '파랑', '초록', '검정', '보라', '주황', '분홍', '하양', '흰색', '회색', '갈색', '가볍게', '보통', '무겁게', '약하게', '강하게', '중간'];
  const MAX_SETS = 20;

  const fmtNum = v => { const n = +v; return isFinite(n) ? String(Math.round(n * 100) / 100) : '' };
  const normName = s => String(s == null ? '' : s).toLowerCase().replace(/\s+/g, '');   // 서버 wlp_name_key 와 같음
  let idSeq = 0;
  const newId = () => 'r_' + Date.now().toString(36) + (++idSeq).toString(36) + Math.floor(Math.random() * 1296).toString(36);

  /* 세트 한 칸 글자: 20kg×10회 / 빨강×15회 / 3왕복  (서버 wlp_set_brief 와 같음) */
  function setText(s, sep) {
    if (!s) return '';
    const a = s.load ? (s.load.txt ? s.load.txt : (s.load.v != null ? fmtNum(s.load.v) + (s.load.u || '') : '')) : '';
    const b = s.qty && s.qty.v != null ? fmtNum(s.qty.v) + (s.qty.u || '') : '';
    return [a, b].filter(Boolean).join(sep == null ? '×' : sep);
  }
  const rowText = r => r.type === 'text' ? r.text : [r.name || r.ex_id || '', (r.sets || []).slice(0, 6).map(s => setText(s)).filter(Boolean).join(' · ')].filter(Boolean).join(' ');

  /* ---------- 한 줄 적기 → 칸 나누기 ---------- */
  const TOK = new RegExp('(\\d+(?:\\.\\d+)?)(?:\\s*(km\\/h|kg|km|lb|cal|세트|라운드|왕복|바퀴|걸음|단계|reps|rep|sets|set|min|sec|회|초|분|층|개|m|%)|(?![x×*]\\s*\\d)([A-Za-z가-힣]{1,6}))?|([x×*])\\s*(\\d+(?:\\.\\d+)?)', 'gi');
  const PAIR = /^\s*(\d+(?:\.\d+)?)\s*(kg|lb)?\s*(?:[x×*]|\s)\s*(\d+(?:\.\d+)?)\s*(회)?\s*$/i;

  const mkSet = (load, qty) => ({ t: 'M', load: load || null, qty: qty || null, done: true, rpe: null, vas: null, ghost: false });
  const textRow = (text, unread) => ({ type: 'text', text: text, unread: !!unread, raw: text });

  /* terms: {units:[{text, role:'load'|'qty'}]} — 내가 전에 쓴 단위. 사전에 없는 단위는 숫자 바로 뒤에 붙은 글자(6글자까지)면 단위로 받아요 */
  function parseLine(input, terms) {
    const raw = String(input == null ? '' : input).replace(/\s+/g, ' ').trim();
    if (!raw) return null;
    if (/^[#\-–•*]\s*/.test(raw)) return textRow(raw.replace(/^[#\-–•*]\s*/, ''), false);   // # 나 - 로 시작하면 글 줄
    const di = raw.search(/\d/);
    if (di < 0) return textRow(raw, false);                                                  // 숫자가 없으면 글 줄
    let nameRaw = raw.slice(0, di).trim().replace(/[:：\-–/]+$/, '').trim(), rest = raw.slice(di);
    if (!nameRaw) return textRow(raw, true);                                                 // 운동 이름이 없으면 억지로 나누지 않아요
    const userUnits = {}; ((terms && terms.units) || []).forEach(u => { if (u && u.text) userUnits[String(u.text).toLowerCase()] = u.role === 'load' ? 'load' : 'qty' });

    // 이름 끝의 글자 부하 (밴드 로우 빨강 → 밴드 로우 + 빨강)
    let loadWord = null;
    const words = nameRaw.split(' ');
    if (words.length > 1 && LOAD_WORDS.indexOf(words[words.length - 1]) >= 0) { loadWord = words.pop(); nameRaw = words.join(' ') }
    const name = nameRaw;

    // 쉼표로 세트마다 다르게: 40x8, 45x6, 50x4
    const parts = rest.split(/[,，]/);
    if (parts.length >= 2 && parts.every(p => PAIR.test(p))) {
      const sets = parts.slice(0, MAX_SETS).map(p => { const m = p.match(PAIR); return mkSet({ v: +m[1], u: (m[2] || 'kg').toLowerCase() }, { v: +m[3], u: '회' }) });
      return exRow(name, raw, sets, [], null, parts.length > MAX_SETS);
    }

    // 숫자·단위 조각으로 나누기
    const toks = []; let m; TOK.lastIndex = 0;
    while ((m = TOK.exec(rest)) !== null) {
      if (m[4]) toks.push({ mult: true, n: +m[5] });
      else {
        let u = null, custom = false;
        if (m[2]) u = canon(m[2]);
        else if (m[3]) { const ul = m[3].toLowerCase(); if (ul !== 'x') { u = m[3]; custom = true; if (userUnits[ul]) custom = userUnits[ul] } }
        toks.push({ n: +m[1], u: u, custom: custom });
      }
      if (m[0].length === 0) TOK.lastIndex++;
    }
    const hasKnownQty = toks.some(t => !t.mult && t.u && !t.custom && roleOfKnown(t.u) === 'qty');
    const newUnits = [], groups = []; let cur = {}, setsN = null, last = null; const bare = [];
    const push = () => { if (cur.load || cur.qty) groups.push(cur); cur = {} };
    toks.forEach(t => {
      if (t.mult) {                                                                          // x3 : 앞 숫자가 단위 없으면 무게x횟수, 그렇지 않으면 세트 수
        if (last && last.bare) { bare.pop(); cur.load = { v: last.n, u: 'kg' }; cur.qty = { v: t.n, u: '회' } }
        else if (last && last.role === 'load' && cur.load && !cur.qty) cur.qty = { v: t.n, u: '회' };
        else setsN = Math.round(t.n);
        last = { role: 'mult' }; return;
      }
      if (!t.u) { bare.push(t.n); last = { bare: true, n: t.n }; return }
      let role;
      if (t.custom) {                                                                        // 사전에 없는 단위
        role = t.custom === 'load' ? 'load' : t.custom === 'qty' ? 'qty' : (hasKnownQty ? 'load' : 'qty');
        if (t.custom === true && !newUnits.some(x => x.text === t.u)) newUnits.push({ text: t.u, role: role });
      } else role = roleOfKnown(t.u);
      if (role === 'sets') setsN = Math.round(t.n);
      else if (role === 'load') { if (cur.load) push(); cur.load = { v: t.n, u: t.u } }
      else { if (cur.qty) push(); cur.qty = { v: t.n, u: t.u } }
      last = { role: role };
    });
    push();

    // 단위 없는 숫자: 무게 → 횟수 → 세트 순서로 빈 자리에 (숫자가 1개면 횟수)
    if (groups.length <= 1) {
      const g = groups[0] || {};
      const miss = ['load', 'qty', 'sets'].filter(r => r === 'sets' ? setsN == null : !g[r]);
      const order = (!groups.length && setsN == null && bare.length === 1) ? ['qty'] : miss;
      bare.forEach((n, i) => {
        const role = order[i]; if (!role) return;
        if (role === 'load') g.load = { v: n, u: 'kg' }; else if (role === 'qty') g.qty = { v: n, u: '회' }; else setsN = Math.round(n);
      });
      if (g.load || g.qty) groups[0] = g;
    }
    if (loadWord && groups.length <= 1) { const g = groups[0] || (groups[0] = {}); if (!g.load) g.load = { txt: loadWord } }
    if (!groups.length && setsN == null) return textRow(raw, true);                          // 읽을 수 없으면 글 줄 + 운동으로 바꾸기

    let sets, over = false;
    if (groups.length > 1) sets = groups.map(g => mkSet(g.load, g.qty));
    else { const g = groups[0] || {}; let n = Math.max(1, setsN || 1); if (n > MAX_SETS) { n = MAX_SETS; over = true } sets = Array.from({ length: n }, () => mkSet(g.load ? Object.assign({}, g.load) : null, g.qty ? Object.assign({}, g.qty) : null)) }
    if (sets.length > MAX_SETS) { sets = sets.slice(0, MAX_SETS); over = true }
    return exRow(name, raw, sets, newUnits, null, over);
  }
  function exRow(name, raw, sets, newUnits, exId, over) {
    const same = sets.every(s => setText(s) === setText(sets[0]));
    const preview = same ? [name, setText(sets[0], ' × ') || '(숫자 없음)', sets.length + '세트'].join(' | ') : name + ' | ' + sets.map(s => setText(s, ' × ')).join(', ');
    return { type: 'ex', name: name, ex_id: exId || null, raw: raw, sets: sets, newUnits: newUnits, preview: preview, over: !!over };
  }

  /* 읽은 결과 → 노트에 넣을 줄 */
  function toRow(p, id) {
    if (!p) return null;
    if (p.type === 'text') return { id: id || newId(), type: 'text', text: p.text };
    return { id: id || newId(), type: 'ex', name: p.name, ex_id: p.ex_id || null, raw: p.raw, sets: p.sets.map(s => Object.assign({}, s)), feel: null, pd: null, se: null };
  }
  /* 글 줄 → 운동으로 바꾸기 (못 읽은 줄 옆 작은 버튼): 이름만 가진 빈 운동 줄 */
  function textToEx(row) { return { id: row.id, type: 'ex', name: row.text, ex_id: null, raw: row.text, sets: [], feel: null, pd: null, se: null } }

  /* ---------- v1(운동 6칸) ↔ 줄 ---------- */
  function slotsToRows(slots) {
    const out = [];
    (Array.isArray(slots) ? slots : []).forEach((x, i) => {
      if (!x || typeof x !== 'object' || !x.id) return;
      out.push({ id: 'r_s' + (i + 1), type: 'ex', name: x.name || null, ex_id: x.id, raw: null,
        sets: (Array.isArray(x.sets) ? x.sets : []).map(s => ({ t: s.t || 'M', load: s.w != null && s.w !== '' && isFinite(+s.w) ? { v: +s.w, u: 'kg' } : null,
          qty: s.r != null && s.r !== '' && isFinite(+s.r) ? { v: +s.r, u: '회' } : null, done: !!s.done, rpe: s.rpe == null ? null : s.rpe, vas: s.vas == null ? null : s.vas, ghost: false })),
        feel: x.feel == null ? null : x.feel, pd: x.pd == null ? null : x.pd, se: x.se == null ? null : x.se });
    });
    return out;
  }
  /* 이 줄이 클래식 운동 칸에 들어갈 수 있나: 목록 운동 + (kg·lb) 부하 + 회 단위 */
  function isClassic(r) {
    if (!r || r.type !== 'ex' || !r.ex_id) return false;
    return (r.sets || []).every(s => {
      const lo = s.load, q = s.qty;
      if (lo && (lo.txt || ((lo.u || 'kg') !== 'kg' && lo.u !== 'lb'))) return false;
      if (q && (q.u || '회') !== '회') return false;
      return true;
    });
  }
  function rowsToSlots(rows) {
    return (rows || []).filter(isClassic).slice(0, 6).map(r => ({ id: r.ex_id, name: r.name || null, feel: r.feel, pd: r.pd, se: r.se,
      sets: (r.sets || []).map(s => ({ t: s.t || 'M', w: s.load && s.load.v != null ? Math.round((s.load.u === 'lb' ? s.load.v * 0.45359237 : s.load.v) * 100) / 100 : null,
        r: s.qty && s.qty.v != null ? s.qty.v : null, done: !!s.done, rpe: s.rpe == null ? null : s.rpe, vas: s.vas == null ? null : s.vas })) }));
  }
  /* 저장된 수업에서 줄 꺼내기 (note 가 없는 v1 수업은 slots 에서 바꿔서) */
  const rowsOf = l => l && l.note && Array.isArray(l.note.rows) ? l.note.rows : slotsToRows(l && l.slots);
  const modeOf = l => l && l.note && l.note.mode === 'free' ? 'free' : 'classic';
  const mkNote = (mode, rows) => ({ v: 2, mode: mode === 'free' ? 'free' : 'classic', rows: rows });

  /* ---------- 클래식 화면 : 6칸 + 자유 기록 ---------- */
  /* rows → {slots:[6칸(없으면 null)], free:[클래식에 못 들어간 줄], at:[칸 → rows 안 위치]} 줄 순서는 그대로 */
  function classicView(rows) {
    const slots = [null, null, null, null, null, null], at = [], free = [], freeAt = []; let n = 0;
    (rows || []).forEach((r, i) => { if (n < 6 && isClassic(r)) { slots[n] = r; at[n] = i; n++ } else { free.push(r); freeAt.push(i) } });
    return { slots: slots, free: free, at: at, freeAt: freeAt, count: n };
  }
  /* 클래식에서 k번째 칸(0~5)을 바꾸거나(row) 비우기(null). 줄 순서·나머지 줄은 그대로 */
  function setClassicSlot(rows, k, row) {
    const v = classicView(rows), out = rows.slice();
    if (k < v.count) { if (row) out[v.at[k]] = row; else out.splice(v.at[k], 1) }
    else if (row) out.push(row);
    return out;
  }
  /* 노트 바꾸기 : 보는 방식만 바뀌고 줄은 그대로 (새 객체지만 내용은 같음) */
  function switchMode(note, mode) { return mkNote(mode, (note && note.rows) || []) }
  /* 프리 → 클래식으로 바꿀 때 알려 줄 줄 수 */
  const overflowCount = rows => classicView(rows).free.filter(r => r.type === 'ex' || r.type === 'text').length;

  /* ---------- 이름 비슷한 것 추천 (자동으로 바꾸지 않아요) ---------- */
  function lev(a, b) {
    const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur }
    return prev[n];
  }
  /* 적은 이름과 글자 1~2개 차이 나는 이름(띄어쓰기·대소문자 무시)을 가까운 순서로 */
  function similarNames(text, names) {
    const k = normName(text); if (!k) return [];
    const seen = {}, out = [];
    (names || []).forEach(n => { const kn = normName(n); if (!kn || seen[kn]) return; seen[kn] = 1; const d = lev(k, kn); if (d <= (k.length <= 2 ? 1 : 2)) out.push({ name: n, d: d }) });
    return out.sort((x, y) => x.d - y.d).map(x => x.name);
  }

  /* 두 줄 목록이 내용까지 같은지 (전환 테스트용) */
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  return { parseLine, toRow, textToEx, setText, rowText, slotsToRows, rowsToSlots, isClassic, rowsOf, modeOf, mkNote,
    classicView, setClassicSlot, switchMode, overflowCount, similarNames, normName, newId, same, LOAD_UNITS, QTY_UNITS, LOAD_WORDS, MAX_SETS };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WLP_FREE;
