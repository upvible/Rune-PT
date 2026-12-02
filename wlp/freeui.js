/* WLP 프리 노트 화면 · 클래식 ↔ 프리 전환 (수업일지 lesson.js 에 붙여 써요)
   필요: freenote.js(WLP_FREE) · lesson.js(LS, LS_A, lsR, lsSave, lsUndo, lsEsc …) · index.html(S, toast, render)
   기록의 원본은 L.rows(줄 목록) 하나예요. 클래식 화면은 그 줄 중 6칸에 들어가는 것만 L.slots 로 보여 줘요.
   그래서 클래식 ↔ 프리를 오가도 아무것도 지워지지 않아요. */

const FR = WLP_FREE;
const FR_MAX_ROWS = 40;
const FR_FEEL = ['좋아요', '무난해요', '꺼려져요'];
const FR_STEP = [0, 2, 4, 6, 8, 10];
const FR_RPE = [6, 7, 8, 9, 9.5, 10];
const frEl = id => document.getElementById(id);
const frNum = v => { const n = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isNaN(n) ? null : n };
const frKg = l => (l && l.v != null ? Math.round((l.u === 'lb' ? l.v * 0.45359237 : l.v) * 100) / 100 : null);
const frCopy = x => JSON.parse(JSON.stringify(x));

/* 아이콘 (lucide 모양) */
const FR_IC = {
  star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  printer: '<path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><path d="M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  up: '<path d="m18 15-6-6-6 6"/>', down: '<path d="m6 9 6 6 6-6"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>', corner: '<path d="M20 4v7a4 4 0 0 1-4 4H4"/><path d="m9 10-5 5 5 5"/>'
};
const frIc = (k, fill) => `<svg width="18" height="18" viewBox="0 0 24 24" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none">${FR_IC[k]}</svg>`;

/* ---------- 노트 종류 기억 (회원마다 마지막으로 쓴 것 → 내가 마지막으로 쓴 것 → 클래식) ---------- */
const FR_PREF = 'wlp-note-mode';
function frDefaultMode(person) {
  if (person && (person.note_mode === 'free' || person.note_mode === 'classic')) return person.note_mode;
  try { const v = localStorage.getItem(FR_PREF); if (v === 'free' || v === 'classic') return v } catch (e) { }
  return 'classic';
}
function frRemember(mode) { try { localStorage.setItem(FR_PREF, mode) } catch (e) { } }

/* ---------- 줄 ↔ 클래식 6칸 ---------- */
function frRowToSlot(r) {
  const s = FR.rowsToSlots([r])[0]; s.rid = r.id;
  s.sets = s.sets.map((t, j) => { const o = r.sets[j]; if (o && o.ghost && !o.done) { t.pw = t.w; t.pr = t.r; t.w = null; t.r = null } return t });
  return s;
}
function frRebuild(L) {
  const v = FR.classicView(L.rows);
  L.slots = v.slots.map(r => (r ? frRowToSlot(r) : null));
  L._viewIds = v.slots.filter(Boolean).map(r => r.id);
  L.cur = null; L.sx = null;
}
function frMergeSlot(r, s) {
  const out = frCopy(r); out.name = s.name || r.name; out.ex_id = s.id; out.feel = s.feel == null ? null : s.feel; out.pd = s.pd == null ? null : s.pd; out.se = s.se == null ? null : s.se;
  out.sets = (s.sets || []).map((ss, j) => {
    const o = r.sets[j], sw = ss.w == null ? null : ss.w, sr = ss.r == null ? null : ss.r;
    if (o && o.ghost && !ss.done && sw == null && sr == null) return Object.assign(frCopy(o), { t: ss.t || o.t || 'M' });
    const ow = o ? frKg(o.load) : null, orr = o && o.qty && o.qty.v != null ? o.qty.v : null;
    const base = o && ow === sw && orr === sr ? frCopy(o) : { load: sw == null ? null : { v: sw, u: 'kg' }, qty: sr == null ? null : { v: sr, u: '회' } };
    return Object.assign(base, { t: ss.t || 'M', done: !!ss.done, ghost: false, rpe: ss.rpe == null ? null : ss.rpe, vas: ss.vas == null ? null : ss.vas });
  });
  return out;
}
/* 클래식 화면에서 고친 것을 줄 목록에 합치기 (프리 화면일 때는 줄이 원본이라 할 일 없음) */
function frSync(L) {
  if (!L || L.mode === 'free' || !L.rows) return;
  const ids = new Set(L._viewIds || []), out = [], used = new Set();
  L.rows.forEach(r => {
    if (!ids.has(r.id)) { out.push(r); return }
    const s = L.slots.find(x => x && x.rid === r.id);
    if (s) { out.push(frMergeSlot(r, s)); used.add(r.id) }
  });
  const viewIds = [...used];
  L.slots.forEach(s => {
    if (!s || (s.rid && used.has(s.rid))) return;
    const row = FR.slotsToRows([s])[0]; if (!row) return; row.id = s.rid || FR.newId(); s.rid = row.id;
    out.push(row); viewIds.push(row.id);
  });
  L.rows = out; L._viewIds = viewIds;
}
const frRows = L => { frSync(L); return L.rows };
const frAnyDone = L => (L.mode === 'free' ? L.rows : frRows(L)).some(r => r.type === 'ex' && (r.sets || []).some(s => s.done));
const frMaxVas = r => (r.sets || []).reduce((a, s) => (s.vas != null && s.done && (a == null || s.vas > a) ? s.vas : a), null);

/* 서버로 보낼 노트 */
function frNote(L) { return FR.mkNote(L.mode, frRows(L)) }

/* 열 때: 저장된 수업에서 줄·노트 종류 꺼내기 */
function frLoad(L, les, person) {
  L.rows = les ? frCopy(FR.rowsOf(les)) : [];
  L.stars = les && Array.isArray(les.stars) ? les.stars : [];
  L.hw_check = les && les.hw_check ? les.hw_check : null;
  L.mode = les && les.note ? FR.modeOf(les) : (les && (les.slots || []).some(Boolean) ? 'classic' : frDefaultMode(person));
  frRebuild(L);
}

/* ---------- 줄 만들기 ---------- */
const frNameKeys = () => { const m = {}; try { WLP_LIST().forEach(e => { m[FR.normName(e.name)] = e; String(e.al || e.aliases || '').split('/').forEach(a => { if (a.trim() && !m[FR.normName(a)]) m[FR.normName(a)] = e }) }) } catch (e) { } return m };
function frMatchEx(name) { const e = frNameKeys()[FR.normName(name)]; return e || null }
const FR_UNITS = 'wlp-units';
const frTerms = () => { try { return { units: JSON.parse(localStorage.getItem(FR_UNITS) || '[]') } } catch (e) { return { units: [] } } };
function frKeepUnits(list) {
  if (!list || !list.length) return;
  const t = frTerms().units; list.forEach(u => { if (!t.some(x => x.text === u.text)) t.push(u) });
  try { localStorage.setItem(FR_UNITS, JSON.stringify(t.slice(-30))) } catch (e) { }
  toast(`'${list.map(u => u.text).join("', '")}' 단위를 기억했어요`);
}

/* 한 줄 입력 → 줄 추가 (화면은 다시 그리지 않아요: 한글을 쓰는 중에 끊기지 않게) */
function frCommit() {
  const o = S.ls, L = o && o.L; if (!L) return false;
  const text = String(o.frText || '').trim(); if (!text) return false;
  const p = FR.parseLine(text, frTerms()); if (!p) return false;
  if (frRows(L).length >= FR_MAX_ROWS) { toast('한 노트에는 40줄까지 적을 수 있어요'); return false }
  const row = FR.toRow(p);
  if (row.type === 'ex') { const e = frMatchEx(row.name); if (e) { row.ex_id = e.id; row.name = e.name } }
  L.rows.push(row); o.frText = '';
  if (p.over) toast('세트는 20개까지만 담았어요');
  if (p.newUnits && p.newUnits.length) frKeepUnits(p.newUnits);
  lsSave(true); return true;
}
function frAfterAdd() { lsR(); setTimeout(() => { const el = frEl('frIn'); if (el) el.focus() }, 30) }
function frPreview() {
  const el = frEl('frPrev'); if (!el) return;
  const t = String((S.ls && S.ls.frText) || '').trim(), p = t ? FR.parseLine(t, frTerms()) : null;
  el.textContent = !p ? '' : p.type === 'text' ? '글 줄' : p.preview;
}
document.addEventListener('compositionstart', e => { if (e.target && e.target.dataset && e.target.dataset.fr) S._frComp = true }, true);
document.addEventListener('compositionend', e => { if (e.target && e.target.dataset && e.target.dataset.fr) { S._frComp = false; if (S.ls) S.ls.frText = e.target.value; frPreview() } }, true);
document.addEventListener('input', e => {
  const d = e.target && e.target.dataset; if (!d || d.fr !== 'line' || !S.ls) return;
  S._lsInputAt = Date.now(); S.ls.frText = e.target.value; frPreview();
}, true);
document.addEventListener('keydown', e => {
  const d = e.target && e.target.dataset; if (!d || d.fr !== 'line' || e.key !== 'Enter' || e.isComposing || S._frComp || e.keyCode === 229) return;
  e.preventDefault(); S.ls.frText = e.target.value; if (frCommit()) { e.target.value = ''; frAfterAdd() }
}, true);
document.addEventListener('focusout', e => {
  const d = e.target && e.target.dataset; if (!d || d.fr !== 'line' || !S.ls || !S.ls.L) return;
  if (!e.target.isConnected) return;   // 화면이 다시 그려지면서 사라진 입력칸은 무시
  S.ls.frText = e.target.value;
  if (S._frComp) return;
  if (!frCommit()) return;
  e.target.value = '';
  setTimeout(() => { if (!document.activeElement || document.activeElement.dataset.fr !== 'line') lsR() }, 350);
}, true);

/* ---------- 화면 ---------- */
function frSwitch(L) {
  const b = (m, n) => `<button class="frsw${L.mode === m ? ' on' : ''}" data-a="frMode" data-v="${m}">${n}</button>`;
  return `<div class="frsws">${b('classic', '클래식')}${b('free', '프리')}</div>`;
}
const frStarred = (L, rid) => (L.stars || []).some(s => s.row_id === rid && s.set_no == null && !s.field);
function frChip(r, j, i, L) {
  const s = r.sets[j], pr = L.prs && L.prs['r:' + r.id + '.' + (j + 1)];
  const cls = s.done ? (s.vas != null && s.vas >= 4 ? ' pain' : ' done') : s.ghost ? ' ghost' : '';
  return `<button class="frchip${cls}" data-a="frSet" data-v="${i}.${j}">${lsEsc(FR.setText(s) || '·')}${pr ? ' <b class="frpr">PR</b>' : ''}</button>`;
}
function vFrRow(r, i, L, opt) {
  const star = frStarred(L, r.id), starB = `<button class="frib${star ? ' on' : ''}" data-a="frStar" data-v="${i}" aria-label="별표">${frIc('star', star)}</button>`;
  const more = `<button class="frib" data-a="frEdit" data-v="${i}" aria-label="더보기">${frIc('more')}</button>`;
  if (r.type === 'text') {
    const raw = r.unread ? `<button class="frmini" data-a="frToEx" data-v="${i}">운동으로 바꾸기</button>` : '';
    return `<div class="frrow"><div class="frl1"><button class="frname txt" data-a="frEdit" data-v="${i}">${lsEsc(r.text)}</button>${raw}${starB}${more}</div></div>`;
  }
  const fl = [r.feel, r.pd != null ? '난이도 ' + r.pd : null, r.se != null ? '자신감 ' + r.se : null].filter(Boolean).join(' · ');
  const mv = frMaxVas(r);
  return `<div class="frrow"><div class="frl1"><button class="frname" data-a="frEdit" data-v="${i}">${lsEsc(r.name || '(이름 없음)')}</button>${mv != null && mv >= 4 ? '<span class="frwarn">통증 ' + mv + '</span>' : ''}${starB}${more}</div>
    <div class="frsets">${(r.sets || []).map((s, j) => frChip(r, j, i, L)).join('')}<button class="frchip add" data-a="frPlus" data-v="${i}" aria-label="세트 더하기">${frIc('plus')}</button></div>${fl ? `<span class="sub">${lsEsc(fl)}</span>` : ''}</div>`;
}
function frInput(o) {
  return `<div class="frinw"><div class="row" style="gap:6px"><input id="frIn" data-fr="line" type="text" enterkeyhint="done" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="스쿼트 20kg 10회 3세트" value="${lsEsc(o.frText || '')}" style="flex:1;font-size:16px;min-height:48px"><button class="btn" style="min-width:64px;min-height:48px" data-a="frAdd">추가</button></div><p id="frPrev" class="sub" style="min-height:18px;color:#6B6155">${lsEsc(o.frText ? ((p => (!p ? '' : p.type === 'text' ? '글 줄' : p.preview))(FR.parseLine(o.frText, frTerms()))) : '')}</p></div>`;
}
function vFreeNote() {
  const o = S.ls, L = o.L, p = L.person, it = o.item;
  const tools = `<div class="row" style="justify-content:flex-end;gap:6px">${(o.hist || []).some(h => FR.rowsOf(h).length) && !L.rows.length ? `<button class="btn ghost sm" style="min-height:44px" data-a="lsCopyPrev">${frIc('corner')} 지난 수업 그대로</button>` : ''}<button class="btn ghost sm" style="min-height:44px" data-a="frPrint">${frIc('printer')} 인쇄</button></div>`;
  return `${tools}<div class="frpaper"><div class="frhd"><b>${lsEsc(p ? p.name : '')}</b><span class="sub">${lsEsc(typeof schLabel === 'function' ? schLabel(it.day || SC_().day) : '')}</span></div>
    ${L.rows.map((r, i) => vFrRow(r, i, L)).join('')}</div>${frInput(o)}`;
}
/* 클래식의 '자유 기록' 칸: 6칸에 못 들어간 줄 + 한 줄 적기 */
function frClassicFree() {
  const o = S.ls, L = o.L; frSync(L); const v = FR.classicView(L.rows);
  const items = v.free.map((r, k) => vFrRow(r, v.freeAt[k], L)).join('');
  return `<div class="card" style="gap:6px"><b style="font-size:15px">자유 기록</b>${items ? `<div class="frpaper" style="border:0;padding:0">${items}</div>` : ''}${frInput(o)}</div>`;
}

/* 줄 고치기 팝업 */
function frSheet() {
  const o = S.ls, L = o.L, e = o.fr; if (!e) return '';
  const r = L.rows[e.i]; if (!r) return '';
  const i = e.i, head = `<div class="row" style="justify-content:space-between;align-items:center"><p class="h" style="font-size:17px">${r.type === 'text' ? '글 줄' : '운동 줄'}</p><button class="link" style="font-size:16px;min-width:48px;min-height:48px;text-decoration:none" data-a="frClose">${frIc('x')}</button></div>`;
  const acts = `<div class="row wrapx" style="gap:6px"><button class="frmini" data-a="frMove" data-v="${i}.-1">${frIc('up')} 위로</button><button class="frmini" data-a="frMove" data-v="${i}.1">${frIc('down')} 아래로</button><button class="frmini" data-a="${r.type === 'text' ? 'frToEx' : 'frToText'}" data-v="${i}">${r.type === 'text' ? '운동으로 바꾸기' : '글 줄로 바꾸기'}</button><button class="frmini" style="color:#B91C1C" data-a="frDel" data-v="${i}">${frIc('trash')} 지우기</button></div>`;
  if (r.type === 'text') return `<div class="winbg" data-a="frClose"><div class="winpop" data-a="lsStay">${head}<textarea id="frEt" style="font-size:16px;min-height:90px">${lsEsc(r.text)}</textarea>${acts}<button class="btn" style="min-height:52px" data-a="frClose">확인</button></div></div>`;
  const opt = (list, cur) => list.map(u => `<option${u === cur ? ' selected' : ''}>${u}</option>`).join('');
  const sets = (r.sets || []).map((s, j) => {
    const lu = s.load && s.load.txt ? '글자' : (s.load && s.load.u) || 'kg', lv = s.load ? (s.load.txt ? s.load.txt : s.load.v != null ? s.load.v : '') : '';
    return `<div class="fre-set"><div class="row" style="gap:4px;align-items:center"><span class="sub" style="width:22px">${j + 1}</span><input id="frL${j}" type="text" inputmode="decimal" value="${lsEsc(lv)}" style="flex:1;min-width:0;min-height:44px" aria-label="부하"><select id="frLu${j}" style="min-height:44px;width:72px">${opt(FR.LOAD_UNITS.concat(['글자']), lu)}</select><span>×</span><input id="frQ${j}" type="text" inputmode="decimal" value="${s.qty && s.qty.v != null ? s.qty.v : ''}" style="flex:1;min-width:0;min-height:44px" aria-label="양"><select id="frQu${j}" style="min-height:44px;width:72px">${opt(FR.QTY_UNITS, (s.qty && s.qty.u) || '회')}</select></div>
      <div class="row" style="gap:4px;align-items:center;margin-left:26px"><select id="frR${j}" style="min-height:40px;flex:1" aria-label="힘든 정도"><option value="">힘듦 –</option>${FR_RPE.map(v => `<option value="${v}"${s.rpe === v ? ' selected' : ''}>힘듦 ${v}</option>`).join('')}</select><select id="frV${j}" style="min-height:40px;flex:1" aria-label="통증"><option value="">통증 –</option>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(v => `<option value="${v}"${s.vas === v ? ' selected' : ''}>통증 ${v}</option>`).join('')}</select><button class="ckb${s.done ? ' on' : ''}" style="height:40px;width:44px" data-a="frSetDone" data-v="${i}.${j}" aria-label="완료">${frIc('check')}</button><button class="frib" data-a="frSetDel" data-v="${i}.${j}" aria-label="세트 지우기">${frIc('trash')}</button></div></div>`;
  }).join('');
  const ch = (k, lab) => `<b style="font-size:13px">${lab}</b><div class="n6">${FR_STEP.map(v => `<button class="n${r[k] === v ? ' on' : ''}" style="min-height:44px" data-a="frPS" data-v="${i}.${k}.${v}">${v}</button>`).join('')}</div>`;
  return `<div class="winbg" data-a="frClose"><div class="winpop" data-a="lsStay">${head}<input id="frEn" type="text" value="${lsEsc(r.name || '')}" style="font-size:17px;font-weight:800;min-height:48px" aria-label="운동 이름">
    <div style="display:flex;flex-direction:column;gap:8px">${sets}</div><button class="add" style="min-height:44px" data-a="frPlus" data-v="${i}">${frIc('plus')} 세트</button>
    <b style="font-size:13px">느낌</b><div class="row">${FR_FEEL.map(f => `<button class="chip${r.feel === f ? ' on' : ''}" style="flex:1;min-height:44px" data-a="frFeel" data-v="${i}.${f}">${f}</button>`).join('')}</div>${ch('pd', '기술 난이도')}${ch('se', '자신감')}${acts}<button class="btn" style="min-height:52px" data-a="frClose">확인</button></div></div>`;
}
/* 팝업에 적힌 값을 줄에 옮기기 (다시 그리기 전에 늘 먼저 해요) */
function frCapture() {
  const o = S.ls, e = o && o.fr, L = o && o.L; if (!e || !L) return;
  const r = L.rows[e.i]; if (!r) return;
  if (r.type === 'text') { const t = frEl('frEt'); if (t) r.text = t.value.trim() || r.text; return }
  const n = frEl('frEn'); if (n && n.value.trim() && n.value.trim() !== r.name) { r.name = n.value.trim(); const m = frMatchEx(r.name); r.ex_id = m ? m.id : null; if (m) r.name = m.name }
  (r.sets || []).forEach((s, j) => {
    const lv = frEl('frL' + j); if (!lv) return;
    const lu = frEl('frLu' + j).value, lt = lv.value.trim();
    if (!lt) s.load = null; else if (lu === '글자') s.load = { txt: lt }; else { const x = frNum(lt); s.load = x == null ? { txt: lt } : { v: x, u: lu } }
    const q = frNum(frEl('frQ' + j).value); s.qty = q == null ? null : { v: q, u: frEl('frQu' + j).value };
    s.rpe = frNum(frEl('frR' + j).value); s.vas = frNum(frEl('frV' + j).value);
  });
}
function frDone() { frCapture(); lsSave(true); lsR() }

const FR_A = {
  frMode: (b, v) => {
    const o = S.ls, L = o.L; if (L.mode === v) return;
    if (frCommit()) { }
    frSync(L); L.mode = v; frRemember(v);
    if (v === 'classic') { frRebuild(L); const n = FR.overflowCount(L.rows); if (n) toast(`6칸에 안 들어가는 ${n}줄은 '자유 기록'에 그대로 있어요`) } else { L.cur = null; L.sx = null }
    lsSave(true); lsR(); window.scrollTo(0, 0);
  },
  frAdd: () => { const o = S.ls, el = frEl('frIn'); if (el) o.frText = el.value; if (frCommit()) { if (el) el.value = ''; frAfterAdd() } },
  frSet: (b, v) => { const [i, j] = v.split('.'), s = S.ls.L.rows[+i].sets[+j]; if (s.done && !s.ghost) s.done = false; else { s.done = true; s.ghost = false } lsSave(); lsR() },
  frPlus: (b, v) => {
    frCapture(); const r = S.ls.L.rows[+v], l = r.sets[r.sets.length - 1];
    if (r.sets.length >= FR.MAX_SETS) { toast('세트는 20개까지예요'); return }
    r.sets.push(l ? Object.assign(frCopy(l), { done: false, ghost: true, rpe: null, vas: null }) : { t: 'M', load: null, qty: null, done: false, rpe: null, vas: null, ghost: false });
    lsSave(); lsR();
  },
  frStar: (b, v) => {
    const L = S.ls.L, r = L.rows[+v], k = (L.stars || []).findIndex(s => s.row_id === r.id && s.set_no == null && !s.field);
    L.stars = (L.stars || []).slice(); if (k >= 0) L.stars.splice(k, 1); else L.stars.push({ row_id: r.id }); lsSave(); lsR();
  },
  frEdit: (b, v) => { S.ls.fr = { i: +v }; lsR() },
  frClose: () => { frDone(); S.ls.fr = null; lsR() },
  frSetDone: (b, v) => { frCapture(); const [i, j] = v.split('.'), s = S.ls.L.rows[+i].sets[+j]; s.done = !s.done; s.ghost = false; lsSave(); lsR() },
  frSetDel: (b, v) => {
    frCapture(); const [i, j] = v.split('.'), r = S.ls.L.rows[+i]; if (r.sets.length <= 1) { toast('세트가 하나는 있어야 해요'); return }
    const s = r.sets.splice(+j, 1)[0]; lsSave(); lsR(); lsUndo('세트를 지웠어요', () => { r.sets.splice(+j, 0, s); lsSave(); lsR() });
  },
  frFeel: (b, v) => { frCapture(); const [i, f] = v.split('.'), r = S.ls.L.rows[+i]; r.feel = r.feel === f ? null : f; lsSave(); lsR() },
  frPS: (b, v) => { frCapture(); const [i, k, n] = v.split('.'), r = S.ls.L.rows[+i]; r[k] = r[k] === +n ? null : +n; lsSave(); lsR() },
  frMove: (b, v) => {
    frCapture(); const [i, d] = v.split('.'), L = S.ls.L, a = +i, c = a + (+d);
    if (c < 0 || c >= L.rows.length) return; const t = L.rows[a]; L.rows[a] = L.rows[c]; L.rows[c] = t; S.ls.fr = { i: c }; lsSave(); lsR();
  },
  frToText: (b, v) => { frCapture(); const L = S.ls.L, r = L.rows[+v]; L.rows[+v] = { id: r.id, type: 'text', text: FR.rowText(r) || r.name || '', raw: r.raw }; lsSave(); lsR() },
  frToEx: (b, v) => { frCapture(); const L = S.ls.L, r = L.rows[+v]; L.rows[+v] = FR.textToEx(r); S.ls.fr = { i: +v }; lsSave(); lsR() },
  frDel: (b, v) => {
    const L = S.ls.L, i = +v, old = L.rows[i]; L.rows.splice(i, 1); S.ls.fr = null; lsSave(true); lsR();
    lsUndo('줄을 지웠어요', () => { L.rows.splice(Math.min(i, L.rows.length), 0, old); lsSave(true); lsR() });
  },
  frPrint: () => window.print()
};
Object.assign(LS_A, FR_A);

(function () {
  const s = document.createElement('style');
  s.textContent = `.frsws{display:grid;grid-template-columns:1fr 1fr;gap:0;border:1px solid #E3D9CA;border-radius:12px;overflow:hidden;background:#fff}
  .frsw{min-height:48px;border:0;background:none;font-size:15px;color:var(--mu);font-weight:700}.frsw.on{background:var(--acs);color:var(--ac2);font-weight:900}
  .frpaper{background:#FFFEFB;border:1px solid #E4DCCB;border-radius:10px;padding:6px 14px 10px;box-shadow:0 1px 3px rgba(60,40,10,.08)}
  .frhd{display:flex;justify-content:space-between;align-items:baseline;padding:8px 0;border-bottom:2px solid #D9CDB8}
  .frrow{display:flex;flex-direction:column;gap:6px;padding:8px 0;border-bottom:1px solid #EFE7D6}
  .frl1{display:flex;align-items:center;gap:4px}
  .frname{flex:1;min-width:0;text-align:left;background:none;border:0;padding:0;min-height:44px;font-size:16px;font-weight:800;color:var(--tx)}.frname.txt{font-weight:500;color:#3A322A}
  .frib{min-width:44px;min-height:44px;border:0;background:none;color:#9A8F80;display:flex;align-items:center;justify-content:center}.frib.on{color:#D97706}
  .frsets{display:flex;flex-wrap:wrap;gap:6px}
  .frchip{min-height:40px;padding:0 12px;border-radius:10px;border:1px solid #D8CCBA;background:#fff;font-size:14px;color:#3A322A}
  .frchip.done{background:#E7F3EE;border-color:#1F6F5C;color:#14513F;font-weight:700}.frchip.pain{background:#FEE2E2;border-color:#B91C1C;color:#991B1B;font-weight:700}
  .frchip.ghost{border-style:dashed;color:#A09484;background:#FAF6EE}.frchip.add{min-width:40px;padding:0 8px;border-style:dashed;color:var(--mu);display:flex;align-items:center;justify-content:center}
  .frpr{background:#166534;color:#fff;border-radius:6px;padding:0 4px;font-size:10px}
  .frwarn{font-size:11px;font-weight:800;color:#B91C1C;background:#FEE2E2;border-radius:6px;padding:2px 6px}
  .frmini{min-height:44px;padding:0 12px;border-radius:10px;border:1px solid #E3D9CA;background:#fff;font-size:13px;font-weight:700;color:var(--mu);display:inline-flex;align-items:center;gap:4px}
  .frinw{position:sticky;bottom:0;background:var(--bg);padding:8px 0 4px;z-index:5}
  .fre-set{display:flex;flex-direction:column;gap:4px;padding-bottom:6px;border-bottom:1px solid #EFE7D6}
  @media print{body *{visibility:hidden}.frpaper,.frpaper *{visibility:visible}.frpaper{position:absolute;left:0;top:0;width:100%;border:0;box-shadow:none}.frib,.frchip.add,.frmini{display:none!important}.frrow{padding:5px 0}}`;
  document.head.appendChild(s);
})();
