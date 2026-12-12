/* WLP 수업 회원 리스트 · 회원 카드 (트레이너 M → 회원 탭)
   스케줄에 적힌 이름이 자동으로 올라와요(없으면 임시 회원). 앱 가입·OT 접수 건과는 '연결'만 해요.
   필요: lesson.js(LS, lsLoadPeople, lsMakeTemp, lsPersonSave, lsEsc), match.js, sched.js, index.html(S, render, toast, sb, DEMO) */

const PP = () => S.pp || (S.pp = { sub: 'people', loaded: false, q: '', sk: 'last', dir: 'desc', sel: null, stats: {}, lessons: null, merge: null, relink: null, loading: false });
const ppKind = p => (p.kind === 'OT' ? 'OT' : '개인(PT)');
const ppMD = d => { const x = new Date(d + 'T00:00:00Z'); return (x.getUTCMonth() + 1) + '/' + x.getUTCDate() + '(' + '일월화수목금토'[x.getUTCDay()] + ')' };
function ppUsual(p) {   // 평소 시간대 문구: "화목 06시"
  const sl = p.usual_slots || {}, dw = p.usual_dows || {}, hs = Object.keys(sl).sort((a, b) => sl[b] - sl[a]);
  if (!hs.length) return '';
  const ds = Object.keys(dw).filter(k => dw[k] >= 2).sort((a, b) => a - b).map(k => '일월화수목금토'[k]).join('');
  return (ds ? ds + ' ' : '') + hs.slice(0, 2).map(h => h + '시').join('·');
}
const ppJudged = p => { const c = p.ot_case_id && ((S.tr && S.tr.cases) || []).find(x => x.id === p.ot_case_id); return (c && c.judged_stage) || 0 };

/* ---------- 불러오기 ---------- */
async function ppLoad(force) {
  const pp = PP(); if (pp.loading || (pp.loaded && !force)) return; pp.loading = true;
  try {
    await lsLoadPeople();
    await ppSyncNames();
    await ppLoadStats();
    pp.loaded = true;
    ppLoadLinks();   // 링크 상태는 따로 불러와요 (실패해도 목록은 그대로)
  } catch (e) { toast('회원 리스트를 불러오지 못했어요: ' + String((e && e.message) || e).slice(0, 60)) }
  pp.loading = false; render();
}
/* 스케줄에 적힌 이름 → 회원 리스트 (없는 이름만 임시 회원으로. 룬PT gcMakeTemps 와 같은 생각: 2~3글자 이름만) */
async function ppSyncNames() {
  const people = LS().people; let rows = [];
  if (DEMO || !sb) rows = SC_().items.map(x => ({ member_name: x.member_name, kind: x.kind, start_min: x.start_min, day: x.day }));
  else {
    const from = schAdd(schToday(), -60), r = await sb.from('wlp_schedule').select('member_name,kind,start_min,day').eq('staff_id', lsMe()).gte('day', from).limit(1500);
    if (r.error) throw r.error; rows = r.data || [];
  }
  const seen = new Set();
  for (const x of rows) {
    if (!['PT', 'OT1', 'OT2'].includes(x.kind) || !x.member_name) continue;
    const nm = WLP_MATCH.parseName(x.member_name).name; if (!nm || seen.has(nm)) continue; seen.add(nm);
    const d = WLP_MATCH.decide({ name: x.member_name, startMin: x.start_min, dow: new Date((x.day || schToday()) + 'T00:00:00Z').getUTCDay() }, people);
    if (d.action === 'new' && d.makeTemp) { try { await lsMakeTemp(d.name, /OT/.test(x.kind) ? 'OT' : 'PT') } catch (e) { } }
  }
}
async function ppLoadStats() {
  const pp = PP(), st = {}; pp.stats = st;
  if (DEMO || !sb) { LS().people.forEach((p, i) => { st[p.id] = { n: p.temp ? 0 : Math.max(2, 12 - i * 5), last: schAdd(schToday(), -3 - i), ot: 0 } }); return }
  const r = await sb.from('wlp_lessons').select('person_id,kind,status,day').order('day', { ascending: false }).limit(4000);
  if (r.error) throw r.error;
  (r.data || []).forEach(l => { const s = st[l.person_id] || (st[l.person_id] = { n: 0, last: null, ot: 0 }); if (l.status === '완료') { if (l.kind === 'OT') s.ot++; else s.n++; if (!s.last) s.last = l.day } });
}
/* 링크 상태: 정식 PT 회원마다 wlp_member_link_state 를 불러와요. SQL 16 이 없거나 실패하면 칩만 안 보여요 */
async function ppLoadLinks() {
  const pp = PP(); if (DEMO || !sb) { pp.links = {}; LS().people.filter(WLP_MLIST.eligible).forEach((p, i) => { pp.links[p.id] = i % 3 === 0 ? { active: false } : i % 3 === 1 ? { active: true } : { active: true, last_used_at: 'x' } }); render(); return }
  const links = {}; let bad = false;
  await Promise.all(LS().people.filter(WLP_MLIST.eligible).map(async p => { try { const r = await sb.rpc('wlp_member_link_state', { p_person: p.id }); if (r.error) bad = true; else links[p.id] = r.data } catch (e) { bad = true } }));
  pp.links = bad && !Object.keys(links).length ? null : links; render();
}
const PP_IC = {
  renew: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/></svg>',
  link: '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-2px"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>'
};
function ppExtra(p, s) {   // 잔여 막대 · 재등록 안내 칩 · 링크 상태 칩 (정식 PT 회원만)
  if (!WLP_MLIST.eligible(p)) return '';
  const l = ppLeft(p, s), b = WLP_MLIST.bar(l, p.pass_left), lk = WLP_MLIST.linkText((PP().links || {})[p.id]);
  const bar = b ? `<div style="height:6px;border-radius:99px;background:rgba(127,127,127,.2);margin:6px 0 2px" role="img" aria-label="잔여 ${l}회"><div style="width:${b.pct}%;height:100%;border-radius:99px;background:${b.warn ? '#b4441c' : '#1F6F5C'}"></div></div>` : '';
  const quick = b ? '' : `<span role="button" tabindex="0" class="tag" style="background:#FDECC8;color:#7C3D06;min-height:32px;display:inline-flex;align-items:center;cursor:pointer" data-a="ppQuick" data-v="${lsEsc(p.id)}">잔여 입력</span>`;
  const chips = quick + (b && b.warn ? `<span class="tag" style="background:#b4441c;color:#fff">${PP_IC.renew} 재등록 안내</span>` : '') + (lk ? ` <span class="tag" style="background:#F3F4F6;color:#6B6155">${PP_IC.link} ${lk}</span>` : '');
  return bar + (chips ? `<div style="margin-top:4px">${chips}</div>` : '');
}
async function ppLoadLessons(pid) {
  const pp = PP(); pp.lessons = null;
  if (DEMO || !sb) { pp.lessons = lsDemoHist().map(h => Object.assign({ id: h.id }, h)); render(); return }
  const r = await sb.from('wlp_lessons').select('*').eq('person_id', pid).order('day', { ascending: false }).order('start_min', { ascending: false }).limit(60);
  pp.lessons = r.error ? [] : (r.data || []); render();
}

/* ---------- 화면 ---------- */
function vMemSwitch() {
  const sub = PP().sub;
  return `<div class="row" style="gap:6px"><button class="chip${sub === 'people' ? ' on' : ''}" style="flex:1;min-height:48px;font-size:14px;padding:0 6px" data-a="ppSub" data-v="people">수업 회원</button><button class="chip${sub === 'journey' ? ' on' : ''}" style="flex:1;min-height:48px;font-size:14px;padding:0 6px" data-a="ppSub" data-v="journey">여정 회원</button><button class="chip${sub === 'stats' ? ' on' : ''}" style="flex:1;min-height:48px;font-size:14px;padding:0 6px" data-a="ppSub" data-v="stats">내 통계</button><button class="chip${sub === 'terms' ? ' on' : ''}" style="flex:1;min-height:48px;font-size:14px;padding:0 6px" data-a="ppSub" data-v="terms">운동 이름</button></div>`;
}
function vPeopleTab() {
  const pp = PP();
  if (!pp.loaded) { ppLater(); return `<div class="wrap">${vMemSwitch()}<p class="sub">불러오는 중…</p></div>` }
  if (S.imp && S.imp.open) return `<div class="wrap">${vMemSwitch()}${vImportPanel()}</div>`;
  if (typeof PS === 'function' && PS().open) return vPassPanel();
  const p = pp.sel && LS().people.find(x => x.id === pp.sel);
  if (p && pp.read) { const l = (pp.lessons || []).find(x => x.id === pp.read); if (l) return `<div class="wrap">${vLessonRead(l, p)}</div>` }
  if (p) return `<div class="wrap">${vPersonCard(p)}</div>`;
  return `<div class="wrap">${vMemSwitch()}<input id="ppq" data-pp="q" type="text" placeholder="회원 이름 검색" value="${lsEsc(pp.q)}" style="min-height:48px;font-size:16px">${ppSortBar()}<div id="ppList" style="display:flex;flex-direction:column;gap:8px">${ppListHtml()}</div>${vImportCard()}${typeof vPassCard === 'function' ? vPassCard() : ''}</div>`;
}
function ppLater() { const pp = PP(); if (pp.loading) return; setTimeout(() => ppLoad(false), 0) }
const PP_SK = [['last', '최근 수업'], ['name', '이름'], ['left', '남은 횟수']];
const PP_ARW = d => `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="${d === 'asc' ? 'm5 12 7-7 7 7M12 19V5' : 'M12 5v14m7-7-7 7-7-7'}"/></svg>`;
// 잔여수업: 선생님이 넣은 잔여 횟수에서, 그 뒤에 완료한 PT 수업 수만큼 줄어요 (pass_n = 입력했을 때의 완료 수업 수)
function ppLeft(p, s) { return p.kind === 'OT' || p.pass_left == null ? null : Math.max(p.pass_left - Math.max(((s && s.n) || 0) - (p.pass_n || 0), 0), 0) }
function ppLeftTag(p, s) { if (p.kind === 'OT') return ''; const l = ppLeft(p, s); return l == null ? ' · <span style="color:var(--dm2)">잔여수업 -회</span>' : ` · <b style="color:${l <= 3 ? '#B91C1C' : 'var(--ac2)'}">잔여수업 ${l}회</b>${p.pass_svc != null ? ` <span style="color:var(--dm2)">(서비스 ${p.pass_svc})</span>` : ''}` }
function ppSortBar() {
  const pp = PP();
  return `<div class="row wrapx" style="gap:6px">${PP_SK.map(k => `<button class="chip${pp.sk === k[0] ? ' on' : ''}" style="min-height:40px;font-size:14px;padding:0 12px" data-a="ppSort" data-v="${k[0]}">${k[1]}${pp.sk === k[0] ? ' ' + PP_ARW(pp.dir) : ''}</button>`).join('')}</div>`;
}
function ppListHtml() {
  const pp = PP(), q = pp.q.trim(), st = pp.stats;
  const sg = pp.dir === 'asc' ? 1 : -1, nm = (a, b) => a.name.localeCompare(b.name, 'ko'), ls = x => (st[x.id] || {}).last || '';
  const key = { last: (a, b) => ls(a).localeCompare(ls(b)), name: nm, left: (a, b) => { const x = ppLeft(a, st[a.id]), y = ppLeft(b, st[b.id]); return x == null && y == null ? 0 : x == null ? 2 : y == null ? -2 : x - y } }[pp.sk];
  const list = LS().people.filter(p => !p.merged_into && (!q || p.name.indexOf(q) >= 0)).sort((a, b) => { const r = key(a, b); return (pp.sk === 'left' && Math.abs(r) === 2 ? r / 2 : sg * r) || nm(a, b) });
  if (!list.length) return `<div class="card"><p class="sub">${q ? '찾는 회원이 없어요' : '아직 회원이 없어요. 스케줄에 회원 이름을 넣으면 여기에 자동으로 올라와요.'}</p></div>`;
  return list.map(p => {
    const s = st[p.id] || { n: 0, ot: 0, last: null }, js = ppJudged(p), us = ppUsual(p);
    return `<button class="mrow" style="min-height:64px" data-a="ppSel" data-v="${lsEsc(p.id)}"><span style="min-width:0"><b style="font-size:16px">${lsEsc(p.name)}</b>
      <span class="tag" style="background:${p.kind === 'OT' ? '#DBEAFE;color:#1D4ED8' : '#FDECC8;color:#7C3D06'}">${ppKind(p)}</span>${p.temp ? ' <span class="tag" style="background:#F3F4F6;color:#6B6155">임시</span>' : ''}${js ? ` <span class="tag" style="background:#1D4ED8;color:#fff">lv${js} ${LS_JNM[js]}</span>` : ''}
      <br><span class="sub">수업 ${p.kind === 'OT' ? (s.ot || 0) + '/4' : s.n + '회'}${ppLeftTag(p, s)}${s.last ? ' · 마지막 ' + ppMD(s.last) : ''}${us ? ' · 평소 ' + us : ''}${p.phone ? ' · ' + lsEsc(p.phone) : ''}</span>${ppExtra(p, s)}${p.note ? `<br><span class="sub" style="color:var(--ac2)">${lsEsc(p.note).slice(0, 40)}</span>` : ''}</span><span class="sub">▸</span></button>`;
  }).join('');
}
function vPersonCard(p) {
  const pp = PP(), s = pp.stats[p.id] || { n: 0, ot: 0 }, js = ppJudged(p), us = ppUsual(p);
  if (pp.lessons === null) ppLessonsLater(p.id);
  // 연결 제안: 같은 이름의 OT 접수 건 · 여정 회원
  const nm = p.name, cs = ((S.tr && S.tr.cases) || []).filter(c => !p.ot_case_id && c.name === nm), ms = ((S.tr && S.tr.list) || []).filter(m => !p.member_id && m.name === nm);
  const sug = cs.map(c => `<div class="cue">OT 접수 건 '${lsEsc(c.name)}' 과(와) 같은 분이에요? <button class="btn sm" style="min-height:44px" data-a="ppLinkCase" data-v="${c.id}">연결</button></div>`).concat(ms.map(m => `<div class="cue">앱 여정 회원 '${lsEsc(m.name)}' 과(와) 같은 분이에요? <button class="btn sm" style="min-height:44px" data-a="ppLinkMember" data-v="${lsEsc(m.member_id)}">연결</button></div>`)).join('');
  const others = LS().people.filter(x => x.id !== p.id && !x.merged_into);
  let mg = '';
  if (pp.merge === 'pick') mg = `<div class="card warm"><p class="h">같은 사람 카드를 골라 주세요</p><p class="sub">기록을 한 카드로 모아요. 합쳐진 카드는 지워지지 않고 숨겨져요.</p><div class="row wrapx">${others.map(o => `<button class="chip" style="min-height:48px;font-size:15px" data-a="ppMergeTo" data-v="${lsEsc(o.id)}">${lsEsc(o.name)}${o.temp ? ' (임시)' : ''}</button>`).join('') || '<span class="sub">합칠 다른 카드가 없어요</span>'}</div><button class="link" data-a="ppMergeNo">닫기</button></div>`;
  else if (pp.merge && pp.merge.id) { const o = others.find(x => x.id === pp.merge.id); if (o) { const keep = pp.merge.keep === 'a' ? o : p, from = keep === o ? p : o; mg = `<div class="card warm"><p class="h">같은 사람으로 합칠까요?</p><p style="margin:0;font-size:15px;line-height:1.7"><b>${lsEsc(from.name)}</b> 의 기록을 <b>${lsEsc(keep.name)}</b> 카드로 옮겨요.<br><span class="sub">${lsEsc(from.name)} 카드는 숨겨져요 (지워지지 않아요).</span></p><div class="row"><button class="btn" style="flex:2;min-height:48px" data-a="ppMergeGo">합치기</button><button class="btn ghost" style="flex:1;min-height:48px" data-a="ppMergeSwap">방향 바꾸기</button><button class="btn ghost" style="flex:1;min-height:48px" data-a="ppMergeNo">취소</button></div></div>` } }
  const lessons = pp.lessons || [];
  const rl = pp.relink;
  const rows = ppTabsHtml(p, lessons, others);
  return `<button class="link" style="align-self:flex-start;min-height:48px;font-size:15px" data-a="ppBack">◀ 회원 목록</button>
  <div class="card warm" style="gap:8px"><div class="row" style="justify-content:space-between"><b style="font-size:22px">${lsEsc(p.name)}</b><span><span class="tag" style="background:${p.kind === 'OT' ? '#DBEAFE;color:#1D4ED8' : '#FDECC8;color:#7C3D06'};font-size:12px">${ppKind(p)}</span>${p.temp ? ' <span class="tag" style="background:#F3F4F6;color:#6B6155;font-size:12px">임시</span>' : ''}</span></div>
    <span class="sub" style="font-size:13px">${p.kind === 'OT' ? `OT ${s.ot || 0}/4` : `수업 ${s.n}회`}${ppLeftTag(p, s)}${s.last ? ' · 마지막 ' + ppMD(s.last) : ''}${us ? ' · 평소 ' + us : ''}${js ? ` · 판정 여정 lv${js} ${LS_JNM[js]}` : ''}</span></div>
  ${sug}${mg}
  <div class="card"><label class="l">이름</label><input type="text" data-pp="name" value="${lsEsc(p.name)}" style="min-height:48px;font-size:16px">
    <label class="l">연락처 (선택)</label><input type="text" inputmode="tel" data-pp="phone" value="${lsEsc(p.phone || '')}" placeholder="같은 이름을 구분할 때 뒤 4자리를 써 두면 편해요" style="min-height:48px;font-size:16px">
    ${p.kind === 'OT' ? '' : `<label class="l">잔여수업 (회)</label><input type="number" inputmode="numeric" min="0" data-pp="pass" value="${ppLeft(p, s) == null ? '' : ppLeft(p, s)}" style="min-height:48px;font-size:16px">`}
    <label class="l">메모</label><textarea data-pp="note" style="font-size:15px">${lsEsc(p.note || '')}</textarea>
    <div class="row wrapx" style="gap:6px"><button class="btn ghost" style="flex:1;min-height:48px" data-a="ppMerge">같은 사람 합치기</button>${p.kind === 'OT' ? `<button class="btn" style="flex:1;min-height:48px" data-a="ppToPt">OT → 개인(PT)로 전환</button>` : ''}</div></div>
  ${rows}`;
}
function ppLessonsLater(pid) { const pp = PP(); if (pp.lessonsFor === pid) return; pp.lessonsFor = pid; setTimeout(() => ppLoadLessons(pid), 0) }

/* ---------- 입력 (칸을 떠날 때 저장) ---------- */
document.addEventListener('input', e => {
  const d = e.target && e.target.dataset; if (!d || d.pp !== 'q') return;
  PP().q = e.target.value; const el = document.getElementById('ppList'); if (el) el.innerHTML = ppListHtml();
});
document.addEventListener('change', async e => {
  const d = e.target && e.target.dataset; if (!d || !d.pp || d.pp === 'q') return;
  const pp = PP(), p = pp.sel && LS().people.find(x => x.id === pp.sel); if (!p) return;
  let v = e.target.value.trim();
  if (d.pp === 'name') { if (!v) { toast('이름을 비울 수 없어요'); render(); return } await lsPersonSave(p, { name: v, temp: v === p.name ? p.temp : p.temp }); toast('이름을 고쳤어요') }
  else if (d.pp === 'phone') await lsPersonSave(p, { phone: v || null });
  else if (d.pp === 'pass') { const n = v === '' ? null : Math.max(0, Math.floor(+v)); if (n !== null && !isFinite(n)) { toast('숫자로 넣어 주세요'); render(); return } await lsPersonSave(p, { pass_left: n, pass_n: n == null ? null : ((pp.stats[p.id] || {}).n || 0) }); toast(n == null ? '잔여수업을 비웠어요' : '잔여수업 ' + n + '회로 저장했어요'); render() }
  else if (d.pp === 'note') await lsPersonSave(p, { note: v || null });
});

/* ---------- 동작 ---------- */
const PP_A = {
  ppQuick: async (b, v) => {   // 목록에서 바로 잔여수업 입력 (상세 화면 입력과 같은 저장: 잔여 + 그때까지 완료한 수업 수)
    const pp = PP(), p = LS().people.find(x => x.id === v); if (!p) return;
    const t = window.prompt(p.name + ' 잔여수업 (회)', ''); if (t === null || String(t).trim() === '') return;
    const n = Math.floor(+t); if (!isFinite(n) || n < 0) { toast('숫자로 넣어 주세요'); return }
    await lsPersonSave(p, { pass_left: n, pass_n: (pp.stats[p.id] || {}).n || 0 }); toast('잔여수업 ' + n + '회로 저장했어요'); render();
  },
  ppSort: (b, v) => { const pp = PP(); if (pp.sk === v) pp.dir = pp.dir === 'asc' ? 'desc' : 'asc'; else { pp.sk = v; pp.dir = v === 'last' ? 'desc' : 'asc' } render() },
  ppSub: (b, v) => { PP().sub = v; S.tr.sel = null; render() },
  ppSel: (b, v) => { const pp = PP(); pp.tab = 'log'; pp.mode = 'last4'; pp.progs = {}; pp.read = null; pp.sel = v; pp.lessons = null; pp.lessonsFor = null; pp.merge = null; pp.relink = null; render(); window.scrollTo(0, 0) },
  ppBack: () => { const pp = PP(); pp.sel = null; pp.merge = null; pp.relink = null; ppLoadStats().then(render); render() },
  ppLinkCase: async (b, v) => { const p = LS().people.find(x => x.id === PP().sel); await lsPersonSave(p, { ot_case_id: +v }); toast('OT 접수 건과 연결했어요'); render() },
  ppLinkMember: async (b, v) => { const p = LS().people.find(x => x.id === PP().sel); await lsPersonSave(p, { member_id: v }); toast('앱 여정 회원과 연결했어요'); render() },
  ppToPt: async () => { const p = LS().people.find(x => x.id === PP().sel); await lsPersonSave(p, { kind: 'PT' }); toast('개인(PT) 회원으로 바꿨어요. 회차는 PT 1회차부터 새로 세요'); render() },
  ppMerge: () => { PP().merge = 'pick'; render() },
  ppMergeNo: () => { PP().merge = null; render() },
  ppMergeTo: (b, v) => {
    const pp = PP(), p = LS().people.find(x => x.id === pp.sel), o = LS().people.find(x => x.id === v);
    pp.merge = { id: v, keep: p.temp && !o.temp ? 'a' : (o.temp && !p.temp ? 'b' : 'a') }; render();   // 임시 카드가 아닌 쪽에 모아요
  },
  ppMergeSwap: () => { const m = PP().merge; m.keep = m.keep === 'a' ? 'b' : 'a'; render() },
  ppMergeGo: async () => {
    const pp = PP(), m = pp.merge, people = LS().people, p = people.find(x => x.id === pp.sel), o = people.find(x => x.id === m.id), keep = m.keep === 'a' ? o : p, from = keep === o ? p : o;
    if (!DEMO && sb) { const r = await sb.rpc('wlp_person_merge', { p_from: from.id, p_to: keep.id }); if (r.error) { toast('합치지 못했어요: ' + String(r.error.message).slice(0, 60)); return } }
    from.merged_into = keep.id; if (from.note && from.note !== keep.note) keep.note = (keep.note ? keep.note + ' / ' : '') + from.note;
    if (from.phone && !keep.phone) keep.phone = from.phone; keep.temp = !!(from.temp && keep.temp);
    pp.merge = null; pp.sel = keep.id; pp.lessons = null; pp.lessonsFor = null; await ppLoadStats(); toast('같은 사람으로 합쳤어요'); render();
  },
  ppRelink: (b, v) => { const pp = PP(); pp.relink = pp.relink === +v ? null : +v; render() },
  ppRelinkTo: async (b, v) => { const [id, pid] = v.split('|'); await ppDoRelink(+id, pid) },
  ppRelinkNew: async (b, v) => {
    const p = LS().people.find(x => x.id === PP().sel), np = await lsMakeTemp(p.name, p.kind); np.name = p.name; await ppDoRelink(+v, np.id);
    toast('새 카드를 만들었어요. 이름을 고쳐 주세요');
  }
};
async function ppDoRelink(lid, pid) {
  const pp = PP();
  if (!DEMO && sb) { const r = await sb.rpc('wlp_lesson_relink', { p_lesson: lid, p_person: pid }); if (r.error) { toast('옮기지 못했어요: ' + String(r.error.message).slice(0, 60)); return } }
  pp.relink = null; pp.lessons = (pp.lessons || []).filter(l => l.id !== lid); await ppLoadStats(); toast('이 수업을 다른 카드로 옮겼어요'); render();
}

/* ---------- 조회: 수업 기록 · 수행능력 변화 · PR (3.5) ---------- */
const PP_MODES = [['last4', '최근 4회'], ['last8', '최근 8회'], ['days30', '1달'], ['weeks8', '8주'], ['all', '전체']];
const ppF = n => (n == null ? '-' : String(Math.round(n * 10) / 10));
function ppLineStat(l) {   // 한 줄 요약: 몰입 n · 통증 n
  const xs = WLP_FREE.rowsOf(l).filter(r => r.type === 'ex'); let flow = 0, vas = 0;
  xs.forEach(x => { const mv = lsMaxVas(x); if (mv != null && mv > vas) vas = mv; const z = lsZone(x.pd, x.se, null); if (z && z.k === 'flow') flow++ });
  return '몰입 ' + flow + ' · 통증 ' + vas;
}
function ppTabsHtml(p, lessons, others) {
  const pp = PP(), tab = pp.tab || 'log', tb = [['log', '수업 기록'], ['prog', '수행능력 변화'], ['pr', 'PR']];
  const bar = `<div class="row" style="gap:6px">${tb.map(([k, n]) => `<button class="chip${tab === k ? ' on' : ''}" style="flex:1;min-height:48px;font-size:14px;padding:0" data-a="ppTab" data-v="${k}">${n}</button>`).join('')}</div>`;
  if (tab === 'prog') return bar + ppProgHtml(p);
  if (tab === 'pr') return bar + ppPrHtml(p);
  const rl = pp.relink;
  const rows = lessons.length ? lessons.map(l => {
    const rws = WLP_FREE.rowsOf(l), exs = rws.slice(0, 2).map(x => { if (x.type === 'text') return x.text; const best = (x.sets || []).filter(q => q.done && q.t !== 'W').sort((a, b) => ((b.load && b.load.v) || 0) - ((a.load && a.load.v) || 0))[0]; return (x.name || (WLP_EX[x.ex_id] || {}).name || '') + (best ? ' ' + WLP_FREE.setText(best) : '') }).join(' · ');
    return `<div class="fb" style="flex-direction:column;gap:4px"><div class="row" style="justify-content:space-between;align-items:flex-start"><button style="flex:1;text-align:left;background:none;border:0;padding:0;min-height:48px" data-a="ppRead" data-v="${l.id}"><span style="font-size:14px"><b>${l.kind === 'OT' ? 'OT' : 'PT'}${l.seq ? ' ' + l.seq + '회' : ''}</b> · ${ppMD(l.day)} ${l.start_min != null ? schHM(l.start_min) : ''} ${l.status !== '완료' ? `<span class="tag" style="background:#F3F4F6;color:#6B6155">${l.status}</span>` : ''}<br><span class="sub">${lsEsc(exs) || '운동 기록 없음'}${rws.some(r => r.type === 'ex') ? ' · ' + ppLineStat(l) : ''}</span></span></button>
      <button class="link" style="font-size:12px;min-height:44px" data-a="ppRelink" data-v="${l.id}">다른 사람이에요</button></div>
      ${rl === l.id ? `<div class="row wrapx">${others.slice(0, 8).map(o => `<button class="chip" style="min-height:44px" data-a="ppRelinkTo" data-v="${l.id}|${lsEsc(o.id)}">${lsEsc(o.name)}</button>`).join('')}<button class="chip on" style="min-height:44px" data-a="ppRelinkNew" data-v="${l.id}">새 회원</button></div>` : ''}</div>`;
  }).join('') : `<p class="sub">${pp.lessons === null ? '불러오는 중…' : '아직 수업 기록이 없어요'}</p>`;
  return bar + `<div class="card"><p class="h">수업 기록 <span class="sub">(누르면 그날 일지를 볼 수 있어요)</span></p>${rows}</div>`;
}
/* 수행능력 변화: 서버 계산(wlp_person_progress)을 쓰고, 시험 모드에서는 calc.js 로 계산해요 */
async function ppLoadProg(mode) {
  const pp = PP(), pid = pp.sel; pp.progs = pp.progs || {};
  if (pp.progs[mode] && pp.progs[mode].pid === pid) return;
  pp.progs[mode] = { pid, wait: true };
  if (DEMO || !sb) { const hh = lsDemoHist().map(h => Object.assign({}, h)); pp.progs[mode] = Object.assign({ pid }, WLP_CALC.progress(hh, mode, schToday()), { units: typeof tmDemoUnits === 'function' ? tmDemoUnits(hh) : [] }) }
  else { const r = await sb.rpc('wlp_person_progress', { p_person: pid, p_mode: mode }); pp.progs[mode] = r.error ? { pid, err: r.error.message } : Object.assign({ pid }, r.data) }
  render();
}
function ppProgGet(mode) { const d = (PP().progs || {})[mode]; if (!d || d.pid !== PP().sel) { setTimeout(() => ppLoadProg(mode), 0); return null } return d.wait ? null : d }
function ppSpark(series) {
  const a = (series || []).filter(q => q.e1rm != null).map(q => +q.e1rm); if (a.length < 2) return '';
  const W = 280, H = 56, mn = Math.min.apply(null, a), mx = Math.max.apply(null, a), rg = mx - mn || 1, st = W / (a.length - 1);
  const pts = a.map((v, i) => [Math.round(i * st), Math.round(H - 6 - (v - mn) / rg * (H - 14))]);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:56px" role="img" aria-label="회차별 추정 최대 무게"><polyline fill="none" stroke="#B45309" stroke-width="2.5" points="${pts.map(q => q.join(',')).join(' ')}"/>${pts.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="3" fill="#B45309"/>`).join('')}</svg>`;
}
const ppArrow = (a, b) => (a == null || b == null ? '' : Math.round(b) > Math.round(a) ? ` <b style="color:#1F6F5C">▲ ${Math.round(b - a)}</b>` : Math.round(b) < Math.round(a) ? ` <span style="color:#6B6155">▼ ${Math.round(a - b)}</span>` : '');
function ppProgHtml(p) {
  const pp = PP(), mode = pp.mode || 'last4';
  const chips = `<div class="row" style="gap:5px;overflow-x:auto">${PP_MODES.map(([k, n]) => `<button class="chip${mode === k ? ' on' : ''}" style="flex:none;min-height:48px" data-a="ppMode" data-v="${k}">${n}</button>`).join('')}</div>`;
  const d = ppProgGet(mode); if (!d) return `<div class="card">${chips}<p class="sub">불러오는 중…</p></div>`;
  if (d.err) return `<div class="card">${chips}<p class="sub">${lsEsc(d.err)}</p></div>`;
  if ((!d.ex || !d.ex.length) && !(d.units && d.units.length)) return `<div class="card">${chips}<p class="sub">이 기간에 완료한 수업 기록이 없어요</p></div>`;
  const cards = (d.ex || []).map(e => `<div class="card" style="gap:6px"><div class="row" style="justify-content:space-between;align-items:baseline"><b style="font-size:16px">${lsEsc(e.ex_name || (WLP_EX[e.ex_id] || {}).name || '')}</b><span class="sub">${e.times}회 함</span></div>
    <div style="font-size:15px">추정 최대 무게 <b>${ppF(Math.round(e.first_e1rm))}</b> → <b>${ppF(Math.round(e.last_e1rm))}</b> kg${ppArrow(e.first_e1rm, e.last_e1rm)}</div>
    ${ppSpark(e.series)}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">${[['최고 무게', e.best_w != null ? ppF(e.best_w) + 'kg × ' + e.best_w_reps : '-'], ['총 볼륨', Math.round(e.total_volume || 0).toLocaleString() + 'kg'], ['평균 힘든 정도', ppF(e.avg_rpe)], ['평균 자신감', ppF(e.avg_se)]].map(q => `<div class="pill"><b>${q[0]}</b>${q[1]}</div>`).join('')}</div>
    ${e.first_feel || e.last_feel ? `<span class="sub" style="font-size:13px">느낌 ${lsEsc(e.first_feel || '-')} → ${lsEsc(e.last_feel || '-')}</span>` : ''}</div>`).join('');
  return `<div class="card">${chips}<p class="sub">${d.lessons.length}번의 수업 기준 · 숫자는 반올림했어요</p></div>${cards}${typeof tmUnitsHtml === 'function' ? tmUnitsHtml(d) : ''}`;
}
function ppPrHtml(p) {
  const d = ppProgGet('all'); if (!d) return `<div class="card"><p class="sub">불러오는 중…</p></div>`;
  const list = (d.prs || []).slice().sort((a, b) => (b.day || '').localeCompare(a.day || ''));
  if (!list.length) return `<div class="card"><p class="sub">아직 기록 돌파가 없어요. 같은 운동을 두 번 이상 하면 비교해서 표시해요.</p></div>`;
  return `<div class="card"><p class="h">기록 돌파 ${list.reduce((a, x) => a + x.pr.length, 0)}번</p>${list.map(x => x.pr.map(k => `<div class="fb" style="align-items:center"><span style="font-size:14px">🏅 <b>${lsEsc(x.ex_name || (WLP_EX[x.ex_id] || {}).name || '')}</b><br><span class="sub" style="font-size:13px">${lsEsc(k.text)}</span></span><span class="sub">${ppMD(x.day)}</span></div>`).join('')).join('')}</div>`;
}
/* 그날 수업일지 읽기 화면 (고치기 버튼은 따로) */
function vLessonRead(l, p) {
  const mine = l.staff_id == null || l.staff_id === lsMe();
  const exs = WLP_FREE.rowsOf(l).map(x => {
    if (x.type === 'text') return `<div class="card" style="gap:4px"><span style="font-size:15px">${lsEsc(x.text)}</span></div>`;
    const z = lsZone(x.pd, x.se, lsMaxVas(x));
    return `<div class="card" style="gap:4px"><b style="font-size:16px">${lsEsc(x.name || (WLP_EX[x.ex_id] || {}).name)}</b>
      ${(x.sets || []).map(s => `<div style="font-size:15px;${s.done ? '' : 'color:#9CA3AF'}">${LS_TLAB[s.t] || '본'} · ${lsEsc(WLP_FREE.setText(s, ' × ') || '-')}${s.done ? ' ✓' : ''}${s.rpe != null ? ` · 힘든 정도 ${s.rpe}` : ''}${s.vas != null ? ` · 통증 ${s.vas}` : ''}</div>`).join('')}
      <span class="sub">${[x.feel, x.pd != null ? '기술 난이도 ' + x.pd : '', x.se != null ? '자신감 ' + x.se : ''].filter(Boolean).join(' · ')}</span>${z ? `<span style="color:${z.c};font-weight:800;font-size:13px">${z.n}</span>` : ''}</div>`;
  }).join('');
  const note = [['메모', l.memo], ['과제', l.hw], ['다음 목표', l.goal], ['특이사항', l.special], ['다음 수업 주제', l.next_topic]].filter(q => q[1]).map(q => `<p style="margin:0;font-size:14px;line-height:1.6"><b>${q[0]}</b> ${lsEsc(q[1])}</p>`).join('');
  return `<button class="link" style="align-self:flex-start;min-height:48px;font-size:15px" data-a="ppReadBack">◀ ${lsEsc(p.name)} 카드</button>
  <div class="card warm"><b style="font-size:18px">${lsEsc(p.name)} · ${l.kind === 'OT' ? 'OT' : 'PT'}${l.seq ? ' ' + l.seq + '회' : ''}</b><span class="sub" style="font-size:13px">${ppMD(l.day)} ${l.start_min != null ? schHM(l.start_min) : ''} · ${l.status}</span>
    ${mine ? `<button class="btn" style="min-height:48px" data-a="ppEditLesson" data-v="${l.id}">이 일지 고치기</button>` : '<span class="sub">다른 선생님의 수업이라 읽기만 가능해요</span>'}</div>
  ${exs || '<div class="card"><p class="sub">운동 기록이 없어요</p></div>'}${note ? `<div class="card">${note}</div>` : ''}`;
}
Object.assign(PP_A, {
  ppTab: (b, v) => { PP().tab = v; render() },
  ppMode: (b, v) => { PP().mode = v; render() },
  ppRead: (b, v) => { PP().read = +v; render(); window.scrollTo(0, 0) },
  ppReadBack: () => { PP().read = null; render() },
  ppEditLesson: async (b, v) => {
    const l = (PP().lessons || []).find(x => x.id === +v); if (!l) return;
    const sc = SC_(); S.tr.tab = 'sched'; sc.day = l.day; sc.loaded = null; sc.open = null; sc.add = null; PP().read = null;
    await schLoad(false);
    if (!sc.items.some(i => i.id === l.schedule_id)) { toast('그날 스케줄 칸을 찾을 수 없어요'); return }
    await lsOpen(l.schedule_id);
  }
});
