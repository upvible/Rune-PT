/* 타임세이버 첫 화면의 "루틴": 운동 담기(최대 6개) → 순서 끌어 옮기기 → 세트별 무게·횟수 → 저장
   서버 함수 wlp_routine_set (wlp-schema-19.sql). 필요: ex.js(WLP_EX · WLP_LIST · WLP_P) · 전역 sb, toast, TD(), tdPerson */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const IC = {
    grip: '<circle cx="9" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="18" r="1"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    hist: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
    check: '<path d="M20 6 9 17l-5-5"/>'
  };
  const svg = k => '<svg class="cpi" viewBox="0 0 24 24">' + IC[k] + '</svg>';
  const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const MAX = 6, TL = { W: '준비', M: '본', F: '실패' }, NEXT = { M: 'W', W: 'F', F: 'M' };
  let host = null, st = null;

  const exName = x => (typeof WLP_EX !== 'undefined' && WLP_EX[x.id] && !WLP_EX[x.id].missing ? WLP_EX[x.id].name : x.name) || '(이름 없음)';
  const blank = () => [0, 1, 2].map(() => ({ t: 'M', w: null, r: null, done: false }));
  const num = v => { const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) || n < 0 ? null : n };
  const clean = list => list.filter(x => x && x.id).slice(0, MAX).map(x => ({ id: x.id, name: exName(x), sets: (x.sets || []).map(s => ({ t: s.t || 'M', w: s.w, r: s.r, done: s.w != null && s.r != null })) }));

  function close() { if (host) { host.remove(); host = null } st = null; document.body.classList.add('hm-lock') }
  function mount() {
    if (!host) { host = document.createElement('div'); host.className = 'cp rt'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.append(host) }
    host.innerHTML = st.pick ? pickHTML() : listHTML(); (st.pick ? bindPick : bindList)();
  }

  async function openLegacy(id) {
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    const p = tdPerson(it, o.people, o.les);
    if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    st = { it, p, list: [], pick: false, part: '', q: '', busy: false };
    try {
      const r = await sb.from('wlp_lessons').select('slots').eq('schedule_id', it.id).maybeSingle();
      if (r.error) throw r.error;
      st.list = ((r.data && r.data.slots) || []).filter(x => x && x.id).map(x => ({ id: x.id, name: x.name, sets: (x.sets && x.sets.length ? x.sets : blank()).map(s => ({ t: s.t || 'M', w: s.w == null ? null : s.w, r: s.r == null ? null : s.r })) }));
    } catch (e) { st = null; return toast('루틴을 불러오지 못했어요') }
    mount();
  }

  function listHTML() {
    const L = st.list;
    return `<div class="cp-in"><h2>${esc(st.p.name)} · ${hm(st.it.start_min)}</h2>
      <div class="rt-list" id="rt-list">${L.map((x, i) => `<div class="rt-ex" data-i="${i}"><div class="rt-hd"><span class="rt-h" aria-label="순서 바꾸기"><svg class="cpi" viewBox="0 0 24 24">${IC.grip}</svg></span><b>${esc(exName(x))}</b><button type="button" class="rt-x" data-del="${i}" aria-label="운동 빼기">${svg('x')}</button></div>
        ${x.sets.map((s, j) => `<div class="rt-set"><button type="button" class="rt-t ${s.t === 'W' ? 'w' : s.t === 'F' ? 'f' : ''}" data-st="${i}.${j}" aria-label="${j + 1}세트 종류 바꾸기">${TL[s.t] || '본'}</button><input type="text" inputmode="decimal" data-w="${i}.${j}" value="${s.w == null ? '' : s.w}" aria-label="무게"><em>kg</em><input type="text" inputmode="numeric" data-r="${i}.${j}" value="${s.r == null ? '' : s.r}" aria-label="횟수"><em>회</em><button type="button" class="rt-x" data-ds="${i}.${j}" aria-label="세트 빼기">${svg('x')}</button></div>`).join('')}
        <button type="button" class="rt-add" data-as="${i}">${svg('plus')}세트</button></div>`).join('')}</div>
      ${L.length < MAX ? `<button type="button" class="cp-b" data-k="add">${svg('plus')}운동 담기</button>` : ''}
      ${!L.length ? `<button type="button" class="cp-b" data-k="prev">${svg('hist')}지난 수업 루틴 가져오기</button>` : ''}
      <div class="cp-acts"><button type="button" class="cp-b" data-k="no">닫기</button><button type="button" class="cp-b pri" data-k="save"${st.busy ? ' disabled' : ''}>${svg('check')}저장</button></div></div>`;
  }
  function bindList() {
    const q = s => host.querySelector(s), all = s => [...host.querySelectorAll(s)];
    const ij = v => v.split('.').map(Number);
    all('[data-w]').forEach(e => e.oninput = () => { const [i, j] = ij(e.dataset.w); st.list[i].sets[j].w = num(e.value) });
    all('[data-r]').forEach(e => e.oninput = () => { const [i, j] = ij(e.dataset.r); const n = num(e.value); st.list[i].sets[j].r = n == null ? null : Math.round(n) });
    all('[data-st]').forEach(e => e.onclick = () => {   // 본 → 준비 → 실패 순으로 바꿔요 (입력칸은 그대로 둬요)
      const [i, j] = ij(e.dataset.st), s = st.list[i].sets[j]; s.t = NEXT[s.t || 'M'] || 'M';
      e.textContent = TL[s.t]; e.classList.toggle('w', s.t === 'W'); e.classList.toggle('f', s.t === 'F');
    });
    all('[data-del]').forEach(e => e.onclick = () => { st.list.splice(+e.dataset.del, 1); mount() });
    all('[data-ds]').forEach(e => e.onclick = () => { const [i, j] = ij(e.dataset.ds); st.list[i].sets.splice(j, 1); mount() });
    all('[data-as]').forEach(e => e.onclick = () => { const x = st.list[+e.dataset.as], l = x.sets[x.sets.length - 1]; if (x.sets.length >= 20) return; x.sets.push({ t: 'M', w: l ? l.w : null, r: l ? l.r : null }); mount() });
    const add = q('[data-k=add]'); if (add) add.onclick = () => { st.pick = true; st.q = ''; mount() };
    const prev = q('[data-k=prev]'); if (prev) prev.onclick = loadPrev;
    q('[data-k=no]').onclick = close;
    q('[data-k=save]').onclick = save;
    all('.rt-h').forEach(h => h.onpointerdown = e => drag(e, h.closest('.rt-ex')));
  }

  function drag(e, card) {   // 손잡이를 잡고 위아래로 끌어 순서를 바꿔요. 옮길 때마다 목록 순서도 같이 맞춰요
    e.preventDefault(); const box = card.parentNode, h = e.currentTarget, orig = st.list.slice(); let over = false;
    try { h.setPointerCapture(e.pointerId) } catch (x) { /* 캡처 못 해도 진행 */ }
    card.classList.add('drag');
    const move = ev => {
      const sibs = [...box.children].filter(c => c !== card);
      const next = sibs.find(c => { const r = c.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2 });
      if (next) { if (card.nextSibling !== next) box.insertBefore(card, next) } else if (box.lastElementChild !== card) box.append(card);
      st.list = [...box.children].map(c => orig[+c.dataset.i]);
    };
    const end = () => {
      if (over) return; over = true;
      ['pointermove', 'pointerup', 'pointercancel', 'lostpointercapture'].forEach(t => h.removeEventListener(t, t === 'pointermove' ? move : end));
      if (st) mount();   // 칸 번호를 새 순서로 다시 붙여요
    };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end); h.addEventListener('lostpointercapture', end);
  }

  const pickItems = () => {
    const parts = typeof WLP_P !== 'undefined' ? WLP_P : {}, q = st.q.trim().replace(/\s+/g, '');
    const list = (typeof WLP_LIST === 'function' ? WLP_LIST() : []).filter(e => (!st.part || e.part === st.part) && (!q || (e.name + (e.al || '')).replace(/\s+/g, '').includes(q)));
    return list.slice(0, 80).map(e => `<button type="button" class="rt-pi" data-ex="${esc(e.id)}"><b>${esc(e.name)}</b><small>${esc(parts[e.part] || '')}</small></button>`).join('') || '<p class="cp-s">찾는 운동이 없어요</p>';
  };
  function pickHTML() {
    const parts = typeof WLP_P !== 'undefined' ? WLP_P : {};
    return `<div class="cp-in"><h2>운동 담기</h2>
      <input class="cp-hw" id="rt-q" type="text" placeholder="운동 이름 검색" autocomplete="off" value="${esc(st.q)}" aria-label="운동 이름 검색">
      <div class="rt-parts"><button type="button" class="rt-pt${st.part ? '' : ' on'}" data-part="">전체</button>${Object.keys(parts).map(k => `<button type="button" class="rt-pt${st.part === k ? ' on' : ''}" data-part="${k}">${esc(parts[k])}</button>`).join('')}</div>
      <div class="rt-pl" id="rt-pl">${pickItems()}</div>
      <div class="cp-acts"><button type="button" class="cp-b" data-k="back">뒤로</button></div></div>`;
  }
  function bindItems() {
    host.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => {
      if (st.list.length >= MAX) return toast('운동은 6개까지예요');
      const e = WLP_EX[b.dataset.ex]; st.list.push({ id: b.dataset.ex, name: e && e.name, sets: blank() }); st.pick = false; mount();
    });
  }
  function bindPick() {   // 입력칸은 다시 그리지 않고 아래 목록만 바꿔요 (한글 입력 중 끊기거나 겹쳐 입력되는 것을 막아요)
    const q = host.querySelector('#rt-q'), pl = host.querySelector('#rt-pl'); let tm = 0;
    const refresh = () => { st.q = q.value; pl.innerHTML = pickItems(); bindItems() };
    const later = () => { clearTimeout(tm); tm = setTimeout(refresh, 60) };   // 조합 중에도 목록만 바꿔요 (입력칸은 건드리지 않아요)
    q.addEventListener('input', later); q.addEventListener('compositionend', later); q.addEventListener('keyup', later);
    host.querySelectorAll('[data-part]').forEach(b => b.onclick = () => {
      st.q = q.value; st.part = b.dataset.part;
      host.querySelectorAll('[data-part]').forEach(x => x.classList.toggle('on', x === b)); pl.innerHTML = pickItems(); bindItems();
    });
    bindItems();
    host.querySelector('[data-k=back]').onclick = () => { st.pick = false; mount() };
  }

  async function loadPrev() {
    try {
      const r = await sb.from('wlp_lessons').select('slots').eq('person_id', st.p.id).eq('status', '완료').neq('schedule_id', st.it.id).order('day', { ascending: false }).order('start_min', { ascending: false }).limit(1);
      if (r.error) throw r.error;
      const s = r.data && r.data[0] && r.data[0].slots;
      if (!s || !s.length) return toast('지난 수업 루틴이 없어요');
      st.list = s.filter(x => x && x.id).slice(0, MAX).map(x => ({ id: x.id, name: x.name, sets: blank() })); mount();
    } catch (e) { toast('불러오지 못했어요') }
  }

  async function save() {
    if (st.busy) return; st.busy = true; mount();
    try {
      const r = await sb.rpc('wlp_routine_set', { p_schedule: st.it.id, p_person: st.p.id, p_slots: clean(st.list) });
      if (r.error) throw r.error;
      toast('루틴을 저장했어요'); close();
    } catch (e) {
      st.busy = false; if (host) mount();
      const m = String((e && e.message) || e);
      toast(/could not find|schema cache/i.test(m) || (e && e.code === 'PGRST202') ? '저장하려면 SQL 19단계를 먼저 실행해 주세요' : '저장하지 못했어요: ' + m.slice(0, 60));
    }
  }


  /* 룬PT 의 수업 입력창을 이 화면 안에 끼워서 열어요 (ui/rune-local.js 의 '#ts' 입구). 입력하는 대로 수업 일지에도 이어 저장해요.
     룬PT 는 화면이 열릴 때 미리 안쪽에서 불러 두고(보이지 않게), 루틴을 누르면 입력창만 바로 보여 줘요.
     룬PT 에 로그인되어 있지 않거나 선생님 계정이 아니면 예전 입력창으로 열어요. */
  let warm = null;   // { box, fr, ready, err, sess }
  function ensureWarm() {
    if (warm && !warm.err) return warm;
    if (warm) warm.box.remove();
    const box = document.createElement('div'); box.className = 'cp rte rte-warm'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
    box.innerHTML = '<div class="rte-in"><div class="rte-bar"><b></b><button type="button" class="cp-b" data-k="x">닫기</button></div><iframe class="rte-fr" title="룬PT 수업 입력" src="../index.html#ts"></iframe></div>';
    document.body.append(box);
    const w = warm = { box, fr: box.querySelector('iframe'), ready: false, err: '', sess: null };
    w.fr.style.visibility = 'hidden';   // 룬PT 화면은 입력창이 뜰 때까지 보이지 않아요
    return w;
  }
  window.addEventListener('message', e => {
    const w = warm; if (!w || e.origin !== location.origin || e.source !== w.fr.contentWindow || !e.data) return;
    const d = e.data;
    if (d.type === 'ts-embed-ready') { w.ready = true; if (w.sess) w.sess.send(); }
    else if (d.type === 'ts-embed-error') { w.err = d.msg || '룬PT 입력창을 열지 못했어요'; if (w.sess) w.sess.fail(w.err); }
    else if (w.sess) w.sess.msg(d);
  });
  setTimeout(() => { try { if (document.querySelector('.hm, #app, body')) ensureWarm() } catch (e) { /* 미리 불러오기는 실패해도 괜찮아요 */ } }, 1200);

  async function open(id) {
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    const p = tdPerson(it, o.people, o.les);
    if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    if (warm && warm.err) { const m = warm.err; warm.box.remove(); warm = null; ensureWarm(); toast(m); return openLegacy(id); }   // 룬PT 로그인이 안 된 상태면 바로 예전 창으로
    const w = ensureWarm();
    if (w.sess) return;
    const day = String(it.day).slice(0, 10), time = hm(it.start_min);
    let seed = [], saving = false, pend = null, finished = false, timer = 0, lastJson = '[]', shown = false;
    const flush = async () => {   // 한 번에 하나씩, 가장 최근 것만 저장해요
      if (saving) return; saving = true;
      try {
        while (pend) {
          const s = pend; pend = null;
          const r = await sb.rpc('wlp_routine_set', { p_schedule: it.id, p_person: p.id, p_slots: clean(s) });
          if (r.error) throw r.error;
        }
      } catch (e) { toast('수업 일지에 이어 저장하지 못했어요 (룬PT에는 저장돼 있어요)') }
      saving = false;
    };
    const queue = slots => { if (!Array.isArray(slots)) return; const j = JSON.stringify(clean(slots)); if (j === lastJson) return; lastJson = j; pend = slots; flush() };
    const sendOpen = () => { try { w.fr.contentWindow.postMessage({ type: 'ts-open', day, time, name: p.name, seed }, location.origin) } catch (e) { /* 곧 다시 시도해요 */ } };
    const end = async (fallback) => {
      if (finished) return; finished = true; clearTimeout(timer);
      for (let i = 0; i < 20 && (saving || pend); i++) await new Promise(r => setTimeout(r, 200));
      w.sess = null; w.box.classList.add('rte-warm'); w.fr.style.visibility = 'hidden'; document.body.classList.add('hm-lock');
      if (fallback) openLegacy(id);
    };
    w.sess = {
      send: sendOpen,
      fail: m => { toast(m); w.box.remove(); warm = null; end(true) },
      msg: d => {
        if (d.type === 'ts-embed-opened') { shown = true; w.fr.style.visibility = 'visible'; clearTimeout(timer) }
        else if (d.type === 'ts-embed-slots') queue(d.slots);
        else if (d.type === 'ts-embed-closed') { queue(d.slots); end(false) }
      }
    };
    w.box.querySelector('b').textContent = p.name + ' · ' + time;
    w.box.classList.remove('rte-warm');   // 창을 바로 띄워요 (안은 룬PT 입력창이 뜨면 보여요)
    w.box.querySelector('[data-k=x]').onclick = () => {   // 룬PT 창에게 마무리하라고 알리고, 답이 없으면 4초 뒤 닫아요
      try { w.fr.contentWindow.postMessage({ type: 'ts-close' }, location.origin) } catch (e) { return end(false) }
      clearTimeout(timer); timer = setTimeout(() => end(false), 4000);
    };
    timer = setTimeout(() => { if (!finished && !shown) { toast('룬PT 입력창이 열리지 않았어요'); end(true) } }, 25000);
    try { const r = await sb.from('wlp_lessons').select('slots').eq('schedule_id', it.id).maybeSingle(); seed = ((r.data && r.data.slots) || []).filter(x => x && x.id); lastJson = JSON.stringify(seed.length ? clean(seed) : []); } catch (e) { /* 없으면 빈 칸으로 열어요 */ }
    if (w.ready) sendOpen();
  }

  window.WLP_ROUTINE = { open, openLegacy };
})();
