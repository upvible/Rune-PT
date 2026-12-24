// 타임세이버 화면. 계산은 lib/ 의 순수 함수에 맡기고, 여기서는 상태·화면·이벤트만 다룬다.
import { DAY, KST, pad, ym, hm, mdw, dayStart, monthRange, esc, parseICS, instances, countAllDay, parseCSV } from './lib/core.mjs';
import { CATS, CATN, PAID, NOISE, resolveAll, buildGroups, buildClusters, clusterPatch, clusterKeepBoth, setAlias, mergeWarning, similarTitleSets } from './lib/classify.mjs';
import { analyze } from './lib/sensors.mjs';
import { readXlsx } from './lib/xlsx.mjs';
import { createScheduler } from './sch.mjs?v=53';
import { toTS, cellOv } from './lib/cell.mjs';
import { BUCKETS, ALERT_TEXT, pickSheet, findHeader, guessCols, parseMembers, forecast, addMonths, fmt1, renewCSV, snapshot } from './lib/renew.mjs';
import { computeAll, isOTOnly, suggestShift, levelLabel, ST_NAME, nextLabel, summaryCSV, carryCSV, pureCSV, reportText, updatedListCSV, importReport, guessColumns, fillOpening } from './lib/settle.mjs';
import { emptyDB, emptyMonth, exportJSON, importJSON, localAdapter, serverAdapter, createPersist, isEmptyDB } from './lib/store.mjs';
import { weekGridHTML, monthGridHTML, weekStart } from './ui/calendar.mjs?v=46';
import { ic } from './ui/icons.mjs';
import { buildSignList, signListText } from './lib/signlist.mjs';

const $ = id => document.getElementById(id);
const lines = s => s.split(/[\n,]+/).map(x => x.trim()).filter(Boolean);
let sbUid = null, linkToken = null;
let DB = emptyDB(), persist = { touch() {}, touchAll() {}, flush() {} }, server = null, sb = null, syncState = { kind: 'local' };
const S = {
  wk: null, sel: null, raw: [], fileName: '', allDay: 0, warns: [], month: null, months: [], imp: null, nsInPT: true,
  src: 'ics', cellEv: [], cellOv: {}, tab: 'members', sensors: true, sim: null, calcBase: [], hideOT: false, ptOnly: false, setQ: '', open: new Set(), res: [], groups: [], clusters: [], calc: [], keepSel: {}, sq: '', sSel: null, sAll: false, sv: 'list', swk: null,
  cancels: {}, cancelsMonth: null, axF: new Set(['pt', 'unk']), rvOnly: false, uncOnly: true, gf: 'all', notice: null, preview: '',
};

/* ---------- 저장 ---------- */
const store = () => DB.months[S.month] || (DB.months[S.month] = emptyMonth());
const touchM = () => persist && persist.touch('m:' + S.month);
const cfgObj = () => DB.cfg;
const dedDefault = () => DB.cfg.nsDefaultDed !== false;

const STAT_TXT = { server: ['cloud', '서버에 저장됨', 'ok'], local: ['drive', '이 기기에만 저장', ''], login: ['drive', '로그인하면 서버에 저장', ''], error: ['alert', '서버 저장 실패 · 이 기기에 저장', 'err'] };
function drawStat() {
  const [i, t, c] = STAT_TXT[syncState.kind] || STAT_TXT.local;
  $('stat').className = 'stat ' + c;
  $('stat').innerHTML = ic(i) + esc(t) + (syncState.kind === 'login' ? ' <a href="../index.html">로그인</a>' : '');
}
// 제목 옆 선생님 표시: 링크로 열렸을 때만. 이름이 아직 없으면 "내 링크"
async function showWho(client, token) {
  const el = $('who'); if (!el) return; el.textContent = '내 링크'; el.hidden = false;
  try { const r = await client.rpc('ts_link_who', { p_token: token }); if (!r.error && r.data) el.textContent = r.data; } catch (e) { /* 이름 없이 진행 */ }
}
async function initStorage() {
  const local = localAdapter(window.localStorage);
  const localDB = await local.load();
  DB = localDB; let kind = 'local';
  const cfg = window.WLP_CFG;
  try { const q = new URLSearchParams(window.location.search).get('k'); if (q) window.localStorage.setItem('ts_link', q); linkToken = q || window.localStorage.getItem('ts_link'); } catch (e) { /* 저장 공간을 못 쓰면 링크 없이 진행 */ }
  if (window.supabase && cfg && cfg.SB_URL && !cfg.DEMO) {
    try {
      sb = window.supabase.createClient(cfg.SB_URL, cfg.SB_KEY);
      if (linkToken) showWho(sb, linkToken);
      const { data } = await sb.auth.getSession();
      if (data && data.session) {
        sbUid = data.session.user.id;
        startHome();   // 전체 기록을 읽는 동안 오늘 수업도 같이 불러와요
        const sv = serverAdapter(sb, data.session.user.id), r = await sv.load();
        server = sv; kind = 'server';
        if (r.count === 0 && !isEmptyDB(localDB)) DB = localDB; else DB = r.DB;
      } else kind = 'login';
    } catch (e) { kind = 'error'; server = null; }
  }
  syncState = { kind };
  persist = createPersist({ local, server, getDB: () => DB, onStatus: k => { syncState = { kind: k }; drawStat(); } });
  if (kind === 'server' && DB === localDB) persist.touchAll();
  persist.flush();
  drawStat();
}

/* ---------- 상태 계산 ---------- */
const mergeOv = (base, mine) => { const o = Object.assign({}, base); Object.keys(mine || {}).forEach(id => { o[id] = Object.assign({}, base[id], mine[id]); }); return o; };
function recalc() { S.calc = computeAll(S.res, DB.cfg.members, store(), { nsInPT: S.nsInPT, nsDefaultDed: dedDefault(), cancels: S.cancels }); }
/* 앱에서 취소로 바꾼 기록을 읽어 정산표의 잔여에 반영해요 (전날 밤 12시 전 변경은 차감 없음 · 보상은 서비스권 +1). 일정 제목만으로는 취소한 시각을 몰라서 서버 기록을 써요 */
async function loadCancels() {
  const mon = S.month; if (!sb || !sbUid || !mon || S.cancelsMonth === mon) return;
  S.cancelsMonth = mon;
  try {
    const [rs, re] = monthRange(mon), d0 = new Date(rs).toISOString().slice(0, 10), d1 = new Date(re).toISOString().slice(0, 10);
    const a = await sb.from('wlp_lessons').select('person_id,day,status_set_at,cancel_comp').eq('staff_id', sbUid).eq('kind', 'PT').eq('status', '취소').gte('day', d0).lt('day', d1);
    if (a.error) { S.cancelsMonth = null; return; }
    const out = {};
    if (a.data && a.data.length) {
      const b = await sb.from('wlp_people').select('id,name').in('id', [...new Set(a.data.map(x => x.person_id))]), nm = {};
      ((b && b.data) || []).forEach(p => { nm[p.id] = p.name; });
      a.data.forEach(l => {
        const n = nm[l.person_id]; if (!n) return;
        const free = l.status_set_at && new Date(l.status_set_at).getTime() < new Date(l.day + 'T00:00:00+09:00').getTime();   // 수업 날 00:00(한국) = 전날 밤 12시
        if (free) return; const x = out[n] || (out[n] = { ded: 0, comp: 0 }); x.ded++; if (l.cancel_comp) x.comp++;
      });
    }
    if (S.cancelsMonth !== mon || S.month !== mon) return;
    S.cancels = out; recalc(); render();
  } catch (e) { S.cancelsMonth = null; }
}
function recompute() {
  if (!S.month) return;
  const [rs, re] = monthRange(S.month), st = store();
  S.warns = [];
  const evs = S.src === 'cell' ? S.cellEv.filter(e => e.start >= rs && e.start < re) : instances(S.raw, rs, re, S.warns);
  const stV = S.src === 'cell' ? Object.assign({}, st, { ov: mergeOv(S.cellOv, st.ov) }) : st;
  const A = analyze(evs, DB, stV, cfgObj(), S.sensors);
  S.res = A.res; S.sim = A.sim;
  S.groups = buildGroups(S.res);
  S.clusters = buildClusters(S.res, stV);
  recalc(); loadCancels();
  S.calcBase = S.sim ? computeAll(A.base, DB.cfg.members, st, { nsInPT: S.nsInPT, nsDefaultDed: dedDefault() }) : [];
  const names = new Set(DB.cfg.members);
  S.res.forEach(e => { if (e.member) names.add(e.member); }); Object.values(DB.alias).forEach(n => names.add(n));
  $('dl-members').innerHTML = [...names].map(n => '<option value="' + esc(n) + '">').join('');
}
function drawMsg() {
  const out = [];
  if (S.notice) out.push('<div class="msg ' + (S.notice.bad ? 'err' : '') + '" role="status">' + ic(S.notice.bad ? 'alert' : 'check') + '<span>' + esc(S.notice.t) + '</span></div>');
  if (S.allDay) out.push('<div class="msg warn">' + ic('alert') + '<span>종일 일정 ' + S.allDay + '건은 수업에서 제외했어요</span></div>');
  if (S.warns.length) out.push('<div class="msg warn">' + ic('alert') + '<ul>' + S.warns.map(w => '<li>' + esc(w.title || '(제목 없음)') + ' · ' + esc(w.why) + '</li>').join('') + '</ul></div>');
  $('msg').innerHTML = out.join('');
}
const note = (t, bad) => { S.notice = t ? { t, bad: !!bad } : null; drawMsg(); };

function loadICS(text, name) {
  let raw;
  try { raw = parseICS(text); } catch (e) { note('파일을 읽지 못했어요', 1); return; }
  if (!raw.length) { note('일정을 찾지 못했어요', 1); return; }
  const timed = raw.filter(e => !e.allDay);
  if (!timed.length) { note('시간이 있는 일정이 없어요', 1); return; }
  const hasRec = timed.some(e => e.rrule), nowK = Date.now() + KST;
  const mn = Math.min(...timed.map(e => e.start)); let mx = Math.max(...timed.map(e => e.start));
  if (hasRec) mx = Math.max(mx, nowK);
  const ms = []; let [y, mo] = ym(mn).split('-').map(Number); const [y2, mo2] = ym(mx).split('-').map(Number);
  while (y < y2 || (y === y2 && mo <= mo2)) { ms.push(y + '-' + pad(mo)); mo++; if (mo > 12) { mo = 1; y++; } }
  S.src = 'ics'; S.raw = raw; S.fileName = name; S.allDay = countAllDay(raw); S.months = ms.slice(-24);
  const nd = new Date(nowK), prev = ym(Date.UTC(nd.getUTCFullYear(), nd.getUTCMonth() - 1, 1));
  S.month = S.months.includes(prev) ? prev : S.months[S.months.length - 1];
  $('month').disabled = false;
  $('month').innerHTML = S.months.map(m => '<option value="' + m + '">' + m.replace('-', '년 ') + '월</option>').join('');
  $('month').value = S.month;
  $('droptxt').innerHTML = ic('file') + esc(name + ' · ' + raw.length + '건');
  S.open = new Set(); S.tab = 'members'; S.sensors = true; S.notice = null; resetWeek();
  $('main').style.display = 'flex';
  render();
}

/* ---------- 변경 ---------- */
function setRule(key, p) {
  if ('cat' in p) {
    if (!p.cat) { delete DB.rules[key]; persist.touch('rules'); return; }
    const r = DB.rules[key] || (DB.rules[key] = {}); r.cat = p.cat; if (!PAID(p.cat)) r.member = null;
  }
  if ('member' in p) { const r = DB.rules[key] || (DB.rules[key] = {}); r.member = p.member; }
  persist.touch('rules');
}
function setOv(id, p) {
  const o = store().ov[id] || (store().ov[id] = {});
  Object.assign(o, p);
  Object.keys(o).forEach(k => { if (o[k] === '' || o[k] == null) delete o[k]; });
  if (!Object.keys(o).length) delete store().ov[id];
  touchM();
}
function applyPatch(p) { Object.entries(p).forEach(([id, v]) => setOv(id, v)); }
function keepMember(c, keep) { return ((c.items.find(e => e.id === keep) || {}).member) || (c.items.find(e => e.member) || {}).member || ''; }
function tidyCluster(c, mem) {
  const keep = S.keepSel[c.id] || c.keep;
  applyPatch(clusterPatch(c, keep));
  const m = mem == null ? keepMember(c, keep) : mem;
  if (m) setOv(keep, { member: m });
}
function mergeNames(from, to) {
  const warn = mergeWarning(from, to);
  if (warn && !window.confirm(warn + '\n그래도 합칠까요?')) return false;
  const r = setAlias(DB.alias, from, to);
  if (!r.ok) { note(r.why, 1); return false; }
  persist.touch('alias'); return true;
}

/* ---------- 화면 ---------- */
function render() { const y = window.scrollY; recompute(); drawMsg(); drawTiles(); drawTabs(); drawView(); window.scrollTo(0, y); }
const tile = (c, label, v) => '<div class="tile ' + c + '"><b>' + v + '</b><span>' + label + '</span></div>';
function counts() {
  const k = { all: S.res.length, person: 0, noname: 0, pt: 0, ot: 0, sv: 0, ns: 0, cx: 0, dup: 0, unk: 0 };
  S.res.forEach(e => {
    if (PAID(e.cat)) { k.person++; if (!e.member) k.unk++; if (e.status === 'noshow') k.ns++; else if (e.status === 'cancel') k.cx++; else k[e.cat]++; }
    else if (e.cat === 'dup') k.dup++; else { k.noname++; if (e.cat === 'unk') k.unk++; }
  });
  return k;
}
function drawTiles() {
  const k = counts();
  $('tiles').innerHTML = tile('', '전체 일정', k.all) + tile('pt', '사람 이름 있음', k.person) + tile('noise', '이름 없음', k.noname) + tile('pt', 'PT', k.pt) + tile('sv', '서비스', k.sv) + tile('ot', 'OT', k.ot)
    + tile('bad', '노쇼', k.ns) + tile('', '취소', k.cx) + tile('dup', '중복 제거', k.dup) + tile('bad', '미분류', k.unk);
}
function drawTabs() {
  const unc = S.groups.filter(g => !g.conf).length, rv = S.calc.filter(r => r.needReview).length;
  const T = [['members', '회원별 PT·서비스 구분', 0], ['search', '회원 검색', 0], ['groups', '이름·제목 분류', unc], ['dup', '중복 정리', S.clusters.length], ['axis', 'PT 점검 캘린더', counts().unk], ['settle', '정산·잔여', rv]];
  $('tabs').innerHTML = T.map(([id, l, c]) => '<button type="button" data-tab="' + id + '" class="' + (S.tab === id ? 'on' : '') + '"' + (S.tab === id ? ' aria-current="page"' : '') + '>' + l + (c ? ' <span class="cnt">' + c + '</span>' : '') + '</button>').join('');
}
function drawView() {
  $('view').innerHTML = simBar() + { groups: viewGroups, dup: viewDup, members: viewMembers, axis: viewAxis, search: viewSearch, settle: viewSettle }[S.tab]();
  if (S.tab === 'search') drawSearch();
  if (S.tab === 'settle') { renderExport(); updateCells(); applySettleFilter(); }
}

/* 센서 시뮬레이션 */
function simBar() {
  if (!S.sim) return '<div class="bar" style="margin-bottom:10px"><button type="button" class="sm" id="btn-sim-on">' + ic('sliders', 14) + '센서 시뮬레이션</button></div>';
  const s = S.sim, v = s.stats, rv = s.review, chip = (c, l, n) => n ? '<span class="badge ' + c + '">' + l + ' ' + n + '</span>' : '';
  const nrev = rv.clusters.length + rv.otCand.length + rv.unk + rv.seq.length + s.ambiguous.length;
  let h = '<div class="card simbar" style="margin-bottom:12px"><div class="bar" style="gap:8px"><b>시뮬레이션</b><span class="badge c-pt">PT ' + v.pt0 + ' → ' + v.pt1 + '</span>'
    + chip('c-other', '중복', v.dup) + chip('c-ot', 'OT', v.ot) + chip('c-other', '노이즈', v.noise) + chip('c-pt', '이름 연결', v.alias) + chip('c-warn', '검토', nrev)
    + '<span class="sp"></span><button type="button" class="sm" data-simgo="1">' + ic('arrow', 14) + '정산 화면에서 보기</button><button type="button" class="sm" id="btn-sim-off">' + ic('x', 14) + '센서 끄기</button><button type="button" class="pri" id="btn-sim-ok">' + ic('check') + '패치 확정</button></div>';
  if (nrev) {
    h += '<details style="margin-top:8px"><summary>검토 ' + nrev + '건</summary><div style="display:flex;flex-direction:column;gap:6px;margin-top:8px;font-size:13px">';
    if (rv.clusters.length) h += '<div>겹침 ' + rv.clusters.length + '묶음 <button type="button" class="sm" data-tab="dup">중복 정리 열기</button></div>';
    rv.otCand.forEach(o => { h += '<div>OT 후보 <b>' + esc(o.member) + '</b> ' + o.n + '회 <button type="button" class="sm" data-otc="' + esc(o.member) + '">OT로</button></div>'; });
    s.ambiguous.forEach(a => { h += '<div>이름 후보 <b>' + esc(a.name) + '</b> → ' + esc(a.cands.join(' / ')) + '</div>'; });
    rv.seq.forEach(q => { h += '<div>회차 점검 <b>' + esc(q.member) + '</b> ' + esc(mdw(q.from) + ' ' + q.fromN + '회차 → ' + mdw(q.to) + ' ' + q.toN + '회차') + ' · 사이 수업 ' + q.actual + '건 (기대 ' + q.expect + ')</div>'; });
    if (rv.unk) h += '<div>미분류 ' + rv.unk + '건 <button type="button" class="sm" data-tab="axis">캘린더 열기</button></div>';
    h += '</div></details>';
  }
  return h + '</div>';
}
function confirmSim() {
  const s = S.sim; if (!s) return;
  Object.entries(s.vov).forEach(([id, v]) => setOv(id, v));
  Object.entries(s.alias).forEach(([a, b]) => { if (!DB.alias[a]) setAlias(DB.alias, a, b); });
  persist.touch('alias'); S.sensors = false;
  note('패치를 확정했어요 · 중복 ' + s.stats.dup + ' · OT ' + s.stats.ot + ' · 노이즈 ' + s.stats.noise + ' · 이름 연결 ' + s.stats.alias); render();
}

function catSel(val, attrs, blank) {
  return '<select ' + attrs + '>' + (blank ? '<option value="">선택</option>' : '') + CATS.filter(c => c[0] !== 'dup').map(([v, l]) => '<option value="' + v + '"' + (v === val ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
}
const catName = c => CATN[c] || c;

/* 이름·제목 분류 */
function viewGroups() {
  const isP = g => PAID(g.cat), nP = S.groups.filter(isP).length, nN = S.groups.length - nP;
  let list = S.groups.filter(g => S.gf === 'all' || (S.gf === 'person' ? isP(g) : !isP(g)));
  if (S.uncOnly) list = list.filter(g => !g.conf);
  const sim = similarTitleSets(S.groups);
  let h = '<div class="card"><div class="bar" style="margin-bottom:8px"><div class="chips">'
    + [['all', '전체 ' + S.groups.length], ['person', '사람 이름 있음 ' + nP], ['none', '이름 없음(누락 검토) ' + nN]].map(([v, l]) => '<button type="button" class="chip' + (S.gf === v ? ' on' : '') + '" data-gf="' + v + '">' + l + '</button>').join('') + '</div><span class="sp"></span>'
    + '<button type="button" class="pri" id="btn-confirm-all">' + ic('check') + '추정 전부 확정</button><label><input type="checkbox" id="opt-unc" ' + (S.uncOnly ? 'checked' : '') + '> 미확정만</label></div>'
    + (sim.length ? '<div class="msg warn" style="margin-bottom:8px">' + ic('alert') + '<span>비슷한 제목: ' + sim.map(l => l.map(esc).join(' / ')).join(' · ') + '</span></div>' : '')
    + '<div class="scroll"><table><thead><tr><th class="l">제목</th><th>건수</th><th>기간</th><th>분류</th><th>회원명</th><th>상태</th><th></th></tr></thead><tbody>';
  list.forEach(g => {
    const i = S.groups.indexOf(g);
    h += '<tr class="' + (g.conf ? '' : 'unc') + '"><td class="l">' + esc(g.title) + '</td><td>' + g.n + '</td><td class="muted">' + esc(mdw(g.first) + (g.last !== g.first ? ' ~ ' + mdw(g.last) : '')) + '</td>'
      + '<td>' + catSel(g.cat === 'unk' ? '' : g.cat, 'data-g="' + i + '" data-k="cat" aria-label="분류"', g.cat === 'unk') + '</td>'
      + '<td><input type="text" list="dl-members" data-g="' + i + '" data-k="member" value="' + esc(g.member || '') + '" aria-label="회원명"></td>'
      + '<td>' + (g.conf ? '<span class="badge c-ok">확정</span>' : g.cat === 'unk' ? '<span class="badge c-unk">미분류</span>' : '<span class="badge c-warn">' + (g.guess ? '이름 추정' : '추정') + '</span>') + '</td>'
      + '<td>' + (g.conf || g.cat === 'unk' ? '' : '<button type="button" class="sm" data-gc="' + i + '">' + ic('check', 14) + '확정</button>') + '</td></tr>';
  });
  if (!list.length) h += '<tr><td colspan="7" class="muted" style="text-align:center">' + (S.groups.length ? '해당하는 제목이 없어요' : '이 달에 일정이 없어요') + '</td></tr>';
  return h + '</tbody></table></div></div>';
}

/* 중복 정리 */
function viewDup() {
  const cl = S.clusters;
  let h = '<div class="card"><div class="bar" style="margin-bottom:8px"><h2 style="margin:0">중복 일정 ' + cl.length + '묶음</h2><span class="sp"></span><button type="button" class="pri" id="btn-dup-all"' + (cl.length ? '' : ' disabled') + '>' + ic('check') + '추천대로 모두 정리</button></div>';
  cl.forEach((c, ci) => {
    const keep = S.keepSel[c.id] || c.keep, mems = [...new Set(c.items.map(e => e.member).filter(Boolean))];
    h += '<div class="cluster"><b>' + esc(mdw(c.items[0].start)) + '</b>';
    c.items.forEach(e => {
      h += '<div class="row"><input type="radio" name="k' + ci + '" data-kc="' + ci + '" value="' + esc(e.id) + '" ' + (e.id === keep ? 'checked' : '') + ' aria-label="남길 일정">'
        + '<span>' + esc(hm(e.start) + '–' + hm(e.end)) + '</span><span><b>' + esc(e.title || '(제목 없음)') + '</b><br><span class="d">' + esc((e.desc || '').slice(0, 90)) + '</span></span>'
        + '<span><span class="badge c-' + e.cat + '">' + catName(e.cat) + '</span> ' + esc(e.member || '') + '</span></div>';
    });
    h += '<div class="bar"><label>회원명 <input type="text" list="dl-members" data-kmem="' + ci + '" value="' + esc(keepMember(c, keep) || mems[0] || '') + '" style="width:130px"></label>'
      + '<button type="button" class="sm pri" data-dc="' + ci + '">정리</button><button type="button" class="sm" data-sep="' + ci + '">둘 다 유지</button></div></div>';
  });
  const dups = S.res.filter(e => e.cat === 'dup');
  if (dups.length) {
    h += '<h2 style="margin-top:14px">제거된 중복 ' + dups.length + '건</h2>';
    dups.forEach(e => { h += '<div class="ev dupe"><span>' + esc(mdw(e.start) + ' ' + hm(e.start)) + '</span><span class="t">' + esc(e.title) + '</span><span></span><span></span><span></span><button type="button" class="sm" data-undo="' + esc(e.id) + '">' + ic('undo', 14) + '되돌리기</button></div>'; });
  }
  return h + '</div>';
}

/* 일정 컨트롤 */
function evCtl(e) {
  const id = esc(e.id), o = store().ov[e.id] || {};
  const co = CATS.map(([v, l]) => '<option value="' + v + '"' + (v === e.cat ? ' selected' : '') + '>' + l + (v === e.cat && !e.conf ? ' (추정)' : '') + '</option>').join('') + (e.cat === 'unk' ? '<option value="" selected>미분류</option>' : '');
  const so = [['', '자동(' + ST_NAME[e.autoStatus] + ')'], ['done', '진행'], ['noshow', '노쇼'], ['cancel', '취소']].map(([v, l]) => '<option value="' + v + '"' + ((o.status || '') === v ? ' selected' : '') + '>' + l + '</option>').join('');
  const ded = o.ded !== undefined ? o.ded : dedDefault();
  return '<select data-ev="' + id + '" data-k="cat" aria-label="분류">' + co + '</select>'
    + '<input type="text" list="dl-members" data-ev="' + id + '" data-k="member" value="' + esc(e.member || '') + '" aria-label="회원명" ' + (PAID(e.cat) ? '' : 'disabled') + '>'
    + '<select data-ev="' + id + '" data-k="status" aria-label="상태">' + so + '</select>'
    + (e.status === 'noshow' && PAID(e.cat) ? '<label><input type="checkbox" data-ev="' + id + '" data-k="ded" ' + (ded ? 'checked' : '') + '> 노쇼 차감</label>' : '<span></span>');
}
const evCls = e => (e.status === 'noshow' ? 'ns' : e.status === 'cancel' ? 'cx' : '') + (NOISE(e.cat) ? ' noise' : e.cat === 'dup' ? ' dupe' : '');
const evRow = e => '<div class="ev ' + evCls(e) + '"><span>' + esc(mdw(e.start) + ' ' + hm(e.start) + '–' + hm(e.end)) + '</span><span class="t" title="' + esc(e.title) + '">' + esc(e.title || '(제목 없음)') + '</span>' + evCtl(e) + '</div>';

/* 회원별 */
function viewMembers() {
  const [y, mo] = S.month.split('-').map(Number), len = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const all = S.calc.filter(r => r.list.length || r.n), rows = all.filter(r => !S.ptOnly || !isOTOnly(r)), aliases = Object.entries(DB.alias).filter(([a, b]) => a !== b);
  let h = '<div class="card"><div class="bar" style="margin-bottom:8px"><label><input type="checkbox" id="opt-ptonly" ' + (S.ptOnly ? 'checked' : '') + '> PT 회원만 보기</label>' + (all.length > rows.length ? '<span class="muted">OT만 ' + (all.length - rows.length) + '명 숨김</span>' : '') + '</div><div class="twocol" style="grid-template-columns:repeat(auto-fill,minmax(340px,1fr))">';
  rows.forEach(r => {
    const N = esc(r.name), byDay = new Map();
    r.list.forEach(e => { const d = new Date(e.start).getUTCDate(); (byDay.get(d) || byDay.set(d, []).get(d)).push(e); });
    let strip = '';
    for (let d = 1; d <= len; d++) {
      const L = byDay.get(d) || [], dn = L.filter(e => e.status === 'done'), wd = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
      let cls = '';
      if (dn.length) cls = dn.some(e => e.cat === 'pt') ? 'pt' : dn.some(e => e.cat === 'ot') ? 'ot' : 'sv'; else if (L.some(e => e.status === 'noshow')) cls = 'ns';
      strip += '<i class="' + cls + (wd === 0 || wd === 6 ? ' we' : '') + '" title="' + esc(L.map(e => hm(e.start) + ' ' + (e.title || '')).join('\n') || (d + '일')) + '">' + d + '</i>';
    }
    const [lt, lc] = levelLabel(r);
    h += '<div class="mcard' + (r.needReview ? ' rv' : '') + '"><div class="bar"><b style="font-size:16px">' + N + '</b><span class="sp"></span><span class="badge ' + lc + '">' + esc(lt) + '</span></div>'
      + (r.similar.length ? '<span class="badge c-warn" style="align-self:flex-start">비슷한 이름: ' + esc(r.similar.join(', ')) + '</span>' : '')
      + '<div class="strip" aria-label="' + N + ' 진행일">' + strip + '</div>'
      + '<div style="font-size:13px">' + (r.dates.length ? esc(r.dates.join(', ')) + ' <b>(' + r.dayCount + '일)</b>' : '진행 없음') + '</div>'
      + '<div class="bar" style="gap:6px"><span class="badge c-pt">PT ' + r.c.pt + '</span><span class="badge c-ot">OT ' + r.c.ot + '</span><span class="badge c-sv">서비스 ' + r.c.sv + '</span>'
      + (r.c.ns ? '<span class="badge c-bad">노쇼 ' + r.c.ns + '</span>' : '') + (r.c.cancel ? '<span class="badge c-other">취소 ' + r.c.cancel + '</span>' : '') + '</div>'
      + '<div class="bar" style="gap:6px"><input type="text" list="dl-members" data-mvin="1" aria-label="통합할 이름" style="width:150px"><button type="button" class="sm" data-mv="' + N + '">' + ic('merge', 14) + '이름 통합</button>'
      + (r.c.pt >= 1 && r.c.pt <= 2 ? '<button type="button" class="sm" data-toot="' + N + '">' + ic('arrow', 14) + 'PT→OT</button>' : '')
      + '<button type="button" class="sm" data-tog="' + N + '">' + (S.open.has(r.name) ? '일정 닫기' : '일정별 보기') + '</button></div>'
      + (S.open.has(r.name) ? r.list.map(evRow).join('') : '') + '</div>';
  });
  if (!rows.length) h += '<span class="muted">분류된 수업이 없어요</span>';
  h += '</div>';
  if (aliases.length) h += '<h2 style="margin-top:14px">통합된 이름</h2><div class="chips">' + aliases.map(([a, b]) => '<span class="chip on">' + esc(a) + ' → ' + esc(b) + ' <button type="button" class="sm" data-unalias="' + esc(a) + '" aria-label="' + esc(a) + ' 통합 해제">' + ic('x', 14) + '</button></span>').join('') + '</div>';
  return h + '</div>';
}

/* PT 점검 캘린더 */
function resetWeek() { const [rs] = monthRange(S.month); S.wk = weekStart(rs); S.sel = null; }
function selPanelBody(sel) {
  return '<h2>' + esc(mdw(sel.start) + ' ' + hm(sel.start) + '–' + hm(sel.end)) + '</h2><p style="margin:0 0 6px"><b>' + esc(sel.title || '(제목 없음)') + '</b></p>'
    + (sel.desc ? '<p class="muted" style="white-space:pre-wrap;max-height:120px;overflow:auto">' + esc(sel.desc) + '</p>' : '')
    + '<div class="chips" style="margin-bottom:8px">' + CATS.map(([v, l]) => '<button type="button" class="chip c-' + v + (sel.cat === v ? ' on' : '') + '" data-qc="' + v + '" data-qe="' + esc(sel.id) + '">' + l + '</button>').join('') + '</div>'
    + '<div style="display:flex;flex-direction:column;gap:6px">' + evCtl(sel) + '</div>'
    + '<button type="button" class="sm" style="margin-top:8px" data-sameg="' + esc(sel.id) + '">' + ic('check', 14) + '같은 제목 ' + S.res.filter(e => e.key === sel.key).length + '건 확정</button>';
}
function viewAxis() {
  const [rs, re] = monthRange(S.month), first = weekStart(rs), last = weekStart(re - 1);
  if (S.wk == null || S.wk < first || S.wk > last) resetWeek();
  const wk = S.wk, wEnd = wk + 7 * DAY, all = S.res.filter(e => e.start >= wk && e.start < wEnd), L = all.filter(e => S.axF.has(e.cat));
  const chips = [...CATS.map(c => c[0]), 'unk'].map(c => '<button type="button" class="chip c-' + c + (S.axF.has(c) ? ' on' : '') + '" data-axf="' + c + '">' + catName(c) + '</button>').join('');
  const hid = {}; all.forEach(e => { if (!S.axF.has(e.cat)) hid[e.cat] = (hid[e.cat] || 0) + 1; });
  const hidTxt = Object.entries(hid).map(([c, n]) => catName(c) + ' ' + n).join(' · ');
  const wkCl = S.clusters.filter(c => c.items[0].start >= wk && c.items[0].start < wEnd);
  const grid = weekGridHTML({ wk, all, list: L, rs, re, sel: S.sel, dayBadge: ds => { const n = all.filter(e => dayStart(e.start) === ds && e.cat === 'pt' && e.status === 'done').length; return n ? '<span class="badge c-pt" style="margin-left:4px">PT ' + n + '</span>' : ''; } });
  const sel = S.res.find(e => e.id === S.sel);
  const panel = '<aside class="wk-p card">' + (sel ? selPanelBody(sel) : '<h2>일정 선택</h2>') + '</aside>';
  let wtabs = '';
  for (let w = first, i = 1; w <= last; w += 7 * DAY, i++) {
    const ev = S.res.filter(e => e.start >= w && e.start < w + 7 * DAY), todo = ev.filter(e => !e.conf || e.cat === 'unk' || (PAID(e.cat) && !e.member)).length + S.clusters.filter(c => c.items[0].start >= w && c.items[0].start < w + 7 * DAY).length;
    wtabs += '<button type="button" class="wtab' + (w === wk ? ' on' : '') + '" data-wkgo="' + w + '">' + i + '주차<small>' + (new Date(w).getUTCMonth() + 1) + '/' + new Date(w).getUTCDate() + '</small>' + (todo ? '<span class="cnt2">' + todo + '</span>' : '<span class="cnt2 ok">' + ic('check', 11) + '</span>') + '</button>';
  }
  return '<div class="card"><div class="bar" style="margin-bottom:8px"><div class="wtabs">' + wtabs + '</div><b>' + esc(mdw(wk) + ' ~ ' + mdw(wk + 6 * DAY)) + '</b>'
    + '<button type="button" class="sm" data-wkn="-1" aria-label="이전 주" ' + (wk <= first ? 'disabled' : '') + '>' + ic('chevron-left', 14) + '</button><button type="button" class="sm" data-wkn="1" aria-label="다음 주" ' + (wk >= last ? 'disabled' : '') + '>' + ic('chevron-right', 14) + '</button>'
    + '<span class="sp"></span><button type="button" class="sm pri" data-wkdup="1" ' + (wkCl.length ? '' : 'disabled') + '>이 주 겹침 ' + wkCl.length + '묶음 정리</button></div>'
    + '<div class="bar" style="margin-bottom:8px"><button type="button" class="sm" data-axmode="pt">PT만</button><button type="button" class="sm" data-axmode="all">전체</button>'
    + '<button type="button" class="sm" data-wkconf="1">' + ic('check', 14) + '이 주 추정 확정</button><span class="muted">숨김 ' + esc(hidTxt || '없음') + '</span></div>'
    + '<div class="chips" style="margin-bottom:8px" title="P PT · O OT · S 서비스 · N 노이즈 · D 중복 · J/K 다음/이전">' + chips + '</div>'
    + '<div class="wk-wrap"><div class="scroll" style="overflow:auto;max-height:70vh">' + grid + '</div>' + panel + '</div></div>';
}

/* 회원 검색 */
const entName = e => e.member || ('제목: ' + (e.title || '(제목 없음)'));
const selPanel = () => { const e = S.res.find(x => x.id === S.sel); return e ? '<div class="card" style="margin-top:10px;background:var(--bg)">' + selPanelBody(e) + '</div>' : ''; };
function viewSearch() {
  return '<div class="card"><div class="bar" style="margin-bottom:8px"><input type="search" id="sq" value="' + esc(S.sq) + '" style="width:240px" aria-label="회원 검색" placeholder="이름"><label><input type="checkbox" id="sall" ' + (S.sAll ? 'checked' : '') + '> 숨긴 일정 포함</label></div><div id="sres"></div></div>';
}
function drawSearch() {
  const box = $('sres'); if (!box) return;
  const q = S.sq.replace(/님/g, '').trim();
  if (!q) { box.innerHTML = ''; return; }
  const base = S.sAll ? S.res : S.res.filter(e => PAID(e.cat));
  const m = base.filter(e => ((e.member || '') + ' ' + (e.title || '')).includes(q)), by = new Map();
  m.forEach(e => { const k = entName(e); (by.get(k) || by.set(k, []).get(k)).push(e); });
  if (!by.size) { box.innerHTML = '<span class="muted">결과 없음</span>'; return; }
  const names = [...by.keys()].sort((a, b) => a.localeCompare(b, 'ko'));
  if (!S.sSel || ![...S.sSel].some(n => by.has(n))) S.sSel = new Set(names); else S.sSel = new Set([...S.sSel].filter(n => by.has(n)));
  const SE = m.filter(e => S.sSel.has(entName(e))).sort((a, b) => a.start - b.start), picked = names.filter(n => S.sSel.has(n));
  let h = '<div class="chips" style="margin-bottom:8px">' + names.map(n => '<label class="chip' + (S.sSel.has(n) ? ' on' : '') + '"><input type="checkbox" data-sname="' + esc(n) + '" ' + (S.sSel.has(n) ? 'checked' : '') + '> ' + esc(n) + ' (' + by.get(n).length + ')</label>').join('') + '</div>';
  const real = picked.filter(n => !n.startsWith('제목: '));
  if (real.length > 1) h += '<div class="bar" style="margin-bottom:8px"><input type="text" list="dl-members" id="mtarget" aria-label="합칠 이름" value="' + esc(real.find(n => n.length === 3) || real[0]) + '" style="width:130px"><button type="button" class="sm pri" data-smerge="1">' + ic('merge', 14) + '선택한 이름 통합</button></div>';
  h += '<div class="tabs" style="margin-bottom:10px">' + [['list', '출석 목록'], ['month', '월간 캘린더'], ['week', '주간 캘린더']].map(([v, l]) => '<button type="button" data-sv="' + v + '" class="' + (S.sv === v ? 'on' : '') + '">' + l + '</button>').join('') + '</div>';
  h += S.sv === 'list' ? searchList(picked, SE) : S.sv === 'month' ? searchMonth(SE) : searchWeek(SE);
  box.innerHTML = h;
}
function searchList(picked, SE) {
  let h = '';
  picked.forEach(n => {
    const L = SE.filter(e => entName(e) === n), c = { pt: 0, ot: 0, sv: 0, ns: 0, cx: 0 };
    L.forEach(e => { if (e.status === 'noshow') c.ns++; else if (e.status === 'cancel') c.cx++; else if (PAID(e.cat)) c[e.cat]++; });
    const days = new Set(L.filter(e => e.status === 'done' && PAID(e.cat)).map(e => dayStart(e.start)));
    h += '<div class="mcard" style="margin-bottom:10px"><div class="bar"><b style="font-size:16px">' + esc(n) + '</b><span class="sp"></span><span class="badge c-pt">PT ' + c.pt + '</span><span class="badge c-ot">OT ' + c.ot + '</span><span class="badge c-sv">서비스 ' + c.sv + '</span><span class="badge c-bad">노쇼 ' + c.ns + '</span><span class="badge c-other">취소 ' + c.cx + '</span><b>출석 ' + days.size + '일</b></div>'
      + '<div class="chips">' + L.map(e => { const cls = e.status === 'noshow' ? 'c-bad' : e.status === 'cancel' ? 'c-other' : 'c-' + e.cat; return '<button type="button" class="chip on ' + cls + '" data-sel="' + esc(e.id) + '" title="' + esc(e.title) + '">' + esc(mdw(e.start) + ' ' + hm(e.start)) + (e.status === 'noshow' ? ' 노쇼' : e.status === 'cancel' ? ' 취소' : e.cat === 'ot' ? ' OT' : e.cat === 'sv' ? ' 서비스' : '') + '</button>'; }).join('') + '</div>'
      + L.map(evRow).join('') + '</div>';
  });
  return h + selPanel();
}
function searchMonth(SE) { const [rs, re] = monthRange(S.month); return '<div class="scroll" style="padding:1px">' + monthGridHTML({ rs, re, list: SE, sel: S.sel }) + '</div>' + selPanel(); }
function searchWeek(SE) {
  const [rs, re] = monthRange(S.month), first = weekStart(rs), last = weekStart(re - 1);
  if (S.swk == null || S.swk < first || S.swk > last) { const f = SE.find(e => e.start >= rs && e.start < re); S.swk = f ? weekStart(f.start) : first; }
  const wk = S.swk, all = SE.filter(e => e.start >= wk && e.start < wk + 7 * DAY);
  return '<div class="bar" style="margin-bottom:6px"><button type="button" class="sm" data-swk="-1" aria-label="이전 주" ' + (wk <= first ? 'disabled' : '') + '>' + ic('chevron-left', 14) + '</button><b>' + esc(mdw(wk) + ' ~ ' + mdw(wk + 6 * DAY)) + '</b><button type="button" class="sm" data-swk="1" aria-label="다음 주" ' + (wk >= last ? 'disabled' : '') + '>' + ic('chevron-right', 14) + '</button><span class="muted">' + all.length + '건</span></div>'
    + '<div class="scroll" style="overflow:auto;max-height:70vh">' + weekGridHTML({ wk, all, list: all, rs, re, sel: S.sel }) + '</div>' + selPanel();
}

/* 정산·잔여 */
const inp = (r, f) => '<input type="number" step="1" data-n="' + esc(r.name) + '" data-f="' + f + '" value="' + esc(r.m[f]) + '" aria-label="' + esc(r.name + ' ' + f) + '">';
function viewSettle() {
  const rows = S.calc.filter(r => r.list.length || r.n || S.imp), vis = rows.filter(r => (!S.rvOnly || r.needReview) && (!S.hideOT || !isOTOnly(r))), hid = rows.filter(r => S.hideOT && isOTOnly(r)).length;
  let h = '<div class="card settle"><div class="bar" style="margin-bottom:8px"><h2 style="margin:0">회원별 정산</h2><span class="sp"></span>'
    + '<label><input type="checkbox" id="opt-ns" ' + (S.nsInPT ? 'checked' : '') + '> 차감 노쇼를 PT 정산에 포함</label><label><input type="checkbox" id="opt-rv" ' + (S.rvOnly ? 'checked' : '') + '> 검토 필요만</label><label><input type="checkbox" id="opt-hideot" ' + (S.hideOT ? 'checked' : '') + '> OT만 있는 회원 숨기기' + (hid ? ' (' + hid + ')' : '') + '</label><input type="search" id="setq" value="' + esc(S.setQ) + '" style="width:160px" aria-label="이름 검색" placeholder="이름 검색"></div>'
    + '<div class="scroll"><table><thead><tr><th>회원</th>' + (S.sim ? '<th>PT 시뮬</th>' : '') + '<th class="l">진행일</th><th>진행</th><th>PT 정산</th><th>OT</th><th>서비스</th><th>PT→서비스</th><th>노쇼</th><th>취소</th><th>월초 정규</th><th>월초 서비스</th><th>조정 정규(±)</th><th>조정 서비스(±)</th><th>월말 정규</th><th>월말 서비스</th><th>판정</th><th>확인</th><th class="l">특이사항</th></tr></thead><tbody>';
  vis.forEach(r => {
    const N = esc(r.name), LB = { n: '진행', settle: 'PT 정산', ot: 'OT', sv: '서비스', ns: '노쇼', cancel: '취소', closeReg: '월말 정규', closeSvc: '월말 서비스' }, c = k => '<td data-c="' + k + '" data-n="' + N + '" data-l="' + LB[k] + '"></td>';
    const sim = r.similar.length ? ' <span class="badge c-warn">유사: ' + esc(r.similar.join(', ')) + '</span>' : '';
    const base = S.calcBase.find(x => x.name === r.name), sg = suggestShift(r);
    const simTd = S.sim ? '<td data-c="simpt" data-n="' + N + '" data-l="PT 시뮬">' + (base ? simDiff(base.c.pt, r.c.pt) : '신규') + '</td>' : '';
    h += '<tr data-row="' + N + '" class="' + (r.needReview ? 'review' : '') + '"><td>' + N + sim + '</td>' + simTd + '<td class="wrap2" style="min-width:190px;font-size:13px" data-c="dates" data-n="' + N + '" data-l="진행일"></td>'
      + c('n') + c('settle') + c('ot') + c('sv') + '<td data-l="PT→서비스">' + inp(r, 'svShift') + (sg && !(+r.m.svShift) ? '<button type="button" class="sm" data-shift="' + N + '">' + sg + '회 전환</button>' : '') + '</td>' + c('ns') + c('cancel') + '<td data-l="월초 정규">' + inp(r, 'openReg') + '</td><td data-l="월초 서비스">' + inp(r, 'openSvc') + '</td><td data-l="조정 정규">' + inp(r, 'adjReg') + '</td><td data-l="조정 서비스">' + inp(r, 'adjSvc') + '</td>'
      + c('closeReg') + c('closeSvc') + '<td data-c="lv" data-n="' + N + '" data-l="판정"></td><td data-l="확인"><input type="checkbox" data-n="' + N + '" data-f="ok" ' + (r.m.ok ? 'checked' : '') + ' aria-label="' + N + ' 확인"></td>'
      + '<td data-l="특이사항"><input type="text" class="memo" data-n="' + N + '" data-f="memo" value="' + esc(r.m.memo) + '" aria-label="' + N + ' 특이사항"></td></tr>';
  });
  if (!vis.length) h += '<tr><td colspan="19" class="muted" style="text-align:center">표시할 회원이 없어요</td></tr>';
  return h + '</tbody></table></div></div><div class="card" id="export"></div>';
}
const simDiff = (a, b) => a === b ? String(b) : '<b style="color:var(--bad)">' + a + ' → ' + b + '</b>';
function applySettleFilter() {
  const q = S.setQ.replace(/님/g, '').trim();
  document.querySelectorAll('tr[data-row]').forEach(tr => { tr.hidden = !!q && !tr.dataset.row.includes(q); });
}
function updateCells() {
  const map = new Map(S.calc.map(r => [r.name, r]));
  document.querySelectorAll('[data-c]').forEach(td => {
    const r = map.get(td.dataset.n); if (!r) return; const k = td.dataset.c;
    if (k === 'simpt') { const b = S.calcBase.find(x => x.name === r.name); td.innerHTML = b ? simDiff(b.c.pt, r.c.pt) : '신규'; return; }
    if (k === 'lv') { const [t, c] = levelLabel(r); td.innerHTML = '<span class="badge ' + c + '">' + esc(t) + '</span>'; return; }
    const v = { dates: r.dates.length ? r.dates.join(', ') + ' (' + r.dayCount + '일)' : '-', n: r.n, settle: r.settle, ot: r.c.ot, sv: r.c.sv, ns: r.c.ns ? r.c.ns + (r.c.nsPT + r.c.nsSV ? ' (차감 ' + (r.c.nsPT + r.c.nsSV) + ')' : '') : 0, cancel: r.c.cancel, closeReg: r.closeReg == null ? '-' : r.closeReg, closeSvc: r.closeSvc == null ? '-' : r.closeSvc }[k];
    td.textContent = v;
    if (k === 'closeReg' || k === 'closeSvc') { const x = k === 'closeReg' ? r.closeReg : r.closeSvc; td.style.color = x != null && x < 0 ? 'var(--bad)' : ''; td.style.fontWeight = '700'; }
  });
}
/* ---- 서명 리스트: 고른 달에 진행한 수업의 서명을 수업 순서대로, 서명 시각(초 단위)과 함께 ---- */
const SIG = { month: '', list: null, busy: false, err: '', img: null };
async function loadSigList() {
  if (!sb || !sbUid) { SIG.err = '로그인한 뒤에 볼 수 있어요'; SIG.list = []; SIG.month = S.month; return; }
  const [a, b] = monthRange(S.month), day = t => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
  SIG.busy = true; SIG.err = ''; SIG.img = null; renderExport();
  try {
    const [r, pe] = await Promise.all([
      sb.from('wlp_class_done').select('schedule_id,person_id,class_day,class_start_min,completed_at,status,duration_ms,signature_path,signature_purged_at').eq('staff_id', sbUid).gte('class_day', day(a)).lt('class_day', day(b)),
      sb.from('wlp_people').select('id,name').eq('owner_id', sbUid)]);
    if (r.error) throw r.error;
    SIG.list = buildSignList(r.data || [], pe.error ? [] : (pe.data || [])); SIG.month = S.month;
  } catch (e) { SIG.list = []; SIG.err = /wlp_class_done|status/i.test(String(e && e.message)) ? '서버 설정(SQL 23)을 먼저 실행해 주세요' : '불러오지 못했어요'; }
  SIG.busy = false; renderExport();
}
async function showSigImg(path) {
  SIG.img = { path, url: '', err: '' }; renderExport();
  const r = await sb.storage.from('signatures').createSignedUrl(path, 120);
  SIG.img = r.error || !r.data ? { path, url: '', err: '이미지를 열지 못했어요' } : { path, url: r.data.signedUrl, err: '' }; renderExport();
}
function sigHTML() {
  if (!SIG.list && !SIG.busy) return '';
  if (SIG.busy) return '<p class="muted" style="margin-top:10px">불러오는 중…</p>';
  const l = SIG.list || [];
  return '<div style="margin-top:12px"><div class="bar"><b>' + esc(SIG.month) + ' 서명 ' + l.length + '건</b><button type="button" id="btn-sigcopy">' + ic('copy') + '목록 복사</button><button type="button" id="btn-sigx">' + ic('x') + '닫기</button></div>'
    + (SIG.err ? '<p class="muted">' + esc(SIG.err) + '</p>' : '')
    + '<div class="scroll"><table><thead><tr><th>수업</th><th>회원</th><th>서명 시각</th><th>상태</th><th></th></tr></thead><tbody>'
    + (l.map(x => '<tr><td>' + esc(x.day.slice(5).replace('-', '/') + ' ' + x.time) + '</td><td>' + esc(x.name) + '</td><td>' + esc(x.signedAt) + '</td><td>' + (x.pending ? '보관' : '확정') + '</td><td>'
      + (x.path ? '<button type="button" data-sigimg="' + esc(x.path) + '">서명 보기</button>' : x.purged ? '<span class="muted">삭제됨</span>' : '') + '</td></tr>').join('') || '<tr><td colspan="5" class="muted">이 달에 받은 서명이 없어요</td></tr>')
    + '</tbody></table></div>'
    + (SIG.img ? '<div class="card" style="margin-top:8px">' + (SIG.img.url ? '<img src="' + esc(SIG.img.url) + '" alt="서명" style="max-width:100%;background:#fff;border:1px solid #8884;border-radius:8px">' : '<span class="muted">' + esc(SIG.img.err || '불러오는 중…') + '</span>') + '<div class="bar" style="margin-top:6px"><button type="button" id="btn-sigimgx">' + ic('x') + '닫기</button></div></div>' : '')
    + '</div>';
}
function renderExport() {
  const I = S.imp, opts = I ? I.rows[0].map((h, i) => [i, h]) : [];
  const sel = (id, cur, none, label) => '<label class="v">' + label + '<select id="' + id + '">' + (none ? '<option value="-1">사용 안 함</option>' : '') + opts.map(([i, h]) => '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + esc(h) + '</option>').join('') + '</select></label>';
  $('export').innerHTML = '<h2>내보내기</h2><div class="twocol"><div style="display:flex;flex-direction:column;gap:8px"><label class="v">회원목록 CSV<input type="file" id="csvfile" accept=".csv,text/csv"></label>'
    + (I ? sel('c-name', I.nameCol, 0, '이름 열') + sel('c-reg', I.regCol, 1, '정규 잔여 열') + sel('c-svc', I.svcCol, 1, '서비스 잔여 열')
      + '<div class="bar"><button type="button" id="btn-fill">월초 잔여 채우기</button><button type="button" id="btn-upd" class="pri">' + ic('download') + '갱신된 회원목록</button></div><span class="muted">' + esc(importReport(I, S.calc)) + '</span>' : '')
    + '</div><div class="bar" style="align-content:flex-start"><button type="button" id="btn-sum" class="pri">' + ic('download') + '정산 요약</button><button type="button" id="btn-carry">' + ic('download') + nextLabel(S.month) + ' 이월 잔여</button><button type="button" id="btn-pure">' + ic('download') + '순수 PT 일정</button><button type="button" id="btn-copy">' + ic('copy') + '보고문 복사</button><button type="button" id="btn-sig">' + ic('file') + '서명 리스트</button></div></div>' + sigHTML()
    + (S.preview ? '<textarea id="preview" readonly style="min-height:150px;margin-top:10px" aria-label="내보낼 내용">' + esc(S.preview) + '</textarea>' : '');
}
function download(name, text, mime) {
  const url = URL.createObjectURL(new Blob([text], { type: mime || 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const saveCSV = (name, text) => { download(name, text); note(name + ' 저장'); };

/* ---------- 설정·기록 ---------- */
function openCfg() {
  const c = DB.cfg, f = (k, l) => '<label class="v">' + l + '<textarea data-cfg="' + k + '">' + esc((c[k] || []).join('\n')) + '</textarea></label>';
  $('cfgdlg').innerHTML = '<form method="dialog" style="display:flex;flex-direction:column;gap:10px"><div class="bar"><h2 style="margin:0">설정</h2><span class="sp"></span><button type="submit" class="sm" aria-label="닫기">' + ic('x', 14) + '</button></div>'
    + f('members', '회원 명단') + f('noshow', '노쇼 키워드') + f('cancel', '취소 키워드') + f('exclude', '비수업 키워드') + f('notName', '이름으로 보지 않을 단어')
    + '<label><input type="checkbox" data-cfg="nsDefaultDed" ' + (c.nsDefaultDed !== false ? 'checked' : '') + '> 노쇼는 기본으로 차감</label></form>';
  $('cfgdlg').showModal();
}

async function importDB(file) {
  let nd; try { nd = importJSON(await file.text()); } catch (e) { note(e.message, 1); return; }
  if (!window.confirm('지금 기록을 이 파일의 기록으로 바꿀까요?')) return;
  const oldKeys = new Set(['cfg', 'rules', 'alias', ...Object.keys(DB.months).map(m => 'm:' + m)]);
  DB = nd;
  const keep = new Set(['cfg', 'rules', 'alias', ...Object.keys(DB.months).map(m => 'm:' + m)]);
  if (server) { try { await server.removeKeys([...oldKeys].filter(k => !keep.has(k))); } catch (e) { /* 다음 저장 때 다시 맞춘다 */ } }
  persist.touchAll(); persist.flush();
  note('기록을 가져왔어요'); if (S.month) render();
}

/* ---------- 스케줄러 ---------- */
function useForSettle(list) {
  if (!list.length) { note('스케줄러에 일정이 없어요', 1); return; }
  S.src = 'cell'; S.cellEv = list.map(toTS); S.cellOv = cellOv(list); S.raw = []; S.allDay = 0; S.warns = [];
  const days = list.map(e => e.day).sort(), ms = []; let [y, mo] = days[0].slice(0, 7).split('-').map(Number); const [y2, mo2] = days[days.length - 1].slice(0, 7).split('-').map(Number);
  while (y < y2 || (y === y2 && mo <= mo2)) { ms.push(y + '-' + pad(mo)); mo++; if (mo > 12) { mo = 1; y++; } }
  S.months = ms.slice(-24); const nd = new Date(Date.now() + KST), prev = ym(Date.UTC(nd.getUTCFullYear(), nd.getUTCMonth() - 1, 1));
  S.month = S.months.includes(prev) ? prev : S.months[S.months.length - 1]; S.fileName = '스케줄러';
  $('month').disabled = false; $('month').innerHTML = S.months.map(m => '<option value="' + m + '">' + m.replace('-', '년 ') + '월</option>').join(''); $('month').value = S.month;
  $('droptxt').innerHTML = ic('calendar') + esc('스케줄러 · ' + list.length + '건');
  S.open = new Set(); S.tab = 'members'; S.sensors = true; S.notice = null; resetWeek(); $('main').style.display = 'flex';
  SCHD.SC.open = false; SCHD.draw(); render(); window.scrollTo(0, 0);
}
const SCHD = createScheduler({ $, getSb: () => (sb && sbUid) ? { sb, uid: sbUid } : null, getLink: () => (sb && linkToken) ? { sb, token: linkToken } : null, note, mergeNames, getDB: () => DB, touch: k => persist.touch(k), useForSettle });

/* ---------- 재등록 예상 ---------- */
const R = { open: false, src: 'file', sheets: null, si: 0, cols: null, fname: '', base: addMonths(ym(Date.now() + KST), -1), q: '', fc: [] };
function renewHist() { const h = {}; Object.entries(DB.months).forEach(([m, v]) => { if (v && v.used) h[m] = v.used; }); return h; }
function renewBuild() {
  let list = [];
  if (R.src === 'calc') list = S.calc.filter(r => r.n || r.list.length).map(r => ({ name: r.name, reg: r.closeReg, svc: r.closeSvc, used: r.settle + r.c.sv + r.c.nsSV, memo: r.m.memo || '' }));
  else if (R.sheets) { const rows = R.sheets[R.si].rows; if (findHeader(rows) >= 0 && R.cols) list = parseMembers(rows, R.cols); }
  R.fc = forecast(list, R.base, renewHist());
}
const rnSel = (id, label, cols, cur, none) => { const h = R.sheets[R.si].rows[findHeader(R.sheets[R.si].rows)] || []; return '<label class="v">' + label + '<select id="' + id + '">' + (none ? '<option value="-1">자동</option>' : '') + h.map((v, i) => v === '' ? '' : '<option value="' + i + '"' + (i === cur ? ' selected' : '') + '>' + esc(v) + '</option>').join('') + '</select></label>'; };
function drawRenew() {
  const box = $('renew'); box.hidden = !R.open; if (!R.open) return;
  renewBuild();
  let h = '<div class="bar" style="margin-bottom:10px;gap:8px"><h2 style="margin:0">재등록 예상</h2><span class="sp"></span>'
    + '<label class="drop" style="padding:6px 12px" for="rn-file"><input id="rn-file" type="file" accept=".xlsx,.csv,text/csv" hidden><span>' + ic('file') + esc(R.src === 'file' && R.fname ? R.fname : '정산표 불러오기') + '</span></label>'
    + (S.calc.length ? '<button type="button" class="sm' + (R.src === 'calc' ? ' pri' : '') + '" id="btn-rn-calc">정산 결과로 보기</button>' : '')
    + '<label class="v">기준 월<input type="month" id="rn-month" value="' + R.base + '"></label>'
    + '<input type="search" id="rn-q" value="' + esc(R.q) + '" style="width:150px" aria-label="이름 검색" placeholder="이름 검색">'
    + '<button type="button" class="sm" id="btn-rn-save"' + (R.fc.length ? '' : ' disabled') + '>' + ic('drive', 14) + '소진 기록 저장</button>'
    + '<button type="button" class="sm" id="btn-rn-csv"' + (R.fc.length ? '' : ' disabled') + '>' + ic('download', 14) + 'CSV</button></div>';
  if (R.src === 'file' && R.sheets) {
    h += '<details style="margin-bottom:10px"><summary>' + ic('sliders', 14) + '열 선택</summary><div class="bar" style="gap:8px;margin-top:8px">'
      + (R.sheets.length > 1 ? '<label class="v">시트<select id="rn-sheet">' + R.sheets.map((sh, i) => '<option value="' + i + '"' + (i === R.si ? ' selected' : '') + '>' + esc(sh.name) + '</option>').join('') + '</select></label>' : '')
      + rnSel('rn-c-name', '회원', 0, R.cols.name) + rnSel('rn-c-reg', '정규 잔여', 0, R.cols.reg) + rnSel('rn-c-svc', '서비스 잔여', 0, R.cols.svc, 1) + rnSel('rn-c-used', '월 소진', 0, R.cols.used, 1) + '</div></details>';
  }
  if (!R.fc.length) { box.innerHTML = h + '<span class="muted">회원이 없어요</span>'; return; }
  const alerts = R.fc.filter(r => r.alert).length;
  h += '<div class="bar" style="gap:6px;margin-bottom:8px">' + BUCKETS.map(([k, l]) => { const n = R.fc.filter(r => r.bucket === k).length; return n ? '<span class="badge ' + (k === 'now' ? 'c-bad' : k === 'm1' ? 'c-warn' : k === 'm2' ? 'c-ot' : 'c-other') + '">' + l + ' ' + n + '</span>' : ''; }).join('')
    + (alerts ? '<span class="badge c-warn">' + ic('alert', 12) + ' 중간점검 ' + alerts + '</span>' : '') + '</div>';
  BUCKETS.forEach(([k, l]) => {
    const L = R.fc.filter(r => r.bucket === k); if (!L.length) return;
    h += '<h3 style="margin:12px 0 6px">' + l + ' <span class="cnt2 ok">' + L.length + '</span></h3><div class="scroll"><table><thead><tr><th>회원</th><th>정규</th><th>서비스</th><th>수업권</th><th>월 소진</th><th>남은 개월</th><th class="l">알림</th></tr></thead><tbody>'
      + L.map(r => '<tr data-rn="' + esc(r.name) + '"><td>' + esc(r.name) + '</td><td>' + (r.reg ?? '-') + (r.calc ? '*' : '') + '</td><td>' + (r.svc ?? '-') + '</td><td><b>' + (r.remain ?? '-') + '</b></td><td>' + fmt1(r.avg) + (r.months > 1 ? ' <span class="muted">(' + r.months + '개월)</span>' : '') + '</td><td>' + fmt1(r.monthsLeft) + '</td><td class="l">' + (r.alert ? '<span class="badge c-warn">' + ic('alert', 12) + ' ' + ALERT_TEXT + '</span>' : '') + '</td></tr>').join('')
      + '</tbody></table></div>';
  });
  box.innerHTML = h; applyRenewFilter();
}
function applyRenewFilter() { const q = R.q.replace(/님/g, '').trim(); document.querySelectorAll('tr[data-rn]').forEach(tr => { tr.hidden = !!q && !tr.dataset.rn.includes(q); }); }
function rnPickSheet(i) { R.si = i; const rows = R.sheets[i].rows, h = findHeader(rows); R.cols = h >= 0 ? guessCols(rows[h]) : { name: -1, reg: -1, svc: -1, used: -1, memo: -1 }; }
async function loadRenewFile(f) {
  try {
    let sheets;
    if (/\.csv$/i.test(f.name)) sheets = [{ name: f.name, rows: parseCSV(await f.text()) }];
    else sheets = (await readXlsx(await f.arrayBuffer())).sheets;
    const i = pickSheet(sheets); if (i == null) { note('회원 열이 있는 표를 찾지 못했어요', 1); return; }
    R.sheets = sheets; R.fname = f.name; R.src = 'file'; rnPickSheet(i); note(''); drawRenew();
  } catch (e) { note('파일을 읽지 못했어요', 1); }
}
function saveRenew() {
  const mo = DB.months[R.base] || (DB.months[R.base] = emptyMonth()); Object.assign(mo, snapshot(R.fc));
  persist.touch('m:' + R.base); note(R.base.replace('-', '년 ') + '월 소진 기록을 저장했어요');
}

/* ---------- 이벤트 ---------- */
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.id === 'rn-q') { R.q = t.value; applyRenewFilter(); return; }
  if (t.id === 'setq') { S.setQ = t.value; applySettleFilter(); return; }
  if (t.id === 'sq') { S.sq = t.value; S.sSel = null; S.swk = null; drawSearch(); return; }
  if (t.dataset.f && t.dataset.n && t.type !== 'checkbox') { const m = store().members; (m[t.dataset.n] || (m[t.dataset.n] = {}))[t.dataset.f] = t.value; touchM(); recalc(); updateCells(); }
});
document.addEventListener('change', ev => {
  const t = ev.target;
  if (t.id === 'sch-owner' || (t.classList && t.classList.contains('pend-sel'))) { SCHD.change(t); return; }
  if (t.dataset.cfg) {
    const k = t.dataset.cfg;
    if (k === 'nsDefaultDed') DB.cfg.nsDefaultDed = t.checked; else DB.cfg[k] = lines(t.value).map(x => (k === 'noshow' || k === 'cancel' || k === 'exclude') ? x.toLowerCase() : x);
    persist.touch('cfg'); if (S.month) render(); return;
  }
  if (t.id === 'rn-file' && t.files[0]) { loadRenewFile(t.files[0]); t.value = ''; return; }
  if (t.id === 'rn-month') { if (t.value) { R.base = t.value; drawRenew(); } return; }
  if (t.id === 'rn-sheet') { rnPickSheet(+t.value); drawRenew(); return; }
  if (/^rn-c-/.test(t.id)) { R.cols[t.id.slice(5)] = +t.value; drawRenew(); return; }
  if (t.id === 'sall') { S.sAll = t.checked; S.sSel = null; drawSearch(); return; }
  if (t.dataset.sname != null) { if (S.sSel) { S.sSel.has(t.dataset.sname) ? S.sSel.delete(t.dataset.sname) : S.sSel.add(t.dataset.sname); } drawSearch(); return; }
  if (t.dataset.g != null && t.dataset.k) {
    const g = S.groups[+t.dataset.g]; if (!g) return;
    if (t.dataset.k === 'cat') setRule(g.key, { cat: t.value }); else setRule(g.key, { cat: PAID(g.cat) ? g.cat : 'pt', member: t.value.trim() || null });
    render();
  } else if (t.dataset.ev) {
    const k = t.dataset.k;
    if (k === 'ded') setOv(t.dataset.ev, { ded: t.checked === dedDefault() ? '' : t.checked });
    else setOv(t.dataset.ev, { [k]: t.value.trim() });
    render();
  } else if (t.dataset.kc != null) { const c = S.clusters[+t.dataset.kc]; if (c) S.keepSel[c.id] = t.value; }
  else if (t.dataset.f && t.dataset.n && t.type === 'checkbox') { const m = store().members; (m[t.dataset.n] || (m[t.dataset.n] = {}))[t.dataset.f] = t.checked; touchM(); recalc(); render(); }
  else if (t.id === 'month') { S.month = t.value; S.open = new Set(); S.notice = null; resetWeek(); render(); }
  else if (t.id === 'opt-ns') { S.nsInPT = t.checked; render(); }
  else if (t.id === 'opt-rv') { S.rvOnly = t.checked; render(); }
  else if (t.id === 'opt-hideot') { S.hideOT = t.checked; render(); }
  else if (t.id === 'opt-ptonly') { S.ptOnly = t.checked; render(); }
  else if (t.id === 'opt-unc') { S.uncOnly = t.checked; render(); }
  else if (t.id === 'icsfile' && t.files[0]) readFile(t.files[0]);
  else if (t.id === 'dbfile' && t.files[0]) { importDB(t.files[0]); t.value = ''; }
  else if (t.id === 'csvfile' && t.files[0]) readCSV(t.files[0]);
  else if (t.id === 'c-name' || t.id === 'c-reg' || t.id === 'c-svc') { S.imp.nameCol = +$('c-name').value; S.imp.regCol = +$('c-reg').value; S.imp.svcCol = +$('c-svc').value; renderExport(); }
});
document.addEventListener('click', async ev => {
  const sl = ev.target.closest('#sch [data-slot]');
  if (sl && !ev.target.closest('button') && SCHD.slotClick(sl, ev)) return;
  const dd = ev.target.closest('#sch [data-day]');
  if (dd && !ev.target.closest('button')) { SCHD.dayClick(dd); return; }
  const b = ev.target.closest('button'); if (!b) return;
  if (b.closest('#sch')) { await SCHD.click(b); return; }
  const d = b.dataset;
  if (b.id === 'btn-sch') { SCHD.openPanel(); return; }
  if (b.id === 'btn-cfg') openCfg();
  else if (b.id === 'btn-exp-db') download('타임세이버기록_' + new Date().toISOString().slice(0, 10).replace(/-/g, '') + '.json', exportJSON(DB), 'application/json;charset=utf-8');
  else if (b.id === 'btn-imp-db') $('dbfile').click();
  else if (d.tab) { S.tab = d.tab; render(); }
  else if (b.id === 'btn-renew') { R.open = !R.open; if (R.open && !R.sheets && S.calc.length) { R.src = 'calc'; R.base = S.month; } drawRenew(); }
  else if (b.id === 'btn-rn-calc') { R.src = 'calc'; if (S.month) R.base = S.month; drawRenew(); }
  else if (b.id === 'btn-rn-save') saveRenew();
  else if (b.id === 'btn-rn-csv') saveCSV('재등록예상_' + R.base + '.csv', renewCSV(R.fc));
  else if (b.id === 'btn-sim-ok') confirmSim();
  else if (b.id === 'btn-sim-off') { S.sensors = false; render(); }
  else if (b.id === 'btn-sim-on') { S.sensors = true; render(); }
  else if (d.simgo) { S.tab = 'settle'; render(); }
  else if (d.otc) { const o = S.sim && S.sim.review.otCand.find(x => x.member === d.otc); if (o) { o.ids.forEach(id => setOv(id, { cat: 'ot' })); render(); } }
  else if (d.shift) { const r = S.calc.find(x => x.name === d.shift); if (r) { const m = store().members; (m[r.name] || (m[r.name] = {})).svShift = String(suggestShift(r)); touchM(); render(); } }
  else if (d.gf) { S.gf = d.gf; drawView(); }
  else if (d.gc != null) { const g = S.groups[+d.gc]; setRule(g.key, { cat: g.cat, member: PAID(g.cat) ? g.member : null }); render(); }
  else if (b.id === 'btn-confirm-all') { S.groups.forEach(g => { if (!g.conf && g.cat !== 'unk') setRule(g.key, { cat: g.cat, member: PAID(g.cat) ? g.member : null }); }); render(); }
  else if (d.dc != null) { const c = S.clusters[+d.dc], kin = document.querySelector('[data-kmem="' + d.dc + '"]'); tidyCluster(c, kin ? kin.value.trim() : null); render(); }
  else if (d.sep != null) { applyPatch(clusterKeepBoth(S.clusters[+d.sep])); render(); }
  else if (b.id === 'btn-dup-all') { [...S.clusters].forEach(c => tidyCluster(c)); render(); }
  else if (d.wkdup) { const wk = S.wk; S.clusters.filter(c => c.items[0].start >= wk && c.items[0].start < wk + 7 * DAY).forEach(c => tidyCluster(c)); render(); }
  else if (d.sel) { S.sel = d.sel; drawView(); }
  else if (d.sv) { S.sv = d.sv; drawSearch(); }
  else if (d.swk) { S.swk += (+d.swk) * 7 * DAY; drawSearch(); }
  else if (d.smerge) {
    const t = $('mtarget').value.trim(); if (!t) { note('합칠 이름을 적어 주세요', 1); return; }
    const from = [...S.sSel].filter(n => !n.startsWith('제목: ') && n !== t); let n = 0;
    for (const f of from) if (mergeNames(f, t)) n++;
    S.sSel = null; if (n) note(n + '개 이름을 ' + t + '(으)로 통합했어요'); render();
  }
  else if (d.axmode) { S.axF = d.axmode === 'pt' ? new Set(['pt', 'unk']) : new Set([...CATS.map(c => c[0]), 'unk']); drawView(); }
  else if (d.wkconf) { const wk = S.wk; S.res.filter(e => e.start >= wk && e.start < wk + 7 * DAY && S.axF.has(e.cat) && !e.conf).forEach(e => setOv(e.id, { cat: e.cat })); render(); }
  else if (d.wkgo) { S.wk = +d.wkgo; S.sel = null; drawView(); }
  else if (d.wkn != null) { S.wk += (+d.wkn) * 7 * DAY; S.sel = null; drawView(); }
  else if (d.qc) { setOv(d.qe, { cat: d.qc }); render(); }
  else if (d.sameg) { const e = S.res.find(x => x.id === d.sameg); if (e) { setRule(e.key, { cat: e.cat, member: PAID(e.cat) ? e.member : null }); render(); } }
  else if (d.undo) { setOv(d.undo, { cat: '' }); render(); }
  else if (d.axf) { S.axF.has(d.axf) ? S.axF.delete(d.axf) : S.axF.add(d.axf); drawView(); }
  else if (d.tog != null) { S.open.has(d.tog) ? S.open.delete(d.tog) : S.open.add(d.tog); drawView(); }
  else if (d.mv != null) {
    const v = b.closest('.mcard').querySelector('[data-mvin]').value.trim();
    if (!v || v === d.mv) { note('통합할 이름을 적어 주세요', 1); return; }
    if (mergeNames(d.mv, v)) { note(d.mv + ' → ' + v + ' 통합'); render(); }
  }
  else if (d.unalias) { delete DB.alias[d.unalias]; persist.touch('alias'); render(); }
  else if (d.toot) { S.res.filter(e => e.member === d.toot && e.cat === 'pt').forEach(e => setOv(e.id, { cat: 'ot' })); render(); }
  else if (b.id === 'btn-sig') loadSigList();
  else if (b.id === 'btn-sigx') { SIG.list = null; SIG.img = null; renderExport(); }
  else if (b.id === 'btn-sigimgx') { SIG.img = null; renderExport(); }
  else if (b.id === 'btn-sigcopy') { S.preview = signListText(SIG.list || [], SIG.month); renderExport(); }
  else if (b.dataset.sigimg) showSigImg(b.dataset.sigimg);
  else if (b.id === 'btn-sum') saveCSV('정산요약_' + S.month + '.csv', summaryCSV(S.calc));
  else if (b.id === 'btn-carry') saveCSV('이월잔여_' + S.month + '.csv', carryCSV(S.calc, S.month));
  else if (b.id === 'btn-pure') saveCSV('순수PT일정_' + S.month + '.csv', pureCSV(S.res));
  else if (b.id === 'btn-upd') saveCSV('회원목록_갱신_' + S.month + '.csv', updatedListCSV(S.imp, S.calc));
  else if (b.id === 'btn-copy') {
    const t = reportText(S.calc, S.month);
    try { await navigator.clipboard.writeText(t); note('보고문을 복사했어요'); } catch (e) { S.preview = t; renderExport(); const p = $('preview'); if (p) p.select(); note('자동 복사가 막혀 아래에 띄웠어요', 1); }
  }
  else if (b.id === 'btn-fill') { const n = fillOpening(S.imp, S.calc, store()); touchM(); render(); note('월초 잔여 ' + n + '명 채움'); }
});
function readFile(f) { const r = new FileReader(); r.onload = () => loadICS(String(r.result), f.name); r.readAsText(f); }
function readCSV(f) {
  const r = new FileReader();
  r.onload = () => {
    const rows = parseCSV(String(r.result));
    if (rows.length < 2) { note('회원 행을 찾지 못했어요', 1); return; }
    S.imp = guessColumns(rows); render(); note('회원목록 ' + (rows.length - 1) + '명을 불러왔어요');
  };
  r.readAsText(f);
}
const drop = $('drop');
['dragenter', 'dragover'].forEach(n => drop.addEventListener(n, e => { e.preventDefault(); drop.classList.add('on'); }));
['dragleave', 'drop'].forEach(n => drop.addEventListener(n, e => { e.preventDefault(); drop.classList.remove('on'); }));
drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) readFile(f); });
$('cfgdlg').addEventListener('close', () => { if (S.month) render(); });

function visWeek() { const wk = S.wk; return S.res.filter(e => e.start >= wk && e.start < wk + 7 * DAY && S.axF.has(e.cat)).sort((a, b) => a.start - b.start); }
document.addEventListener('keydown', ev => {
  if (S.tab !== 'axis' || !S.sel || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  const tg = ev.target.tagName; if (tg === 'INPUT' || tg === 'SELECT' || tg === 'TEXTAREA') return;
  const k = ev.key.toLowerCase(), map = { p: 'pt', o: 'ot', s: 'sv', n: 'other', d: 'dup' };
  const list = visWeek(), i = list.findIndex(e => e.id === S.sel);
  if (k === 'j' || k === 'k') { const n = list[Math.max(0, Math.min(list.length - 1, i + (k === 'j' ? 1 : -1)))]; if (n) { S.sel = n.id; drawView(); } ev.preventDefault(); return; }
  if (!map[k]) return;
  ev.preventDefault();
  const cur = S.sel; setOv(cur, { cat: map[k] });
  const nx = list[i + 1] || list[i - 1]; S.sel = nx ? nx.id : cur;
  render();
});

/* ---------- 시작 ---------- */
$('btn-cfg').innerHTML = ic('sliders') + '설정';
$('btn-sch').innerHTML = ic('calendar') + '스케줄러';
$('btn-renew').innerHTML = ic('calendar') + '재등록 예상';
$('btn-exp-db').innerHTML = ic('download') + '기록 내보내기';
$('btn-imp-db').innerHTML = ic('upload') + '기록 가져오기';
$('droptxt').innerHTML = ic('upload') + '.ics 파일 선택 또는 끌어놓기';
function startHome() {   // 오늘 수업 첫 화면 (실패하면 이유를 화면 아래에 보여 줘요)
  import('./home.mjs?v=53').then(m => m.initHome({ sb, uid: sbUid })).catch(e => {
    const d = document.createElement('div'); d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;left:8px;right:8px;bottom:8px;z-index:99;background:#b3261e;color:#fff;padding:10px 14px;border-radius:10px;font-size:14px';
    d.textContent = '오늘 수업 화면을 열지 못했어요: ' + String((e && e.message) || e).slice(0, 120); document.body.append(d);
  });
}
function showLogin() {   // 로그아웃 상태 (전용 링크가 없을 때)에는 예전 화면 대신 로그인 화면만 보여요
  const d = document.createElement('div'); d.id = 'hm-login'; d.className = 'hm-login';
  d.innerHTML = '<div class="hl-in"><svg class="hmi" viewBox="0 0 24 24" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/></svg><h1>타임세이버</h1><a class="hl-b" href="../index.html">로그인</a></div>';
  document.body.append(d);
}
/* 하단 메뉴: 캘린더 = 일정만, 내 실적 = 정산만. 다 읽기 전에 눌러도 읽은 뒤에 마지막으로 누른 화면을 열어요 */
let view = null;
window.__tsView = k => {
  view = k;
  document.querySelector('.wrap').classList.toggle('view-cal', k === 'cal');
  if (k === 'stats') SCHD.hide();
  booted.then(async () => {
    if (view !== k) return;
    if (k === 'cal') return SCHD.show();
    await SCHD.ensure();
    if (view === 'stats') useForSettle(SCHD.events());
  });
};
const booted = initStorage().catch(() => { syncState = { kind: 'error' }; drawStat(); }).finally(() => { if (!view) SCHD.show(); document.body.classList.add('ts-ready'); if (syncState.kind === 'login' && !linkToken) showLogin(); });   // 메인 화면은 스케줄러부터, 로그인했으면 오늘 수업이 위에
window.__tsSch = SCHD;   // 오늘 수업 화면이 구글 가져온 시각·수업으로 안 본 일정을 보여 줄 때 써요
window.addEventListener('ts-cal', () => SCHD.refresh(false));   // 캘린더를 열 때·앱으로 돌아올 때 구글 캘린더를 다시 확인 (5분에 한 번)
document.addEventListener('visibilitychange', () => { if (!document.hidden) SCHD.refresh(false); });
window.__ts = { S, get DB() { return DB; } };
