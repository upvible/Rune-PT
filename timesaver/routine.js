/* 타임세이버 첫 화면의 "루틴": 운동 담기(최대 6개) → 위·아래 버튼으로 순서 → 세트별 무게·횟수·실천 체크 → 저장
   서버 함수 wlp_routine_set (wlp-schema-19.sql). 필요: routine-core.js(WLP_RTC) · ex.js(WLP_EX · WLP_LIST · WLP_P) · 전역 sb, toast, TD(), tdPerson */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const IC = {
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    fold: '<path d="m7 20 5-5 5 5"/><path d="m7 4 5 5 5-5"/>',
    unfold: '<path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    hist: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>'
  };
  const svg = k => '<svg class="cpi" viewBox="0 0 24 24">' + IC[k] + '</svg>';
  const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const dn = s => s.done == null ? (s.w != null && s.r != null) : !!s.done;   // 세트를 실천했나 (체크한 것만. 값이 없는 옛 임시 저장은 예전 규칙)
  const MAX = 6, TL = { W: '준비', M: '본', F: '실패' }, NEXT = { M: 'W', W: 'F', F: 'M' };
  let host = null, st = null, TP = null;
  const tp = () => TP || (TP = import('./lib/tpdoc.mjs?v=65'));
  const exId = id => (typeof WLP_EX !== 'undefined' && WLP_EX[id] && !WLP_EX[id].missing ? WLP_EX[id].name : '');
  const uidP = async () => { const r = await sb.auth.getSession(); return r.data && r.data.session && r.data.session.user.id };

  const exName = x => (typeof WLP_EX !== 'undefined' && WLP_EX[x.id] && !WLP_EX[x.id].missing ? WLP_EX[x.id].name : x.name) || '(이름 없음)';
  // 룬PT 와 같은 부하 규칙: 푸시업은 자세(v), 유산소는 거리·분(car 단위), 덤벨 좌우(lr,w2,r2)는 값만 보존해요
  const PU = [['inc90', '인클 골반'], ['inc60', '인클 주머니'], ['inc40', '인클 무릎'], ['floor', '맨땅'], ['dec30', '디클 30'], ['dec60', '디클 60']];
  const CAR_U = { cd1: ['km', '분'], cd2: ['층', '분'], cd3: ['km', '분'] };
  const XK = ['v', 'car', 'lr', 'w2', 'r2'];
  const kindOf = x => { const e = typeof WLP_EX !== 'undefined' && WLP_EX[x.id]; return (e && e.name === '푸시업') || (!e && x.name === '푸시업') ? 'pu' : e && e.part === 'cardio' ? 'car' : 'kg' };
  const unitOf = x => CAR_U[x.id] || ['km', '분'];
  const puName = v => (PU.find(a => a[0] === v) || PU[3])[1];
  const withX = (q, s) => { XK.forEach(k => { if (s[k] != null) q[k] = s[k] }); return q };
  const blank = x => [0, 1, 2].map(() => { const q = { t: 'M', w: null, r: null, done: false }; const k = x && kindOf(x); if (k === 'pu') q.v = 'floor'; else if (k === 'car') q.car = unitOf(x)[0]; return q });
  const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) || n < 0 ? null : n };
  // 세트는 0개로 시작해요. 룬PT 는 세트 없는 운동을 못 다뤄서 저장할 때만 빈 세트 1칸을 넣고, 읽을 때 다시 빼요
  const isBlank = s => s.w == null && s.r == null && !s.done && s.vas == null && s.rpe == null && (s.t || 'M') === 'M' && (!s.v || s.v === 'floor');
  const bare = sets => ((sets || []).length === 1 && isBlank(sets[0]) ? [] : sets || []);
  const pad = x => (x.sets && x.sets.length ? x.sets : [blank(x)[0]]);
  const clean = list => list.filter(x => x && x.id).slice(0, MAX).map(x => ({ id: x.id, name: exName(x), sets: pad(x).map(s => withX({ t: s.t || 'M', w: s.w, r: s.r, done: dn(s) }, s)) }));
  const cleanFull = list => list.filter(x => x && x.id).slice(0, MAX).map(x => {   // 룬PT 에 쓸 때: 통증·힘든 정도·어려운 정도·자신감까지
    const o = { id: x.id, name: exName(x), sets: pad(x).map(s => { const q = withX({ t: s.t || 'M', w: s.w, r: s.r, done: dn(s) }, s); if (s.vas != null) q.vas = s.vas; if (s.rpe != null) q.rpe = s.rpe; return q }) };
    if (x.pd != null) o.pd = x.pd; if (x.se != null) o.se = x.se; return o;
  });
  const keep = (x, sets) => Object.assign({}, x, { sets });
  const kx = x => x.k || x.id;   // 기록을 거는 칸 이름 (routine-core.js)
  const colorOf = id => (typeof WLP_PC !== 'undefined' && typeof WLP_EX !== 'undefined' && WLP_EX[id] && WLP_PC[WLP_EX[id].part]) || '#8a94a6';
  const eqTag = e => e ? ((e.eq && typeof RuneCatalog !== 'undefined' && RuneCatalog.EQ_LABEL[e.eq]) || (e.m ? '머신' : '')) : '';
  const subOf = id => { const e = typeof WLP_EX !== 'undefined' && WLP_EX[id]; return e && !e.missing ? [(typeof WLP_P !== 'undefined' && WLP_P[e.part]) || '', eqTag(e)].filter(Boolean).join(' · ') : '' };
  const nDone = x => x.sets.filter(dn).length;
  const sumOf = x => {
    const k = kindOf(x), ss = x.sets.filter(s => (k === 'pu' ? s.r != null : s.w != null && s.r != null)), l = ss[ss.length - 1];
    const tail = !l ? '' : k === 'pu' ? puName(l.v) + '×' + l.r : k === 'car' ? l.w + (l.car || unitOf(x)[0]) + '·' + l.r + '분' : l.w + 'kg×' + l.r;
    return x.sets.length ? nDone(x) + '/' + x.sets.length + ' 세트' + (tail ? ' · ' + tail : '') : '세트 0';
  };
  const subSum = x => { const a = subOf(x.id); return (a ? a + ' · ' : '') + sumOf(x) };
  const pct = x => Math.round(nDone(x) / Math.max(1, x.sets.length) * 100);
  const statOf = () => { let t = 0, d = 0; st.list.forEach(x => { t += x.sets.length; d += nDone(x) }); return '운동 ' + st.list.length + '개 · 세트 ' + d + '/' + t + ' 완료' };
  function initOpen() {   // 처음 열 때: 아직 끝나지 않은 첫 운동만 펼쳐요. 나머지는 접어요
    const f = st.list.findIndex(x => !x.sets.length || x.sets.some(s => !dn(s))), o = {};
    st.list.forEach((x, i) => { o[kx(x)] = i === f }); st.open = o;
  }
  function fillOpen() { st.list.forEach(x => { if (!(kx(x) in st.open)) st.open[kx(x)] = false }) }
  const MK = { vas: ['통증', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], rpe: ['힘든 정도', [6, 7, 8, 9, 9.5, 10]], pd: ['어려운 정도', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], se: ['자신감', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]] };

  function close() { const lock = st ? st.lock : true; if (st) { clearTimeout(st.tm); clearInterval(st.poll); document.removeEventListener('visibilitychange', st.vis) } if (host) { host.remove(); host = null } st = null; document.body.classList.toggle('hm-lock', lock); window.dispatchEvent(new Event('rt-close')) }
  function mount() {
    if (!host) { host = document.createElement('div'); host.className = 'cp rt'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.append(host) }
    host.onclick = null; host.innerHTML = st.pick ? pickHTML() : listHTML(); (st.pick ? bindPick : bindList)();
  }

  /* 입력창: 룬PT 와 같은 저장소(app_state 'tp:날짜')를 직접 읽고 써요. 룬PT 에서 적은 내용이 그대로 보이고, 여기서 적은 내용도 룬PT 에 바로 보여요.
     입력할 때마다 0.8초 뒤 자동 저장하고(이 기기에도 임시 보관), 룬PT 쪽에서 바뀌면 입력 중이 아닐 때 가져와요. */
  function open(id, seed) {   // seed: 무브먼트 노트에서 고른 운동 [{id,name}] — 입력창에 없으면 담아요
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    const p = tdPerson(it, o.people, o.les);
    if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    return openWith(it, p, seed);
  }
  // 캘린더 일정에서 바로 열기. 수업 칸(wlp_schedule)이나 회원 카드를 못 찾으면 false (일정 창을 대신 열어요). info: '일정 정보' 버튼이 부를 것
  async function openAt(scheduleId, info) {
    try {
      const s = await sb.from('wlp_schedule').select('*').eq('id', scheduleId).maybeSingle(); if (s.error || !s.data) return false;
      const it = s.data, [a, b] = await Promise.all([
        sb.from('wlp_people').select('*').eq('owner_id', it.staff_id).is('merged_into', null),
        sb.from('wlp_lessons').select('person_id').eq('schedule_id', it.id).maybeSingle()]);
      if (a.error || b.error) return false;
      const p = tdPerson(it, a.data || [], b.data ? { [it.id]: b.data } : {}); if (!p) return false;
      const go = () => openWith(it, p, null, info);
      if (!window.TS_WHO) { await go(); return !!st }
      let run = null;
      await window.TS_WHO.ask(it, p, () => (run = go()), () => openAt(scheduleId, info));
      if (!run) return true;   // 확인 팝업이 떠 있어요
      await run; return !!st;
    } catch (e) { return false }
  }
  async function openWith(it, p, seed, info) {
    if (st) return;
    const day = String(it.day).slice(0, 10), time = hm(it.start_min);
    let list = [], tpItem = null, tpTs = 0, uid = null, T = null, draft = null, memo0 = {}, coach0 = {}, r0mv = {};
    try { draft = JSON.parse(localStorage.getItem('wlp-rt-draft:' + it.id) || 'null') } catch (e) { draft = null }
    try {
      [T, uid] = await Promise.all([tp(), uidP(), typeof wlpCatLoad === 'function' ? wlpCatLoad(sb) : null]);   // 만든 종목 이름·검색
      const [r, rune] = await Promise.all([
        it.draft ? { data: { slots: it.draft.list, mv: it.draft.mv } } : sb.from('wlp_lessons').select('slots,mv').eq('schedule_id', it.id).maybeSingle(),
        uid && !it.draft ? T.readItem(sb, uid, day, time, p.name).catch(() => null) : null]);
      if (r.error) throw r.error;
      if (rune) { tpItem = rune.item; tpTs = rune.ts }
      r0mv = (r.data && r.data.mv) || {};
      const mine = ((r.data && r.data.slots) || []).filter(x => x && x.id);
      memo0 = (r.data && r.data.mv && r.data.mv.memo) || {};
      coach0 = toLog((r.data && r.data.mv && r.data.mv.coach) || {});
      const fromRune = tpItem ? T.toEditor(tpItem.slots, exId) : [];
      const base = fromRune.length ? fromRune : mine;
      list = base.slice(0, MAX).map(x => keep(x, bare(x.sets).map(s => Object.assign({}, s, { t: s.t || 'M', w: s.w == null ? null : s.w, r: s.r == null ? null : s.r }))));
    } catch (e) { return toast('루틴을 불러오지 못했어요') }
    st = { it, p, list, pick: false, part: '', q: '', busy: false, day, time, uid, T, hasItem: !!tpItem, tpTs, ver: 0, savedVer: 0, saving: false, tm: 0, poll: 0, mid: null };
    st.draft = it.draft || null; st.info = info || null; st.lock = info || it.draft ? document.body.classList.contains('hm-lock') : true;
    st.hist = {}; st.used = {}; st.recent = []; st.phr = []; st.memo = memo0; st.coach = coach0; st.pop = null; st.form = null; st.task = { id: '_task', name: '', sets: [] }; st.mq = Promise.resolve(); st.lq = Promise.resolve(); st.lib = null;
    if (draft && draft.dirty && Array.isArray(draft.list)) { st.list = draft.list.slice(0, MAX).map(x => keep(x, x.sets || [])); touch() }   // 저장 못 하고 닫힌 입력이 있으면 이어서 저장해요
    st.undo = null; C().setKeys(st.list, r0mv.dup);
    if (Array.isArray(seed)) { let add = 0; seed.forEach(x => { if (x && x.id && st.list.length < MAX && !st.list.some(y => y.id === x.id)) { st.list.push({ id: x.id, name: x.name, sets: [] }); add++ } }); if (add) touch() }
    st.nt = window.TS_NOTE ? window.TS_NOTE.pick(r0mv) : {}; st.prevL = []; st.noteOpen = !st.list.length; st.pastOpen = false; st.noOpen = false; st.ntm = 0;
    const moved = adoptMemo(); initOpen(); mount(); loadHist(st); loadPast(st); if (moved) memoSave(); loadLib(st);
    st.vis = () => { if (document.visibilityState === 'visible') pullIn() };
    document.addEventListener('visibilitychange', st.vis);
    st.poll = setInterval(pullIn, 12000);
  }

  function touch() {   // 입력이 바뀔 때마다: 이 기기에 임시 보관 + 0.8초 뒤 서버 저장
    if (!st) return; st.ver++;
    try { localStorage.setItem('wlp-rt-draft:' + st.it.id, JSON.stringify({ list: st.list, dirty: true, t: Date.now() })) } catch (e) { /* 임시 보관 실패는 건너뛰어요 */ }
    clearTimeout(st.tm); st.tm = setTimeout(persist, 800);
  }
  async function persist() {
    const s = st; if (!s) return true;
    if (s.saving) { clearTimeout(s.tm); s.tm = setTimeout(persist, 400); return false }
    if (s.ver === s.savedVer) return true;
    s.saving = true; const v = s.ver, snap = clean(s.list), full = cleanFull(s.list); let ok = true;
    if (s.draft) { s.draft.list = full; ok = await window.TS_QUICK.save(s.draft) } else try {
      if (s.uid) {
        try {
          if (!s.hasItem && s.mid == null) s.mid = (await s.T.findMid(sb, s.uid, s.p.name)) || false;
          s.tpTs = await s.T.writeItem(sb, s.uid, s.day, { time: s.time, name: s.p.name, mid: s.mid || null, list: full }); s.hasItem = true;
        } catch (e) { ok = false; if (!s.warned) { s.warned = 1; toast('룬PT 쪽에 저장하지 못했어요') } }
      }
      const r = await sb.rpc('wlp_routine_set', { p_schedule: s.it.id, p_person: s.p.id, p_slots: snap });
      if (r.error) throw r.error;
    } catch (e) {
      ok = false;
      const m = String((e && e.message) || e);
      toast(/could not find|schema cache/i.test(m) || (e && e.code === 'PGRST202') ? '저장하려면 SQL 19단계를 먼저 실행해 주세요' : '저장하지 못했어요: ' + m.slice(0, 60));
    }
    s.saving = false;
    if (ok) { s.savedVer = v; if (s.ver === v) { try { localStorage.removeItem('wlp-rt-draft:' + s.it.id) } catch (e) { /* 지우기 실패는 건너뛰어요 */ } } }
    if (st === s && s.ver !== s.savedVer && ok) { clearTimeout(s.tm); s.tm = setTimeout(persist, 200) }
    return ok;
  }
  async function pullIn() {   // 룬PT 에서 바뀐 내용을, 내가 입력 중이 아닐 때 가져와요
    const s = st; if (!s || s.draft || !s.uid || s.pick || s.saving || s.ver !== s.savedVer || s.pulling) return;
    if (host && host.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    s.pulling = true;
    try {
      const r = await s.T.readItem(sb, s.uid, s.day, s.time, s.p.name);
      if (st !== s || s.ver !== s.savedVer) return;
      if (r.ts > s.tpTs) {
        s.tpTs = r.ts;
        const nl = r.item ? s.T.toEditor(r.item.slots, exId).map(x => keep(x, bare(x.sets))) : s.list;
        if (JSON.stringify(cleanFull(nl)) !== JSON.stringify(cleanFull(s.list))) { s.list = C().setKeys(nl, C().dupOf(s.list)); s.hasItem = !!r.item; fillOpen(); mount(); toast('룬PT에서 바뀐 내용을 불러왔어요') }
      }
    } catch (e) { /* 다음에 다시 시도해요 */ }
    s.pulling = false;
  }
  async function pull(it, p) {   // 수업 완료 직전: 룬PT 에 적은 최신 운동을 수업 일지에 먼저 반영해요
    try {
      const [T, uid] = await Promise.all([tp(), uidP()]); if (!uid) return;
      const day = String(it.day).slice(0, 10), r = await T.readItem(sb, uid, day, hm(it.start_min), p.name);
      if (!r.item) return;
      const rs = clean(T.toEditor(r.item.slots, exId)); if (!rs.length) return;
      const l = await sb.from('wlp_lessons').select('slots').eq('schedule_id', it.id).maybeSingle();
      if (JSON.stringify(rs) === JSON.stringify(clean((l.data && l.data.slots) || []))) return;
      await sb.rpc('wlp_routine_set', { p_schedule: it.id, p_person: p.id, p_slots: rs });
    } catch (e) { /* 못 가져와도 수업 일지에 있는 내용으로 완료해요 */ }
  }

  const wCell = (x, i, j, s) => {   // 무게 칸: 푸시업은 자세 선택, 유산소는 거리(단위 표시), 나머지는 kg
    const k = kindOf(x);
    if (k === 'pu') return `<select class="rt-pu" data-v="${i}.${j}" aria-label="푸시업 자세">${PU.map(a => `<option value="${a[0]}"${(s.v || 'floor') === a[0] ? ' selected' : ''}>${a[1]}</option>`).join('')}</select>`;
    return `<input type="text" inputmode="decimal" data-w="${i}.${j}" value="${s.w == null ? '' : s.w}" aria-label="${k === 'car' ? '거리' : '무게'}"><em>${k === 'car' ? esc(s.car || unitOf(x)[0]) : 'kg'}</em>`;
  };
  const strip = (op, k, cur) => `<div class="rt-sv" role="group" aria-label="${MK[k][0]}">${MK[k][1].map(n => `<button type="button" class="${cur === n ? 'on' : ''}" data-sv="${op}|${n}">${n}</button>`).join('')}</div>`;
  const mkBtn = (op, k, v) => `<button type="button" class="rt-m${v == null ? '' : k === 'vas' && v >= 4 ? ' wr' : ' has'}${st.op === op ? ' open' : ''}" data-op="${op}">${MK[k][0]}${v == null ? ' ·' : ' ' + v}</button>`;

  /* 지난 기록(날짜 버튼·직전 안내)과 운동별 특이사항. 과제·도전 결과는 세트 아래 박스로 적어요 */
  const MM = { sp: '특이사항' }, md = d => String(d).slice(5, 10).replace('-', '/');
  const cellOf = (x, s) => { const k = kindOf(x), w = s.w == null ? '' : (k === 'car' ? s.w + ' ' + (s.car || unitOf(x)[0]) : s.w + 'kg'), r = s.r == null ? '' : s.r + (k === 'car' ? unitOf(x)[1] : '회'); return [w, r].filter(Boolean).join(' × ') || '기록 없음' };
  async function loadHist(s) {   // 이 회원의 지난 수업에서 운동별 기록 · 최근 2차시 운동 · 대화 문장을 읽어요 (읽기만 해요)
    try {
      const r = await sb.from('wlp_lessons').select('day,slots,mv').eq('person_id', s.p.id).eq('status', '완료').neq('schedule_id', s.it.id).order('day', { ascending: false }).order('start_min', { ascending: false }).limit(40);
      if (r.error) throw r.error;
      const h = {}, used = {}, recent = [];
      (r.data || []).forEach((l, n) => {
        const xs = (l.slots || []).filter(x => x && x.id);
        xs.forEach(x => { const sets = bare(x.sets); if (!used[x.id]) used[x.id] = { rank: n, day: l.day }; if (sets.length) { const a = h[x.id] || (h[x.id] = []), z = a[a.length - 1]; if (z && z.lid === n) z.sets = z.sets.concat(sets); else a.push({ lid: n, day: l.day, sets }) } });
        if (xs.length && recent.length < 2) recent.push({ day: l.day, items: xs.map(x => ({ id: x.id, name: x.name, sets: bare(x.sets) })) });
      });
      Object.keys(h).forEach(k => { h[k] = h[k].slice(0, 5) });
      if (st !== s) return; s.hist = h; s.used = used; s.recent = recent; s.phr = (r.data || []).slice(0, 4).map(l => toLog((l.mv && l.mv.coach) || {}));
      s.past = (r.data || []).reduce((a, l) => { const c = toLog((l.mv && l.mv.coach) || {}); Object.keys(c).forEach(id => c[id].log.forEach(q => a.push({ cat: catOf(id, c[id].n), t: q.t, text: q.text }))); return a }, []); seedLib(s);
      if (s.pick) { const el = host && host.querySelector('#rt-pl'); if (el) el.innerHTML = pickBody() }
      else if (!s.pop && !(host && host.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) mount();
    } catch (e) { /* 지난 기록을 못 읽어도 입력은 그대로 할 수 있어요 */ }
  }
  const exExtra = (x, i) => {
    const h = (st.hist[x.id] || []).slice(0, 4), m = st.memo[kx(x)] || {};
    return (h.length ? `<div class="rt-dts">${h.map((q, k) => `<button type="button" class="rt-dt" data-hd="${i}|${k}">${svg('hist')}${md(q.day)}</button>`).join('')}</div>` : '')
      + `<div class="rt-dts">${Object.keys(MM).map(k => `<button type="button" class="rt-dt${m[k] ? ' has' : ''}" data-mm="${i}|${k}">${m[k] ? svg('check') : ''}${MM[k]}</button>`).join('')}<span class="rt-ctl"><span class="rt-ar row"><button type="button" class="rt-ab" data-mv="${i}|-1" aria-label="위로"${i === 0 ? ' disabled' : ''}>${svg('up')}</button><button type="button" class="rt-ab" data-mv="${i}|1" aria-label="아래로"${i === st.list.length - 1 ? ' disabled' : ''}>${svg('down')}</button></span><button type="button" class="rt-x" data-del="${i}" aria-label="운동 빼기">${svg('x')}</button></span></div>`;
  };
  const hintHTML = (x, i, j) => { const h = (st.hist[x.id] || [])[0]; if (!h) return ''; const s = h.sets[j] || h.sets[h.sets.length - 1]; return s && (s.w != null || s.r != null) ? `<button type="button" class="rt-hint" data-hf="${i}.${j}">직전 ${esc(cellOf(x, s))}</button>` : '' };
  /* 대화 · 큐잉 · 과제 · 도전 결과: 수업 기록의 mv.coach[종목] = { n: 이름, log: [{ at: 앞선 세트 수, t: 'talk'|'cue'|'hw'|'res', text, who: 'T'|'C'(대화만), after, show, ts }] }.
     적은 순서대로 세트 사이에 쌓여요. 서명 완료 뒤 '보이기'를 켠 것만 회원 링크에 나가요 */
  const AFTER = ['좋아짐', '그대로', '다음에 더'];
  const NAME = { talk: '대화', cue: '큐잉', hw: '과제', res: '도전과제' }, PHRASES = 8, RES = ['성공', '부분', '다음에'];
  const C = () => window.WLP_RTC, LT = { cue: 'cue', hw: 'hw', res: 'ch' };
  const WHO = { T: '트레이너', C: '회원' };
  function toLog(coach) {   // 세트별로 적던 예전 모양({s:[...]})도 순서 기록으로 바꿔 읽어요
    const out = {};
    Object.keys(coach || {}).forEach(k => {
      const c = coach[k] || {}, log = Array.isArray(c.log) ? c.log.slice() : [];
      if (!Array.isArray(c.log)) (c.s || []).forEach((q, j) => ['talk', 'cue'].forEach(t => { if (q && q[t]) log.push({ at: j + 1, t, text: q[t], after: t === 'cue' ? q.after || '' : '', show: q.show !== false, ts: 0 }) }));
      if (log.length) out[k] = { n: c.n || '', log };
    });
    return out;
  }
  function phrases() {   // 이 회원이 최근(오늘 + 지난 4세션)에 한 말, 최신 순 8개. 새 표현이 들어오면 가장 오래된 것이 밀려나요
    const seen = new Set();
    [st.coach].concat(st.phr).forEach(c => Object.keys(c).reduce((a, k) => a.concat(c[k].log.filter(e => e.t === 'talk')), []).reverse().sort((a, b) => (b.ts || 0) - (a.ts || 0)).forEach(e => seen.add(e.text)));
    return [...seen].slice(0, PHRASES);
  }
  const logOf = id => (st.coach[id] && st.coach[id].log) || [];
  const TASK = '_task', xAt = i => (+i < 0 ? st.task : st.list[+i]), byId = id => (id === TASK ? st.task : st.list.find(y => kx(y) === id));   // -1 = 과제 · 도전 칸
  const nameOf = x => (x.id === TASK ? '' : exName(x));
  const partOf = k => { const id = String(k).split('#')[0]; return typeof WLP_EX !== 'undefined' && WLP_EX[id] && !WLP_EX[id].missing ? WLP_EX[id].part : '' };
  const catOf = (id, name) => C().cueCat(partOf(id), (typeof WLP_EX !== 'undefined' && WLP_EX[id] && !WLP_EX[id].missing && WLP_EX[id].name) || name);
  /* 큐잉(갈래별)·과제·도전과제 저장 칸: app_state 'tslib:회원'. ts 를 넣지 않아서 룬PT 동기화는 이 문서를 건너뛰어요 */
  const libKey = s => 'tslib:' + s.p.id;
  async function readLib(s) {
    const r = await sb.from('app_state').select('data').eq('owner_id', s.uid).eq('key', libKey(s)).maybeSingle(); if (r.error) throw r.error;
    return r.data && r.data.data;
  }
  async function loadLib(s) {
    if (!s.uid) { s.lib = C().fix(null); return }
    try { const d = await readLib(s); if (d) s.lib = C().fix(d); else s.noLib = true; seedLib(s) } catch (e) { /* 못 읽으면 칸을 비워 두고, 덮어쓰지 않아요 */ }
    if (st === s && s.form && !typing()) mount();
  }
  function seedLib(s) { if (s.noLib && !s.lib && s.past) s.lib = C().seed(s.past) }
  const typing = () => host && host.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName);
  function libOp(fn) {   // 읽고 → 고치고 → 저장 (한 번에 하나씩)
    const s = st; if (!s) return;
    if (s.lib) fn(s.lib);
    if (!s.uid) return;
    s.lq = s.lq.then(async () => {
      try {
        const d = await readLib(s), lib = d ? C().fix(d) : (s.lib || C().seed(s.past || []));
        fn(lib); s.lib = lib;
        const w = await sb.from('app_state').upsert({ owner_id: s.uid, key: libKey(s), data: lib, updated_at: new Date().toISOString() }, { onConflict: 'owner_id,key' }); if (w.error) throw w.error;
        s.noLib = false;
      } catch (e) { toast('저장 칸을 저장하지 못했어요') }
    });
  }
  function adoptMemo() {   // 예전 '과제 부여·도전 결과' 메모는 박스로 옮겨 보여 줘요
    let moved = false;
    st.list.forEach(x => {
      const m = st.memo[kx(x)]; if (!m || (!m.hw && !m.res)) return;
      const c = st.coach[kx(x)] || { n: exName(x), log: [] };
      ['hw', 'res'].forEach(t => { if (m[t]) { c.log.push({ at: x.sets.length, t, text: m[t], after: '', show: false, ts: 0 }); delete m[t]; moved = true } });
      st.coach[kx(x)] = c; if (!m.next && !m.sp && m.alt == null) delete st.memo[kx(x)];
    });
    return moved;
  }
  const lineOf = x => {   // 화면에 보이는 순서: 세트 {j} 와 기록 {k}
    const n = x.sets.length, out = [];
    for (let at = 0; at <= n; at++) { logOf(kx(x)).forEach((e, k) => { if (Math.min(e.at, n) === at) out.push({ k }) }); if (at < n) out.push({ j: at }) }
    return out;
  };
  function moveItem(i, p, d) {   // 박스 한 칸 위·아래로
    commitForm(); const x = xAt(i), list = lineOf(x), q = p + d; if (q < 0 || q >= list.length) return;
    [list[p], list[q]] = [list[q], list[p]];
    const logs = logOf(kx(x)), sets = [], out = []; let saved = false;
    list.forEach(a => { if (a.j != null) sets.push(x.sets[a.j]); else { const e = logs[a.k]; if (e.at !== sets.length) saved = true; e.at = sets.length; if (a.k !== out.length) saved = true; out.push(e) } });
    const reordered = sets.some((s, j) => s !== x.sets[j]);
    x.sets = sets; if (out.length) st.coach[kx(x)].log = out;
    st.op = ''; if (saved) memoSave(); if (reordered) touch(); mount();
  }
  function slotsHTML(f) {
    const lt = LT[f.t], l = st.lib ? C().listOf(st.lib, lt, f.cat) : [];
    const rows = l.map((v, i) => `<div class="rt-slot"><button type="button" class="${f.text === v ? 'on' : ''}" data-use="${i}">${esc(v)}</button><button type="button" class="rt-x" data-rm="${i}" aria-label="저장한 문장 지우기">${svg('x')}</button></div>`).join('');
    return `<div class="rt-cnt"><span>${esc(st.p.name)}${f.t === 'cue' ? ' · ' + C().CATS[f.cat] : ''}</span><span>${l.length}/${C().CAP[lt]}</span></div>${rows}${f.t === 'cue' ? '' : '<div class="rt-empty"></div>'.repeat(Math.max(0, C().CAP[lt] - l.length))}`;
  }
  function formHTML(x) {
    const f = st.form, t = f.t === 'talk', say = t || f.t === 'cue', chips = (attr, list, cur) => list.length ? `<div class="mv-chips">${list.map(v => `<button type="button" class="mv-chip${cur === v ? ' on' : ''}" ${attr}="${esc(v)}">${esc(v)}</button>`).join('')}</div>` : '';
    return `<div class="rt-form ${f.t}">${t ? `<div class="rt-tc" role="group" aria-label="말한 사람">${Object.keys(WHO).map(k => `<button type="button" class="${f.who === k ? 'on' : ''}" data-who="${k}" aria-pressed="${f.who === k}">${k} ${WHO[k]}</button>`).join('')}</div>` : ''}
      ${f.t === 'cue' ? `<div class="rt-cats" role="group" aria-label="큐잉 갈래">${Object.keys(C().CATS).map(k => `<button type="button" class="${f.cat === k ? 'on' : ''}" data-cat="${k}" aria-pressed="${f.cat === k}">${C().CATS[k]}</button>`).join('')}</div>` : ''}
      ${t ? chips('data-cp', phrases(), f.text) : slotsHTML(f)}
      <textarea class="cp-hw" id="rt-co" rows="2" maxlength="200" placeholder="${t ? '나눈 말' : f.t === 'cue' ? '고칠 것' : NAME[f.t]}" aria-label="${NAME[f.t]}">${esc(f.text)}</textarea>
      ${f.t === 'cue' ? chips('data-af', AFTER, f.after) : ''}
      ${say ? `<button type="button" class="rt-show${f.show ? ' on' : ''}" data-co="show" role="switch" aria-checked="${f.show}"><span>회원에게 보이기</span><i></i></button>` : ''}
      ${f.t === 'hw' ? `<button type="button" class="rt-make" data-co="alt">${svg('plus')}대체 종목 만들기</button>` : ''}
      <div class="cp-acts"><button type="button" class="cp-b" data-co="${f.k == null ? 'x' : 'rm'}">${f.k == null ? '닫기' : '지우기'}</button><button type="button" class="cp-b pri" data-co="save">${svg('check')}저장</button></div></div>`;
  }
  function timelineHTML(x, i, setHTML) {   // 세트와 기록을 적은 순서대로. 박스마다 오른쪽에 위·아래
    const f = st.form && st.form.id === kx(x) ? st.form : null, list = lineOf(x);
    const arrows = p => `<span class="rt-ud"><button type="button" data-mi="${i}|${p}|-1" aria-label="위로"${p === 0 ? ' disabled' : ''}>${svg('up')}</button><button type="button" data-mi="${i}|${p}|1" aria-label="아래로"${p === list.length - 1 ? ' disabled' : ''}>${svg('down')}</button></span>`;
    const say = (e, k) => `<button type="button" class="rt-say ${e.t}" data-ed="${i}|${k}">${e.t === 'talk' && e.who ? `<i class="rt-who ${e.who}" aria-label="${WHO[e.who]}">${e.who}</i>` : `<i>${NAME[e.t]}</i>`}<span>${esc(e.text)}</span>${e.after ? `<em>${esc(e.after)}</em>` : ''}${e.show === false && (e.t === 'talk' || e.t === 'cue') ? '<em>나만 보기</em>' : ''}</button>`;
    const marks = (e, k) => e.t !== 'res' ? say(e, k) : `<div>${say(e, k)}<div class="rt-res">${RES.map(v => `<button type="button" class="${e.r === v ? 'on' : ''}" data-rr="${i}|${k}|${v}" aria-pressed="${e.r === v}">${v}</button>`).join('')}</div></div>`;
    const out = list.map((a, p) => a.j != null ? `<div class="rt-line">${setHTML(x.sets[a.j], a.j)}${arrows(p)}</div>` : f && f.k === a.k ? formHTML(x) : `<div class="rt-line">${marks(logOf(kx(x))[a.k], a.k)}${arrows(p)}</div>`).join('');
    const add = (t, label) => `<button type="button" class="${t}" data-new="${i}|${t}">${svg('plus')}${label}</button>`;
    const adds = i < 0 ? '' : `${add('talk', '대화')}${add('cue', '큐잉')}<button type="button" class="set" data-as="${i}">${svg('plus')}세트</button>`;
    return out + (f && f.k == null ? formHTML(x) : '') + `<div class="rt-adds">${adds}</div>`;
  }
  function commitForm() {   // 열려 있는 입력칸을 기록에 넣어요 (빈칸이면 아무 일도 안 해요)
    const f = st.form; if (!f) return; st.form = null;
    const x = byId(f.id), text = f.text.trim(); if (!x || !text) return;
    const c = st.coach[kx(x)] || { n: nameOf(x), log: [] }, old = f.k == null ? null : c.log[f.k];
    const same = old && old.text === text, say = f.t === 'talk' || f.t === 'cue';
    const e = { at: old ? old.at : x.sets.length, t: f.t, text, after: f.t === 'cue' ? f.after : '', show: say && f.show, ts: same ? old.ts : Date.now() };
    if (f.t === 'talk' && f.who) e.who = f.who;
    if (old && old.r && same) e.r = old.r;
    if (LT[f.t] && !same) libOp(lib => C().add(lib, LT[f.t], f.cat, text));
    if (old) c.log[f.k] = e; else c.log.push(e);
    c.n = nameOf(x); st.coach[kx(x)] = c; memoSave();
  }
  const hasRec = x => x.sets.some(s => !isBlank(s)) || logOf(kx(x)).length > 0 || !!st.memo[kx(x)];
  function drop(i) {   // 운동을 빼면 그 칸의 메모·대화도 같이 빠져요. 적은 것이 있으면 먼저 묻고, '되돌리기'로 살릴 수 있어요
    const x = st.list[i]; if (!x) return false;
    if (hasRec(x) && !window.confirm((exName(x)) + ' 에 적은 기록이 있어요. 뺄까요?')) return false;
    const k = kx(x); st.list.splice(i, 1); if (st.form && st.form.id === k) st.form = null;
    st.undo = { x, i, memo: st.memo[k], coach: st.coach[k], open: st.open[k] };
    delete st.memo[k]; delete st.coach[k]; memoSave(); return true;
  }
  function undoDrop() {
    const u = st.undo; if (!u) return;
    if (st.list.length >= MAX) return toast('운동은 6개까지예요');
    if (st.list.some(y => kx(y) === kx(u.x))) { const k = C().freeKey(u.x.id, st.list); if (k === u.x.id) delete u.x.k; else u.x.k = k }
    st.list.splice(Math.min(u.i, st.list.length), 0, u.x);
    if (u.memo) st.memo[kx(u.x)] = u.memo; if (u.coach) st.coach[kx(u.x)] = u.coach; st.open[kx(u.x)] = u.open;
    st.undo = null; touch(); memoSave();
  }
  const undoHTML = () => (st.undo ? `<button type="button" class="cp-b rt-undo" data-pa="undo" data-undo>${svg('hist')}${esc(exName(st.undo.x))} 되돌리기</button>` : '');
  const TOOLS = [['body', '맨몸'], ['band', '밴드'], ['dumbbell', '덤벨'], ['cable', '케이블'], ['machine', '머신'], ['foam', '폼롤러']];
  function openAlt(id) {
    if (st.list.length >= MAX) return toast('운동은 6개까지예요');
    const x = byId(id); if (!x) return;
    st.form = null; st.pop = { kind: 'alt', src: id, name: '', base: nameOf(x), tool: 'body', dose: '', memo: '' }; mount();
  }
  async function makeAlt() {   // 룬PT '새 종목'과 같은 표(exercise_catalog)에 만들어서 룬PT 와 검색에도 보여요
    const s = st, q = s && s.pop; if (!q || q.kind !== 'alt' || q.busy) return;
    const name = q.name.trim(); if (!name) return toast('종목 이름을 적어 주세요');
    let e = cat().find(y => y.name === name);
    if (!e) {
      const eq = typeof RuneCatalog !== 'undefined' && RuneCatalog.EQ_LABEL[q.tool] ? q.tool : '';
      const v = RuneCatalog.makeRow({ name, part: partOf((s.list.find(y => exName(y) === q.base.trim()) || {}).id) || 'core', aliases: '', machine: q.tool === 'machine', eq }, WLP_CAT.rows);
      if (!v.ok) return toast(v.reason);
      const row = v.row, rec = { id: row.id, name: row.name, part: row.part, aliases: '', is_machine: !!row.is_machine, status: 'active', merged_into: null, sort: row.sort, tier: null, meta: row.meta || {} };
      q.busy = true;
      try {
        let w = await sb.from('exercise_catalog').upsert(rec, { onConflict: 'id' });
        if (w.error && /meta/i.test(w.error.message || '')) { delete rec.meta; w = await sb.from('exercise_catalog').upsert(rec, { onConflict: 'id' }) }
        if (w.error) throw w.error;
      } catch (err) { q.busy = false; return toast(/row-level security|permission|42501/i.test(String((err && (err.message || err.code)) || '')) ? '트레이너 계정으로 로그인해야 종목을 만들 수 있어요' : '종목을 만들지 못했어요') }
      Object.assign(WLP_CAT.EXS, { [row.id]: RuneCatalog.build([row], {}).EXS[row.id] }); e = WLP_CAT.EXS[row.id];
    }
    if (st !== s) return;
    if (s.list.length >= MAX) return toast('운동은 6개까지예요');
    const d = C().dose(q.dose), at = s.list.findIndex(y => kx(y) === q.src) + 1;
    const sets = Array.from({ length: d.sets }, () => ({ t: 'M', w: null, r: d.reps, done: false }));
    const nx = { id: e.id, name: e.name, sets }, nk = C().freeKey(e.id, s.list); if (nk !== e.id) nx.k = nk;
    s.list.splice(at || s.list.length, 0, nx); s.open[nk] = true;
    s.memo[nk] = { n: e.name, alt: q.base.trim(), tool: (TOOLS.find(a => a[0] === q.tool) || [0, ''])[1], dose: q.dose.trim(), how: q.memo.trim() };
    s.pop = null; touch(); memoSave(); mount();
  }
  const altLine = id => { const m = st.memo[id]; if (!m || m.alt == null) return ''; return `<div class="rt-alt"><b>${esc(['대체', m.alt ? m.alt + ' 대신' : '', m.tool, m.dose].filter(Boolean).join(' · '))}</b>${m.how ? `<span>${esc(m.how)}</span>` : ''}</div>` };
  function popHTML() {
    const q = st.pop; if (!q) return '';
    if (q.kind === 'alt') {
      const inp = (k, label, ph) => `<p class="cp-s">${label}</p><input class="cp-hw" type="text" maxlength="30" data-al="${k}" placeholder="${ph}" value="${esc(q[k])}" aria-label="${label}">`;
      return `<div class="rt-pb" data-pc="x"></div><div class="rt-pp" role="dialog" aria-modal="true"><div class="rt-ph"><b>대체 종목 만들기</b><button type="button" class="rt-x" data-pc="x" aria-label="닫기">${svg('x')}</button></div>`
        + inp('name', '종목 이름', '예: 벽 푸시업') + inp('base', '대신하는 종목', '') + (st.list.length ? `<div class="mv-chips">${st.list.map(y => `<button type="button" class="mv-chip${q.base === exName(y) ? ' on' : ''}" data-base="${esc(exName(y))}">${esc(exName(y))}</button>`).join('')}</div>` : '') + `<p class="cp-s">도구</p><div class="mv-chips">${TOOLS.map(([k, n]) => `<button type="button" class="mv-chip${q.tool === k ? ' on' : ''}" data-tool="${k}" aria-pressed="${q.tool === k}">${n}</button>`).join('')}</div>`
        + inp('dose', '세트·횟수', '예: 3세트 15회') + inp('memo', '방법 메모', '') + `<div class="cp-acts"><button type="button" class="cp-b" data-pc="x">닫기</button><button type="button" class="cp-b pri" data-mkalt>${svg('check')}만들기</button></div></div>`;
    }
    const x = st.list[q.i]; if (!x) return '';
    const head = t => `<div class="rt-pb" data-pc="x"></div><div class="rt-pp" role="dialog" aria-modal="true"><div class="rt-ph"><b>${esc(t)}</b><button type="button" class="rt-x" data-pc="x" aria-label="닫기">${svg('x')}</button></div>`;
    if (q.kind === 'hist') {
      const h = (st.hist[x.id] || [])[q.k]; if (!h) return '';
      return head(md(h.day) + ' · ' + exName(x)) + h.sets.map((s, j) => `<div class="rt-pl"><b>${j + 1}세트</b><span>${esc(cellOf(x, s))}</span><small>${[TL[s.t || 'M'], s.vas != null ? '통증 ' + s.vas : '', s.rpe != null ? '힘든 정도 ' + s.rpe : ''].filter(Boolean).join(' · ')}</small></div>`).join('') + '</div>';
    }
    const m = st.memo[kx(x)] || {}, inp = (id, v, ph) => `<input class="cp-hw" id="${id}" type="text" maxlength="120" placeholder="${ph}" value="${esc(v || '')}" aria-label="${ph}">`;
    return head(exName(x) + ' · ' + MM[q.k]) + inp('rt-m1', m[q.k], '예: 오른쪽 어깨 살짝 뻐근')
      + `<div class="cp-acts"><button type="button" class="cp-b" data-pc="x">닫기</button><button type="button" class="cp-b pri" data-pc="save">${svg('check')}저장</button></div></div>`;
  }
  async function loadPast(s) {   // 지난 수업 노트 (서명 전 수업도 포함)
    try {
      const r = await sb.from('wlp_lessons').select('day,mv').eq('person_id', s.p.id).neq('schedule_id', s.it.id).lt('day', s.day).order('day', { ascending: false }).limit(60);
      if (r.error) throw r.error;
      s.prevL = r.data || []; if (st === s && !typing()) mount()
    } catch (e) { /* 지난 기록 없이 써요 */ }
  }
  function noteSave(later) {   // 노트 값(컨디션·에피소드·도전)을 수업 기록의 mv 에 저장. 글자 입력은 잠시 모아서
    const s = st; if (!s) return Promise.resolve();
    clearTimeout(s.ntm); s.ntm = 0;
    if (later) { s.ntm = setTimeout(() => { s.ntm = 0; noteWrite(s) }, 700); return Promise.resolve() }
    return noteWrite(s);
  }
  const mvDraft = s => { s.draft.mv = Object.assign({}, s.draft.mv, s.nt, { memo: s.memo, coach: s.coach, dup: C().dupOf(s.list) }); return window.TS_QUICK.save(s.draft) };
  function noteWrite(s) {
    return (s.mq = s.mq.then(async () => {
      if (s.draft) return mvDraft(s);
      try {
        const r = await sb.from('wlp_lessons').select('mv,episode_id').eq('schedule_id', s.it.id).maybeSingle(); if (r.error) throw r.error;
        const mv = Object.assign({}, (r.data && r.data.mv) || {}, s.nt, { memo: s.memo, coach: s.coach, dup: C().dupOf(s.list) });
        const w = await sb.rpc('wlp_lesson_mv_put', { p_schedule: s.it.id, p_person: s.p.id, p_episode: (r.data && r.data.episode_id) || null, p_mv: mv }); if (w.error) throw w.error;
      } catch (e) { s.mvErr = true; toast('노트를 저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 50)) }
    }));
  }
  const noteFlush = () => (st && st.ntm ? noteSave() : Promise.resolve());
  function memoSave() {   // 운동별 메모·대화는 수업 기록의 mv 에 저장해요 (무브먼트 노트 내용은 건드리지 않아요). 저장은 한 번에 하나씩
    const s = st; if (!s) return Promise.resolve();
    return (s.mq = s.mq.then(async () => {
      if (s.draft) return mvDraft(s);
      try {
        const r = await sb.from('wlp_lessons').select('mv,episode_id').eq('schedule_id', s.it.id).maybeSingle(); if (r.error) throw r.error;
        const mv = Object.assign({}, (r.data && r.data.mv) || {}, { memo: s.memo, coach: s.coach, dup: C().dupOf(s.list) });
        const w = await sb.rpc('wlp_lesson_mv_put', { p_schedule: s.it.id, p_person: s.p.id, p_episode: (r.data && r.data.episode_id) || null, p_mv: mv }); if (w.error) throw w.error;
      } catch (e) { toast(/could not find|schema cache/i.test(String((e && e.message) || e)) || (e && e.code === 'PGRST202') ? '저장하려면 SQL 22단계를 먼저 실행해 주세요' : '메모를 저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 50)) }
    }));
  }
  function bindExtra(all) {
    all('[data-hd]').forEach(e => e.onclick = () => { const [i, k] = e.dataset.hd.split('|').map(Number); st.pop = { kind: 'hist', i, k }; mount() });
    all('[data-mm]').forEach(e => e.onclick = () => { const [i, k] = e.dataset.mm.split('|'); st.pop = { kind: 'memo', i: +i, k }; mount(); const f = host.querySelector('#rt-m1'); if (f) f.focus() });
    all('[data-hf]').forEach(e => e.onclick = () => {   // 직전 기록을 입력칸에 넣어요
      const [i, j] = e.dataset.hf.split('.').map(Number), x = st.list[i], h = (st.hist[x.id] || [])[0], p = h && (h.sets[j] || h.sets[h.sets.length - 1]), s = x.sets[j]; if (!p || !s) return;
      if (p.w != null) s.w = p.w; if (p.r != null) s.r = p.r; if (p.v) s.v = p.v; touch(); mount();
    });
    all('[data-new]').forEach(e => e.onclick = () => { commitForm(); const [i, t] = e.dataset.new.split('|'); const y = xAt(i); st.form = { id: kx(y), t, k: null, text: '', who: 'T', after: '', show: true, cat: catOf(y.id, y.name) }; st.open[kx(y)] = true; mount(); const el = host.querySelector('.rt-form'); if (el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' }) });
    all('[data-ed]').forEach(e => e.onclick = () => { commitForm(); const [i, k] = e.dataset.ed.split('|').map(Number), id = kx(xAt(i)), q = logOf(id)[k]; if (q) st.form = { id, t: q.t, k, text: q.text, who: q.who || '', after: q.after || '', show: q.show !== false, cat: catOf(xAt(i).id, xAt(i).name) }; mount() });
    all('[data-co]').forEach(e => e.onclick = () => {
      const f = st.form, a = e.dataset.co; if (!f) return;
      if (a === 'show') f.show = !f.show;
      else if (a === 'save') commitForm();
      else if (a === 'alt') return openAlt(f.id);
      else {
        if (a === 'rm') { const c = st.coach[f.id]; if (c) { c.log.splice(f.k, 1); if (!c.log.length) delete st.coach[f.id]; memoSave() } }
        st.form = null;
      }
      mount();
    });
    all('[data-use]').forEach(e => e.onclick = () => { const f = st.form; if (f && st.lib) { f.text = C().listOf(st.lib, LT[f.t], f.cat)[+e.dataset.use] || ''; mount() } });
    all('[data-rm]').forEach(e => e.onclick = () => { const f = st.form; if (!f || !st.lib) return; const type = LT[f.t], cat = f.cat, v = C().listOf(st.lib, type, cat)[+e.dataset.rm]; if (v != null) libOp(lib => C().remove(lib, type, cat, v)); mount() });
    all('[data-cat]').forEach(e => e.onclick = () => { if (st.form) { st.form.cat = e.dataset.cat; mount() } });
    all('[data-rr]').forEach(e => e.onclick = () => { const [i, k, v] = e.dataset.rr.split('|'), q = logOf(kx(xAt(i)))[+k]; if (!q) return; if (q.r === v) delete q.r; else q.r = v; memoSave(); mount() });
    all('[data-al]').forEach(e => e.oninput = () => { if (st.pop && st.pop.kind === 'alt') st.pop[e.dataset.al] = e.value });
    all('[data-tool]').forEach(e => e.onclick = () => { if (st.pop) { st.pop.tool = st.pop.tool === e.dataset.tool ? '' : e.dataset.tool; mount() } });
    all('[data-base]').forEach(e => e.onclick = () => { if (st.pop) { st.pop.base = e.dataset.base; mount() } });
    all('[data-mkalt]').forEach(e => e.onclick = () => makeAlt());
    all('[data-who]').forEach(e => e.onclick = () => { if (st.form) { st.form.who = e.dataset.who; mount() } });
    all('[data-mi]').forEach(e => e.onclick = () => { const [i, p, d] = e.dataset.mi.split('|').map(Number); moveItem(i, p, d) });
    all('[data-cp]').forEach(e => e.onclick = () => { if (st.form) { st.form.text = e.dataset.cp; mount() } });
    all('[data-af]').forEach(e => e.onclick = () => { const f = st.form; if (f) { f.after = f.after === e.dataset.af ? '' : e.dataset.af; mount() } });
    all('#rt-co').forEach(e => e.oninput = () => { if (st.form) st.form.text = e.value });
    all('[data-pc]').forEach(e => e.onclick = async () => {
      const q = st.pop; if (!q) return;
      if (e.dataset.pc === 'save' && q.kind === 'memo') {
        const x = st.list[q.i], m = Object.assign({ n: exName(x) }, st.memo[kx(x)]), g = id => { const el = host.querySelector('#' + id); return el ? el.value.trim() : '' };
        m[q.k] = g('rt-m1');
        if (!m.hw && !m.next && !m.res && !m.sp && m.alt == null) delete st.memo[kx(x)]; else st.memo[kx(x)] = m;
        st.pop = null; mount(); await memoSave(); return;
      }
      st.pop = null; mount();
    });
  }
  function listHTML() {
    const L = st.list, any = L.some(x => st.open[kx(x)]);
    const whoB = window.TS_WHO ? '<button type="button" class="cp-b" data-k="who">회원 바꾸기</button>' : '';
    return `<div class="cp-in">${st.draft ? window.TS_QUICK.bar(st) : st.info || whoB ? '<div class="rt-top">' + (st.info ? '<button type="button" class="cp-b" data-k="info">일정 정보</button>' : '') + whoB + '</div>' : ''}<h2>${esc(st.p.name)} · ${hm(st.it.start_min)}</h2>
      ${L.length ? `<div class="rt-tb"><span class="rt-stat">${esc(statOf())}</span><button type="button" class="rt-fold" data-k="fold">${svg(any ? 'fold' : 'unfold')}${any ? '모두 접기' : '모두 펼치기'}</button></div>` : ''}
      ${window.TS_NOTE ? window.TS_NOTE.top(st) + window.TS_NOTE.prevList(st) : ''}
      ${logOf(TASK).length || (st.form && st.form.id === TASK) ? `<div class="rt-task">${timelineHTML(st.task, -1)}</div>` : ''}
      ${undoHTML()}<div class="rt-list" id="rt-list">${L.map((x, i) => { const op = !!st.open[kx(x)]; return `<div class="rt-ex" data-i="${i}" style="--pc:${st.memo[kx(x)] && st.memo[kx(x)].alt != null ? '#ee6aa7' : colorOf(x.id)}"><div class="rt-hd" data-tg="${i}"><span class="rt-cv">${svg(op ? 'down' : 'right')}</span><i class="rt-no">${nDone(x) === x.sets.length && x.sets.length ? svg('check') : i + 1}</i><span class="rt-nm"><b>${esc(exName(x))}</b><small>${esc(subSum(x))}</small></span><span class="rt-quick"><button type="button" class="hw" data-new="${i}|hw">+ 과제생성</button><button type="button" class="res" data-new="${i}|res">+ 도전결과</button></span></div>
        ${altLine(kx(x))}${exExtra(x, i)}<div class="rt-bar"><i style="width:${pct(x)}%"></i></div>
        ${op ? `${timelineHTML(x, i, (s, j) => `<div class="rt-sw"><div class="rt-set${dn(s) ? ' dn' : ''}"><button type="button" class="rt-ck${dn(s) ? ' on' : ''}" data-ck="${i}.${j}" aria-label="${j + 1}세트 실천 체크" aria-pressed="${dn(s)}">${svg('check')}</button><button type="button" class="rt-t ${s.t === 'W' ? 'w' : s.t === 'F' ? 'f' : ''}" data-st="${i}.${j}" aria-label="${j + 1}세트 종류 바꾸기">${TL[s.t] || '본'}</button>${wCell(x, i, j, s)}<input type="text" inputmode="numeric" data-r="${i}.${j}" value="${s.r == null ? '' : s.r}" aria-label="${kindOf(x) === 'car' ? '시간' : '횟수'}"><em>${kindOf(x) === 'car' ? unitOf(x)[1] : '회'}</em><button type="button" class="rt-x" data-ds="${i}.${j}" aria-label="세트 빼기">${svg('x')}</button></div>
          ${hintHTML(x, i, j)}<div class="rt-mk">${mkBtn(i + '|' + j + '|vas', 'vas', s.vas)}${mkBtn(i + '|' + j + '|rpe', 'rpe', s.rpe)}</div>${st.op === i + '|' + j + '|vas' ? strip(i + '|' + j + '|vas', 'vas', s.vas) : st.op === i + '|' + j + '|rpe' ? strip(i + '|' + j + '|rpe', 'rpe', s.rpe) : ''}</div>`)}
        <div class="rt-mk rt-end">${mkBtn(i + '||pd', 'pd', x.pd)}${mkBtn(i + '||se', 'se', x.se)}</div>${st.op === i + '||pd' ? strip(i + '||pd', 'pd', x.pd) : st.op === i + '||se' ? strip(i + '||se', 'se', x.se) : ''}` : ''}</div>`; }).join('')}</div>
      ${L.length < MAX ? `<button type="button" class="cp-b" data-k="add">${svg('plus')}운동 담기</button>` : ''}
      ${!L.length ? `<button type="button" class="cp-b" data-k="prev">${svg('hist')}지난 수업 루틴 가져오기</button>` : ''}
      ${window.TS_NOTE ? window.TS_NOTE.bottom(st) : ''}
      <div class="cp-acts"><button type="button" class="cp-b" data-k="no">닫기</button><button type="button" class="cp-b pri" data-k="save"${st.busy ? ' disabled' : ''}>${svg('check')}${st.draft ? '임시 저장' : '에피소드 저장'}</button></div></div>${popHTML()}`;
  }
  function patchMeta() {   // 체크·입력할 때 화면 전체를 다시 그리지 않고 요약·진행 막대·번호만 고쳐요
    if (!host || !st) return;
    const cards = host.querySelectorAll('.rt-ex');
    st.list.forEach((x, i) => {
      const c = cards[i]; if (!c) return;
      c.querySelector('.rt-nm small').textContent = subSum(x);
      c.querySelector('.rt-bar i').style.width = pct(x) + '%';
      c.querySelector('.rt-no').innerHTML = nDone(x) === x.sets.length && x.sets.length ? svg('check') : String(i + 1);
      c.querySelectorAll('.rt-set').forEach((r, j) => { const s = x.sets[j]; if (!s) return; const d = dn(s), b = r.querySelector('.rt-ck'); r.classList.toggle('dn', d); b.classList.toggle('on', d); b.setAttribute('aria-pressed', String(d)) });
    });
    const t = host.querySelector('.rt-stat'); if (t) t.textContent = statOf();
  }
  function bindList() {
    const q = s => host.querySelector(s), all = s => [...host.querySelectorAll(s)];
    const ij = v => v.split('.').map(Number);
    all('[data-w]').forEach(e => e.oninput = () => { const [i, j] = ij(e.dataset.w); st.list[i].sets[j].w = num(e.value); touch(); patchMeta() });
    all('[data-v]').forEach(e => e.onchange = () => { const [i, j] = ij(e.dataset.v); st.list[i].sets[j].v = e.value; touch(); patchMeta() });
    all('[data-r]').forEach(e => e.oninput = () => { const [i, j] = ij(e.dataset.r); const n = num(e.value); st.list[i].sets[j].r = n == null ? null : Math.round(n); touch(); patchMeta() });
    all('[data-st]').forEach(e => e.onclick = () => {   // 본 → 준비 → 실패 순으로 바꿔요 (입력칸은 그대로 둬요)
      const [i, j] = ij(e.dataset.st), s = st.list[i].sets[j]; s.t = NEXT[s.t || 'M'] || 'M';
      e.textContent = TL[s.t]; e.classList.toggle('w', s.t === 'W'); e.classList.toggle('f', s.t === 'F'); touch();
    });
    all('[data-del]').forEach(e => e.onclick = () => { if (drop(+e.dataset.del)) { touch(); mount() } });
    all('[data-undo]').forEach(e => e.onclick = () => { undoDrop(); mount() });
    bindExtra(all);
    if (st.draft) window.TS_QUICK.bind(host, st, mount);
    if (window.TS_NOTE) window.TS_NOTE.bind(host, st, { save: noteSave, draw: mount, addHw: text => { const c = st.coach[TASK] || { n: '', log: [] }; c.log.push({ at: 0, t: 'hw', text, after: '', show: false, ts: Date.now() }); st.coach[TASK] = c; memoSave() } });
    all('[data-ds]').forEach(e => e.onclick = () => { commitForm(); const [i, j] = ij(e.dataset.ds); const x = st.list[i], after = logOf(kx(x)).filter(q => q.at > j); st.list[i].sets.splice(j, 1); if (after.length) { after.forEach(q => { q.at-- }); memoSave() } touch(); mount() });
    all('[data-as]').forEach(e => e.onclick = () => { const x = st.list[+e.dataset.as], l = x.sets[x.sets.length - 1]; if (x.sets.length >= 20) return; commitForm(); let cut = false; logOf(kx(x)).forEach(q => { if (q.at > x.sets.length) { q.at = x.sets.length; cut = true } }); if (cut) memoSave(); x.sets.push(withX({ t: 'M', w: l ? l.w : null, r: l ? l.r : null, done: false }, l || blank(x)[0])); touch(); mount() });
    all('[data-op]').forEach(e => e.onclick = () => { st.op = st.op === e.dataset.op ? '' : e.dataset.op; mount() });
    all('[data-sv]').forEach(e => e.onclick = () => {   // 같은 값을 다시 누르면 지워요
      const [i, j, k, v] = e.dataset.sv.split('|'), o = j === '' ? st.list[+i] : st.list[+i].sets[+j], val = +v;
      if (o[k] === val) delete o[k]; else o[k] = val;
      st.op = ''; touch(); mount();
    });
    const add = q('[data-k=add]'); if (add) add.onclick = () => { commitForm(); st.pick = true; st.pv = 'recent'; st.part = ''; st.eq = ''; st.q = ''; mount() };
    const prev = q('[data-k=prev]'); if (prev) prev.onclick = loadPrev;
    const leave = async then => { commitForm(); clearTimeout(st.tm); noteFlush(); const s = st; await Promise.all([persist(), s.mq]); if (st === s) { close(); if (then) then() } };
    q('[data-k=no]').onclick = () => leave();
    const info = q('[data-k=info]'); if (info) info.onclick = () => leave(st.info);
    q('[data-k=save]').onclick = save;
    const wb = q('[data-k=who]'); if (wb) wb.onclick = who;
    all('[data-ck]').forEach(e => e.onclick = () => { const [i, j] = ij(e.dataset.ck), x = st.list[i].sets[j]; x.done = !dn(x); touch(); patchMeta() });
    all('[data-tg]').forEach(h => h.onclick = ev => { if (ev.target.closest('button')) return; const x = st.list[+h.dataset.tg]; st.open[kx(x)] = !st.open[kx(x)]; mount() });
    all('[data-mv]').forEach(e => e.onclick = () => {   // 위·아래 버튼으로 순서 바꾸기
      const [i, d] = e.dataset.mv.split('|').map(Number), k = i + d; if (k < 0 || k >= st.list.length) return;
      [st.list[i], st.list[k]] = [st.list[k], st.list[i]]; touch(); if (Object.keys(C().dupOf(st.list)).length) memoSave(); mount();
      const c = host.querySelectorAll('.rt-ex')[k]; if (c) { c.classList.add('mv'); try { c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (x) { /* 스크롤 실패는 건너뛰어요 */ } }
    });
    const fold = q('[data-k=fold]'); if (fold) fold.onclick = () => { const any = st.list.some(x => st.open[kx(x)]); st.list.forEach(x => { st.open[kx(x)] = !any }); mount() };
  }

  /* 종목 고르기: 룬PT 와 같은 마인드맵 (운동 → 부위 → 도구 → 종목). 담은 운동은 위 줄에 번호로 보이고, 이름으로 검색도 돼요 */
  const EQN = [['barbell', '바벨'], ['dumbbell', '덤벨'], ['cable', '케이블'], ['machine', '머신'], ['smith', '스미스'], ['kettlebell', '케틀벨'], ['clubbell', '클럽벨'], ['bulgarian', '불가리안백'], ['body', '맨몸']];
  const eqOk = (e, k) => !k || (k === 'machine' ? ['machine', 'plate', 'pin'].indexOf(e.eq) >= 0 : e.eq === k);
  const eqRank = e => { const i = typeof RuneCatalog !== 'undefined' ? RuneCatalog.EQ_ORDER.indexOf(e.eq) : -1; return i < 0 ? 99 : i };
  const cat = () => (typeof WLP_LIST === 'function' ? WLP_LIST() : []);
  function mapHTML(c, nodes) {   // 가운데 + 방사형 가지
    const n = nodes.length, R = n > 5 ? 37 : 33, pts = nodes.map((o, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [50 + R * Math.cos(a), 50 + R * Math.sin(a)] });
    return `<div class="rt-map"><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${pts.map((p, i) => `<line x1="50" y1="50" x2="${p[0]}" y2="${p[1]}" stroke="${nodes[i].c}" stroke-width=".9" stroke-linecap="round" opacity=".55"/>`).join('')}</svg>
      <div class="rt-mc" style="border-color:${c.c}">${esc(c.t)}${c.s ? `<small>${esc(c.s)}</small>` : ''}</div>
      ${nodes.map((o, i) => `<button type="button" class="rt-mn" style="left:${pts[i][0]}%;top:${pts[i][1]}%;border-color:${o.c}" data-pa="${o.pa}" data-v="${esc(o.v)}"><b>${esc(o.t)}</b><small>${esc(o.s || '')}</small></button>`).join('')}</div>`;
  }
  function items(list) {
    const have = new Set(st.list.map(x => x.id)), parts = typeof WLP_P !== 'undefined' ? WLP_P : {};
    return list.slice(0, 120).map(e => `<button type="button" class="rt-pi${have.has(e.id) ? ' on' : ''}" data-pa="ex" data-v="${esc(e.id)}"><b>${esc(e.name)}</b>${st.used[e.id] ? `<em>${md(st.used[e.id].day)}</em>` : ''}<small>${have.has(e.id) ? '담김 · 한 번 더' : esc([parts[e.part], eqTag(e)].filter(Boolean).join(' · '))}</small></button>`).join('') || '<p class="cp-s">찾는 운동이 없어요</p>';
  }
  function recentHTML() {   // 최근 2차시: 왼쪽이 가장 최근
    const have = new Set(st.list.map(x => x.id));
    return `<div class="rt-cols">${st.recent.map((l, n) => `<div><div class="rt-ch"><b>${md(l.day)}</b><button type="button" class="rt-bk" data-pa="all" data-v="${n}">모두 담기</button></div>${l.items.map(x => { const last = x.sets[x.sets.length - 1]; return `<button type="button" class="rt-pi${have.has(x.id) ? ' on' : ''}" style="--pc:${colorOf(x.id)}" data-pa="ex" data-v="${esc(x.id)}"><b>${esc(exName(x))}</b><small>${have.has(x.id) ? '담김' : last && (last.w != null || last.r != null) ? esc(cellOf(x, last)) : ''}</small></button>` }).join('')}</div>`).join('')}</div>
      <button type="button" class="cp-b rt-all" data-pa="map">전체 운동에서 찾기</button>`;
  }
  const newEx = id => { const x = (st.recent || []).reduce((a, l) => a.concat(l.items), []).find(y => y.id === id), e = typeof WLP_EX !== 'undefined' && WLP_EX[id]; return { id, name: (e && e.name) || (x && x.name), sets: [] } };
  const addEx = id => { if (st.list.length >= MAX) { toast('운동은 6개까지예요'); return false } const x = newEx(id), k = C().freeKey(id, st.list); if (k !== id) x.k = k; st.list.push(x); st.open[k] = true; return true };
  const count = (a, id) => a.filter(x => x.id === id).length;
  function pickBody() {
    const parts = typeof WLP_P !== 'undefined' ? WLP_P : {}, pc = typeof WLP_PC !== 'undefined' ? WLP_PC : {}, L = cat(), q = st.q.trim();
    const rank = e => (st.used[e.id] ? st.used[e.id].rank : 999);   // 했던 종목이 최근 순으로 먼저
    if (q) return items(C().search(L, q, e => [e.name, e.al, eqTag(e), parts[e.part]].join(' '), rank));   // 낱말 순서 상관없이
    if (st.pv === 'recent' && st.recent.length) return recentHTML();
    if (st.pv === 'part') {
      const nodes = EQN.map(([k, n]) => ({ n, k, cnt: L.filter(e => e.part === st.part && eqOk(e, k)).length })).filter(o => o.cnt).map(o => ({ t: o.n, s: o.cnt + '개', c: pc[st.part], pa: 'eq', v: o.k }));
      nodes.push({ t: '전체', s: L.filter(e => e.part === st.part).length + '개', c: '#8a94a6', pa: 'eq', v: '' });
      return `<div class="rt-pkb"><button type="button" class="rt-bk" data-pa="map">${svg('back')}부위</button></div>` + mapHTML({ t: parts[st.part], c: pc[st.part] }, nodes);
    }
    if (st.pv === 'list') {
      const eqn = (EQN.find(x => x[0] === st.eq) || [0, ''])[1];
      return `<div class="rt-pkb"><button type="button" class="rt-bk" data-pa="part" data-v="${st.part}">${svg('back')}${esc(parts[st.part])}</button><b style="color:${pc[st.part]}">${esc(parts[st.part])} · ${esc(eqn || '전체')}</b></div>` +
        items(L.filter(e => e.part === st.part && eqOk(e, st.eq)).sort((a, b) => eqRank(a) - eqRank(b) || a.sort - b.sort));
    }
    return (st.recent.length ? `<div class="rt-pkb"><button type="button" class="rt-bk" data-pa="recent">${svg('back')}최근 수업</button></div>` : '') + mapHTML({ t: '운동', s: '부위를 골라요', c: '#8a94a6' }, Object.keys(parts).map(k => ({ t: parts[k], s: L.filter(e => e.part === k).length + '개', c: pc[k], pa: 'part', v: k })));
  }
  const trayHTML = () => `<div class="rt-tray"><b>담은 운동 ${st.list.length}/${MAX}</b>${st.list.map((x, i) => `<button type="button" class="rt-chip" style="--pc:${colorOf(x.id)}" data-pa="rm" data-v="${i}" aria-label="${esc(exName(x))} 빼기"><i>${i + 1}</i>${esc(exName(x))}${svg('x')}</button>`).join('')}${undoHTML()}</div>`;
  function pickHTML() {
    return `<div class="cp-in rt-pk"><div class="rt-pkh"><h2>운동 담기</h2><button type="button" class="cp-b pri" data-k="back">${svg('check')}완료</button></div>
      <div id="rt-tray">${trayHTML()}</div>
      <input class="cp-hw" id="rt-q" type="text" placeholder="운동 이름 검색" autocomplete="off" value="${esc(st.q)}" aria-label="운동 이름 검색">
      <div id="rt-pl">${pickBody()}</div></div>`;
  }
  function bindPick() {   // 입력칸은 다시 그리지 않고 아래만 바꿔요 (한글 입력 중 끊기거나 겹쳐 입력되는 것을 막아요)
    const q = host.querySelector('#rt-q'), draw = () => { host.querySelector('#rt-tray').innerHTML = trayHTML(); host.querySelector('#rt-pl').innerHTML = pickBody() };
    let tm = 0; const later = () => { clearTimeout(tm); tm = setTimeout(() => { st.q = q.value; draw() }, 60) };
    q.addEventListener('input', later); q.addEventListener('compositionend', later); q.addEventListener('keyup', later);
    host.querySelector('[data-k=back]').onclick = () => { st.pick = false; mount() };
    host.onclick = e => {
      const b = e.target.closest && e.target.closest('[data-pa]'); if (!b) return;
      const a = b.dataset.pa, v = b.dataset.v;
      if (a === 'part') { st.part = v; st.pv = 'part'; st.eq = '' }
      else if (a === 'eq') { st.eq = v; st.pv = 'list' }
      else if (a === 'map') { st.pv = 'map'; st.part = ''; st.eq = '' }
      else if (a === 'recent') { st.pv = 'recent'; st.part = ''; st.eq = '' }
      else if (a === 'all') { const items = st.recent[+v].items; for (let i = 0; i < items.length; i++) if (count(st.list, items[i].id) < count(items.slice(0, i + 1), items[i].id) && !addEx(items[i].id)) break; touch(); if (Object.keys(C().dupOf(st.list)).length) memoSave() }
      else if (a === 'rm') { if (drop(+v)) touch() }
      else if (a === 'undo') undoDrop();
      else if (a === 'ex') {   // 이미 담긴 운동을 눌러도 빼지 않고 한 칸 더 담아요 (빼기는 위 칩의 ×)
        if (!addEx(v)) return;
        touch(); if (count(st.list, v) > 1) memoSave();
      }
      draw();
    };
  }

  async function loadPrev() {
    try {
      const r = await sb.from('wlp_lessons').select('slots').eq('person_id', st.p.id).eq('status', '완료').neq('schedule_id', st.it.id).order('day', { ascending: false }).order('start_min', { ascending: false }).limit(1);
      if (r.error) throw r.error;
      const s = r.data && r.data[0] && r.data[0].slots;
      if (!s || !s.length) return toast('지난 수업 루틴이 없어요');
      st.list = C().setKeys(s.filter(x => x && x.id).slice(0, MAX).map(x => ({ id: x.id, name: x.name, sets: [] }))); initOpen(); touch(); mount();
    } catch (e) { toast('불러오지 못했어요') }
  }

  async function who() {   // 적던 내용을 먼저 저장한 뒤 이 수업을 임시 회원으로 옮겨요
    if (!st || st.busy) return; commitForm(); clearTimeout(st.tm); noteFlush();
    const s = st, ok = await persist(); await s.mq;
    if (!ok || st !== s) return toast('먼저 저장해야 옮길 수 있어요. 잠시 뒤 다시 눌러 주세요');
    window.TS_WHO.rename(s.it, s.p, () => openAt(s.it.id, s.info));
    const done = () => { window.removeEventListener('ts-moved', done); if (st === s) close() };
    window.addEventListener('ts-moved', done);
  }
  async function save() {
    if (!st || st.busy) return; commitForm(); st.busy = true; mount();
    clearTimeout(st.tm); noteFlush(); const s = st, ok = await persist(); await s.mq;
    if (st !== s) return;
    if (ok) { toast(s.draft ? '임시 노트를 저장했어요' : '루틴을 저장했어요'); close() } else { st.busy = false; mount() }
  }

  /* 임시 노트: 캘린더에 없는 상태로 적다가, 확정하면 row(수업 칸)에 옮겨요 */
  function openDraft(d, p, staffId) {
    return openWith({ id: -d.n, staff_id: staffId, day: d.day, start_min: d.start, kind: 'PT', member_name: p.name, draft: d }, p);
  }
  async function hold() {   // 적던 것을 임시 칸에 모두 내려놓아요
    const s = st; if (!s || !s.draft) return false;
    commitForm(); clearTimeout(s.tm); noteFlush(); await s.mq;
    for (let i = 0; i < 20 && s.saving; i++) await new Promise(r => setTimeout(r, 200));
    const ok = await persist(); await s.mq; return ok && st === s && !s.saving;
  }
  async function publish(row) {
    const s = st; if (!s || !s.draft) return false;
    const d = s.draft, old = s.it;
    s.draft = null; s.it = row; s.mvErr = false; s.hasItem = false; s.mid = null;
    let ok = true;
    try {
      if (s.list.length) { s.ver++; ok = await persist() }   // 룬PT 입력창과 수업 일지에 같이 써요
      else { const r = await sb.rpc('wlp_routine_set', { p_schedule: row.id, p_person: s.p.id, p_slots: [] }); if (r.error) throw r.error }
      if (ok) { await noteWrite(s); ok = !s.mvErr }
    } catch (e) { ok = false; toast('수업에 옮기지 못했어요: ' + String((e && e.message) || e).slice(0, 50)) }
    if (!ok) { s.draft = d; s.it = old; return false }
    close(); return true;
  }

  window.WLP_ROUTINE = { open, openAt, pull, openDraft, hold, publish, close };
})();
