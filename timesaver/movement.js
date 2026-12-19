/* 타임세이버 첫 화면의 "무브먼트 노트": 회원중심 노트로 정한 회원의 오늘 수업 카드에서 열려요.
   목차 9개 → 장면(화면) → 기록. 운동 입력은 기존 루틴 창(routine.js)을 그대로 열어요.
   노트 내용은 wlp_lesson_mv_put(22단계 SQL), 에피소드는 wlp_episode_create(21단계 SQL)·wlp_episodes(20단계 SQL)에 저장해요.
   필요: movement-core.js(WLP_MV) · today.js(TD, tdPerson) · routine.js(WLP_ROUTINE) · ex.js(WLP_LIST, WLP_P) · 전역 sb, toast */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const IC = { chev: '<path d="m9 18 6-6-6-6"/>', back: '<path d="m15 18-6-6 6-6"/>', search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>', x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', plus: '<path d="M5 12h14"/><path d="M12 5v14"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>' };
  const svg = k => '<svg class="cpi" viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>';
  const T = ['', '오늘 상태', '지난 에피소드', '에피소드 칼럼 & 네이밍', '오늘목표', '오늘의 운동', '오늘의 대본', '다음주 이어가기', '제출 준비', '다음 수업 직전 리포트'];
  const HEAD = { 1: '시작 · 오늘 방향 설정', 4: '본편 · 오늘의 드라마', 7: '다음화 예고', 9: '다음 수업 직전' };
  const ROLE_LABEL = { 1: '동작학습', 2: '메인', 3: '탐색' };
  let host = null, st = null;

  function close() { if (st) { clearTimeout(st.tm); if (st.dirty) flush() } if (host) { host.remove(); host = null } st = null; const o = TD(); o.loaded = false; if (typeof render === 'function') render() }
  function mount() {
    if (!host) { host = document.createElement('div'); host.className = 'cp'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.append(host); host.addEventListener('click', onClick); host.addEventListener('input', onInput); host.addEventListener('change', onChange) }
    host.innerHTML = '<div class="cp-in mv">' + (st.view === 0 ? home() : st.view === 'pick' ? pickView() : chapter(st.view)) + '</div>';
  }
  const touch = () => { st.dirty = true; clearTimeout(st.tm); st.tm = setTimeout(flush, 700) };
  async function flush() {
    const s = st; if (!s || !s.dirty) return true; s.dirty = false;
    try { const cur = await sb.from('wlp_lessons').select('mv').eq('schedule_id', s.it.id).maybeSingle(); if (cur.data && cur.data.mv && cur.data.mv.memo) s.mv.memo = cur.data.mv.memo } catch (e) { /* 못 읽으면 지금 내용으로 저장해요 */ }
    const r = await sb.rpc('wlp_lesson_mv_put', { p_schedule: s.it.id, p_person: s.p.id, p_episode: (s.mv.ep && s.mv.ep.id) || null, p_mv: s.mv });
    if (r.error) { s.dirty = true; toast(/could not find|schema cache/i.test(r.error.message || '') || r.error.code === 'PGRST202' ? '저장하려면 SQL 22단계를 먼저 실행해 주세요' : '저장하지 못했어요: ' + String(r.error.message || '').slice(0, 50)); return false }
    return true;
  }

  async function open(id) {
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    const p = tdPerson(it, o.people, o.les);
    if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    if (!sb) return toast('서버에 연결해 주세요');
    try {
      const [a, b, c] = await Promise.all([
        sb.from('wlp_lessons').select('id,mv,episode_id,status').eq('schedule_id', it.id).maybeSingle(),
        sb.from('wlp_lessons').select('day,episode_id,mv').eq('person_id', p.id).not('mv', 'is', null).neq('schedule_id', it.id).order('day', { ascending: false }).limit(30),
        sb.from('wlp_episodes').select('*').eq('person_id', p.id).order('no', { ascending: false })]);
      if (a.error || b.error || c.error) throw a.error || b.error || c.error;
      const hist = b.data || [], last = hist[0], eps = c.data || [];
      const saved = a.data && a.data.mv && Array.isArray(a.data.mv.chal) ? JSON.parse(JSON.stringify(a.data.mv)) : null;   // 루틴 창 메모만 있는 기록은 새 노트로 시작해요
      const mv = saved || Object.assign(WLP_MV.fresh(last && last.mv), a.data && a.data.mv && a.data.mv.memo ? { memo: a.data.mv.memo } : {});
      if (!mv.ep) { const pe = last && last.episode_id && eps.find(e => e.id === last.episode_id); mv.ep = pe ? { id: pe.id, no: pe.no, name: pe.name, mode: 'cont' } : { id: null, no: eps.reduce((m, e) => Math.max(m, e.no), 0) + 1, name: '', mode: 'new' } }
      st = { it, p, mv, hist, eps, view: 0, dirty: false, tm: 0, part: '', q: '', pickFor: null, prop: WLP_MV.pickProposal(hist.filter(h => String(h.day).slice(0, 10) < String(it.day).slice(0, 10))), rt: null };
    } catch (e) { return toast('노트를 불러오지 못했어요 (SQL 20단계가 필요해요)') }
    mount(); loadRt();
  }
  async function loadRt() {   // 5장: 루틴 창에 실제로 담긴 운동을 읽어요 (노트에서 고른 운동 수가 아니라)
    const s = st; if (!s) return;
    try { const r = await sb.from('wlp_lessons').select('slots').eq('schedule_id', s.it.id).maybeSingle(); if (r.error) throw r.error; s.rt = ((r.data && r.data.slots) || []).filter(x => x && x.id) } catch (e) { s.rt = s.rt || [] }
    if (st === s && (s.view === 0 || s.view === 5)) mount();
  }
  window.addEventListener('rt-close', () => { if (st) loadRt() });

  /* ---------- 화면 ---------- */
  const rtSets = x => (x.sets || []).length;
  const rtCard = x => { const s0 = (x.sets || [])[0] || {}; return `<div class="mv-card"><b>${esc(x.name || '')}</b><span>${rtSets(x)}세트${s0.w != null || s0.r != null ? ' · ' + (s0.w != null ? s0.w + 'kg' : '') + (s0.r != null ? '×' + s0.r : '') : ''}</span></div>` };
  const sumOf = n => {
    const mv = st.mv, W = WLP_MV;
    return ({ 1: mv.cond ? '컨디션 ' + W.condLabel(mv.cond) : '아직 안 물었어요', 2: W.visibleEps(st.eps).length ? W.epLabel(W.visibleEps(st.eps)[0]) : '첫 에피소드예요', 3: W.epLabel(mv.ep) + ' · 운동 ' + W.activeItems(mv).length + '개',
      4: mv.chal.filter(c => c.name).map(c => c.name + ' ' + c.lv).join(' · ') || '도전을 적어 주세요', 5: st.rt ? '루틴 운동 ' + st.rt.length + '개 · 세트 ' + st.rt.reduce((a, x) => a + rtSets(x), 0) + '개' : '루틴 불러오는 중…', 6: '장면 ' + W.script(mv).length + '개', 7: '과제 ' + W.homework(mv).length + '개',
      8: W.challengeResult(mv) || '결과를 적어 주세요', 9: W.epLabel(mv.ep) })[n];
  };
  function home() {
    let h = `<div class="cp-top"><button type="button" class="cp-b" data-k="exit">${svg('back')}닫기</button></div><h2>${esc(st.p.name)} · 무브먼트 노트</h2>`;
    for (let n = 1; n <= 9; n++) h += (HEAD[n] ? `<p class="cp-s">${HEAD[n]}</p>` : '') + `<button type="button" class="mv-row" data-k="ch" data-v="${n}"><span class="mv-n">${n}</span><span class="mv-t"><b>${T[n]}</b><span>${esc(sumOf(n))}</span></span>${svg('chev')}</button>`;
    return h;
  }
  const chips = (list, cur, k) => '<div class="mv-chips">' + list.map(([v, t]) => `<button type="button" class="mv-chip${cur === v ? ' on' : ''}" data-k="${k}" data-v="${esc(v)}">${esc(t)}</button>`).join('') + '</div>';
  function chapter(n) {
    const mv = st.mv, W = WLP_MV; let b = '';
    if (n === 1) b = chips(W.COND, mv.cond, 'cond') + `<p class="cp-s">한 줄 메모</p><input class="cp-hw" data-mv="condMemo" type="text" maxlength="60" value="${esc(mv.condMemo)}" aria-label="한 줄 메모">`;
    if (n === 2) { const eps = W.visibleEps(st.eps); b = eps.map(e => `<div class="mv-card"><input class="cp-hw" data-mv="epRename" data-id="${e.id}" type="text" maxlength="40" value="${esc(e.name)}" aria-label="에피소드 이름"><div class="mv-r"><b>ep${e.no}</b><button type="button" class="cp-b" data-k="epuse" data-v="${e.id}">이어서 하기</button></div></div>`).join('') || '<p class="cp-s">아직 저장된 에피소드가 없어요</p>'; b += `<p class="cp-s">${eps.length}/${W.MAX_EP}</p>` }
    if (n === 3) b = columns();
    if (n === 4) b = mv.chal.map((c, i) => `<div class="mv-card"><input class="cp-hw" data-mv="chalName" data-i="${i}" type="text" maxlength="20" placeholder="도전 이름 (예: 스쿼트)" value="${esc(c.name)}" aria-label="도전 이름">${chips(W.LV.map(l => [i + '.' + l, l]), i + '.' + c.lv, 'lv')}<span class="cp-s">제안 · ${esc(suggestFor(i))}</span></div>`).join('') + (mv.chal.length < W.MAX_CH ? `<button type="button" class="cp-b" data-k="addchal">${svg('plus')}도전 추가</button>` : '');
    if (n === 5) b = (st.rt ? `<p class="cp-s">루틴에 담긴 운동 ${st.rt.length}개 · 세트 ${st.rt.reduce((a, x) => a + rtSets(x), 0)}개</p>${st.rt.map(rtCard).join('')}` : '<p class="cp-s">루틴 불러오는 중…</p>') + `<button type="button" class="cp-b pri" data-k="routine">${svg('list')}운동 입력창 열기</button>`;
    if (n === 6) b = W.script(mv).map(s => `<div class="mv-card"><b>${esc(s.title)} · ${s.lv}</b><span>${esc(s.text)}</span></div>`).join('') || '<p class="cp-s">도전을 먼저 적어 주세요</p>';
    if (n === 7) { const hw = W.homework(mv); b = '<p class="cp-s">오늘 과제 (최대 3개)</p>' + [0, 1, 2].map(i => `<input class="cp-hw" data-mv="hw" data-i="${i}" type="text" maxlength="60" value="${esc(hw[i] || '')}" aria-label="과제 ${i + 1}">`).join('') + `<p class="cp-s">다음 수업 도전</p><input class="cp-hw" data-mv="nextName" type="text" maxlength="30" placeholder="종목" value="${esc(mv.next.name)}" aria-label="다음 도전 종목"><input class="cp-hw" data-mv="nextGoal" type="text" maxlength="30" placeholder="목표 (예: 8kg×12)" value="${esc(mv.next.goal)}" aria-label="다음 도전 목표">` }
    if (n === 8) b = mv.chal.filter(c => c.name).map((c, i) => `<div class="mv-card"><b>${esc(c.name)}</b>${chips(W.RES.map(([k, t]) => [i + '.' + k, t]), i + '.' + c.res, 'res')}</div>`).join('') + '<p class="cp-s">회원 만족도</p>' + chips([1, 2, 3, 4, 5].map(v => [String(v), String(v)]), mv.sat == null ? '' : String(mv.sat), 'sat') + '<p class="cp-s">납득</p>' + chips(W.ACC.map(a => [a, a]), mv.acc, 'acc') + `<div class="mv-card"><b>${esc(W.epLabel(mv.ep))}</b><span>과제 ${W.homework(mv).length}개 · ${esc(W.nextChallenge(mv)) || '다음 도전 미정'}</span></div><button type="button" class="cp-b pri" data-k="finish">에피소드 확정 · 기록 마치기</button>`;
    if (n === 9) { const r = W.report(mv, mv.ep); b = `<div class="mv-card"><b>${esc(r.title)}</b>${r.scenes.map(s => `<span>${esc(s)}</span>`).join('')}<span class="cp-s">${esc(r.reaction.join(' · '))}</span></div><div class="mv-card"><b>이번 주 과제</b>${r.hw.map(h => `<span>${esc(h)}</span>`).join('') || '<span>없음</span>'}<b>다음화 에피소드 제안</b><input class="cp-hw" data-mv="propText" type="text" maxlength="80" placeholder="예: 오버헤드프레스 / 윈드밀" value="${esc(r.prop)}" aria-label="다음화 에피소드 제안">${chips([['1', '다음 수업'], ['2', '다다음 수업']], String((mv.prop && mv.prop.to) || 1), 'propto')}</div>` }
    return `<div class="cp-top"><button type="button" class="cp-b" data-k="home">${svg('back')}목차</button><button type="button" class="cp-b" data-k="ch" data-v="${n + 1}" ${n >= 9 ? 'hidden' : ''}>다음 ${svg('chev')}</button></div><h2>${n}. ${T[n]}</h2>${b}`;
  }
  const suggestFor = i => { const c = st.mv.chal[i], pc = st.hist.map(h => h.mv && h.mv.chal && h.mv.chal.find(x => x.name && x.name === c.name)).find(Boolean); return WLP_MV.suggest(pc && pc.res, st.mv.cond) };
  function columns() {
    const mv = st.mv, W = WLP_MV, ep = mv.ep, names = mv.chal.filter(c => c.name).slice(0, 2).map(c => c.name);
    const per = mv.chal.map((c, ci) => !c.name ? '' : `<div class="mv-card"><b>${esc(c.name)} · ${c.lv}</b>` + [1, 2, 3].map(role => {
      const its = mv.items.map((it, ii) => [it, ii]).filter(([it]) => it.ci === ci && it.role === role);
      return `<div class="mv-role"><div class="mv-r"><label class="mv-ck"><input type="checkbox" data-k="role" data-v="${ci}.${role}" ${c.roles[role] ? 'checked' : ''}>${W.ROLE[role]}안</label>${its.length < 3 ? `<button type="button" class="cp-b" data-k="additem" data-v="${ci}.${role}">${svg('plus')}칸 추가</button>` : ''}</div>`
        + its.map(([it, ii]) => `<div class="mv-r"><input class="cp-hw mv-lab" data-mv="itemLabel" data-i="${ii}" type="text" maxlength="10" value="${esc(it.label)}" aria-label="칸 이름"><button type="button" class="cp-b mv-pk" data-k="pick" data-v="${ii}">${svg('search')}${esc(it.name || '종목 검색')}</button><button type="button" class="cp-b" data-k="delitem" data-v="${ii}" aria-label="칸 지우기">${svg('x')}</button></div>`).join('') + '</div>';
    }).join('') + '</div>').join('');
    const sug = st.prop && ep.mode === 'new' ? `<div class="mv-card"><b>지난 에피소드의 제안</b><span>${esc(st.prop)}</span>${chips(W.propNames(st.prop).map(n => [n, n]), ep.name, 'epprop')}</div>` : '';
    return (per || '<p class="cp-s">4번에서 도전을 먼저 적어 주세요</p>') + sug + `<div class="mv-card"><b>에피소드 이름짓기</b>${chips([['new', '새 에피소드']].concat(st.eps.length ? [['cont', '이어서']] : []), ep.mode, 'epmode')}<b class="mv-ep">${esc(W.epLabel(ep))}</b><input class="cp-hw" data-mv="epName" type="text" maxlength="40" placeholder="예: 스쿼트와 왼쪽발목" value="${esc(ep.name)}" aria-label="에피소드 이름">${names.length === 2 ? `<button type="button" class="mv-chip" data-k="epsug">${esc(names.join('와 '))}</button>` : ''}</div>`;
  }
  /* 종목 검색 (룬PT 종목 목록 WLP_LIST 를 그대로 써요) */
  const PARTS = [['recent', '최근'], ['chest', '가슴'], ['back', '등'], ['leg', '다리'], ['shoulder', '어깨'], ['arm', '팔'], ['core', '코어'], ['cardio', '심폐']];
  function pickItems() {
    const q = st.q.trim().toLowerCase(), all = typeof WLP_LIST === 'function' ? WLP_LIST() : [];
    let list;
    if (q) list = all.filter(e => (e.name + ' ' + (e.al || '')).toLowerCase().indexOf(q) >= 0);
    else if (st.part === 'recent') { const ids = []; st.hist.forEach(h => (h.mv && h.mv.items || []).forEach(x => { if (x.exId && ids.indexOf(x.exId) < 0) ids.push(x.exId) })); list = ids.map(id => WLP_EX[id]).filter(Boolean); if (!list.length) list = all.filter(e => e.part === 'chest').slice(0, 8) }
    else list = all.filter(e => e.part === st.part);
    return list.slice(0, 40).map(e => `<button type="button" class="mv-row" data-k="pickex" data-v="${esc(e.id)}"><span class="mv-t"><b>${esc(e.name)}</b><span>${esc((typeof WLP_P !== 'undefined' && WLP_P[e.part]) || '')}</span></span></button>`).join('') || '<p class="cp-s">찾는 운동이 없어요</p>';
  }
  const pickView = () => `<div class="cp-top"><button type="button" class="cp-b" data-k="ch" data-v="3">${svg('back')}돌아가기</button></div><h2>운동 고르기</h2><input class="cp-hw" id="mv-q" type="text" placeholder="운동 이름 검색" value="${esc(st.q)}" aria-label="운동 검색"><div class="mv-chips">${PARTS.map(([k, n]) => `<button type="button" class="mv-chip${st.part === k && !st.q ? ' on' : ''}" data-k="part" data-v="${k}">${n}</button>`).join('')}</div><div id="mv-pl">${pickItems()}</div>`;

  /* ---------- 동작 ---------- */
  const go = v => { st.view = v; mount(); if (host) host.scrollTop = 0 };
  async function onClick(e) {
    const b = e.target.closest('[data-k]'); if (!b || !st) return; const k = b.dataset.k, v = b.dataset.v, mv = st.mv, W = WLP_MV;
    if (k === 'exit') return close();
    if (k === 'home') return go(0);
    if (k === 'ch') return go(+v);
    if (k === 'cond') { mv.cond = mv.cond === v ? null : v }
    else if (k === 'lv') { const [i, lv] = [v.split('.')[0], v.split('.')[1]], c = mv.chal[+i]; c.lv = lv; c.roles = W.defRoles(lv) }
    else if (k === 'addchal') { if (mv.chal.length < W.MAX_CH) mv.chal.push(W.newChal('', '유지')) }
    else if (k === 'role') { const [ci, role] = v.split('.'), c = mv.chal[+ci]; c.roles[role] = !c.roles[role] }
    else if (k === 'additem') { const [ci, role] = v.split('.'); if (mv.items.length >= W.MAX_ITEMS) return toast('운동은 6개까지예요'); mv.items.push({ ci: +ci, role: +role, label: ROLE_LABEL[role], exId: null, name: '' }) }
    else if (k === 'delitem') mv.items.splice(+v, 1);
    else if (k === 'pick') { st.pickFor = +v; st.q = ''; st.part = st.hist.length ? 'recent' : 'chest'; return go('pick') }
    else if (k === 'part') { st.part = v; st.q = ''; return mount() }
    else if (k === 'pickex') { const x = WLP_EX[v], it = mv.items[st.pickFor]; if (x && it) { it.exId = x.id; it.name = x.name } touch(); return go(3) }
    else if (k === 'epmode') { if (v === 'cont' && W.visibleEps(st.eps)[0]) { const e0 = W.visibleEps(st.eps)[0]; mv.ep = { id: e0.id, no: e0.no, name: e0.name, mode: 'cont' } } else mv.ep = { id: null, no: st.eps.reduce((m, x) => Math.max(m, x.no), 0) + 1, name: mv.ep.mode === 'new' ? mv.ep.name : '', mode: 'new' } }
    else if (k === 'epprop') mv.ep.name = mv.ep.name === v ? '' : v;
    else if (k === 'propto') mv.prop = { text: W.propText(mv), to: +v };
    else if (k === 'epsug') mv.ep.name = mv.chal.filter(c => c.name).slice(0, 2).map(c => c.name).join('와 ');
    else if (k === 'epuse') { const e0 = st.eps.find(x => String(x.id) === v); if (!e0) return; const lastL = st.hist.find(h => h.episode_id === e0.id), f = W.fresh(lastL && lastL.mv); mv.ep = { id: e0.id, no: e0.no, name: e0.name, mode: 'cont' }; mv.chal = f.chal; mv.next = f.next; mv.items = []; touch(); return go(3) }
    else if (k === 'res') { const [i, r] = v.split('.'), c = mv.chal.filter(c => c.name)[+i]; if (c) c.res = c.res === r ? null : r }
    else if (k === 'sat') mv.sat = mv.sat === +v ? null : +v;
    else if (k === 'acc') mv.acc = mv.acc === v ? null : v;
    else if (k === 'routine') { touch(); await flush(); const seed = W.activeItems(mv).filter(x => x.exId).map(x => ({ id: x.exId, name: x.name })); return WLP_ROUTINE.open(st.it.id, seed) }
    else if (k === 'finish') return finish();
    touch(); mount();
  }
  function onInput(e) {
    const d = e.target.dataset; if (!st) return;
    if (e.target.id === 'mv-q') { st.q = e.target.value; const pl = host.querySelector('#mv-pl'); if (pl) pl.innerHTML = pickItems(); return }
    if (!d.mv) return; const mv = st.mv, v = e.target.value;
    if (d.mv === 'condMemo') mv.condMemo = v; else if (d.mv === 'chalName') mv.chal[+d.i].name = v; else if (d.mv === 'itemLabel') mv.items[+d.i].label = v; else if (d.mv === 'epName') mv.ep.name = v;
    else if (d.mv === 'propText') mv.prop = { text: v, to: (mv.prop && mv.prop.to) || 1 };
    else if (d.mv === 'nextName') mv.next.name = v; else if (d.mv === 'nextGoal') mv.next.goal = v;
    else if (d.mv === 'hw') { if (!Array.isArray(mv.hw)) mv.hw = [0, 1, 2].map(i => WLP_MV.homework(mv)[i] || ''); mv.hw[+d.i] = v }
    else return;
    touch();
  }
  async function onChange(e) {   // 지난 에피소드 이름 고치기 (확정 뒤에도 언제든)
    const d = e.target.dataset; if (!st || d.mv !== 'epRename') return;
    const ep = st.eps.find(x => String(x.id) === String(d.id)); if (!ep) return;
    ep.name = e.target.value.trim().slice(0, 40); if (st.mv.ep && st.mv.ep.id === ep.id) st.mv.ep.name = ep.name;
    const r = await sb.from('wlp_episodes').update({ name: ep.name, updated_at: new Date().toISOString() }).eq('id', ep.id);
    toast(r.error ? '이름을 저장하지 못했어요' : '이름을 고쳤어요');
  }
  async function finish() {
    const mv = st.mv, ep = mv.ep;
    if (!(ep.name || '').trim() && !window.confirm('에피소드 이름이 비어 있어요. 그래도 확정할까요?')) return go(3);
    try {
      if (!ep.id) { const r = await sb.rpc('wlp_episode_create', { p_person: st.p.id, p_name: (ep.name || '').trim() }); if (r.error) throw r.error; ep.id = r.data.id; ep.no = r.data.no }
      const u = await sb.from('wlp_episodes').update({ name: (ep.name || '').trim(), confirmed: true, updated_at: new Date().toISOString() }).eq('id', ep.id); if (u.error) throw u.error;
    } catch (e) { return toast('에피소드를 저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 50)) }
    st.dirty = true; if (!(await flush())) return;
    toast('기록을 마쳤어요 · 이제 서명받기를 눌러 주세요'); close();
  }
  window.WLP_MVTS = { open };
})();
