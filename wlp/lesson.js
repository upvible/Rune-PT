/* WLP 수업일지 (트레이너 M → 스케줄 칸을 누르면 열려요)
   스케줄 칸 → 수업일지(운동 6칸) → 세트 입력. 깊이 3단계. 입력하면 바로 자동 저장.
   필요: ex.js(WLP_EX…) · match.js(WLP_MATCH) · sched.js(SC_, sch*) · index.html(S, render, esc, toast, sb, DEMO, winPop)
   서버: wlp-schema-9.sql (wlp_people · wlp_lessons · wlp_lesson_save) */

const LS_NAMES = { RPE: '힘든 정도', VAS: '통증 (0~10)', PD: '기술 난이도', SE: '자신감 (한 세트 더?)' };
const LS_RPE = [6, 7, 8, 9, 9.5, 10], LS_VAS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10], LS_STEP = [0, 2, 4, 6, 8, 10];
const LS_FEEL = ['좋아요', '무난해요', '꺼려져요'], LS_TLAB = { W: '준비', M: '본', F: '실패' };
const LS_PDT = { 0: '전혀 어렵지 않음', 2: '매우 쉬움', 4: '약간 어려움', 6: '꽤 어려움', 8: '매우 어려움', 10: '도저히 어려움' };
const LS_SET = { 0: '전혀 자신 없음', 2: '거의 자신 없음', 4: '조금 자신 있음', 6: '할 수 있을 듯', 8: '상당히 자신 있음', 10: '확실히 자신 있음' };
const LS_OKIND = ['PT', 'OT1', 'OT2'];
const LS_JNM = ['', '거부', '호기심', '첫 몰입', '일상', '열정'];
const lsEsc = x => (typeof esc === 'function' ? esc(x) : String(x == null ? '' : x));
const LS = () => S.ls || (S.ls = { sid: null });

/* 룬PT pdState 와 같은 구간 (통증 4+ 가 먼저) */
function lsZone(pd, se, vas) {
  if (vas != null && vas >= 4) return { k: 'pain', n: '통증 우선', t: '통증 부위를 먼저 확인하고 강도·동작을 조정해요', c: '#B91C1C' };
  if (pd == null || se == null) return null;
  if (pd >= 6 && se <= 4) return { k: 'anx', n: '불안', t: '기술 난이도를 낮추고 성공 경험부터 쌓아요', c: '#C2410C' };
  if (pd >= 6 && se >= 6) return { k: 'flow', n: '몰입', t: '지금 강도를 유지해요', c: '#1F6F5C' };
  if (pd <= 4 && se >= 6) return { k: 'ctl', n: '통제·이완', t: '도전을 한 단계 올려 볼 수 있어요 (회원과 상의)', c: '#1D4ED8' };
  if (pd <= 4 && se <= 4) return { k: 'low', n: '낮음', t: '쉬운 기술로 쪼개서 다시 시작해요', c: '#6B6155' };
  return { k: 'mid', n: '적정', t: '지금 수준을 유지해요', c: '#6B6155' };
}
const lsMaxVas = x => (x.sets || []).reduce((a, s) => (s.vas != null && s.done && (a == null || s.vas > a) ? s.vas : a), null);
const lsAnyDone = x => (x.sets || []).some(s => s.done);

/* ---------- 화면 다시 그리기 (손으로 글을 쓰는 중에는 타이머가 화면을 덮어쓰지 않게) ---------- */
function lsR() { S._lsInputAt = 0; render(); }
document.addEventListener('pointerdown', () => { S._lsInputAt = 0 }, true);
document.addEventListener('input', e => {
  const d = e.target && e.target.dataset; if (!d || !d.ls || !S.ls || !S.ls.L) return;
  S._lsInputAt = Date.now();
  const L = S.ls.L, v = e.target.value;
  if (d.ls === 'w' || d.ls === 'r') {
    const s = L.slots[+d.i].sets[+d.j], n = parseFloat(String(v).replace(',', '.'));
    s[d.ls] = isNaN(n) ? null : n; if (s.done && s[d.ls] == null) s.done = false;
  } else if (d.ls === 'memo' || d.ls === 'hw' || d.ls === 'goal' || d.ls === 'special') L[d.ls] = v;
  else if (d.ls === 'q') { S.ls.q = v; lsPickList(); return }
  lsSave();
});
function lsPickList() { const el = document.getElementById('lsPl'); if (el) el.innerHTML = lsPickItems() }

/* ---------- 데이터 ---------- */
const lsMe = () => (typeof schMe === 'function' ? schMe() : (S.uid || 'demo-tr'));
const lsNet = e => /fetch|network|load failed|offline/i.test(String((e && e.message) || e || ''));
function lsDemoHist() {
  const f = n => { const r = WLP_LIST().find(e => e.name.indexOf(n) >= 0); return r ? { id: r.id, name: r.name } : null };
  const bp = f('벤치프레스'), sq = f('스쿼트'), rw = f('랫풀다운');
  const mk = (a, w, r, k) => a && { id: a.id, name: a.name, feel: '좋아요', pd: 6, se: 6, sets: [{ t: 'W', w: w * .6, r: 10, done: true }].concat([0, 1, 2].map(() => ({ t: 'M', w: w + (k || 0), r, done: true }))) };
  const dm = [mk(bp, 40, 10), mk(sq, 50, 8), mk(rw, 35, 12)].filter(Boolean); if (dm[1]) dm[1].sets[2].vas = 5;
  return [{ id: 1, kind: 'PT', status: '완료', seq: 11, goal: '벤치 42.5kg으로 올려 보기', hw: '매일 스쿼트 10개', special: '오른쪽 어깨 뻐근함', stars: [{ field: 'goal' }], hw_check: null, day: schAdd(schToday(), -3), start_min: 360, slots: dm, note: { v: 2, mode: 'classic', rows: WLP_FREE.slotsToRows(dm).concat([{ id: 'r_sh1', type: 'ex', name: '셔틀런', ex_id: null, raw: null, sets: [{ t: 'M', load: null, qty: { v: 4, u: '왕복' }, done: true, rpe: null, vas: null, ghost: false }], feel: '좋아요', pd: null, se: null }]) } },
    { id: 2, kind: 'PT', status: '완료', seq: 10, day: schAdd(schToday(), -6), start_min: 360, slots: [mk(bp, 37.5, 10), mk(sq, 45, 8)].filter(Boolean), note: { v: 2, mode: 'classic', rows: WLP_FREE.slotsToRows([mk(bp, 37.5, 10), mk(sq, 45, 8)].filter(Boolean)).concat([{ id: 'r_sh2', type: 'ex', name: '셔틀런', ex_id: null, raw: null, sets: [{ t: 'M', load: null, qty: { v: 5, u: '왕복' }, done: true, rpe: null, vas: null, ghost: false }], feel: null, pd: null, se: null }]) } }];
}
async function lsLoadPeople() {
  const o = LS();
  if (DEMO || !sb) { o.people = o.people || [{ id: 'dp1', name: '김하늘', kind: 'PT', temp: false, usual_slots: { '06': 12 }, usual_dows: {}, note: '' }, { id: 'dp2', name: '정하늘', kind: 'PT', temp: false, usual_slots: { '18': 9 }, usual_dows: {}, note: '' }]; return }
  const r = await sb.from('wlp_people').select('*').is('merged_into', null).order('name');
  if (r.error) throw r.error;
  o.people = r.data || [];
}
async function lsLoadHist(pid, sid) {
  if (!pid) return [];
  if (DEMO || !sb) return lsDemoHist();
  const r = await sb.from('wlp_lessons').select('*').eq('person_id', pid).order('day', { ascending: false }).order('start_min', { ascending: false }).limit(40);
  if (r.error) throw r.error;
  return (r.data || []).filter(x => x.schedule_id !== sid);
}
function lsPrevMap(hist) {   // 운동 id → 가장 최근 세트들 (회색 미리 채움용)
  const m = {}; hist.filter(h => ['완료', '예정'].includes(h.status)).forEach(h => (h.slots || []).forEach(x => { if (x && x.id && !m[x.id] && (x.sets || []).length) m[x.id] = x.sets }));
  return m;
}
function lsFresh(x) { return { id: x.id, name: x.name, feel: null, pd: null, se: null, sets: x.sets } }
function lsSetsFrom(prev) {
  if (!prev || !prev.length) return [{ t: 'M', w: null, r: null, done: false }, { t: 'M', w: null, r: null, done: false }, { t: 'M', w: null, r: null, done: false }];
  return prev.map(s => ({ t: s.t || 'M', w: null, r: null, pw: s.w, pr: s.r, done: false }));
}
const lsSetsFromPrev = (prev) => lsSetsFrom(prev);

async function lsOpen(id) {
  const sc = SC_(), it = sc.items.find(x => x.id === id); if (!it) return;
  const o = S.ls = { sid: id, item: it, loading: true, L: null, pick: null, people: (S.ls && S.ls.people) || null, state: 'saved', tour: !lsTourDone() };
  lsR();
  if (!DEMO && sb && typeof wlpCatLoad === 'function') wlpCatLoad(sb).then(ch => { if (ch) lsR() });   // 룬PT 커스텀 종목 이름
  try {
    if (!o.people) await lsLoadPeople();
    let les = null;
    if (!DEMO && sb) { const r = await sb.from('wlp_lessons').select('*').eq('schedule_id', id).maybeSingle(); if (r.error) throw r.error; les = r.data }
    else les = (S.demoLessons || {})[id] || null;
    const dow = new Date(it.day || sc.day + 'T00:00:00Z').getUTCDay();
    let person = null, band = null, src = 'auto';
    if (les) { person = o.people.find(p => p.id === les.person_id) || null; src = les.link_src || 'manual'; if (!person && !DEMO && sb) { const r = await sb.from('wlp_people').select('*').eq('id', les.person_id).maybeSingle(); person = r.data } }
    else {
      const d = WLP_MATCH.decide({ name: it.member_name, startMin: it.start_min, dow }, o.people);
      if (d.action === 'auto') { person = d.person; if (d.rename) { person.name = d.rename; lsPersonSave(person, { name: d.rename }) } }
      else if (d.action === 'ask') { person = d.person; band = { t: 'ask', why: d.why } }
      else if (d.action === 'pick') { band = { t: 'pick', cands: d.cands.map(c => c.person) } }
      else if (d.makeTemp) { person = await lsMakeTemp(d.name, /OT/.test(it.kind) ? 'OT' : 'PT'); src = 'auto' }
      else band = { t: 'pick', cands: [] };
    }
    const hist = person ? await lsLoadHist(person.id, id) : [];
    o.hist = hist; o.prev = lsPrevMap(hist); o.band = band;
    o.L = {
      sid: id, person, link_src: src, kind: /OT/.test(it.kind) ? 'OT' : it.kind === 'PT' ? 'PT' : (les ? les.kind : (person && person.kind) || 'PT'), status: it.status,
      nt: les ? les.next_topic : undefined, ntLater: !!(les && les.next_topic_later),
      memo: (les && les.memo) || it.memo || '', hw: (les && les.hw) || '', goal: (les && les.goal) || '', special: (les && les.special) || '',
      slots: Array.from({ length: 6 }, (_, i) => (les && les.slots && les.slots[i]) || null), seq: les ? les.seq : null, cur: null, otAck: !!(les && les.seq && les.seq > 4), prs: {}
    };
    frLoad(o.L, les, person);
    if (typeof mvLoad === 'function') await mvLoad(o.L, les, person, hist);   // 회원중심 노트(무브먼트 노트)
    hlLoad();
  } catch (e) { toast('수업일지를 열지 못했어요: ' + String((e && e.message) || e).slice(0, 60)); S.ls = { sid: null }; }
  if (S.ls && S.ls.sid === id) S.ls.loading = false;
  lsR();
}
async function lsMakeTemp(name, kind) {
  const row = { name, kind, temp: true, owner_id: lsMe(), source: 'schedule' }, o = LS();
  if (DEMO || !sb) { row.id = 'dp' + Date.now(); row.usual_slots = {}; row.usual_dows = {}; o.people.push(row); return row }
  const r = await sb.from('wlp_people').insert(row).select('*').single(); if (r.error) throw r.error;
  o.people.push(r.data); return r.data;
}
async function lsPersonSave(p, patch) {
  Object.assign(p, patch); if (DEMO || !sb) return;
  const r = await sb.from('wlp_people').update(Object.assign({}, patch, { updated_at: new Date().toISOString() })).eq('id', p.id); if (r.error) toast('회원 정보를 저장하지 못했어요');
}
function lsBack() {
  lsFlush(); const o = LS(); o.sid = null; o.L = null; o.pick = null; o.fr = null; o.frText = ''; SC_().open = null; SC_().add = null; lsR(); window.scrollTo(0, 0);
}

/* ---------- 자동 저장 (끊기면 기기에 쌓아 두었다가 연결되면 저장) ---------- */
const LSQ_KEY = 'wlp-lsq';
const lsQ = () => { try { return JSON.parse(localStorage.getItem(LSQ_KEY) || '{}') } catch (e) { return {} } };
const lsQSet = q => { try { localStorage.setItem(LSQ_KEY, JSON.stringify(q)) } catch (e) { } };
function lsPayload() {
  const L = S.ls.L;
  const note = frNote(L);   // 클래식 화면에서 고친 것을 줄에 합친 뒤 보내요
  return { schedule_id: L.sid, person_id: L.person && L.person.id, kind: L.kind, status: L.status, memo: L.memo, hw: L.hw, goal: L.goal, special: L.special, link_src: L.link_src,
    note, stars: L.stars || [], hw_check: L.hw_check || null,
    slots: WLP_FREE.rowsToSlots(note.rows),
    mv: typeof mvPayload === 'function' ? mvPayload(L) : undefined };   // 회원중심 노트 내용 (운동중심 회원은 없음)   // (SQL 9b 를 아직 안 돌렸을 때를 위한 예전 방식 — 클래식 칸만)
}
function lsState(st) {
  const o = LS(); o.state = st; const el = document.getElementById('lsState');
  if (el) { el.textContent = lsStateText(); el.style.color = st === 'saved' ? '#1F6F5C' : st === 'offline' ? '#B91C1C' : '#6B6155' }
}
const lsStateText = () => ({ saved: '저장됨 ✓', saving: '저장 중…', offline: '인터넷 연결 안 됨 · 연결되면 자동 저장' }[LS().state] || '저장됨 ✓');
let _lsT = null;
function lsSave(now) {
  const o = LS(); if (!o.L || !o.L.person) return;
  lsState('saving'); clearTimeout(_lsT); _lsT = setTimeout(lsFlush, now ? 0 : 700);
}
async function lsFlush() {
  clearTimeout(_lsT); const o = LS(); if (!o.L || !o.L.person) return;
  frCommit();
  const p = lsPayload();
  if (DEMO || !sb) { (S.demoLessons = S.demoLessons || {})[p.schedule_id] = Object.assign({ id: 1 }, p); lsState('saved'); o.L.demoSaved = true; return }
  const q = lsQ(); q[p.schedule_id] = p; lsQSet(q);
  try { await lsSend(p); lsState('saved') } catch (e) { if (lsNet(e) || !navigator.onLine) lsState('offline'); else { lsState('offline'); toast('저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 60)) } }
}
async function lsSend(p) {
  const r = await sb.rpc('wlp_lesson_save', { p_lesson: p });
  if (r.error) throw r.error;
  if (p.mv) { const m = await sb.rpc('wlp_lesson_mv_set', { p_schedule: p.schedule_id, p_episode: (p.mv.ep && p.mv.ep.id) || null, p_mv: p.mv }); if (m.error && !/wlp_lesson_mv_set/.test(m.error.message || '')) throw m.error }   // SQL 21 전에는 조용히 건너뛰어요
  const q = lsQ(); if (JSON.stringify(q[p.schedule_id]) === JSON.stringify(p)) delete q[p.schedule_id]; lsQSet(q);
  const o = LS(), d = r.data || {};
  if (o.L && o.L.sid === p.schedule_id) {
    o.L.seq = d.seq; const prs = {}; (d.prs || []).forEach(x => (x.pr || []).forEach(k => { prs[x.slot_no + '.' + k.set_no] = k; if (x.row_id) prs['r:' + x.row_id + '.' + k.set_no] = k }));
    const had = JSON.stringify(o.L.prs); o.L.prs = prs; if (JSON.stringify(prs) !== had && !(S._lsInputAt && Date.now() - S._lsInputAt < 4000)) lsR();
  }
  return d;
}
async function lsDrain() {
  if (DEMO || !sb || !navigator.onLine) return; const q = lsQ(), ks = Object.keys(q); if (!ks.length) return;
  for (const k of ks) { try { await lsSend(q[k]); } catch (e) { if (lsNet(e)) { lsState('offline'); return } } }
  if (!Object.keys(lsQ()).length) lsState('saved');
}
window.addEventListener('online', lsDrain); setInterval(lsDrain, 20000);
window.addEventListener('pagehide', () => { try { lsFlush() } catch (e) { } });

/* ---------- 회차 이름 ---------- */
function lsSeqInfo() {
  const o = LS(), L = o.L, done = (o.hist || []).filter(h => h.kind === L.kind && h.status === '완료').length;
  const n = L.status === '완료' && L.seq ? L.seq : done + 1;
  return { n, text: L.kind === 'OT' ? `OT ${n}/4` : `PT ${n}회차`, over: L.kind === 'OT' && n > 4 };
}
function lsJudged() {
  const p = LS().L.person; if (!p || !p.ot_case_id) return 0;
  const c = ((S.tr && S.tr.cases) || []).find(x => x.id === p.ot_case_id); return (c && c.judged_stage) || 0;
}

/* ---------- 화면 ---------- */
function vLesson() {
  const o = LS(), it = o.item, sc = SC_();
  if (o.loading || !o.L) return `<div class="wrap"><button class="link" data-a="lsBack">◀ 스케줄</button><p class="sub">불러오는 중…</p></div>`;
  const L = o.L, p = L.person, info = p ? lsSeqInfo() : null, js = lsJudged();
  const stat = ['예정', '완료', '노쇼', '취소'].map(s => `<button class="mini${L.status === s ? ' on' : ''}" data-a="lsStatus" data-v="${s}" style="min-height:36px;font-size:12px">${s}</button>`).join('');
  const head = `<div class="card warm" style="gap:8px">
    <div class="row" style="justify-content:space-between"><button class="link" style="min-height:48px;font-size:15px" data-a="lsBack">◀ 스케줄</button><button class="btn ghost sm" style="min-height:48px;font-size:14px" data-a="lsEdit">칸 고치기 (PT·OT 바꾸기)</button><span id="lsState" style="font-size:12px;font-weight:800;color:${o.state === 'saved' ? '#1F6F5C' : o.state === 'offline' ? '#B91C1C' : '#6B6155'}">${lsStateText()}</span></div>
    <div class="row" style="justify-content:space-between;align-items:flex-start"><div><b style="font-size:20px">${p ? lsEsc(p.name) : lsEsc(it.member_name || '(이름 없음)')}</b>${p && L.link_src === 'auto' && !o.band ? ` <button class="link" style="font-size:11px;min-height:32px" data-a="lsRelink">자동 연결 · 바꾸기</button>` : ''}
      <br><span class="sub">${info ? `<b style="color:var(--ac2);font-size:14px">${info.text}</b> · ` : ''}${schLabel(it.day || sc.day)} ${schHM(it.start_min)}</span></div>
      <div style="text-align:right">${js ? `<span class="tag" style="background:${['', '#57534E', '#7C3AED', '#1D4ED8', '#B45309', '#1F6F5C'][js]};color:#fff;font-size:12px">lv${js} ${LS_JNM[js]}</span><br>` : ''}${js ? `<button class="btn ghost sm" style="margin-top:4px" data-a="winOpen" data-v="${js}">필승전략</button>` : ''}</div></div>
    <div class="row wrapx" style="gap:4px">${stat}</div></div>`;
  let band = '';
  if (o.band && o.band.t === 'ask') band = `<div class="card" style="background:#FEF3C7;border-color:#F5DDB0"><p class="h">${lsEsc(p.name)} 님이 맞나요?</p><p class="sub" style="font-size:13px">${lsEsc(o.band.why)}</p><div class="row"><button class="btn" style="flex:1;min-height:48px" data-a="lsLinkOk">맞아요</button><button class="btn ghost" style="flex:1;min-height:48px" data-a="lsRelink">다른 사람이에요</button></div></div>`;
  else if (o.band && o.band.t === 'pick' || !p) band = lsPickBand();
  if (!p) return `<div class="wrap">${head}${band}${o.tour ? lsTour() : ''}</div>`;
  const ot5 = info.over && !L.otAck ? `<div class="card" style="background:#FEE2E2;border-color:#F5C2C2"><p class="h">OT 4회를 다 썼어요. 개인(PT) 회원으로 바꿀까요?</p><div class="row"><button class="btn" style="flex:1;min-height:48px" data-a="lsToPt">바꾸기</button><button class="btn ghost" style="flex:1;min-height:48px" data-a="lsOtKeep">그래도 기록하기</button></div></div>` : '';
  const pain = (L.mode === 'free' ? L.rows.some(r => r.type === 'ex' && frMaxVas(r) >= 4) : L.slots.some(x => x && lsMaxVas(x) >= 4)) ? `<div class="cue" style="background:#FEE2E2;color:#B91C1C;font-weight:800">통증 4 이상이 있어요. 통증 부위를 먼저 확인해요.</div>` : '';
  const hasPrev = (o.hist || []).some(h => WLP_FREE.rowsOf(h).length);
  const free = L.mode === 'free';
  if (!free) frSync(L);
  if (typeof mvOn === 'function' && mvOn(L)) return `<div class="wrap" style="gap:10px">${head}${band}${ot5}${mvView()}${S.tr && S.tr.win ? winPop(S.tr.win) : ''}</div>`;
  const body = free ? vFreeNote() : L.slots.map((x, i) => vLsSlot(x, i)).join('') + frClassicFree();
  const sheet = (o.pick ? lsPickSheet() : '') + (o.fr ? frSheet() : '');
  return `<div class="wrap" style="gap:10px">${head}${typeof ntLessonHTML === 'function' ? ntLessonHTML() : ''}${frSwitch(L)}${vHighlight()}${band}${ot5}${pain}
  ${!free && hasPrev && !L.slots.some(Boolean) && !L.rows.length ? `<button class="btn" style="min-height:52px;font-size:16px" data-a="lsCopyPrev">지난 수업 그대로</button>` : ''}
  ${body}
  <div class="card"><div class="row" style="justify-content:space-between;align-items:center"><label class="l">메모</label>${hlFieldStar('memo')}</div><textarea data-ls="memo" placeholder="말로 써도 돼요 (키보드의 마이크)" style="font-size:15px">${lsEsc(L.memo)}</textarea>
  <div class="row" style="justify-content:space-between;align-items:center"><label class="l">과제</label>${hlFieldStar('hw')}</div><textarea data-ls="hw" style="font-size:15px">${lsEsc(L.hw)}</textarea>
  <div class="row" style="justify-content:space-between;align-items:center"><label class="l">다음 목표</label>${hlFieldStar('goal')}</div><textarea data-ls="goal" style="font-size:15px">${lsEsc(L.goal)}</textarea>
  <div class="row" style="justify-content:space-between;align-items:center"><label class="l">특이사항</label>${hlFieldStar('special')}</div><textarea data-ls="special" style="font-size:15px">${lsEsc(L.special)}</textarea></div>
  <button class="btn" style="min-height:56px;font-size:17px;background:var(--ok)" data-a="lsDone">${L.status === '완료' ? '수업 완료됨 ✓ (다시 저장)' : '수업 완료'}</button>
  <button class="link" style="align-self:center;font-size:12px" data-a="lsTour">사용법 다시 보기</button>${sheet}${o.tour ? lsTour() : ''}
  ${S.tr && S.tr.win ? winPop(S.tr.win) : ''}${typeof ntmHTML === 'function' ? ntmHTML() : ''}</div>`;
}
function vLsSlot(x, i) {
  const o = LS(), L = o.L;
  if (!x) return `<button class="card" style="min-height:56px;align-items:center;justify-content:center;border-style:dashed;color:var(--mu);font-size:15px;font-weight:800" data-a="lsPick" data-v="${i}">＋ 운동 ${i + 1} 고르기</button>`;
  const ex = WLP_EX[x.id] || {}, col = WLP_PC[ex.part] || '#888', open = L.cur === i;
  const sum = x.sets.filter(s => s.done).map(s => (s.w != null ? s.w : '') + '×' + (s.r != null ? s.r : '')).join('  ') || '아직 기록 전';
  const hd = `<div class="row" style="justify-content:space-between;min-height:48px"><button style="flex:1;text-align:left;background:none;border:0;padding:0;min-height:48px" data-a="lsOpenEx" data-v="${i}"><b style="font-size:16px"><span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${col};margin-right:6px"></span>${lsEsc(x.name || ex.name)}</b>${open ? '' : `<br><span class="sub" style="font-size:12px">${lsEsc(sum)}${x.feel ? ' · ' + x.feel : ''}</span>`}</button>
    ${x.rid ? `<button class="frib${frStarred(L, x.rid) ? ' on' : ''}" data-a="hlStarSlot" data-v="${i}" aria-label="별표">${frIc('star', frStarred(L, x.rid))}</button>` : ''}<button class="link" style="min-width:48px;min-height:48px;text-decoration:none;font-size:18px" data-a="lsDelEx" data-v="${i}" aria-label="운동 지우기">✕</button></div>`;
  if (!open) return `<div class="card" style="padding:8px 14px;gap:0">${hd}</div>`;
  const rows = x.sets.map((s, j) => {
    const pr = (x.rid && L.prs['r:' + x.rid + '.' + (j + 1)]) || L.prs[(i + 1) + '.' + (j + 1)], xo = L.sx === i + '.' + j, tcls = s.t === 'W' ? 'W' : s.t === 'F' ? 'SL' : 'M';
    return `<div class="lsr"><button class="tb ${tcls}" style="min-height:48px;font-size:12px" data-a="lsT" data-v="${i}.${j}">${LS_TLAB[s.t] || '본'}</button>
      <input class="sin lsn" data-ls="w" data-i="${i}" data-j="${j}" type="text" inputmode="decimal" placeholder="${s.pw != null ? s.pw : 'kg'}" value="${s.w != null ? s.w : ''}" aria-label="무게">
      <input class="sin lsn" data-ls="r" data-i="${i}" data-j="${j}" type="text" inputmode="numeric" placeholder="${s.pr != null ? s.pr : '회'}" value="${s.r != null ? s.r : ''}" aria-label="횟수">
      <button class="ckb${s.done ? ' on' : ''}" style="height:48px" data-a="lsDone1" data-v="${i}.${j}" aria-label="완료">✓</button>
      <button class="mini${xo || s.rpe != null || s.vas != null ? ' on' : ''}" style="min-height:48px;font-size:10px;line-height:1.2" data-a="lsX" data-v="${i}.${j}">힘든 정도<br>통증</button></div>
      ${pr ? `<div class="cue" style="background:#DCFCE7;color:#166534;font-weight:800;margin-top:-2px">🏅 PR · ${lsEsc(pr.text)}</div>` : ''}
      ${xo ? `<div class="pill" style="display:flex;flex-direction:column;gap:6px"><b>${LS_NAMES.RPE}</b><div class="row wrapx" style="gap:5px">${LS_RPE.map(v => `<button class="n${s.rpe === v ? ' on' : ''}" style="flex:1;min-width:44px;min-height:44px" data-a="lsRpe" data-v="${i}.${j}.${v}">${v}</button>`).join('')}</div>
        <b>${LS_NAMES.VAS}</b><div class="n6">${LS_VAS.map(v => `<button class="n${s.vas === v ? (v >= 4 ? ' red' : ' on') : ''}" style="min-height:44px" data-a="lsVas" data-v="${i}.${j}.${v}">${v}</button>`).join('')}</div></div>` : ''}`;
  }).join('');
  let end = '';
  if (lsAnyDone(x)) {
    const z = lsZone(x.pd, x.se, lsMaxVas(x)), ch = (k, lab, T) => `<b style="font-size:14px">${lab}</b><div class="n6">${LS_STEP.map(v => `<button class="n${x[k] === v ? ' on' : ''}" style="min-height:48px" data-a="lsPS" data-v="${i}.${k}.${v}">${v}</button>`).join('')}</div><span class="sub">${x[k] != null ? T[x[k]] : '선택 입력이에요'}</span>`;
    end = `<div class="pill" style="display:flex;flex-direction:column;gap:6px;margin-top:6px"><b style="font-size:14px">이 운동 느낌</b><div class="row">${LS_FEEL.map(f => `<button class="chip${x.feel === f ? ' on' : ''}" style="flex:1;min-height:48px;font-size:15px" data-a="lsFeel" data-v="${i}.${f}">${f}</button>`).join('')}</div>
      ${ch('pd', LS_NAMES.PD, LS_PDT)}${ch('se', LS_NAMES.SE, LS_SET)}
      ${z ? `<div style="border-left:4px solid ${z.c};padding:2px 8px"><b style="color:${z.c}">${z.n}</b> <span class="sub">${z.t}</span></div>` : ''}</div>`;
  }
  const hdr = `<div class="lsr" style="font-size:11px;color:var(--mu);text-align:center"><span></span><span>무게(kg)</span><span>횟수</span><span>완료</span><span></span></div>`;
  return `<div class="card" style="gap:8px;border-color:${col}">${hd}${hdr}${rows}<div class="row"><button class="add" style="min-height:48px;font-size:14px" data-a="lsAddSet" data-v="${i}">＋ 세트</button><button class="add" style="min-height:48px;font-size:14px" data-a="lsDelSet" data-v="${i}">－ 마지막 세트</button></div>${end}</div>`;
}
function lsPickBand() {
  const o = LS(), it = o.item, b = o.band || { cands: [] }, rest = (o.people || []).filter(p => !(b.cands || []).some(c => c.id === p.id)).slice(0, 5);
  const list = (b.cands && b.cands.length ? b.cands : rest);
  const nm = WLP_MATCH.parseName(it.member_name).name || it.member_name || '';
  return `<div class="card" style="background:#FEF3C7;border-color:#F5DDB0"><p class="h">누구의 수업일까요?</p><p class="sub" style="font-size:13px">스케줄에 '${lsEsc(it.member_name || '')}' 라고 적혀 있어요.</p>
    <div class="row wrapx">${list.map(p => `<button class="chip" style="min-height:48px;font-size:15px" data-a="lsChoose" data-v="${lsEsc(p.id)}">${lsEsc(p.name)}${p.usual_slots && Object.keys(p.usual_slots).length ? ` <span class="sub">(평소 ${Object.keys(p.usual_slots).sort((a, c) => p.usual_slots[c] - p.usual_slots[a]).slice(0, 2).map(v => +v + '시').join('·')})</span>` : ''}</button>`).join('')}
    ${nm ? `<button class="chip on" style="min-height:48px;font-size:15px" data-a="lsNewPerson">새 회원 '${lsEsc(nm)}'</button>` : ''}</div></div>`;
}
/* 운동 고르기 (팝업은 한 겹. 닫기는 오른쪽 위, 바깥을 눌러도 닫힘) */
const LS_PARTS = [['recent', '최근'], ['chest', '가슴'], ['back', '등'], ['leg', '다리'], ['shoulder', '어깨'], ['arm', '팔'], ['core', '코어'], ['cardio', '심폐']];
function lsPickItems() {
  const o = LS(), pk = o.pick, q = (o.q || '').trim().toLowerCase(), all = WLP_LIST();
  let list;
  if (q) list = all.filter(e => (e.name + ' ' + (e.al || '')).toLowerCase().indexOf(q) >= 0);
  else if (pk.part === 'recent') {
    const ids = []; (o.hist || []).forEach(h => (h.slots || []).forEach(x => { if (x && x.id && ids.indexOf(x.id) < 0) ids.push(x.id) }));
    list = ids.slice(0, 10).map(id => WLP_EX[id]).filter(e => e && !e.hidden);
    if (!list.length) list = all.filter(e => e.part === 'chest').slice(0, 6);
  } else list = all.filter(e => e.part === pk.part);
  const used = new Set(o.L.slots.filter(Boolean).map(x => x.id));
  return list.slice(0, 40).map(e => `<button class="mrow" style="min-height:52px;font-size:15px;${used.has(e.id) ? 'opacity:.5' : ''}" data-a="lsPickEx" data-v="${e.id}"><b>${lsEsc(e.name)}</b><span class="sub">${WLP_P[e.part] || ''}</span></button>`).join('') || '<p class="sub">찾는 운동이 없어요</p>';
}
function lsPickSheet() {
  const o = LS(), pk = o.pick;
  return `<div class="winbg" data-a="lsPickClose"><div class="winpop" data-a="lsStay"><div class="row" style="justify-content:space-between;align-items:center"><p class="h" style="font-size:17px">운동 고르기</p><button class="link" style="font-size:16px;min-width:48px;min-height:48px" data-a="lsPickClose">닫기 ✕</button></div>
  <input id="lsQ" data-ls="q" type="text" placeholder="운동 이름 검색" value="${lsEsc(o.q || '')}" style="font-size:16px">
  <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px">${LS_PARTS.map(([k, n]) => `<button class="chip${pk.part === k && !o.q ? ' on' : ''}" style="min-height:48px;padding:0" data-a="lsPart" data-v="${k}">${n}</button>`).join('')}</div>
  <div id="lsPl" style="display:flex;flex-direction:column;gap:6px">${lsPickItems()}</div></div></div>`;
}
/* 처음 쓰는 사람용 안내 3장 */
const LS_TOUR = [['① 스케줄 칸 누르기', '스케줄에서 회원 이름이 적힌 칸을 누르면 그 수업의 일지가 열려요.'], ['② 운동 고르고 ✓', '운동을 고르면 지난번 기록이 회색으로 미리 채워져요. 같으면 ✓만 누르세요. 다르면 숫자 칸을 눌러 고쳐요.'], ['③ 끝나면 느낌 3개', '운동이 끝나면 "좋아요 / 무난해요 / 꺼려져요"를 누르고, 마지막에 [수업 완료]를 눌러요. 저장은 자동이에요.']];
const lsTourDone = () => { try { return localStorage.getItem('wlp-ls-tour') === '1' } catch (e) { return true } };
function lsTour() {
  const n = LS().tourN || 0, t = LS_TOUR[n];
  return `<div class="winbg" data-a="lsTourEnd"><div class="winpop" data-a="lsStay"><div class="row" style="justify-content:space-between"><p class="h" style="font-size:17px">${t[0]}</p><button class="link" style="font-size:16px;min-width:48px;min-height:48px" data-a="lsTourEnd">닫기 ✕</button></div>
  <p style="font-size:16px;line-height:1.7;margin:0">${t[1]}</p><p class="sub">${n + 1} / 3</p><button class="btn" style="min-height:52px;font-size:16px" data-a="${n < 2 ? 'lsTourNext' : 'lsTourEnd'}">${n < 2 ? '다음' : '시작하기'}</button></div></div>`;
}
/* 되돌리기 토스트 (5초) */
function lsUndo(msg, fn) {
  const d = document.createElement('div'); d.className = 'toast'; d.style.display = 'flex'; d.style.gap = '12px'; d.style.alignItems = 'center'; d.style.bottom = '80px';
  d.innerHTML = `<span>${msg}</span><button style="min-height:44px;border:0;border-radius:8px;background:#F0B85C;color:#1C1712;font-weight:800;padding:0 14px;font-size:14px">되돌리기</button>`;
  d.querySelector('button').onclick = () => { fn(); d.remove() }; document.body.appendChild(d); setTimeout(() => d.remove(), 5000);
}

/* ---------- 동작 ---------- */
const lsIJ = v => v.split('.');
const LS_A = {
  lsStay: () => { },
  lsBack: () => lsBack(),
  lsEdit: () => { const o = LS(), id = o.sid; lsFlush(); o.sid = null; o.L = null; o.pick = null; const sc = SC_(); sc.add = null; sc.form = null; sc.open = id; lsR(); window.scrollTo(0, 0) },
  lsStatus: async (b, v) => {
    const o = LS(), L = o.L; if (L.status === '완료' && v !== '완료' && typeof ntRevokeFor === 'function') ntRevokeFor(L); L.status = v; o.item.status = v; if (L.person) lsSave(true); else if (!DEMO && sb) { await sb.from('wlp_schedule').update({ status: v }).eq('id', L.sid) }
    if (v === '완료' && o.item.ot_id && /OT/.test(o.item.kind) && typeof schOtDone === 'function') schOtDone(o.item); lsR();
  },
  lsRelink: () => { const o = LS(); o.band = { t: 'pick', cands: [] }; lsR() },
  lsLinkOk: () => { const o = LS(); o.L.link_src = 'manual'; o.band = null; lsSave(true); lsR() },
  lsChoose: async (b, v) => { const o = LS(), p = o.people.find(x => x.id === v); if (!p) return; await lsAfterLink(p) },
  lsNewPerson: async () => {
    const o = LS(), nm = WLP_MATCH.parseName(o.item.member_name).name || o.item.member_name;
    if (!nm) { toast('이름을 먼저 스케줄에 적어 주세요'); return }
    await lsAfterLink(await lsMakeTemp(nm, /OT/.test(o.item.kind) ? 'OT' : 'PT'));
  },
  lsPick: (b, v) => { const o = LS(); o.pick = { slot: +v, part: (o.hist || []).length ? 'recent' : 'chest' }; o.q = ''; lsR() },
  lsPickClose: () => { LS().pick = null; lsR() },
  lsPart: (b, v) => { const o = LS(); o.pick.part = v; o.q = ''; lsR() },
  lsPickEx: (b, v) => {
    const o = LS(), L = o.L, e = WLP_EX[v], i = o.pick.slot; if (!e) return;
    L.slots[i] = lsFresh({ id: e.id, name: e.name, sets: lsSetsFrom(o.prev[e.id]) }); L.cur = i; o.pick = null; lsSave(true); lsR();
  },
  lsCopyPrev: () => {
    const o = LS(), L = o.L, h = (o.hist || []).find(x => WLP_FREE.rowsOf(x).length); if (!h) return;
    frSync(L);   // 지난 수업의 줄을 그대로 가져오되 세트는 회색(아직 안 함)으로 — 같으면 눌러서 확인만 해요
    const rows = WLP_FREE.rowsOf(h).map(r => r.type === 'text' ? { id: WLP_FREE.newId(), type: 'text', text: r.text } : Object.assign(JSON.parse(JSON.stringify(r)), { id: WLP_FREE.newId(), feel: null, pd: null, se: null,
      sets: (r.sets || []).map(s => Object.assign({}, s, { done: false, ghost: true, rpe: null, vas: null })) }));
    L.rows = L.rows.concat(rows).slice(0, 40); frRebuild(L); if (L.mode !== 'free') L.cur = 0; lsSave(true); lsR();
  },
  lsOpenEx: (b, v) => { const L = LS().L; L.cur = L.cur === +v ? null : +v; L.sx = null; lsR() },
  lsDelEx: (b, v) => {
    const L = LS().L, i = +v, old = L.slots[i]; L.slots[i] = null; if (L.cur === i) L.cur = null; lsSave(true); lsR();
    lsUndo('운동을 지웠어요', () => { L.slots[i] = old; lsSave(true); lsR() });
  },
  lsT: (b, v) => { const [i, j] = lsIJ(v), s = LS().L.slots[+i].sets[+j]; s.t = s.t === 'W' ? 'M' : s.t === 'M' ? 'F' : 'W'; lsSave(); lsR() },
  lsDone1: (b, v) => {
    const [i, j] = lsIJ(v), s = LS().L.slots[+i].sets[+j];
    if (!s.done) { if (s.w == null) s.w = s.pw != null ? s.pw : null; if (s.r == null) s.r = s.pr != null ? s.pr : null; if (s.w == null && s.r == null) { toast('무게와 횟수를 넣어 주세요'); return } s.done = true }
    else s.done = false;
    lsSave(); lsR();
  },
  lsX: (b, v) => { const L = LS().L; L.sx = L.sx === v ? null : v; lsR() },
  lsRpe: (b, v) => { const [i, j, n] = lsIJ(v), s = LS().L.slots[+i].sets[+j]; const k = +(v.split('.').slice(2).join('.')); s.rpe = s.rpe === k ? null : k; lsSave(); lsR() },
  lsVas: (b, v) => { const [i, j, k] = lsIJ(v), s = LS().L.slots[+i].sets[+j]; s.vas = s.vas === +k ? null : +k; lsSave(); lsR() },
  lsAddSet: (b, v) => { const x = LS().L.slots[+v], l = x.sets[x.sets.length - 1] || {}; x.sets.push({ t: 'M', w: null, r: null, pw: l.w != null ? l.w : l.pw, pr: l.r != null ? l.r : l.pr, done: false }); lsSave(); lsR() },
  lsDelSet: (b, v) => {
    const x = LS().L.slots[+v]; if (x.sets.length <= 1) return; const s = x.sets.pop(); lsSave(); lsR();
    lsUndo('세트를 지웠어요', () => { x.sets.push(s); lsSave(); lsR() });
  },
  lsFeel: (b, v) => { const [i, f] = lsIJ(v), x = LS().L.slots[+i]; x.feel = x.feel === f ? null : f; lsSave(); lsR() },
  lsPS: (b, v) => { const [i, k, n] = lsIJ(v), x = LS().L.slots[+i]; x[k] = x[k] === +n ? null : +n; lsSave(); lsR() },
  lsToPt: async () => { const o = LS(), L = o.L; L.kind = 'PT'; L.otAck = true; await lsPersonSave(L.person, { kind: 'PT' }); if (/OT/.test(o.item.kind) && typeof schWrite === 'function') { await schWrite({ id: o.item.id, kind: 'PT', ot_id: null, status: o.item.status }, o.item) } lsSave(true); lsR(); toast('개인(PT) 회원으로 바꿨어요') },
  lsOtKeep: () => { const o = LS(), L = o.L; L.otAck = true; if (!/OT 4회 초과/.test(L.special)) L.special = (L.special ? L.special + '\n' : '') + '[OT 4회 초과 기록]'; lsSave(true); lsR() },
  lsDone: async () => {
    const o = LS(), L = o.L; if (!frAnyDone(L) && !confirm('기록된 세트가 없어요. 그래도 수업 완료로 할까요?')) return;
    if (typeof ntDoneStart === 'function' && await ntDoneStart()) return;   // 다음 수업 주제 창이 뜨면 거기서 이어서 완료
    await lsMarkDone();
    toast('수업을 마쳤어요 · ' + lsSeqInfo().text); lsBack();
  },
  lsTour: () => { const o = LS(); o.tour = true; o.tourN = 0; lsR() },
  lsTourNext: () => { const o = LS(); o.tourN = (o.tourN || 0) + 1; lsR() },
  lsTourEnd: () => { const o = LS(); o.tour = false; o.tourN = 0; try { localStorage.setItem('wlp-ls-tour', '1') } catch (e) { } lsR() }
};
async function lsMarkDone() {
  const o = LS(), L = o.L;
  L.status = '완료'; o.item.status = '완료'; lsSave(true);
  if (o.item.ot_id && /OT/.test(o.item.kind) && typeof schOtDone === 'function') schOtDone(o.item);
  if (!DEMO && sb) { try { await lsFlush() } catch (e) { } }
}
async function lsAfterLink(p) {
  const o = LS(), L = o.L; L.person = p; L.link_src = 'manual'; o.band = null;
  if (!/OT/.test(o.item.kind)) L.kind = p.kind || 'PT';
  try { o.hist = await lsLoadHist(p.id, L.sid); o.prev = lsPrevMap(o.hist) } catch (e) { o.hist = []; o.prev = {} }
  lsSave(true); hlLoad(); lsR();
}

/* ---------- 스타일 ---------- */
(function () {
  const s = document.createElement('style');
  s.textContent = `.lsr{display:grid;grid-template-columns:48px minmax(0,1fr) minmax(0,1fr) 52px 60px;gap:6px;align-items:center}
  input.lsn{min-height:48px;font-size:18px}.tb.F{background:#B91C1C;color:#fff}`;
  document.head.appendChild(s);
})();
