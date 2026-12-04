/* WLP 내 운동 이름 (M → 회원 → 운동 이름) · 프리 단위 운동의 수행능력 카드
   프리 노트에 적은 운동 이름·단위를 한곳에서 정리해요: 같은 운동으로 묶기 · 목록 운동에 연결 · 낮을수록 좋음 · 숨기기.
   이름을 바꿔도 적은 글자와 노트는 그대로예요. 비교용 이름만 바뀌고 PR 은 서버가 다시 계산해요.
   서버: wlp_note_terms · wlp_term_merge / unmerge / link / set (wlp-schema-9b.sql)
   필요: lesson.js · freeui.js(frIc, FR_IC) · people.js(PP, ppF, ppArrow, ppMD) · index.html(S, render, toast, sb, DEMO) */

const TM = () => S.tm || (S.tm = { loaded: false, loading: false, terms: [], kind: 'ex', q: '', sheet: null, showHidden: false, err: null });
Object.assign(FR_IC, {
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  merge: '<path d="m8 6 4-4 4 4"/><path d="M12 2v10.3a4 4 0 0 1-1.17 2.83L6 20"/><path d="m18 20-3.5-3.5"/>',
  eye: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/>'
});

/* ---------- 불러오기 ---------- */
function tmDemoTerms() {
  const t = (id, kind, text, uses, o) => Object.assign({ id, kind, text, key: text.toLowerCase().replace(/\s+/g, ''), ex_id: null, merged_into: null, better: 'high', uses, hidden: false }, o || {});
  return [t(1, 'ex', '셔틀런', 5), t(2, 'ex', '셔틀 런', 2), t(3, 'ex', '밴드 로우', 4), t(4, 'ex', 'band row', 1), t(5, 'ex', '플랭크', 3, { better: 'high' }), t(6, 'ex', '스쿼트', 8, { ex_id: 'leg0' }),
    t(11, 'unit', '왕복', 7), t(12, 'unit', '바퀴', 3), t(13, 'unit', '초', 5), t(14, 'unit', '판', 1)];
}
async function tmLoad(force) {
  const o = TM(); if (o.loading || (o.loaded && !force)) return; o.loading = true;
  try {
    if (DEMO || !sb) o.terms = o.terms && o.terms.length ? o.terms : tmDemoTerms();
    else { const r = await sb.from('wlp_note_terms').select('*').eq('staff_id', lsMe()).order('uses', { ascending: false }); if (r.error) throw r.error; o.terms = r.data || [] }
    o.loaded = true; o.err = null;
  } catch (e) { o.err = String((e && e.message) || e).slice(0, 80); o.loaded = true }
  o.loading = false; render();
}
const tmById = id => TM().terms.find(t => t.id === id);
const tmRoot = t => (t.merged_into ? tmById(t.merged_into) || t : t);
const tmExName = id => (WLP_EX[id] || {}).name || id;

/* ---------- 화면 ---------- */
function vTerms() {
  const o = TM(); if (!o.loaded) { setTimeout(tmLoad, 0); return `<p class="sub">불러오는 중…</p>` }
  if (o.err) return `<div class="card"><p class="sub">${lsEsc(o.err)}</p><p class="sub">서버에 wlp-schema-9b.sql 을 먼저 실행해 주세요.</p></div>`;
  const q = (o.q || '').trim().toLowerCase(), all = o.terms.filter(t => t.kind === o.kind);
  const list = all.filter(t => (o.showHidden || !t.hidden) && (!q || t.text.toLowerCase().indexOf(q) >= 0));
  const roots = list.filter(t => !t.merged_into), kids = r => all.filter(t => t.merged_into === r.id && (o.showHidden || !t.hidden));
  const tabs = `<div class="row" style="gap:6px">${[['ex', '운동'], ['unit', '단위']].map(([k, n]) => `<button class="chip${o.kind === k ? ' on' : ''}" style="flex:1;min-height:48px" data-a="tmKind" data-v="${k}">${n}</button>`).join('')}</div>`;
  const hid = all.some(t => t.hidden) ? `<button class="frmini" data-a="tmHidden">${frIc(o.showHidden ? 'eye' : 'eyeoff')} 숨긴 것 ${o.showHidden ? '가리기' : '보기'}</button>` : '';
  const sim = o.kind === 'ex' ? tmSimilar(all) : '';
  const row = t => {
    const kd = kids(t), tag = [t.ex_id ? `<span class="tag" style="background:#E7F3EE;color:#14513F">${frIc('link')} ${lsEsc(tmExName(t.ex_id))}</span>` : '', t.better === 'low' ? `<span class="tag" style="background:#E8EEF9;color:#1D4ED8">낮을수록 좋음</span>` : '', t.hidden ? `<span class="tag" style="background:#F3F4F6;color:#6B6155">숨김</span>` : ''].join(' ');
    return `<div class="fb" style="flex-direction:column;align-items:stretch;gap:2px"><button style="text-align:left;background:none;border:0;padding:0;min-height:48px;display:flex;flex-direction:column;gap:2px" data-a="tmOpen" data-v="${t.id}"><span style="font-size:16px;font-weight:800">${lsEsc(t.text)} <span class="sub">${t.uses}회</span></span>${tag ? `<span>${tag}</span>` : ''}</button>
      ${kd.map(k => `<button style="text-align:left;background:none;border:0;padding:0 0 0 18px;min-height:40px;color:#6B6155;font-size:14px" data-a="tmOpen" data-v="${k.id}">└ ${lsEsc(k.text)} <span class="sub">${k.uses}회</span></button>`).join('')}</div>`;
  };
  const body = roots.length ? roots.map(row).join('') : `<p class="sub">${all.length ? '찾는 이름이 없어요' : '프리 노트에 적은 이름이 여기에 모여요'}</p>`;
  return `<div class="card" style="gap:8px">${tabs}<input type="text" data-tm="q" placeholder="검색" value="${lsEsc(o.q)}" style="min-height:48px;font-size:16px">${hid}</div>${sim}<div class="card" style="gap:0">${body}</div>${tmSheet()}`;
}
/* 이름이 비슷한 것 알려 주기 (자동으로 묶지는 않아요) */
function tmSimilar(all) {
  const roots = all.filter(t => !t.merged_into && !t.hidden), pairs = [];
  const skip = (TM().skipPairs || []).map(p => p.join('|'));
  roots.forEach((a, i) => roots.slice(i + 1).forEach(b => { if (WLP_FREE.similarNames(a.text, [b.text]).length && skip.indexOf(a.id + '|' + b.id) < 0) pairs.push([a, b]) }));
  if (!pairs.length) return '';
  const [a, b] = pairs[0];
  return `<div class="card" style="background:#FEF3C7;border-color:#F5DDB0;gap:6px"><b style="font-size:15px">'${lsEsc(a.text)}' · '${lsEsc(b.text)}' 같은 운동인가요?</b><div class="row"><button class="btn" style="flex:1;min-height:48px" data-a="tmDoMerge" data-v="${b.id}|${a.id}">같아요, 묶기</button><button class="btn ghost" style="flex:1;min-height:48px" data-a="tmSkip" data-v="${a.id}|${b.id}">아니에요</button></div></div>`;
}
function tmSheet() {
  const o = TM(), sh = o.sheet; if (!sh) return ''; const t = tmById(sh.id); if (!t) return '';
  const head = `<div class="row" style="justify-content:space-between;align-items:center"><p class="h" style="font-size:17px">${lsEsc(t.text)}</p><button class="link" style="min-width:48px;min-height:48px;text-decoration:none" data-a="tmClose" aria-label="닫기">${frIc('x')}</button></div>`;
  const wrap = inner => `<div class="winbg" data-a="tmClose"><div class="winpop" data-a="lsStay">${head}${inner}</div></div>`;
  if (sh.mode === 'merge') {
    const q = (sh.q || '').toLowerCase(), cs = o.terms.filter(x => x.kind === t.kind && !x.merged_into && x.id !== t.id && !x.hidden && (!q || x.text.toLowerCase().indexOf(q) >= 0)).slice(0, 30);
    return wrap(`<b style="font-size:14px">어느 이름과 같은 운동인가요?</b><input id="tmQ2" type="text" data-tm="q2" placeholder="검색" value="${lsEsc(sh.q || '')}" style="min-height:48px;font-size:16px"><div id="tmL" style="display:flex;flex-direction:column;gap:6px">${cs.map(x => `<button class="mrow" style="min-height:52px" data-a="tmDoMerge" data-v="${t.id}|${x.id}"><b>${lsEsc(x.text)}</b><span class="sub">${x.uses}회</span></button>`).join('') || '<p class="sub">없어요</p>'}</div>`);
  }
  if (sh.mode === 'link') {
    const q = (sh.q || '').trim().toLowerCase(), cs = WLP_LIST().filter(e => !q || (e.name + ' ' + (e.al || e.aliases || '')).toLowerCase().indexOf(q) >= 0).slice(0, 40);
    return wrap(`<b style="font-size:14px">목록의 어느 운동인가요?</b><input id="tmQ2" type="text" data-tm="q2l" placeholder="운동 검색" value="${lsEsc(sh.q || '')}" style="min-height:48px;font-size:16px"><div id="tmL" style="display:flex;flex-direction:column;gap:6px">${cs.map(e => `<button class="mrow" style="min-height:52px" data-a="tmDoLink" data-v="${t.id}|${e.id}"><b>${lsEsc(e.name)}</b><span class="sub">${WLP_P[e.part] || ''}</span></button>`).join('')}</div>`);
  }
  const b = (a, ic, lab, danger) => `<button class="frmini" style="min-height:52px;justify-content:flex-start;font-size:15px${danger ? ';color:#B91C1C' : ''}" data-a="${a}" data-v="${t.id}">${frIc(ic)} ${lab}</button>`;
  const ex = t.kind === 'ex';
  return wrap(`<div style="display:flex;flex-direction:column;gap:6px">
    ${ex ? b('tmMerge', 'merge', t.merged_into ? '다른 이름으로 다시 묶기' : '같은 운동으로 묶기') : ''}${t.merged_into ? b('tmUnmerge', 'x', '묶음 풀기') : ''}
    ${ex ? b('tmLink', 'link', t.ex_id ? '연결한 운동 바꾸기 (' + lsEsc(tmExName(t.ex_id)) + ')' : '목록 운동에 연결') : ''}${ex && t.ex_id ? b('tmUnlink', 'x', '연결 풀기') : ''}
    <button class="frmini${t.better === 'low' ? ' on' : ''}" style="min-height:52px;justify-content:flex-start;font-size:15px" data-a="tmBetter" data-v="${t.id}">${frIc(t.better === 'low' ? 'check' : 'plus')} 낮을수록 좋음</button>
    ${b('tmHide', t.hidden ? 'eye' : 'eyeoff', t.hidden ? '다시 보이기' : '숨기기')}</div>`);
}

/* ---------- 동작 ---------- */
async function tmCall(fn, args, local) {
  if (DEMO || !sb) { local(); return true }
  const r = await sb.rpc(fn, args); if (r.error) { toast('저장하지 못했어요: ' + String(r.error.message).slice(0, 60)); return false }
  await tmLoad(true); return true;
}
document.addEventListener('input', e => {
  const d = e.target && e.target.dataset; if (!d || !d.tm) return; const o = TM();
  if (d.tm === 'q') { o.q = e.target.value; clearTimeout(o._t); o._t = setTimeout(() => { S._lsInputAt = 0; render() }, 250) }
  else if (o.sheet) { o.sheet.q = e.target.value; const l = document.getElementById('tmL'); if (l) { const h = document.createElement('div'); h.innerHTML = tmSheet(); const nl = h.querySelector('#tmL'); if (nl) l.innerHTML = nl.innerHTML } }
});
const TM_A = {
  tmKind: (b, v) => { const o = TM(); o.kind = v; o.q = ''; render() },
  tmHidden: () => { const o = TM(); o.showHidden = !o.showHidden; render() },
  tmOpen: (b, v) => { TM().sheet = { id: +v, mode: 'menu' }; render() },
  tmClose: () => { TM().sheet = null; render() },
  tmMerge: () => { TM().sheet.mode = 'merge'; TM().sheet.q = ''; render() },
  tmLink: () => { TM().sheet.mode = 'link'; TM().sheet.q = ''; render() },
  tmDoMerge: async (b, v) => {
    const [f, t] = v.split('|').map(Number), o = TM();
    if (await tmCall('wlp_term_merge', { p_from: f, p_to: t }, () => { const a = tmById(f), r = tmById(t), root = tmRoot(r); o.terms.forEach(x => { if (x.id === a.id || x.merged_into === a.id) x.merged_into = root.id }); root.uses += a.uses })) { o.sheet = null; toast('같은 운동으로 묶었어요'); render() }
  },
  tmUnmerge: async (b, v) => { const o = TM(); if (await tmCall('wlp_term_unmerge', { p_term: +v }, () => { tmById(+v).merged_into = null })) { o.sheet = null; toast('묶음을 풀었어요'); render() } },
  tmDoLink: async (b, v) => { const [t, e] = v.split('|'), o = TM(); if (await tmCall('wlp_term_link', { p_term: +t, p_ex_id: e }, () => { tmRoot(tmById(+t)).ex_id = e })) { o.sheet = null; toast('목록 운동에 연결했어요'); render() } },
  tmUnlink: async (b, v) => { const o = TM(); if (await tmCall('wlp_term_link', { p_term: +v, p_ex_id: '' }, () => { tmRoot(tmById(+v)).ex_id = null })) { o.sheet = null; render() } },
  tmBetter: async (b, v) => { const o = TM(), t = tmById(+v), nb = t.better === 'low' ? 'high' : 'low'; if (await tmCall('wlp_term_set', { p_term: +v, p_better: nb }, () => { t.better = nb })) render() },
  tmHide: async (b, v) => { const o = TM(), t = tmById(+v), nh = !t.hidden; if (await tmCall('wlp_term_set', { p_term: +v, p_hidden: nh }, () => { t.hidden = nh })) { o.sheet = null; render() } },
  tmSkip: (b, v) => { const o = TM(); o.skipPairs = (o.skipPairs || []).concat([v.split('|').map(Number)]); render() }
};
Object.assign(PP_A, TM_A);

/* ---------- 수행능력 변화: 단위 운동 카드 (왕복·바퀴·초 …) ---------- */
function tmSpark(series) {
  const a = (series || []).filter(q => q.qty != null).map(q => +q.qty); if (a.length < 2) return '';
  const W = 280, H = 56, mn = Math.min.apply(null, a), mx = Math.max.apply(null, a), rg = mx - mn || 1, st = W / (a.length - 1);
  const pts = a.map((v, i) => [Math.round(i * st), Math.round(H - 6 - (v - mn) / rg * (H - 14))]);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:56px" role="img" aria-label="회차별 기록"><polyline fill="none" stroke="#1D4ED8" stroke-width="2.5" points="${pts.map(q => q.join(',')).join(' ')}"/>${pts.map(q => `<circle cx="${q[0]}" cy="${q[1]}" r="3" fill="#1D4ED8"/>`).join('')}</svg>`;
}
function tmUnitsHtml(d) {
  const us = d.units || []; if (!us.length) return '';
  return us.map(u => {
    const good = u.low_better ? u.last_qty < u.first_qty : u.last_qty > u.first_qty, same = Math.abs(u.last_qty - u.first_qty) < 0.001, diff = Math.round(Math.abs(u.last_qty - u.first_qty) * 10) / 10;
    const arrow = same ? '' : (good ? ` <b style="color:#1F6F5C">▲ ${diff}</b>` : ` <span style="color:#6B6155">▼ ${diff}</span>`);
    const ld = u.last_load_text || (u.last_load != null ? ppF(u.last_load) + (u.load_unit || '') : null);
    return `<div class="card" style="gap:6px"><div class="row" style="justify-content:space-between;align-items:baseline"><b style="font-size:16px">${lsEsc(u.ex_name || '')}</b><span class="sub">${u.times}회 함${u.low_better ? ' · 낮을수록 좋음' : ''}</span></div>
      <div style="font-size:15px">${lsEsc(u.qty_unit || '')} <b>${ppF(u.first_qty)}</b> → <b>${ppF(u.last_qty)}</b>${arrow}</div>${tmSpark(u.series)}
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">${[['최고', ppF(u.best_qty) + (u.qty_unit || '')], ['최근 부하', ld || '-'], ['평균 힘든 정도', ppF(u.avg_rpe)], ['평균 자신감', ppF(u.avg_se)]].map(q => `<div class="pill"><b>${q[0]}</b>${lsEsc(q[1])}</div>`).join('')}</div>
      ${u.first_feel || u.last_feel ? `<span class="sub" style="font-size:13px">느낌 ${lsEsc(u.first_feel || '-')} → ${lsEsc(u.last_feel || '-')}</span>` : ''}</div>`;
  }).join('');
}
/* 시험 모드: 가진 수업 줄에서 단위 운동만 모아 계산 (서버 wlp_person_progress 의 units 와 같은 모양) */
function tmDemoUnits(hist) {
  const g = {};
  (hist || []).filter(h => h.status === '완료').slice().reverse().forEach(h => WLP_FREE.rowsOf(h).forEach(r => {
    if (r.type !== 'ex') return; const ss = (r.sets || []).filter(s => s.done && s.t !== 'W' && s.qty && s.qty.v != null);
    if (!ss.length || ss.every(s => (!s.load || s.load.u === 'kg' || s.load.u === 'lb') && s.qty.u === '회' && s.load && s.load.v != null)) return;
    const u = ss[0].qty.u, key = WLP_FREE.normName(r.name) + '|' + u, x = g[key] || (g[key] = { ex_name: r.name, qty_unit: u, low_better: false, series: [], feels: [], rpe: [], se: [] });
    x.series.push({ day: h.day, seq: h.seq, qty: Math.max.apply(null, ss.map(s => s.qty.v)) }); if (r.feel) x.feels.push(r.feel); if (r.se != null) x.se.push(r.se);
  }));
  return Object.keys(g).map(k => { const x = g[k], q = x.series.map(s => s.qty), av = a => (a.length ? Math.round(a.reduce((p, c) => p + c, 0) / a.length * 10) / 10 : null);
    return { ex_name: x.ex_name, qty_unit: x.qty_unit, low_better: false, times: x.series.length, first_qty: q[0], last_qty: q[q.length - 1], best_qty: Math.max.apply(null, q), avg_rpe: av(x.rpe), avg_se: av(x.se), first_feel: x.feels[0] || null, last_feel: x.feels[x.feels.length - 1] || null, series: x.series } });
}
