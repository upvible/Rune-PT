/* 무브먼트 노트 (회원중심 노트) — 수업일지 본문을 목차 9개 + 팝업으로 바꿔 보여줘요.
   노트 방식이 '회원중심'(wlp_people.note_mode = 'member')인 회원의 수업일지에서만 켜져요. 운동중심 회원은 아무것도 달라지지 않아요.
   운동·세트는 기존 클래식 노트(L.slots)에 그대로 저장돼서 룬PT·타임세이버와 공유돼요. 노트 내용(mv)·에피소드는 wlp-schema-20/21.sql 이 맡아요.
   필요: movement-core.js(WLP_MV) · lesson.js(LS, LS_A, lsR, lsSave, lsEsc, lsPick, lsPickSheet, vLsSlot, lsFresh, lsSetsFrom) · freeui.js(frSync, frClassicFree, frRebuild) · index.html(sb, DEMO, toast) */
const MV_TITLES = ['', '오늘 상태', '지난 에피소드', '에피소드 칼럼 & 네이밍', '오늘목표', '오늘의 운동', '오늘의 대본', '다음주 이어가기', '타임세이버 제출', '다음 수업 직전 리포트'];
const MV_HEADS = { 1: '시작 · 오늘 방향 설정', 4: '본편 · 오늘의 드라마', 7: '다음화 예고', 9: '다음 수업 직전' };
const mvOn = L => !!(L && L.person && L.person.note_mode === 'member' && L.mv);
const mvUI = () => { const o = LS(); return o.mvui || (o.mvui = { sh: null }) };
const mvE = x => lsEsc(x);
const mvIc = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const MV_I = { chev: '<path d="m9 18 6-6-6-6"/>', search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>', x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', plus: '<path d="M5 12h14"/><path d="M12 5v14"/>' };
const mvSlotOf = (L, it) => (it.slot != null && L.slots[it.slot] && it.exId && L.slots[it.slot].id === it.exId) ? it.slot : null;

/* 노트 열기: 회원중심 회원이면 mv 를 만들고 에피소드 목록을 불러와요 */
async function mvLoad(L, les, person, hist) {
  if (!person || person.note_mode !== 'member') { L.mv = null; return }
  const o = LS(), last = (hist || []).find(h => h.mv);
  L.mv = les && les.mv ? JSON.parse(JSON.stringify(les.mv)) : WLP_MV.fresh(last && last.mv);
  if (L.mode === 'free') { L.mode = 'classic'; frRebuild(L) }
  let eps = [];
  if (!DEMO && sb) { try { const r = await sb.from('wlp_episodes').select('*').eq('person_id', person.id).order('no', { ascending: false }); if (!r.error) eps = r.data || [] } catch (e) { } }
  else eps = (S.demoEps && S.demoEps[person.id]) || [];
  o.mvEps = eps;
  if (!L.mv.ep) {
    const pe = last && last.episode_id && eps.find(e => e.id === last.episode_id);
    L.mv.ep = pe ? { id: pe.id, no: pe.no, name: pe.name, mode: 'cont' } : { id: null, no: mvNextNo(), name: '', mode: 'new' };
  }
  mvSync(L);
}
const mvNextNo = () => ((LS().mvEps || []).reduce((m, e) => Math.max(m, e.no), 0) + 1);
const mvPayload = L => (mvOn(L) ? L.mv : undefined);

/* 쓰는 안의 운동만 클래식 노트 칸(L.slots)에 둬요 */
function mvSync(L) {
  const o = LS(), mv = L.mv, taken = () => new Set(mv.items.map(x => mvSlotOf(L, x)).filter(x => x != null));
  mv.items.forEach(it => {
    const have = mvSlotOf(L, it), want = !!(it.exId && WLP_MV.included(mv, it));
    if (want && have == null) {
      const used = taken(), free = L.slots.findIndex((x, i) => !x && !used.has(i));
      if (free < 0) { toast('운동 칸 6개가 다 찼어요'); return }
      L.slots[free] = lsFresh({ id: it.exId, name: it.name, sets: lsSetsFrom(o.prev && o.prev[it.exId]) }); it.slot = free;
    } else if (!want && have != null) {
      if (!lsAnyDone(L.slots[have])) L.slots[have] = null;
      it.slot = null;
    }
  });
}
const mvChanged = () => { const L = LS().L; mvSync(L); lsSave(); lsR() };

/* ---------- 화면 ---------- */
function mvSummary(n, L) {
  const mv = L.mv, ep = mv.ep;
  return ({
    1: mv.cond ? '컨디션 ' + WLP_MV.condLabel(mv.cond) : '아직 안 물었어요',
    2: (LS().mvEps || []).length ? WLP_MV.epLabel(WLP_MV.visibleEps(LS().mvEps)[0]) : '첫 에피소드예요',
    3: WLP_MV.epLabel(ep) + ' · 운동 ' + WLP_MV.activeItems(mv).length + '개',
    4: mv.chal.filter(c => c.name).map(c => c.name + ' ' + c.lv).join(' · ') || '도전을 적어 주세요',
    5: L.slots.filter(Boolean).length + '종목 · ' + L.slots.filter(Boolean).reduce((a, x) => a + x.sets.filter(s => s.done).length, 0) + '세트 완료',
    6: '장면 ' + WLP_MV.script(mv).length + '개',
    7: '과제 ' + WLP_MV.homework(mv).length + '개',
    8: WLP_MV.challengeResult(mv) || '결과를 적어 주세요',
    9: WLP_MV.epLabel(ep)
  })[n];
}
function mvHome() {
  const L = LS().L, rows = [];
  for (let n = 1; n <= 9; n++) {
    if (MV_HEADS[n]) rows.push(`<div class="sub" style="font-weight:800;margin-top:6px">${MV_HEADS[n]}</div>`);
    rows.push(`<button class="card" style="flex-direction:row;align-items:center;gap:12px;min-height:60px;text-align:left" data-a="mvOpen" data-v="${n}"><span class="tag" style="min-width:28px;text-align:center">${n}</span><span style="flex:1;min-width:0"><b style="font-size:15px">${MV_TITLES[n]}</b><br><span class="sub" style="font-size:13px">${mvE(mvSummary(n, L))}</span></span>${mvIc(MV_I.chev)}</button>`);
  }
  return rows.join('');
}
const mvChips = (list, cur, act, extra) => list.map(([k, n]) => `<button class="chip${cur === k ? ' on' : ''}" style="min-height:48px;padding:0 14px" data-a="${act}" data-v="${k}"${extra || ''}>${n}</button>`).join('');
function mvSheetBody(n, L) {
  const mv = L.mv, o = LS(), W = WLP_MV;
  if (n === 1) return `<div class="row wrapx">${mvChips(W.COND, mv.cond, 'mvCond')}</div><label class="l">한 줄 메모</label><textarea data-mv="condMemo" rows="2" style="font-size:15px">${mvE(mv.condMemo)}</textarea>`;
  if (n === 2) {
    const eps = W.visibleEps(o.mvEps);
    return (eps.length ? eps.map(e => `<div class="card" style="gap:6px"><input data-mv="epRename" data-id="${e.id}" type="text" maxlength="40" value="${mvE(e.name)}" aria-label="에피소드 이름" style="font-size:15px"><div class="row" style="justify-content:space-between"><b class="sub">ep${e.no}</b><button class="btn" style="min-height:44px" data-a="mvEpUse" data-v="${e.id}">이어서 하기</button></div></div>`).join('') : '<p class="sub">아직 저장된 에피소드가 없어요</p>') + `<p class="sub">${eps.length}/${W.MAX_EP} · 5개를 넘으면 가장 오래된 에피소드가 목록에서 숨겨져요</p>`;
  }
  if (n === 3) return mvColumns(L);
  if (n === 4) return mv.chal.map((c, i) => `<div class="card" style="gap:8px"><input data-mv="chalName" data-i="${i}" type="text" maxlength="20" placeholder="도전 이름 (예: 스쿼트)" value="${mvE(c.name)}" style="font-size:16px" aria-label="도전 이름"><div class="row wrapx" style="gap:6px">${W.LV.map(lv => `<button class="chip${c.lv === lv ? ' on' : ''}" style="min-height:44px;padding:0 12px" data-a="mvLv" data-v="${i}.${lv}">${lv}</button>`).join('')}</div>
    <span class="sub">제안 · ${mvSuggest(i)}</span></div>`).join('') + (mv.chal.length < W.MAX_CH ? `<button class="btn ghost" style="min-height:48px" data-a="mvAddChal">${mvIc(MV_I.plus)} 도전 추가</button>` : '');
  if (n === 5) return L.slots.map((x, i) => vLsSlot(x, i)).join('') + (typeof frClassicFree === 'function' ? frClassicFree() : '');
  if (n === 6) return W.script(mv).map(s => `<div class="card" style="gap:4px"><b>${mvE(s.title)} <span class="tag">${s.lv}</span></b><span style="font-size:15px">${mvE(s.text)}</span></div>`).join('') || '<p class="sub">도전을 먼저 적어 주세요</p>';
  if (n === 7) {
    const hw = W.homework(mv);
    return `<label class="l">오늘 과제 (최대 3개)</label>` + [0, 1, 2].map(i => `<input data-mv="hw" data-i="${i}" type="text" maxlength="60" value="${mvE(hw[i] || '')}" style="font-size:15px" aria-label="과제 ${i + 1}">`).join('')
      + `<label class="l">다음 수업 도전</label><input data-mv="nextName" type="text" maxlength="30" placeholder="종목" value="${mvE(mv.next.name)}" style="font-size:15px" aria-label="다음 도전 종목"><input data-mv="nextGoal" type="text" maxlength="30" placeholder="목표 (예: 8kg×12)" value="${mvE(mv.next.goal)}" style="font-size:15px" aria-label="다음 도전 목표">`;
  }
  if (n === 8) return mv.chal.filter(c => c.name).map((c, i) => `<div class="card" style="gap:6px"><b>${mvE(c.name)}</b><div class="row wrapx">${W.RES.map(([k, t]) => `<button class="chip${c.res === k ? ' on' : ''}" style="min-height:48px;padding:0 14px" data-a="mvRes" data-v="${i}.${k}">${t}</button>`).join('')}</div></div>`).join('')
    + `<label class="l">회원 만족도</label><div class="row wrapx">${[1, 2, 3, 4, 5].map(v => `<button class="chip${mv.sat === v ? ' on' : ''}" style="min-height:48px;min-width:48px;padding:0" data-a="mvSat" data-v="${v}">${v}</button>`).join('')}</div>`
    + `<label class="l">납득</label><div class="row wrapx">${W.ACC.map(a => `<button class="chip${mv.acc === a ? ' on' : ''}" style="min-height:48px;padding:0 14px" data-a="mvAcc" data-v="${a}">${a}</button>`).join('')}</div>`
    + `<div class="card" style="gap:4px"><b>${mvE(WLP_MV.epLabel(mv.ep))}</b><span class="sub">과제 ${W.homework(mv).length}개 · ${mvE(W.nextChallenge(mv)) || '다음 도전 미정'}</span></div>`
    + `<button class="btn" style="min-height:56px;font-size:17px;background:var(--ok)" data-a="mvDone">${L.status === '완료' ? '수업 완료됨 ✓ (다시 저장)' : '에피소드 확정 · 수업 완료'}</button>`;
  if (n === 9) {
    const r = W.report(mv, mv.ep);
    return `<div class="card" style="gap:6px"><b style="font-size:17px">${mvE(r.title)}</b>${r.scenes.map(s => `<span>${mvE(s)}</span>`).join('')}<span class="sub">${mvE(r.reaction.join(' · '))}</span></div>`
      + `<div class="card" style="gap:4px"><b>이번 주 과제</b>${r.hw.map(h => `<span>${mvE(h)}</span>`).join('') || '<span class="sub">없음</span>'}<b style="margin-top:6px">다음 회 예고</b><span>${mvE(r.next) || '미정'}</span></div>`;
  }
  return '';
}
const mvSuggest = i => { const L = LS().L, last = (LS().hist || []).find(h => h.mv && h.mv.chal), pc = last && last.mv.chal.find(c => c.name && c.name === L.mv.chal[i].name); return WLP_MV.suggest(pc && pc.res, L.mv.cond) };
/* 3번: 도전마다 안(안정·도전·전환) 선택 + 운동 고르기, 맨 아래에 에피소드 이름짓기 */
function mvColumns(L) {
  const mv = L.mv, W = WLP_MV, o = LS(), ep = mv.ep;
  const per = mv.chal.map((c, ci) => c.name ? `<div class="card" style="gap:8px"><b>${mvE(c.name)} <span class="tag">${c.lv}</span></b>
    ${[1, 2, 3].map(role => { const its = mv.items.map((it, ii) => [it, ii]).filter(([it]) => it.ci === ci && it.role === role);
      return `<div style="border-top:1px solid var(--ln,#E5DCCB);padding-top:8px"><div class="row" style="justify-content:space-between"><label class="row" style="gap:8px;min-height:44px"><input type="checkbox" data-a="mvRole" data-v="${ci}.${role}" ${c.roles[role] ? 'checked' : ''} style="width:22px;height:22px"><b>${W.ROLE[role]}안</b></label>
        ${its.length < 3 ? `<button class="mini" style="min-height:44px" data-a="mvAddItem" data-v="${ci}.${role}">${mvIc(MV_I.plus)} 칸 추가</button>` : ''}</div>
        ${its.map(([it, ii]) => `<div class="row" style="gap:6px;align-items:center"><input data-mv="itemLabel" data-i="${ii}" type="text" maxlength="10" value="${mvE(it.label)}" aria-label="칸 이름" style="width:84px;font-size:14px"><button class="chip" style="flex:1;min-height:48px;justify-content:flex-start" data-a="mvPickItem" data-v="${ii}">${mvIc(MV_I.search)} ${mvE(it.name || '종목 검색')}</button><button class="link" style="min-width:44px;min-height:48px" data-a="mvDelItem" data-v="${ii}" aria-label="칸 지우기">${mvIc(MV_I.x)}</button></div>`).join('')}</div>`; }).join('')}</div>` : '').join('');
  const known = (o.mvEps || []).length, names = mv.chal.filter(c => c.name).slice(0, 2).map(c => c.name);
  const naming = `<div class="card" style="gap:8px"><b>에피소드 이름짓기</b><div class="row wrapx"><button class="chip${ep.mode === 'new' ? ' on' : ''}" style="min-height:48px;padding:0 14px" data-a="mvEpMode" data-v="new">새 에피소드</button>${known ? `<button class="chip${ep.mode === 'cont' ? ' on' : ''}" style="min-height:48px;padding:0 14px" data-a="mvEpMode" data-v="cont">이어서</button>` : ''}</div>
    <b style="color:var(--ac2)">${mvE(W.epLabel(ep))}</b><input data-mv="epName" type="text" maxlength="40" placeholder="예: 스쿼트와 왼쪽발목" value="${mvE(ep.name)}" style="font-size:16px" aria-label="에피소드 이름">
    <div class="row wrapx">${names.length === 2 ? `<button class="chip" style="min-height:44px" data-a="mvEpSuggest">${mvE(names.join('와 '))}</button>` : ''}</div></div>`;
  return per + (per ? '' : '<p class="sub">4번에서 도전을 먼저 적어 주세요</p>') + naming;
}
function mvView() {
  const o = LS(), L = o.L, ui = mvUI(); if (L.mode !== 'free') frSync(L);
  const sh = ui.sh ? `<div class="winbg" data-a="mvClose"><div class="winpop" data-a="mvStay"><div class="row" style="justify-content:space-between;align-items:center"><p class="h" style="font-size:17px">${ui.sh}. ${MV_TITLES[ui.sh]}</p><button class="link" style="min-width:48px;min-height:48px" data-a="mvClose" aria-label="닫기">${mvIc(MV_I.x)}</button></div>
    ${mvSheetBody(ui.sh, L)}<div class="row" style="gap:8px"><button class="btn ghost" style="flex:1;min-height:52px" data-a="mvClose">닫기</button>${ui.sh < 9 ? `<button class="btn" style="flex:1;min-height:52px" data-a="mvOpen" data-v="${ui.sh + 1}">다음 · ${MV_TITLES[ui.sh + 1]}</button>` : ''}</div></div></div>` : '';
  return `<div style="display:flex;flex-direction:column;gap:8px">${mvHome()}</div>${sh}${o.pick ? lsPickSheet() : ''}`;
}

/* ---------- 동작 ---------- */
const mvL = () => LS().L;
const MV_A = {
  mvStay: () => { },
  mvOpen: (b, v) => { mvUI().sh = +v; lsR() },
  mvClose: () => { mvUI().sh = null; lsR() },
  mvCond: (b, v) => { const mv = mvL().mv; mv.cond = mv.cond === v ? null : v; lsSave(); lsR() },
  mvLv: (b, v) => { const [i, lv] = v.split('.'), c = mvL().mv.chal[+i]; c.lv = lv; c.roles = WLP_MV.defRoles(lv); mvChanged() },
  mvAddChal: () => { const mv = mvL().mv; if (mv.chal.length < WLP_MV.MAX_CH) { mv.chal.push(WLP_MV.newChal('', '유지')); lsSave(); lsR() } },
  mvRole: (b, v) => { const [ci, role] = v.split('.'), c = mvL().mv.chal[+ci]; c.roles[role] = !c.roles[role]; mvChanged() },
  mvAddItem: (b, v) => { const [ci, role] = v.split('.'), mv = mvL().mv; if (mv.items.length >= WLP_MV.MAX_ITEMS) { toast('운동은 6개까지예요'); return } mv.items.push({ ci: +ci, role: +role, label: ({ 1: '동작학습', 2: '메인', 3: '탐색' })[role], exId: null, name: '', slot: null }); lsSave(); lsR() },
  mvDelItem: (b, v) => { const L = mvL(), it = L.mv.items[+v]; if (!it) return; const s = mvSlotOf(L, it); if (s != null && !lsAnyDone(L.slots[s])) L.slots[s] = null; L.mv.items.splice(+v, 1); lsSave(); lsR() },
  mvPickItem: (b, v) => {
    const o = LS(), L = o.L, it = L.mv.items[+v]; if (!it) return;
    let s = mvSlotOf(L, it);
    if (s == null) { const used = new Set(L.mv.items.map(x => mvSlotOf(L, x)).filter(x => x != null)); s = L.slots.findIndex((x, i) => !x && !used.has(i)); if (s < 0) { toast('운동 칸 6개가 다 찼어요'); return } }
    o.mvPick = +v; LS_A.lsPick(null, String(s));
  },
  mvEpMode: (b, v) => { const mv = mvL().mv, eps = WLP_MV.visibleEps(LS().mvEps); if (v === 'cont' && eps[0]) mv.ep = { id: eps[0].id, no: eps[0].no, name: eps[0].name, mode: 'cont' }; else if (v === 'new') mv.ep = { id: null, no: mvNextNo(), name: mv.ep.mode === 'new' ? mv.ep.name : '', mode: 'new' }; lsSave(); lsR() },
  mvEpSuggest: () => { const mv = mvL().mv; mv.ep.name = mv.chal.filter(c => c.name).slice(0, 2).map(c => c.name).join('와 '); lsSave(); lsR() },
  mvEpUse: (b, v) => {
    const L = mvL(), mv = L.mv, e = (LS().mvEps || []).find(x => String(x.id) === String(v)); if (!e) return;
    const lastL = (LS().hist || []).find(h => h.episode_id === e.id && h.mv), f = WLP_MV.fresh(lastL && lastL.mv);
    mv.ep = { id: e.id, no: e.no, name: e.name, mode: 'cont' }; mv.chal = f.chal; mv.next = f.next; mvSync(L); lsSave(); mvUI().sh = 3; lsR();
  },
  mvRes: (b, v) => { const [i, k] = v.split('.'), c = mvL().mv.chal.filter(c => c.name)[+i]; if (c) { c.res = c.res === k ? null : k; lsSave(); lsR() } },
  mvSat: (b, v) => { const mv = mvL().mv; mv.sat = mv.sat === +v ? null : +v; lsSave(); lsR() },
  mvAcc: (b, v) => { const mv = mvL().mv; mv.acc = mv.acc === v ? null : v; lsSave(); lsR() },
  mvDone: async () => { await mvFinish() }
};
Object.assign(LS_A, MV_A);
/* 운동 고르기가 끝나면 그 칸을 도전의 칸에 묶어요 / 닫으면 묶기 취소 */
{
  const pickEx = LS_A.lsPickEx, pickClose = LS_A.lsPickClose;
  LS_A.lsPickEx = (b, v) => {
    const o = LS(), mi = o.mvPick, slot = o.pick && o.pick.slot; o.mvPick = null; pickEx(b, v);
    if (mi != null && o.L && o.L.mv && o.L.mv.items[mi]) { const it = o.L.mv.items[mi], e = WLP_EX[v]; if (e) { it.exId = e.id; it.name = e.name; it.slot = slot; lsSave(); lsR() } }
  };
  LS_A.lsPickClose = () => { LS().mvPick = null; pickClose() };
}
document.addEventListener('input', e => {
  const d = e.target && e.target.dataset; if (!d || !d.mv || !S.ls || !S.ls.L || !S.ls.L.mv) return;
  const mv = S.ls.L.mv, v = e.target.value; S._lsInputAt = Date.now();
  if (d.mv === 'condMemo') mv.condMemo = v;
  else if (d.mv === 'chalName') mv.chal[+d.i].name = v;
  else if (d.mv === 'itemLabel') mv.items[+d.i].label = v;
  else if (d.mv === 'epName') mv.ep.name = v;
  else if (d.mv === 'nextName') mv.next.name = v;
  else if (d.mv === 'nextGoal') mv.next.goal = v;
  else if (d.mv === 'hw') { if (!Array.isArray(mv.hw)) mv.hw = [0, 1, 2].map(i => WLP_MV.homework(mv)[i] || ''); mv.hw[+d.i] = v }
  else if (d.mv === 'epRename') return;
  lsSave();
});
document.addEventListener('change', async e => {   // 지난 에피소드 이름 고치기 (확정 뒤에도 언제든)
  const d = e.target && e.target.dataset; if (!d || d.mv !== 'epRename' || !S.ls) return;
  const o = S.ls, ep = (o.mvEps || []).find(x => String(x.id) === String(d.id)); if (!ep) return;
  const name = e.target.value.trim().slice(0, 40); ep.name = name;
  if (o.L && o.L.mv && o.L.mv.ep && o.L.mv.ep.id === ep.id) o.L.mv.ep.name = name;
  if (!DEMO && sb) { const r = await sb.from('wlp_episodes').update({ name, updated_at: new Date().toISOString() }).eq('id', ep.id); if (r.error) toast('이름을 저장하지 못했어요'); else toast('이름을 고쳤어요') }
  lsSave();
});

/* 제출: 에피소드 만들기·확정 → 서명 칸 글 채우기 → 수업 완료 */
async function mvEnsureEp(L) {
  const mv = L.mv, ep = mv.ep, name = (ep.name || '').trim();
  if (!ep.id) {
    if (DEMO || !sb) { ep.id = Date.now(); (S.demoEps = S.demoEps || {}); (S.demoEps[L.person.id] = S.demoEps[L.person.id] || []).unshift({ id: ep.id, no: ep.no, name, confirmed: true, hidden: false }); LS().mvEps = S.demoEps[L.person.id]; return }
    const r = await sb.rpc('wlp_episode_create', { p_person: L.person.id, p_name: name });
    if (r.error) throw r.error;
    ep.id = r.data.id; ep.no = r.data.no; LS().mvEps = [r.data].concat(LS().mvEps || []);
  }
  if (!DEMO && sb) await sb.from('wlp_episodes').update({ name, confirmed: true, updated_at: new Date().toISOString() }).eq('id', ep.id);
}
function mvFill(L) {
  const mv = L.mv, W = WLP_MV;
  L.hw = W.homework(mv).join('\n'); L.goal = W.nextChallenge(mv); L.special = W.special(mv);
  if (mv.condMemo && !L.memo) L.memo = mv.condMemo;
}
async function mvFinish() {
  const o = LS(), L = o.L;
  if (!(L.mv.ep.name || '').trim() && !confirm('에피소드 이름이 비어 있어요. 그래도 확정할까요?')) { mvUI().sh = 3; lsR(); return }
  try { await mvEnsureEp(L) } catch (e) { toast('에피소드를 저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 50)); return }
  mvFill(L); mvUI().sh = null; lsSave(true); lsR();
  await LS_A.lsDone();
}
