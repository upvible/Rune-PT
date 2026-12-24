/* 타임세이버 첫 화면의 "무브먼트 노트": 회원중심 노트로 정한 회원의 오늘 수업 카드에서 열려요.
   목차 7개 → 장면(화면) → 기록. 운동 입력은 기존 루틴 창(routine.js)을 그대로 열어요.
   노트 내용은 wlp_lesson_mv_put(22단계 SQL), 에피소드는 wlp_episode_create(21단계 SQL)·wlp_episodes(20단계 SQL)에 저장해요.
   필요: movement-core.js(WLP_MV) · today.js(TD, tdPerson) · routine.js(WLP_ROUTINE) · ex.js(WLP_LIST, WLP_P) · 전역 sb, toast */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const IC = { chev: '<path d="m9 18 6-6-6-6"/>', back: '<path d="m15 18-6-6 6-6"/>', x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', plus: '<path d="M5 12h14"/><path d="M12 5v14"/>', lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>' };
  const svg = k => '<svg class="cpi" viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>';
  const T = ['', '기분 · 표정 · 걸음걸이 · 컨디션', '지난 대화 · 큐잉', '오늘의 기댓값 (피드포워드)', '오늘의 운동', '오늘의 결론 (피드백)', '다음주 이어가기', '제출 준비'];
  const LAST = 7;
  const HEAD = { 1: '시작 · 오늘 방향 설정', 3: '본편 · 오늘의 드라마', 6: '다음화 예고' };
  const TONE = { 1: ' purple', 2: ' blue', 3: ' go', 4: ' gold', 5: ' stop' };
  const EQ_EXTRA = '밴드·폼롤러';
  const FEEL = [['mood', '오늘 기분', '기분', ['좋음', '보통', '가라앉음', '예민']], ['face', '표정', '표정', ['밝음', '보통', '피곤', '굳음']], ['gait', '걸음걸이', '걸음걸이', ['가벼움', '보통', '무거움', '절뚝']]];
  let host = null, st = null;

  function close() { if (st) { clearTimeout(st.tm); if (st.dirty) flush() } if (host) { host.remove(); host = null } st = null; const o = TD(); o.loaded = false; if (typeof render === 'function') render() }
  function mount() {
    if (!host) { host = document.createElement('div'); host.className = 'cp'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.append(host); host.addEventListener('click', onClick); host.addEventListener('input', onInput); host.addEventListener('change', onChange) }
    host.innerHTML = '<div class="cp-in mv">' + (st.view === 0 ? home() : st.view === 'task' ? taskView() : chapter(st.view)) + '</div>';
  }
  const touch = () => { st.dirty = true; clearTimeout(st.tm); st.tm = setTimeout(flush, 700) };
  async function flush() {
    const s = st; if (!s || !s.dirty) return true; s.dirty = false;
    try { const cur = await sb.from('wlp_lessons').select('mv').eq('schedule_id', s.it.id).maybeSingle(); if (cur.data && cur.data.mv) { if (cur.data.mv.memo) s.mv.memo = cur.data.mv.memo; if (cur.data.mv.coach) s.mv.coach = cur.data.mv.coach } } catch (e) { /* 못 읽으면 지금 내용으로 저장해요 */ }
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
      const [a, b, c, d] = await Promise.all([
        sb.from('wlp_lessons').select('id,mv,episode_id,status').eq('schedule_id', it.id).maybeSingle(),
        sb.from('wlp_lessons').select('day,episode_id,mv').eq('person_id', p.id).not('mv', 'is', null).neq('schedule_id', it.id).order('day', { ascending: false }).limit(30),
        sb.from('wlp_episodes').select('*').eq('person_id', p.id).order('no', { ascending: false }),
        sb.from('wlp_lessons').select('day,episode_id,mv').eq('person_id', p.id).eq('status', '완료').neq('schedule_id', it.id).lt('day', String(it.day).slice(0, 10)).order('day', { ascending: false }).order('start_min', { ascending: false }).limit(2)]);
      if (a.error || b.error || c.error) throw a.error || b.error || c.error;
      const hist = b.data || [], last = hist[0], eps = c.data || [];
      const saved = a.data && a.data.mv && Array.isArray(a.data.mv.chal) ? JSON.parse(JSON.stringify(a.data.mv)) : null;   // 루틴 창 메모만 있는 기록은 새 노트로 시작해요
      const mv = saved || Object.assign(WLP_MV.fresh(last && last.mv), a.data && a.data.mv && a.data.mv.memo ? { memo: a.data.mv.memo } : {}, a.data && a.data.mv && a.data.mv.coach ? { coach: a.data.mv.coach } : {});
      if (!saved) mv.chal = [];
      WLP_MV.upgrade(mv);
      if (!mv.ep) { const pe = last && last.episode_id && eps.find(e => e.id === last.episode_id); mv.ep = pe ? { id: pe.id, no: pe.no, name: pe.name, mode: 'cont' } : { id: null, no: eps.reduce((m, e) => Math.max(m, e.no), 0) + 1, name: '', mode: 'new' } }
      st = { it, p, mv, hist, eps, past: d.error ? null : d.data || [], view: 0, dirty: false, tm: 0, task: null, prop: WLP_MV.pickProposal(hist.filter(h => String(h.day).slice(0, 10) < String(it.day).slice(0, 10))), rt: null };
    } catch (e) { return toast('노트를 불러오지 못했어요 (SQL 20단계가 필요해요)') }
    mount(); loadRt();
  }
  async function loadRt() {   // 4장: 루틴 창에 실제로 담긴 운동을 읽어요 (노트에서 고른 운동 수가 아니라)
    const s = st; if (!s) return;
    try { const r = await sb.from('wlp_lessons').select('slots,mv').eq('schedule_id', s.it.id).maybeSingle(); if (r.error) throw r.error; if (r.data && r.data.mv && r.data.mv.coach) s.mv.coach = r.data.mv.coach; s.rt = ((r.data && r.data.slots) || []).filter(x => x && x.id) } catch (e) { s.rt = s.rt || [] }
    if (st === s && (s.view === 0 || s.view === 4)) mount();
  }
  window.addEventListener('rt-close', () => { if (st) loadRt() });

  /* ---------- 화면 ---------- */
  const rtSets = x => (x.sets || []).length;
  const rtCard = x => { const s0 = (x.sets || [])[0] || {}; return `<div class="mv-card"><b>${esc(x.name || '')}</b><span>${rtSets(x)}세트${s0.w != null || s0.r != null ? ' · ' + (s0.w != null ? s0.w + 'kg' : '') + (s0.r != null ? '×' + s0.r : '') : ''}</span></div>` };
  const md = day => { const [, m, d] = String(day).slice(0, 10).split('-'); return +m + '/' + +d };
  function pastCols() {   // 2장: 지난 수업 · 지지난 수업의 대화·큐잉을 2열로
    if (st.past == null) return '<p class="cp-s">지난 기록을 못 읽었어요</p>';
    if (!st.past.length) return '<p class="cp-s">지난 수업이 없어요</p>';
    return '<div class="mv-cols">' + st.past.map((l, i) => {
      const ep = st.eps.find(e => e.id === l.episode_id);
      const rows = WLP_MV.coachRows(l.mv).concat(((l.mv && l.mv.talk) || []).map(t => ({ name: '핵심 대화', t: 'talk', who: t.who, text: t.text, show: true })));
      const groups = new Map();
      rows.forEach(q => { if (!groups.has(q.name)) groups.set(q.name, []); groups.get(q.name).push(q) });
      const body = [...groups].map(([name, list]) => `<p class="mv-ex">${esc(name)}</p>` + list.map(q => `<div class="mv-q${q.t === 'cue' ? ' cue' : ''}"><small><span>${esc(q.who != null ? q.who : q.no ? q.no + '세트 후' : '시작 전')}</span>${q.show ? '' : '<span role="img" aria-label="나만 보기">' + svg('lock') + '</span>'}</small><span>${esc(q.text)}</span>${q.after ? `<em>→ ${esc(q.after)}</em>` : ''}</div>`).join('')).join('');
      return `<div class="mv-col"><div class="mv-ch"><b>${i ? '지지난' : '지난'} 수업 · ${md(l.day)}</b>${ep ? `<small>${esc(WLP_MV.epLabel(ep))}</small>` : ''}</div>${body || '<p class="cp-s">남긴 대화가 없어요</p>'}</div>`;
    }).join('') + '</div>';
  }
  const sumOf = n => {
    const mv = st.mv, W = WLP_MV;
    return ({ 1: FEEL.filter(([k]) => mv[k]).map(([k, , s]) => s + ' ' + mv[k]).concat(mv.cond ? '컨디션 ' + W.condLabel(mv.cond) : []).join(' · ') || '아직 안 물었어요', 2: st.past == null ? '지난 기록을 못 읽었어요' : st.past.length ? st.past.map(l => md(l.day)).join(' · ') : '지난 수업이 없어요', 3: (mv.ep.name || '').trim() ? W.epLabel(mv.ep) : mv.ff.cue || '에피소드 이름 · 오늘은 이렇게',
      4: (st.rt ? '운동 ' + st.rt.length + '개' : '루틴 불러오는 중…') + ' · 과제 ' + mv.tasks.length + '개 · 대화 ' + (WLP_MV.coachRows(mv).length + mv.talk.length) + '줄',
      5: W.challengeResult(mv) || '결론을 적어 주세요', 6: '과제 ' + W.homework(mv).length + '개', 7: W.epLabel(mv.ep) })[n];
  };
  function home() {
    let h = `<div class="cp-top"><button type="button" class="cp-b" data-k="exit">${svg('back')}닫기</button></div><h2>${esc(st.p.name)} · 무브먼트 노트</h2>`;
    for (let n = 1; n <= LAST; n++) h += (HEAD[n] ? `<p class="cp-s">${HEAD[n]}</p>` : '') + `<button type="button" class="mv-row${TONE[n] || ''}" data-k="ch" data-v="${n}"><span class="mv-n">${n}</span><span class="mv-t"><b>${T[n]}</b><span>${esc(sumOf(n))}</span></span>${svg('chev')}</button>`;
    return h;
  }
  const chips = (list, cur, k) => '<div class="mv-chips">' + list.map(([v, t]) => `<button type="button" class="mv-chip${cur === v ? ' on' : ''}" data-k="${k}" data-v="${esc(v)}">${esc(t)}</button>`).join('') + '</div>';
  const field = (key, val, ph, max, label) => `<input class="cp-hw" data-mv="${key}" type="text" maxlength="${max}" placeholder="${esc(ph)}" value="${esc(val)}" aria-label="${esc(label || ph)}">`;
  const taskMeta = t => [t.part, t.eq, t.target, t.why, t.dose].filter(Boolean).join(' · ');
  function workout() {
    const mv = st.mv;
    const routine = (st.rt ? `<p class="cp-s">운동 ${st.rt.length}개 · 세트 ${st.rt.reduce((a, x) => a + rtSets(x), 0)}개</p>${st.rt.map(rtCard).join('')}` : '<p class="cp-s">루틴 불러오는 중…</p>') + `<button type="button" class="cp-b pri" data-k="routine">${svg('list')}운동 입력창 열기</button>`;
    const tasks = mv.tasks.map((t, i) => `<div class="mv-card"><div class="mv-r"><b>${esc(t.name)}</b><button type="button" class="cp-b" data-k="deltask" data-v="${i}" aria-label="과제 지우기">${svg('x')}</button></div>${taskMeta(t) ? `<span class="cp-s">${esc(taskMeta(t))}</span>` : ''}${t.memo ? `<span>${esc(t.memo)}</span>` : ''}</div>`).join('');
    const talk = WLP_MV.coachRows(mv).map(q => `<div class="mv-card"><b>${esc(q.name)} · ${q.no ? q.no + '세트 후' : '시작 전'}</b><span>${q.t === 'cue' ? '큐잉' : '대화'} · ${esc(q.text)}${q.after ? ' → ' + esc(q.after) : ''}</span>${q.show ? '' : '<span class="cp-s">나만 보기</span>'}</div>`).join('')
      + mv.talk.map((t, i) => `<div class="mv-say"><i>${esc(t.who)}</i><span>${esc(t.text)}</span><button type="button" data-k="deltalk" data-v="${i}" aria-label="대화 지우기">${svg('x')}</button></div>`).join('');
    return `<div class="mv-sec"><b>기존 운동</b>${routine}</div>`
      + `<div class="mv-sec"><b>새로운 과제</b>${tasks}${mv.tasks.length < 3 ? `<button type="button" class="cp-b mv-gold" data-k="newtask">${svg('plus')}맞춤형 과제 생성</button>` : ''}</div>`
      + (talk ? `<div class="mv-sec"><b>대화 · 큐잉</b>${talk}</div>` : '');
  }
  function chapter(n) {
    const mv = st.mv, W = WLP_MV; let b = '';
    if (n === 1) b = FEEL.map(([k, label, , opts]) => [label, chips(opts.map(x => [x, x]), mv[k], k)]).concat([['컨디션', chips(W.COND, mv.cond, 'cond')]]).map(([label, c]) => `<div class="mv-state"><b>${label}</b>${c}</div>`).join('') + `<p class="cp-s">한 줄 메모</p>` + field('condMemo', mv.condMemo, '', 60, '한 줄 메모');
    if (n === 2) { const eps = W.visibleEps(st.eps); b = pastCols() + '<p class="cp-s">에피소드</p>' + eps.map(e => `<div class="mv-card"><input class="cp-hw" data-mv="epRename" data-id="${e.id}" type="text" maxlength="40" value="${esc(e.name)}" aria-label="에피소드 이름"><div class="mv-r"><b>ep${e.no}</b><button type="button" class="cp-b" data-k="epuse" data-v="${e.id}">이어서 하기</button></div></div>`).join('') || '<p class="cp-s">아직 저장된 에피소드가 없어요</p>'; b += `<p class="cp-s">${eps.length}/${W.MAX_EP}</p>` }
    if (n === 3) { const prev = W.lastOut(st.hist), ep = mv.ep, sug = st.prop && ep.mode === 'new' ? `<span class="cp-s">지난 제안 · ${esc(st.prop)}</span>${chips(W.propNames(st.prop).map(x => [x, x]), ep.name, 'epprop')}` : ''; b = `<div class="mv-card"><b>오늘의 에피소드 이름</b>${chips([['new', '새 에피소드']].concat(st.eps.length ? [['cont', '이어서']] : []), ep.mode, 'epmode')}<b class="mv-ep">${esc(W.epLabel(ep))}</b>${field('epName', ep.name, '예: 스쿼트와 왼쪽발목', 40, '에피소드 이름')}${sug}</div>` + (prev ? `<div class="mv-card"><b>지난 결론</b><span>${esc(prev)}</span></div>` : '') + `<div class="mv-card"><b>오늘은 이렇게</b>${field('cue', mv.ff.cue, '예: 뒤꿈치로 바닥을 밀기', 80, '오늘은 이렇게')}</div><div class="mv-card"><b>되면 보이는 모습</b>${field('sign', mv.ff.sign, '예: 10회 내내 뒤꿈치가 붙어 있음', 80, '되면 보이는 모습')}</div>` }
    if (n === 4) b = workout();
    if (n === 5) { const ep = mv.ep, editing = st.editEp || !(ep.name || '').trim(); b = `<div class="mv-card"><b>오늘의 에피소드</b>${editing ? field('epName', ep.name, '에피소드 이름', 40) : `<b class="mv-ep">${esc(W.epLabel(ep))}</b>`}<div class="cp-acts">${ep.ok && !editing ? '<button type="button" class="cp-b mv-ok" data-k="editep">확정됨 · 수정</button>' : (editing ? '' : '<button type="button" class="cp-b" data-k="editep">수정</button>') + '<button type="button" class="cp-b pri" data-k="okep">이름 확정</button>'}</div></div>` + `<div class="mv-card"><b>오늘의 기댓값</b>${mv.ff.cue ? `<span class="cp-s">${esc(mv.ff.cue)}</span>` : ''}${chips(W.OUT, mv.out.res, 'out')}${field('newNow', mv.out.newNow, '새로 정확하게 되는 것', 80)}</div><div class="mv-card"><b>효과 있었던 것</b>${field('good', mv.out.good, '예: 발목 과제 뒤에 뒤꿈치가 안 뜸', 80, '효과 있었던 것')}<b>회원 반응</b>${chips(W.ACC.map(a => [a, a]), mv.acc, 'acc')}</div>`; }
    if (n === 6) { const hw = W.homework(mv), prop = W.propText(mv); b = '<p class="cp-s">오늘 과제 (최대 3개)</p>' + [0, 1, 2].map(i => `<input class="cp-hw" data-mv="hw" data-i="${i}" type="text" maxlength="60" value="${esc(hw[i] || '')}" aria-label="과제 ${i + 1}">`).join('') + `<p class="cp-s">다음 수업 도전</p>${field('nextName', mv.next.name, '종목', 30, '다음 도전 종목')}${field('nextGoal', mv.next.goal, '목표 (예: 8kg×12)', 30, '다음 도전 목표')}<div class="mv-card"><b>다음화 에피소드 제안</b>${field('propText', prop, '예: 오버헤드프레스 / 윈드밀', 80, '다음화 에피소드 제안')}${chips([['1', '다음 수업'], ['2', '다다음 수업']], String((mv.prop && mv.prop.to) || 1), 'propto')}</div>` }
    if (n === 7) { b = `<div class="mv-card"><b>에피소드 이름</b><b class="mv-ep">${esc(W.epLabel(mv.ep))}</b>${mv.ep.ok ? '<span class="cp-s">확정됨</span>' : ''}</div><p class="cp-s">회원 만족도</p>${chips([1, 2, 3, 4, 5].map(v => [String(v), String(v)]), mv.sat == null ? '' : String(mv.sat), 'sat')}<button type="button" class="cp-b pri" data-k="finish">에피소드 확정 · 기록 마치기</button>` }
    return `<div class="cp-top"><button type="button" class="cp-b" data-k="home">${svg('back')}목차</button><button type="button" class="cp-b" data-k="ch" data-v="${n + 1}" ${n >= LAST ? 'hidden' : ''}>다음 ${svg('chev')}</button></div><h2>${n}. ${T[n]}</h2>${b}`;
  }
  /* 맞춤형 과제 생성 (룬PT '새 종목'처럼: 이름 · 부위 · 도구 · 별칭 + 타겟 · 목적 · 세트 · 메모). 그 회원의 수업 기록에 저장돼요 */
  const WHY = ['가동성', '안정성', '근력', '조절·타이밍', '통증 관리'];
  function taskView() {
    const t = st.task, parts = typeof WLP_P !== 'undefined' ? Object.values(WLP_P) : ['가슴', '등', '다리', '어깨', '팔', '코어', '심폐'];
    const eqs = (typeof RuneCatalog !== 'undefined' ? RuneCatalog.EQ_ORDER.map(k => RuneCatalog.EQ_LABEL[k]) : []).concat(EQ_EXTRA);
    const past = WLP_MV.pastTasks(st.hist);
    const tk = (key, label, ph, max) => `<p class="cp-s">${label}</p>${field('tk-' + key, t[key] || '', ph, max, label)}`;
    return `<div class="cp-top"><button type="button" class="cp-b" data-k="ch" data-v="4">${svg('back')}돌아가기</button></div><h2>맞춤형 과제 생성</h2>`
      + (past.length ? `<p class="cp-s">지난 과제에서 불러오기</p>${chips(past.map((x, i) => [String(i), x.name]), '', 'past')}` : '')
      + tk('name', '운동명', '예: 벽 발목 가동', 30)
      + `<p class="cp-s">부위</p>${chips(parts.map(x => [x, x]), t.part || '', 'tkpart')}`
      + `<p class="cp-s">도구</p><select class="cp-hw" data-mv="tk-eq" aria-label="도구"><option value="">선택 안 함</option>${eqs.map(x => `<option${t.eq === x ? ' selected' : ''}>${esc(x)}</option>`).join('')}</select>`
      + tk('target', '타겟 부위', '예: 왼쪽 발목, 비복근', 40)
      + `<p class="cp-s">목적</p>${chips(WHY.map(x => [x, x]), t.why || '', 'tkwhy')}`
      + tk('dose', '세트 · 횟수 · 시간', '예: 2세트 12회', 30) + tk('memo', '방법 메모', '예: 무릎이 벽에 닿을 때까지', 100) + tk('alias', '검색 별칭 (선택)', '/ 로 구분', 60)
      + `<button type="button" class="cp-b pri" data-k="savetask">과제에 넣기</button>`;
  }

  /* ---------- 동작 ---------- */
  const go = v => { st.editEp = false; st.view = v; mount(); if (host) host.scrollTop = 0 };
  async function onClick(e) {
    const b = e.target.closest('[data-k]'); if (!b || !st) return; const k = b.dataset.k, v = b.dataset.v, mv = st.mv, W = WLP_MV;
    if (k === 'exit') return close();
    if (k === 'home') return go(0);
    if (k === 'ch') return go(+v);
    if (k === 'cond' || FEEL.some(f => f[0] === k)) { mv[k] = mv[k] === v ? null : v }
    else if (k === 'deltalk') mv.talk.splice(+v, 1);
    else if (k === 'newtask') { st.task = {}; return go('task') }
    else if (k === 'past') { const x = W.pastTasks(st.hist)[+v]; if (x) st.task = Object.assign({}, x); return mount() }
    else if (k === 'tkpart' || k === 'tkwhy') { const key = k === 'tkpart' ? 'part' : 'why'; st.task[key] = st.task[key] === v ? '' : v; return mount() }
    else if (k === 'savetask') { const t = st.task, name = String(t.name || '').trim(); if (!name) return toast('운동명을 입력해 주세요'); if (mv.tasks.some(x => x.name === name)) return toast('같은 이름의 과제가 있어요'); if (mv.tasks.length >= 3) return toast('과제는 3개까지예요'); mv.tasks.push(Object.assign({}, t, { name })); mv.hw = null; touch(); toast('과제에 넣었어요'); return go(4) }
    else if (k === 'deltask') { mv.tasks.splice(+v, 1); mv.hw = null }
    else if (k === 'out') mv.out.res = mv.out.res === v ? null : v;
    else if (k === 'epmode') { if (v === 'cont' && W.visibleEps(st.eps)[0]) { const e0 = W.visibleEps(st.eps)[0]; mv.ep = { id: e0.id, no: e0.no, name: e0.name, mode: 'cont' } } else mv.ep = { id: null, no: st.eps.reduce((m, x) => Math.max(m, x.no), 0) + 1, name: mv.ep.mode === 'new' ? mv.ep.name : '', mode: 'new' } }
    else if (k === 'epprop') mv.ep.name = mv.ep.name === v ? '' : v;
    else if (k === 'propto') mv.prop = { text: W.propText(mv), to: +v };
    else if (k === 'epuse') { const e0 = st.eps.find(x => String(x.id) === v); if (!e0) return; mv.ep = { id: e0.id, no: e0.no, name: e0.name, mode: 'cont' }; touch(); return go(3) }
    else if (k === 'sat') mv.sat = mv.sat === +v ? null : +v;
    else if (k === 'acc') mv.acc = mv.acc === v ? null : v;
    else if (k === 'routine') { touch(); await flush(); return WLP_ROUTINE.open(st.it.id, []) }
    else if (k === 'finish') return finish();
    touch(); mount();
  }
  function onInput(e) {
    const d = e.target.dataset; if (!st) return;
    if (!d.mv) return; const mv = st.mv, v = e.target.value;
    if (d.mv.indexOf('tk-') === 0) { if (st.task) st.task[d.mv.slice(3)] = v; return }
    if (d.mv === 'condMemo') mv.condMemo = v; else if (d.mv === 'cue' || d.mv === 'sign') mv.ff[d.mv] = v; else if (d.mv === 'newNow' || d.mv === 'good') mv.out[d.mv] = v; else if (d.mv === 'epName') { mv.ep.name = v; mv.ep.ok = false; if (st.view === 5) st.editEp = true }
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
    if (!(ep.name || '').trim() && !window.confirm('에피소드 이름이 비어 있어요. 그래도 확정할까요?')) return go(5);
    try {
      if (!ep.id) { const r = await sb.rpc('wlp_episode_create', { p_person: st.p.id, p_name: (ep.name || '').trim() }); if (r.error) throw r.error; ep.id = r.data.id; ep.no = r.data.no }
      const u = await sb.from('wlp_episodes').update({ name: (ep.name || '').trim(), confirmed: true, updated_at: new Date().toISOString() }).eq('id', ep.id); if (u.error) throw u.error;
    } catch (e) { return toast('에피소드를 저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 50)) }
    st.dirty = true; if (!(await flush())) return;
    toast('기록을 마쳤어요 · 이제 서명받기를 눌러 주세요'); close();
  }
  window.WLP_MVTS = { open };
})();
