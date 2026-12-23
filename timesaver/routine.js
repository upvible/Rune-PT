/* 타임세이버 첫 화면의 "루틴": 운동 담기(최대 6개) → 위·아래 버튼으로 순서 → 세트별 무게·횟수·실천 체크 → 저장
   서버 함수 wlp_routine_set (wlp-schema-19.sql). 필요: ex.js(WLP_EX · WLP_LIST · WLP_P) · 전역 sb, toast, TD(), tdPerson */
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
  const tp = () => TP || (TP = import('./lib/tpdoc.mjs?v=46'));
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
  const clean = list => list.filter(x => x && x.id).slice(0, MAX).map(x => ({ id: x.id, name: exName(x), sets: (x.sets || []).map(s => withX({ t: s.t || 'M', w: s.w, r: s.r, done: dn(s) }, s)) }));
  const cleanFull = list => list.filter(x => x && x.id).slice(0, MAX).map(x => {   // 룬PT 에 쓸 때: 통증·힘든 정도·어려운 정도·자신감까지
    const o = { id: x.id, name: exName(x), sets: (x.sets || []).map(s => { const q = withX({ t: s.t || 'M', w: s.w, r: s.r, done: dn(s) }, s); if (s.vas != null) q.vas = s.vas; if (s.rpe != null) q.rpe = s.rpe; return q }) };
    if (x.pd != null) o.pd = x.pd; if (x.se != null) o.se = x.se; return o;
  });
  const keep = (x, sets) => Object.assign({}, x, { sets });
  const colorOf = id => (typeof WLP_PC !== 'undefined' && typeof WLP_EX !== 'undefined' && WLP_EX[id] && WLP_PC[WLP_EX[id].part]) || '#8a94a6';
  const eqTag = e => e ? ((e.eq && typeof RuneCatalog !== 'undefined' && RuneCatalog.EQ_LABEL[e.eq]) || (e.m ? '머신' : '')) : '';
  const subOf = id => { const e = typeof WLP_EX !== 'undefined' && WLP_EX[id]; return e && !e.missing ? [(typeof WLP_P !== 'undefined' && WLP_P[e.part]) || '', eqTag(e)].filter(Boolean).join(' · ') : '' };
  const nDone = x => x.sets.filter(dn).length;
  const sumOf = x => {
    const k = kindOf(x), ss = x.sets.filter(s => (k === 'pu' ? s.r != null : s.w != null && s.r != null)), l = ss[ss.length - 1];
    const tail = !l ? '' : k === 'pu' ? puName(l.v) + '×' + l.r : k === 'car' ? l.w + (l.car || unitOf(x)[0]) + '·' + l.r + '분' : l.w + 'kg×' + l.r;
    return nDone(x) + '/' + x.sets.length + ' 세트' + (tail ? ' · ' + tail : '');
  };
  const subSum = x => { const a = subOf(x.id); return (a ? a + ' · ' : '') + sumOf(x) };
  const pct = x => Math.round(nDone(x) / Math.max(1, x.sets.length) * 100);
  const statOf = () => { let t = 0, d = 0; st.list.forEach(x => { t += x.sets.length; d += nDone(x) }); return '운동 ' + st.list.length + '개 · 세트 ' + d + '/' + t + ' 완료' };
  function initOpen() {   // 처음 열 때: 아직 끝나지 않은 첫 운동만 펼쳐요. 나머지는 접어요
    const f = st.list.findIndex(x => x.sets.some(s => !dn(s))), o = {};
    st.list.forEach((x, i) => { o[x.id] = i === f }); st.open = o;
  }
  function fillOpen() { st.list.forEach(x => { if (!(x.id in st.open)) st.open[x.id] = false }) }
  const MK = { vas: ['통증', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], rpe: ['힘든 정도', [6, 7, 8, 9, 9.5, 10]], pd: ['어려운 정도', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]], se: ['자신감', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]] };

  function close() { if (st) { clearTimeout(st.tm); clearInterval(st.poll); document.removeEventListener('visibilitychange', st.vis) } if (host) { host.remove(); host = null } st = null; document.body.classList.add('hm-lock'); window.dispatchEvent(new Event('rt-close')) }
  function mount() {
    if (!host) { host = document.createElement('div'); host.className = 'cp rt'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.append(host) }
    host.onclick = null; host.innerHTML = st.pick ? pickHTML() : listHTML(); (st.pick ? bindPick : bindList)();
  }

  /* 입력창: 룬PT 와 같은 저장소(app_state 'tp:날짜')를 직접 읽고 써요. 룬PT 에서 적은 내용이 그대로 보이고, 여기서 적은 내용도 룬PT 에 바로 보여요.
     입력할 때마다 0.8초 뒤 자동 저장하고(이 기기에도 임시 보관), 룬PT 쪽에서 바뀌면 입력 중이 아닐 때 가져와요. */
  async function open(id, seed) {   // seed: 무브먼트 노트에서 고른 운동 [{id,name}] — 입력창에 없으면 담아요
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    const p = tdPerson(it, o.people, o.les);
    if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    const day = String(it.day).slice(0, 10), time = hm(it.start_min);
    let list = [], tpItem = null, tpTs = 0, uid = null, T = null, draft = null, memo0 = {}, coach0 = {};
    try { draft = JSON.parse(localStorage.getItem('wlp-rt-draft:' + it.id) || 'null') } catch (e) { draft = null }
    try {
      [T, uid] = await Promise.all([tp(), uidP()]);
      const [r, rune] = await Promise.all([
        sb.from('wlp_lessons').select('slots,mv').eq('schedule_id', it.id).maybeSingle(),
        uid ? T.readItem(sb, uid, day, time, p.name).catch(() => null) : null]);
      if (r.error) throw r.error;
      if (rune) { tpItem = rune.item; tpTs = rune.ts }
      const mine = ((r.data && r.data.slots) || []).filter(x => x && x.id);
      memo0 = (r.data && r.data.mv && r.data.mv.memo) || {};
      coach0 = (r.data && r.data.mv && r.data.mv.coach) || {};
      const fromRune = tpItem ? T.toEditor(tpItem.slots, exId) : [];
      const base = fromRune.length ? fromRune : mine;
      list = base.slice(0, MAX).map(x => keep(x, (x.sets && x.sets.length ? x.sets : blank(x)).map(s => Object.assign({}, s, { t: s.t || 'M', w: s.w == null ? null : s.w, r: s.r == null ? null : s.r }))));
    } catch (e) { return toast('루틴을 불러오지 못했어요') }
    st = { it, p, list, pick: false, part: '', q: '', busy: false, day, time, uid, T, hasItem: !!tpItem, tpTs, ver: 0, savedVer: 0, saving: false, tm: 0, poll: 0, mid: null };
    st.hist = {}; st.memo = memo0; st.coach = coach0; st.pop = null;
    if (draft && draft.dirty && Array.isArray(draft.list)) { st.list = draft.list.slice(0, MAX); touch() }   // 저장 못 하고 닫힌 입력이 있으면 이어서 저장해요
    if (Array.isArray(seed)) { let add = 0; seed.forEach(x => { if (x && x.id && st.list.length < MAX && !st.list.some(y => y.id === x.id)) { st.list.push({ id: x.id, name: x.name, sets: blank(x) }); add++ } }); if (add) touch() }
    initOpen(); mount(); loadHist(st);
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
    try {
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
    if (ok && coachSync(s)) await memoSave();
    if (ok) { s.savedVer = v; if (s.ver === v) { try { localStorage.removeItem('wlp-rt-draft:' + s.it.id) } catch (e) { /* 지우기 실패는 건너뛰어요 */ } } }
    if (st === s && s.ver !== s.savedVer && ok) { clearTimeout(s.tm); s.tm = setTimeout(persist, 200) }
    return ok;
  }
  async function pullIn() {   // 룬PT 에서 바뀐 내용을, 내가 입력 중이 아닐 때 가져와요
    const s = st; if (!s || !s.uid || s.pick || s.saving || s.ver !== s.savedVer || s.pulling) return;
    if (host && host.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    s.pulling = true;
    try {
      const r = await s.T.readItem(sb, s.uid, s.day, s.time, s.p.name);
      if (st !== s || s.ver !== s.savedVer) return;
      if (r.ts > s.tpTs) {
        s.tpTs = r.ts;
        const nl = r.item ? s.T.toEditor(r.item.slots, exId).map(x => keep(x, x.sets.length ? x.sets : blank(x))) : s.list;
        if (JSON.stringify(cleanFull(nl)) !== JSON.stringify(cleanFull(s.list))) { s.list = nl; s.hasItem = !!r.item; fillOpen(); mount(); toast('룬PT에서 바뀐 내용을 불러왔어요') }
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

  /* 지난 기록(날짜 버튼·직전 안내)과 운동별 메모(과제 부여 · 도전 결과 · 특이사항) */
  const MM = { hw: '과제 부여', res: '도전 결과', sp: '특이사항' }, md = d => String(d).slice(5, 10).replace('-', '/');
  const cellOf = (x, s) => { const k = kindOf(x), w = s.w == null ? '' : (k === 'car' ? s.w + ' ' + (s.car || unitOf(x)[0]) : s.w + 'kg'), r = s.r == null ? '' : s.r + (k === 'car' ? unitOf(x)[1] : '회'); return [w, r].filter(Boolean).join(' × ') || '기록 없음' };
  async function loadHist(s) {   // 이 회원의 지난 수업에서 운동별 기록을 읽어요 (읽기만 해요)
    try {
      const r = await sb.from('wlp_lessons').select('day,slots').eq('person_id', s.p.id).eq('status', '완료').neq('schedule_id', s.it.id).order('day', { ascending: false }).limit(40);
      if (r.error) throw r.error;
      const h = {}; (r.data || []).forEach(l => (l.slots || []).forEach(x => { if (x && x.id && Array.isArray(x.sets) && x.sets.length) (h[x.id] || (h[x.id] = [])).push({ day: l.day, sets: x.sets }) }));
      Object.keys(h).forEach(k => { h[k] = h[k].slice(0, 5) });
      if (st !== s) return; s.hist = h;
      if (!s.pick && !s.pop && !(host && host.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName))) mount();
    } catch (e) { /* 지난 기록을 못 읽어도 입력은 그대로 할 수 있어요 */ }
  }
  const exExtra = (x, i) => {
    const h = (st.hist[x.id] || []).slice(0, 4), m = st.memo[x.id] || {};
    return (h.length ? `<div class="rt-dts">${h.map((q, k) => `<button type="button" class="rt-dt" data-hd="${i}|${k}">${svg('hist')}${md(q.day)}</button>`).join('')}</div>` : '')
      + `<div class="rt-dts">${Object.keys(MM).map(k => `<button type="button" class="rt-dt${m[k] ? ' has' : ''}" data-mm="${i}|${k}">${m[k] ? svg('check') : ''}${MM[k]}</button>`).join('')}</div>`;
  };
  const hintHTML = (x, i, j) => { const h = (st.hist[x.id] || [])[0]; if (!h) return ''; const s = h.sets[j] || h.sets[h.sets.length - 1]; return s && (s.w != null || s.r != null) ? `<button type="button" class="rt-hint" data-hf="${i}.${j}">직전 ${esc(cellOf(x, s))}</button>` : '' };
  /* 세트 후 대화 · 수정 큐잉: 수업 기록의 mv.coach[종목] = { n: 이름, s: [세트 순서대로 {talk,cue,after,show,w,r}] }. 서명 완료 뒤 '보이기'를 켠 것만 회원 링크에 나가요 */
  const TALK = ['괜찮아요', '무거워요', '자극을 모르겠어요', '여기가 불편해요', '느낌 와요'];
  const CUE = ['갈비뼈 닫기', '견갑 먼저', '허리 중립', '뒤꿈치로 밀기', '천천히 내리기'];
  const AFTER = ['좋아짐', '그대로', '다음에 더'];
  const coachOf = (x, j) => { const c = st.coach[x.id]; return (c && c.s && c.s[j]) || null };
  function coachSync(s) {   // 무게·횟수를 고치면 대화에 붙은 값도 따라가요
    let changed = false;
    s.list.forEach(x => { const c = s.coach[x.id]; if (!c || !c.s) return; c.s.forEach((q, j) => { const t = x.sets[j]; if (q && t && (q.w !== t.w || q.r !== t.r)) { q.w = t.w; q.r = t.r; changed = true } }) });
    return changed;
  }
  function coachHTML(x, i, j) {
    const q = coachOf(x, j) || {}, at = i + '.' + j + '.';
    const line = (k, label) => q[k] ? `<button type="button" class="rt-say ${k}" data-co="${at}${k}"><i>${label}</i><span>${esc(q[k])}</span>${k === 'cue' && q.after ? `<em>${esc(q.after)}</em>` : ''}</button>` : '';
    const add = (k, label) => q[k] ? '' : `<button type="button" class="rt-co ${k}" data-co="${at}${k}">${svg('plus')}${label}</button>`;
    return line('talk', '대화') + line('cue', '큐잉') + (q.talk && q.cue ? '' : `<div class="rt-cos">${add('talk', '세트 후 대화')}${add('cue', '수정 큐잉')}</div>`) + (q.talk || q.cue ? `<span class="rt-vis">${q.show === false ? '나만 보기' : '회원 공개'}</span>` : '');
  }
  function coachPop(q, x, head) {
    const t = q.k === 'talk', chip = (attr, list, cur) => `<div class="mv-chips">${list.map(v => `<button type="button" class="mv-chip${cur === v ? ' on' : ''}" ${attr}="${v}">${v}</button>`).join('')}</div>`;
    return head((q.j + 1) + '세트 ' + (t ? '후 대화' : '후 수정 큐잉') + ' · ' + exName(x)) + chip('data-cp', t ? TALK : CUE, q.d[q.k])
      + `<textarea class="cp-hw" id="rt-co" rows="3" maxlength="200" placeholder="${t ? '회원이 한 말' : '다음 세트에 고칠 것'}" aria-label="${t ? '회원이 한 말' : '수정 큐잉'}">${esc(q.d[q.k])}</textarea>`
      + (t ? '' : `<p class="cp-s">다음 세트에서</p>${chip('data-af', AFTER, q.d.after)}`)
      + `<button type="button" class="rt-show${q.d.show ? ' on' : ''}" data-pc="show" role="switch" aria-checked="${q.d.show}"><span>회원에게 보이기</span><i></i></button>`
      + `<div class="cp-acts"><button type="button" class="cp-b" data-pc="x">닫기</button><button type="button" class="cp-b pri" data-pc="save">${svg('check')}저장</button></div></div>`;
  }
  function popHTML() {
    const q = st.pop; if (!q) return ''; const x = st.list[q.i]; if (!x) return '';
    const head = t => `<div class="rt-pb" data-pc="x"></div><div class="rt-pp" role="dialog" aria-modal="true"><div class="rt-ph"><b>${esc(t)}</b><button type="button" class="rt-x" data-pc="x" aria-label="닫기">${svg('x')}</button></div>`;
    if (q.kind === 'hist') {
      const h = (st.hist[x.id] || [])[q.k]; if (!h) return '';
      return head(md(h.day) + ' · ' + exName(x)) + h.sets.map((s, j) => `<div class="rt-pl"><b>${j + 1}세트</b><span>${esc(cellOf(x, s))}</span><small>${[TL[s.t || 'M'], s.vas != null ? '통증 ' + s.vas : '', s.rpe != null ? '힘든 정도 ' + s.rpe : ''].filter(Boolean).join(' · ')}</small></div>`).join('') + '</div>';
    }
    if (q.kind === 'coach') return coachPop(q, x, head);
    const m = st.memo[x.id] || {}, inp = (id, v, ph) => `<input class="cp-hw" id="${id}" type="text" maxlength="120" placeholder="${ph}" value="${esc(v || '')}" aria-label="${ph}">`;
    return head(exName(x) + ' · ' + MM[q.k]) + (q.k === 'hw' ? `<p class="cp-s">오늘 과제</p>${inp('rt-m1', m.hw, '예: 스미스 ohp 시도')}<p class="cp-s">다음 수업 도전</p>${inp('rt-m2', m.next, '예: 오버헤드프레스 6kg×5')}` : inp('rt-m1', m[q.k], q.k === 'res' ? '예: 13kg 유지 · 성공' : '예: 오른쪽 어깨 살짝 뻐근'))
      + `<div class="cp-acts"><button type="button" class="cp-b" data-pc="x">닫기</button><button type="button" class="cp-b pri" data-pc="save">${svg('check')}저장</button></div></div>`;
  }
  async function memoSave() {   // 운동별 메모는 수업 기록의 mv.memo 에 저장해요 (무브먼트 노트 내용은 건드리지 않아요)
    const s = st; if (!s) return;
    try {
      const r = await sb.from('wlp_lessons').select('mv,episode_id').eq('schedule_id', s.it.id).maybeSingle(); if (r.error) throw r.error;
      const mv = Object.assign({}, (r.data && r.data.mv) || {}, { memo: s.memo, coach: s.coach });
      const w = await sb.rpc('wlp_lesson_mv_put', { p_schedule: s.it.id, p_person: s.p.id, p_episode: (r.data && r.data.episode_id) || null, p_mv: mv }); if (w.error) throw w.error;
    } catch (e) { toast(/could not find|schema cache/i.test(String((e && e.message) || e)) || (e && e.code === 'PGRST202') ? '저장하려면 SQL 22단계를 먼저 실행해 주세요' : '메모를 저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 50)) }
  }
  function bindExtra(all) {
    all('[data-hd]').forEach(e => e.onclick = () => { const [i, k] = e.dataset.hd.split('|').map(Number); st.pop = { kind: 'hist', i, k }; mount() });
    all('[data-mm]').forEach(e => e.onclick = () => { const [i, k] = e.dataset.mm.split('|'); st.pop = { kind: 'memo', i: +i, k }; mount(); const f = host.querySelector('#rt-m1'); if (f) f.focus() });
    all('[data-hf]').forEach(e => e.onclick = () => {   // 직전 기록을 입력칸에 넣어요
      const [i, j] = e.dataset.hf.split('.').map(Number), x = st.list[i], h = (st.hist[x.id] || [])[0], p = h && (h.sets[j] || h.sets[h.sets.length - 1]), s = x.sets[j]; if (!p || !s) return;
      if (p.w != null) s.w = p.w; if (p.r != null) s.r = p.r; if (p.v) s.v = p.v; touch(); mount();
    });
    all('[data-co]').forEach(e => e.onclick = () => {
      const [i, j, k] = e.dataset.co.split('.'), x = st.list[+i], c = coachOf(x, +j) || {};
      st.pop = { kind: 'coach', i: +i, j: +j, k, d: { talk: c.talk || '', cue: c.cue || '', after: c.after || '', show: c.show !== false } }; mount();
    });
    all('[data-cp]').forEach(e => e.onclick = () => { const q = st.pop; if (!q) return; q.d[q.k] = e.dataset.cp; mount() });
    all('[data-af]').forEach(e => e.onclick = () => { const q = st.pop; if (!q) return; q.d.after = q.d.after === e.dataset.af ? '' : e.dataset.af; mount() });
    all('#rt-co').forEach(e => e.oninput = () => { if (st.pop) st.pop.d[st.pop.k] = e.value });
    all('[data-pc]').forEach(e => e.onclick = async () => {
      const q = st.pop; if (!q) return;
      if (e.dataset.pc === 'show') { q.d.show = !q.d.show; return mount() }
      if (e.dataset.pc === 'save' && q.kind === 'coach') {
        const x = st.list[q.i], t = x.sets[q.j], c = st.coach[x.id] || { n: exName(x), s: [] };
        const v = { talk: q.d.talk.trim(), cue: q.d.cue.trim(), after: q.d.after, show: q.d.show, w: t ? t.w : null, r: t ? t.r : null };
        if (!v.cue) v.after = '';
        while (c.s.length < q.j) c.s.push(null);
        c.s[q.j] = v.talk || v.cue ? v : null; c.n = exName(x);
        if (c.s.some(Boolean)) st.coach[x.id] = c; else delete st.coach[x.id];
        st.pop = null; mount(); await memoSave(); return;
      }
      if (e.dataset.pc === 'save' && q.kind === 'memo') {
        const x = st.list[q.i], m = Object.assign({ n: exName(x) }, st.memo[x.id]), g = id => { const el = host.querySelector('#' + id); return el ? el.value.trim() : '' };
        if (q.k === 'hw') { m.hw = g('rt-m1'); m.next = g('rt-m2') } else m[q.k] = g('rt-m1');
        if (!m.hw && !m.next && !m.res && !m.sp) delete st.memo[x.id]; else st.memo[x.id] = m;
        st.pop = null; mount(); await memoSave(); return;
      }
      st.pop = null; mount();
    });
  }
  function listHTML() {
    const L = st.list, any = L.some(x => st.open[x.id]);
    return `<div class="cp-in"><h2>${esc(st.p.name)} · ${hm(st.it.start_min)}</h2>
      ${L.length ? `<div class="rt-tb"><span class="rt-stat">${esc(statOf())}</span><button type="button" class="rt-fold" data-k="fold">${svg(any ? 'fold' : 'unfold')}${any ? '모두 접기' : '모두 펼치기'}</button></div>` : ''}
      <div class="rt-list" id="rt-list">${L.map((x, i) => { const op = !!st.open[x.id]; return `<div class="rt-ex" data-i="${i}" style="--pc:${colorOf(x.id)}"><div class="rt-hd" data-tg="${i}"><span class="rt-cv">${svg(op ? 'down' : 'right')}</span><i class="rt-no">${nDone(x) === x.sets.length && x.sets.length ? svg('check') : i + 1}</i><span class="rt-nm"><b>${esc(exName(x))}</b><small>${esc(subSum(x))}</small></span><span class="rt-ar"><button type="button" class="rt-ab" data-mv="${i}|-1" aria-label="위로"${i === 0 ? ' disabled' : ''}>${svg('up')}</button><button type="button" class="rt-ab" data-mv="${i}|1" aria-label="아래로"${i === L.length - 1 ? ' disabled' : ''}>${svg('down')}</button></span><button type="button" class="rt-x" data-del="${i}" aria-label="운동 빼기">${svg('x')}</button></div>
        ${exExtra(x, i)}<div class="rt-bar"><i style="width:${pct(x)}%"></i></div>
        ${op ? `${x.sets.map((s, j) => `<div class="rt-sw"><div class="rt-set${dn(s) ? ' dn' : ''}"><button type="button" class="rt-ck${dn(s) ? ' on' : ''}" data-ck="${i}.${j}" aria-label="${j + 1}세트 실천 체크" aria-pressed="${dn(s)}">${svg('check')}</button><button type="button" class="rt-t ${s.t === 'W' ? 'w' : s.t === 'F' ? 'f' : ''}" data-st="${i}.${j}" aria-label="${j + 1}세트 종류 바꾸기">${TL[s.t] || '본'}</button>${wCell(x, i, j, s)}<input type="text" inputmode="numeric" data-r="${i}.${j}" value="${s.r == null ? '' : s.r}" aria-label="${kindOf(x) === 'car' ? '시간' : '횟수'}"><em>${kindOf(x) === 'car' ? unitOf(x)[1] : '회'}</em><button type="button" class="rt-x" data-ds="${i}.${j}" aria-label="세트 빼기">${svg('x')}</button></div>
          ${hintHTML(x, i, j)}${coachHTML(x, i, j)}<div class="rt-mk">${mkBtn(i + '|' + j + '|vas', 'vas', s.vas)}${mkBtn(i + '|' + j + '|rpe', 'rpe', s.rpe)}</div>${st.op === i + '|' + j + '|vas' ? strip(i + '|' + j + '|vas', 'vas', s.vas) : st.op === i + '|' + j + '|rpe' ? strip(i + '|' + j + '|rpe', 'rpe', s.rpe) : ''}</div>`).join('')}
        <button type="button" class="rt-add" data-as="${i}">${svg('plus')}세트</button>
        <div class="rt-mk rt-end">${mkBtn(i + '||pd', 'pd', x.pd)}${mkBtn(i + '||se', 'se', x.se)}</div>${st.op === i + '||pd' ? strip(i + '||pd', 'pd', x.pd) : st.op === i + '||se' ? strip(i + '||se', 'se', x.se) : ''}` : ''}</div>`; }).join('')}</div>
      ${L.length < MAX ? `<button type="button" class="cp-b" data-k="add">${svg('plus')}운동 담기</button>` : ''}
      ${!L.length ? `<button type="button" class="cp-b" data-k="prev">${svg('hist')}지난 수업 루틴 가져오기</button>` : ''}
      <div class="cp-acts"><button type="button" class="cp-b" data-k="no">닫기</button><button type="button" class="cp-b pri" data-k="save"${st.busy ? ' disabled' : ''}>${svg('check')}저장</button></div></div>${popHTML()}`;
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
    all('[data-del]').forEach(e => e.onclick = () => { const gone = st.list.splice(+e.dataset.del, 1)[0]; if (gone && (st.memo[gone.id] || st.coach[gone.id])) { delete st.memo[gone.id]; delete st.coach[gone.id]; memoSave() } touch(); mount() });
    bindExtra(all);
    all('[data-ds]').forEach(e => e.onclick = () => { const [i, j] = ij(e.dataset.ds); const x = st.list[i], c = st.coach[x.id]; st.list[i].sets.splice(j, 1); if (c && c.s && c.s.length > j) { c.s.splice(j, 1); if (!c.s.some(Boolean)) delete st.coach[x.id]; memoSave() } touch(); mount() });
    all('[data-as]').forEach(e => e.onclick = () => { const x = st.list[+e.dataset.as], l = x.sets[x.sets.length - 1]; if (x.sets.length >= 20) return; x.sets.push(withX({ t: 'M', w: l ? l.w : null, r: l ? l.r : null, done: false }, l || blank(x)[0])); touch(); mount() });
    all('[data-op]').forEach(e => e.onclick = () => { st.op = st.op === e.dataset.op ? '' : e.dataset.op; mount() });
    all('[data-sv]').forEach(e => e.onclick = () => {   // 같은 값을 다시 누르면 지워요
      const [i, j, k, v] = e.dataset.sv.split('|'), o = j === '' ? st.list[+i] : st.list[+i].sets[+j], val = +v;
      if (o[k] === val) delete o[k]; else o[k] = val;
      st.op = ''; touch(); mount();
    });
    const add = q('[data-k=add]'); if (add) add.onclick = () => { st.pick = true; st.pv = 'map'; st.part = ''; st.eq = ''; st.q = ''; mount() };
    const prev = q('[data-k=prev]'); if (prev) prev.onclick = loadPrev;
    q('[data-k=no]').onclick = async () => { clearTimeout(st.tm); await persist(); close() };
    q('[data-k=save]').onclick = save;
    all('[data-ck]').forEach(e => e.onclick = () => { const [i, j] = ij(e.dataset.ck), x = st.list[i].sets[j]; x.done = !dn(x); touch(); patchMeta() });
    all('[data-tg]').forEach(h => h.onclick = ev => { if (ev.target.closest('button')) return; const x = st.list[+h.dataset.tg]; st.open[x.id] = !st.open[x.id]; mount() });
    all('[data-mv]').forEach(e => e.onclick = () => {   // 위·아래 버튼으로 순서 바꾸기
      const [i, d] = e.dataset.mv.split('|').map(Number), k = i + d; if (k < 0 || k >= st.list.length) return;
      [st.list[i], st.list[k]] = [st.list[k], st.list[i]]; touch(); mount();
      const c = host.querySelectorAll('.rt-ex')[k]; if (c) { c.classList.add('mv'); try { c.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) } catch (x) { /* 스크롤 실패는 건너뛰어요 */ } }
    });
    const fold = q('[data-k=fold]'); if (fold) fold.onclick = () => { const any = st.list.some(x => st.open[x.id]); st.list.forEach(x => { st.open[x.id] = !any }); mount() };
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
    return list.slice(0, 120).map(e => `<button type="button" class="rt-pi${have.has(e.id) ? ' on' : ''}" data-pa="ex" data-v="${esc(e.id)}"><b>${esc(e.name)}</b><small>${have.has(e.id) ? '담김' : esc([parts[e.part], eqTag(e)].filter(Boolean).join(' · '))}</small></button>`).join('') || '<p class="cp-s">찾는 운동이 없어요</p>';
  }
  function pickBody() {
    const parts = typeof WLP_P !== 'undefined' ? WLP_P : {}, pc = typeof WLP_PC !== 'undefined' ? WLP_PC : {}, L = cat(), q = st.q.trim().replace(/\s+/g, '');
    if (q) return items(L.filter(e => (e.name + (e.al || '') + eqTag(e)).replace(/\s+/g, '').includes(q)));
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
    return mapHTML({ t: '운동', s: '부위를 골라요', c: '#8a94a6' }, Object.keys(parts).map(k => ({ t: parts[k], s: L.filter(e => e.part === k).length + '개', c: pc[k], pa: 'part', v: k })));
  }
  const trayHTML = () => `<div class="rt-tray"><b>담은 운동 ${st.list.length}/${MAX}</b>${st.list.map((x, i) => `<button type="button" class="rt-chip" style="--pc:${colorOf(x.id)}" data-pa="rm" data-v="${i}" aria-label="${esc(exName(x))} 빼기"><i>${i + 1}</i>${esc(exName(x))}${svg('x')}</button>`).join('')}</div>`;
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
      else if (a === 'rm') { st.list.splice(+v, 1); touch() }
      else if (a === 'ex') {
        const k = st.list.findIndex(x => x.id === v);
        if (k >= 0) st.list.splice(k, 1);   // 담긴 운동을 다시 누르면 빼요
        else { if (st.list.length >= MAX) return toast('운동은 6개까지예요'); const ex = WLP_EX[v]; st.list.push({ id: v, name: ex && ex.name, sets: blank({ id: v, name: ex && ex.name }) }); st.open[v] = true }
        touch();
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
      st.list = s.filter(x => x && x.id).slice(0, MAX).map(x => ({ id: x.id, name: x.name, sets: blank(x) })); initOpen(); touch(); mount();
    } catch (e) { toast('불러오지 못했어요') }
  }

  async function save() {
    if (!st || st.busy) return; st.busy = true; mount();
    clearTimeout(st.tm); const s = st, ok = await persist();
    if (st !== s) return;
    if (ok) { toast('루틴을 저장했어요'); close() } else { st.busy = false; mount() }
  }

  window.WLP_ROUTINE = { open, pull };
})();
