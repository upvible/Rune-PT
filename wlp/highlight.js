/* WLP 이전 수업 하이라이트 카드 · ☆ 별표 · 지난 과제 확인
   수업일지를 열면 지난 수업(1회 또는 3회)에서 중요한 것만 자동으로 뽑아 위에 보여 줘요. 새로 적을 것은 없어요.
   서버: wlp_lesson_highlights (wlp-schema-9b.sql). 서버에 아직 없으면 카드를 그냥 숨겨요.
   필요: lesson.js · freeui.js(FR_IC, frIc, frStarred, frSync, frRebuild …) */

const HL_PREF = 'wlp-hl', HL_FOLD = 'wlp-hl-fold', HL_MAX = 6;
const hlPrefs = () => { try { const p = JSON.parse(localStorage.getItem(HL_PREF) || '{}'); return { on: p.on !== false, n: p.n === 3 ? 3 : 1 } } catch (e) { return { on: true, n: 1 } } };
const hlSetPrefs = p => { try { localStorage.setItem(HL_PREF, JSON.stringify(p)) } catch (e) { } };
const hlFolds = () => { try { return JSON.parse(localStorage.getItem(HL_FOLD) || '{}') } catch (e) { return {} } };
Object.assign(FR_IC, {
  warn: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  goal: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  hw: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>',
  pr: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-1.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98 1.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>',
  feel: '<circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><path d="M9 9h.01"/><path d="M15 9h.01"/>',
  flow: '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',
  tune: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>'
});
const HL_COL = { warn: '#B91C1C', star: '#D97706', goal: '#1D4ED8', hw: '#7C3D06', pr: '#166534', feel: '#6B6155', flow: '#1F6F5C' };

/* 이 수업 바로 직전까지만 보도록 기준 시각(한국 시간) */
function hlBefore(it) {
  const d = it.day || SC_().day, ms = new Date(d + 'T00:00:00+09:00').getTime() + (it.start_min || 0) * 60000;
  return new Date(ms).toISOString();
}
/* 시험 모드·서버 오류 대비: 가진 기록(hist)에서 직접 뽑기 */
function hlLocal(hist, n) {
  const ls = (hist || []).filter(h => ['완료', '예정'].includes(h.status)).slice(0, n), items = [];
  if (!ls.length) return { first: true, n: 0, warn: 0, items: [], lessons: [] };
  ls.forEach(h => {
    const rows = WLP_FREE.rowsOf(h);
    rows.forEach(r => { if (r.type !== 'ex') return; const mv = (r.sets || []).reduce((a, s) => (s.vas != null && s.done && (a == null || s.vas > a) ? s.vas : a), null); if (mv != null && mv >= 4) items.push({ k: 'warn', text: '통증 ' + mv + ' · ' + (r.name || '운동'), day: h.day, lesson_id: h.id, ex: { row_id: r.id, name: r.name, ex_id: r.ex_id } }) });
    if (h.special) items.push({ k: 'warn', text: '특이사항 · ' + h.special, day: h.day, lesson_id: h.id });
  });
  const warn = items.length;
  ls.forEach(h => {
    const rows = WLP_FREE.rowsOf(h);
    (h.stars || []).forEach(s => {
      const r = rows.find(x => x.id === s.row_id);
      if (s.field) items.push({ k: 'star', text: ({ memo: '메모', hw: '과제', goal: '다음 목표', special: '특이사항' }[s.field] || '') + ' · ' + (h[s.field] || ''), day: h.day, lesson_id: h.id });
      else if (r) items.push({ k: 'star', text: r.type === 'text' ? r.text : WLP_FREE.rowText(r), day: h.day, lesson_id: h.id, ex: r.type === 'ex' ? { row_id: r.id, name: r.name, ex_id: r.ex_id } : null });
    });
  });
  ls.forEach(h => { if (h.goal) items.push({ k: 'goal', text: h.goal, day: h.day, lesson_id: h.id }) });
  ls.forEach(h => { if (h.hw) items.push({ k: 'hw', text: h.hw, day: h.day, lesson_id: h.id }) });
  const bad = [], good = [];
  ls.forEach(h => WLP_FREE.rowsOf(h).forEach(r => { if (r.type === 'ex' && r.feel === '꺼려져요') bad.push(r.name); if (r.type === 'ex' && r.feel === '좋아요') good.push(r.name) }));
  const uniq = a => a.filter((x, i) => x && a.indexOf(x) === i).join(', ');
  if (bad.length) items.push({ k: 'feel', text: '꺼려져요 · ' + uniq(bad) });
  if (good.length) items.push({ k: 'feel', text: '좋아요 · ' + uniq(good) });
  return { first: false, n: ls.length, warn, items, lessons: ls.map(h => ({ id: h.id, day: h.day, seq: h.seq, kind: h.kind })) };
}
async function hlFetch(person, it, hist, n) {
  if (DEMO || !sb) return hlLocal(hist, n);
  const r = await sb.rpc('wlp_lesson_highlights', { p_person: person.id, p_before: hlBefore(it), p_n: n });
  if (r.error) throw r.error;
  return r.data;
}
/* 수업일지를 열 때 · 회원을 바꿀 때 · 1회/3회를 바꿀 때 */
async function hlLoad() {
  const o = LS(), L = o.L; if (!L || !L.person) return;
  const pr = hlPrefs(); o.hl = { on: pr.on, n: pr.n, data: null, err: false, pid: L.person.id }; if (!pr.on) return;
  const sid = L.sid, pid = L.person.id;
  try {
    const d = await hlFetch(L.person, o.item, o.hist || [], pr.n);
    if (S.ls && S.ls.sid === sid && S.ls.hl && S.ls.hl.pid === pid) { S.ls.hl.data = d; if (!(S._lsInputAt && Date.now() - S._lsInputAt < 4000)) lsR() }
  } catch (e) { if (S.ls && S.ls.hl) S.ls.hl.err = true }
}

/* ---------- 카드 ---------- */
function vHlItem(it, i, o) {
  const c = HL_COL[it.k] || '#6B6155', ic = FR_IC[it.k === 'star' ? 'star' : it.k] ? it.k : 'flow';
  const day = it.day ? `<span class="sub" style="white-space:nowrap">${lsEsc(schLabel(it.day).replace(/ \(.\)/, ''))}</span>` : '';
  const again = it.ex && it.lesson_id ? `<button class="frmini" style="min-height:40px" data-a="hlAgain" data-v="${i}">오늘도 하기</button>` : '';
  const chips = it.k === 'hw' ? `<div class="row" style="gap:6px;margin-top:4px">${['했어요', '못 했어요'].map(t => `<button class="chip${o.L.hw_check === t ? ' on' : ''}" style="min-height:44px;flex:1" data-a="hlHw" data-v="${t}">${t}</button>`).join('')}</div>` : '';
  return `<div style="display:flex;flex-direction:column;gap:2px;padding:6px 0;border-top:1px solid #EFE7D6"><div style="display:flex;gap:8px;align-items:flex-start"><span style="color:${c};margin-top:2px">${frIc(ic, it.k === 'star')}</span><span style="flex:1;min-width:0;font-size:14px;line-height:1.5;word-break:keep-all${it.k === 'warn' ? ';font-weight:700;color:#991B1B' : ''}">${lsEsc(it.text)}</span>${day}${again}</div>${chips}</div>`;
}
function vHighlight() {
  const o = S.ls, L = o.L, h = o.hl; if (!L.person || !h) return '';
  const pr = hlPrefs();
  if (!pr.on) return `<div class="row" style="justify-content:flex-end"><button class="frmini" data-a="hlOn">${frIc('tune')} 이전 수업 켜기</button></div>`;
  if (!h.data || h.err) return '';
  const d = h.data, folded = !!hlFolds()[L.person.id], all = d.items || [], shown = o.hlAll ? all : all.slice(0, HL_MAX);
  const head = `<div class="row" style="justify-content:space-between;align-items:center"><button style="flex:1;text-align:left;background:none;border:0;min-height:48px;display:flex;align-items:center;gap:8px;font-size:15px;font-weight:900" data-a="hlFold"><span style="white-space:nowrap">이전 수업</span>${d.first ? '' : ` <span class="sub">${(d.lessons || []).map(x => lsEsc(schLabel(x.day).replace(/ \(.\)/, ''))).slice(0, 3).join(' · ')}</span>`}${d.warn ? `<span class="frwarn">${frIc('warn')} ${d.warn}</span>` : ''}${frIc(folded ? 'down' : 'up')}</button><button class="frib" data-a="hlSet" aria-label="설정">${frIc('tune')}</button></div>`;
  const setp = o.hlSet ? `<div class="row" style="gap:6px;padding-bottom:6px">${[['off', '끄기'], [1, '지난 1회'], [3, '지난 3회']].map(([k, t]) => `<button class="chip${(k === 'off' ? false : pr.n === k) ? ' on' : ''}" style="flex:1;min-height:44px" data-a="hlN" data-v="${k}">${t}</button>`).join('')}</div>` : '';
  let body = '';
  if (!folded) {
    if (d.first) body = `<div style="padding:6px 0;border-top:1px solid #EFE7D6;font-size:14px;font-weight:700">첫 수업${d.stage ? ` · 여정 lv${lsEsc(d.stage)}` : ''}</div>`;
    else body = shown.map((it, i) => vHlItem(it, i, o)).join('') + (all.length > shown.length ? `<button class="link" style="align-self:center" data-a="hlMore">${all.length - shown.length}개 더 보기</button>` : '');
  }
  return `<div class="card" style="gap:0;padding:8px 14px;background:#FFFBF2;border-color:#F0DFB8">${head}${setp}${body}</div>`;
}

/* ---------- 동작 ---------- */
const HL_A = {
  hlFold: () => { const o = S.ls, f = hlFolds(), id = o.L.person.id; f[id] = !f[id]; try { localStorage.setItem(HL_FOLD, JSON.stringify(f)) } catch (e) { } lsR() },
  hlSet: () => { S.ls.hlSet = !S.ls.hlSet; lsR() },
  hlMore: () => { S.ls.hlAll = true; lsR() },
  hlOn: () => { hlSetPrefs({ on: true, n: hlPrefs().n }); hlLoad(); lsR() },
  hlN: (b, v) => { const p = hlPrefs(); if (v === 'off') hlSetPrefs({ on: false, n: p.n }); else hlSetPrefs({ on: true, n: +v }); S.ls.hlSet = false; S.ls.hlAll = false; hlLoad(); lsR() },
  hlHw: (b, v) => { const L = S.ls.L; L.hw_check = L.hw_check === v ? null : v; lsSave(true); lsR() },
  hlAgain: (b, v) => {
    const o = S.ls, L = o.L, it = ((o.hl.data || {}).items || [])[+v]; if (!it || !it.ex) return;
    const h = (o.hist || []).find(x => x.id === it.lesson_id), src = h && WLP_FREE.rowsOf(h).find(r => r.id === it.ex.row_id || (r.type === 'ex' && r.name && r.name === it.ex.name));
    if (!src || src.type !== 'ex') { toast('지난 기록에서 그 운동을 찾지 못했어요'); return }
    if (frRows(L).length >= FR_MAX_ROWS) { toast('한 노트에는 40줄까지 적을 수 있어요'); return }
    const row = Object.assign(frCopy(src), { id: WLP_FREE.newId(), feel: null, pd: null, se: null, sets: (src.sets || []).map(s => Object.assign({}, s, { done: false, ghost: true, rpe: null, vas: null })) });
    L.rows.push(row); if (L.mode !== 'free') frRebuild(L); lsSave(true); lsR(); toast('오늘 노트에 넣었어요 · 같으면 눌러서 확인만 해요');
  },
  /* ☆ : 칸(클래식 운동) · 메모 칸 */
  hlStarSlot: (b, v) => { const L = S.ls.L; frSync(L); const x = L.slots[+v]; if (x && x.rid) FR_A.frStar(null, String(L.rows.findIndex(r => r.id === x.rid))) },
  hlStarField: (b, v) => {
    const L = S.ls.L, k = (L.stars || []).findIndex(s => s.field === v); L.stars = (L.stars || []).slice();
    if (k >= 0) L.stars.splice(k, 1); else L.stars.push({ field: v }); lsSave(); lsR();
  }
};
Object.assign(LS_A, HL_A);
const hlFieldStar = k => { const on = (S.ls.L.stars || []).some(s => s.field === k); return `<button class="frib${on ? ' on' : ''}" style="min-height:36px;min-width:36px" data-a="hlStarField" data-v="${k}" aria-label="별표">${frIc('star', on)}</button>` };

/* ---------- 스케줄 칸을 꾹 누르면 미리보기 ---------- */
(function () {
  let timer = null, fired = false;
  const close = () => { const e = document.getElementById('hlPrev'); if (e) e.remove() };
  document.addEventListener('pointerdown', e => {
    const b = e.target.closest && e.target.closest('.schi[data-a="schOpen"]'); fired = false; if (!b) return;
    clearTimeout(timer); timer = setTimeout(async () => {
      fired = true; const id = +b.dataset.v, sc = SC_(), it = sc.items.find(x => x.id === id); if (!it || !hlPrefs().on) return;
      try {
        const o = LS(); if (!o.people) await lsLoadPeople();
        const dow = new Date((it.day || sc.day) + 'T00:00:00Z').getUTCDay(), d = WLP_MATCH.decide({ name: it.member_name, startMin: it.start_min, dow }, o.people);
        const p = d.person || (d.cands && d.cands[0] && d.cands[0].person); if (!p) { toast('연결된 회원이 없어요'); return }
        const hist = await lsLoadHist(p.id, id), data = await hlFetch(p, it, hist, hlPrefs().n);
        close(); const w = document.createElement('div'); w.id = 'hlPrev'; w.className = 'winbg';
        const fake = { L: { hw_check: null, person: p } };
        w.innerHTML = `<div class="winpop"><div class="row" style="justify-content:space-between"><p class="h" style="font-size:17px">${lsEsc(p.name)} · 이전 수업</p><button class="link" style="min-width:48px;min-height:48px;text-decoration:none" id="hlPx" aria-label="닫기">${frIc('x')}</button></div>${data.first ? '<p style="font-size:14px;font-weight:700">첫 수업</p>' : (data.items || []).slice(0, HL_MAX).map((x, i) => vHlItem(Object.assign({}, x, { ex: null, k: x.k === 'hw' ? 'goal' : x.k }), i, fake)).join('') || '<p class="sub">표시할 것이 없어요</p>'}</div>`;
        w.addEventListener('click', ev => { if (ev.target === w || ev.target.closest('#hlPx')) close() }); document.body.appendChild(w);
      } catch (err) { toast('미리보기를 못 불러왔어요') }
    }, 550);
  }, true);
  const stop = () => clearTimeout(timer);
  document.addEventListener('pointerup', stop, true); document.addEventListener('pointercancel', stop, true); document.addEventListener('scroll', stop, true);
  document.addEventListener('click', e => { if (fired) { fired = false; e.stopPropagation(); e.preventDefault() } }, true);
})();
