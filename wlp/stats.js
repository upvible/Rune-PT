/* WLP 수업 통계 (특정 기간) — 트레이너(M → 회원 → 내 통계)와 센터(center.html → 수업 통계)가 같이 써요
   서버: wlp_stats_lessons / wlp_stats_rows (wlp-schema-9.sql). 시험 모드에서는 calc.js 로 예시 데이터를 계산해요.
   필요: calc.js(WLP_CALC) · sched.js(schToday, schAdd) · 페이지의 render, sb, DEMO */

const ST_KEYS = [['month', '이번 달'], ['lastmonth', '지난 달'], ['w4', '4주'], ['w8', '8주'], ['w12', '12주'], ['custom', '직접']];
const STS = () => window.__st || (window.__st = { key: 'month', custom: { from: null, to: null }, data: null, for: null, loading: false, staff: '', csvBusy: false });
const stEsc = x => String(x == null ? '' : x).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const stNum = n => (n == null ? '-' : String(n));
const stPct = n => (n == null ? '-' : n + '%');
const stMD = d => +d.slice(5, 7) + '/' + +d.slice(8, 10);
const stJNM = { '1': 'lv1 거부', '2': 'lv2 호기심', '3': 'lv3 첫 몰입', '4': 'lv4 일상', '5': 'lv5 열정', '미판정': '미판정' };

(function () {
  const s = document.createElement('style');
  s.textContent = `.stg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
  .stk{background:#fff;border:1px solid #EDE6DA;border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:2px;min-height:76px;justify-content:center}
  .stk b{font-size:24px;font-weight:900;color:#1F1A14}.stk span{font-size:12px;color:#6B6155}.stk.w b{color:#B91C1C}
  .stc{min-height:48px;padding:0 14px;border-radius:24px;border:1px solid #E3D9CA;background:#fff;color:#3A322A;font-size:14px;cursor:pointer}
  .stc.on{background:#FDECC8;border-color:#B45309;color:#7C3D06;font-weight:800}
  .stt{width:100%;border-collapse:collapse;font-size:14px}.stt td,.stt th{padding:8px 6px;border-bottom:1px solid #F3EEE6;text-align:left}.stt th{font-size:12px;color:#6B6155}
  .sti{min-height:48px;border-radius:10px;border:1px solid #E3D9CA;padding:0 10px;font-size:16px;background:#fff;color:#1F1A14;flex:1;min-width:0}
  @media(min-width:700px){.stg{grid-template-columns:repeat(4,minmax(0,1fr))}}`;
  document.head.appendChild(s);
})();

const stRange = () => { const o = STS(); return WLP_CALC.range(o.key, schToday(), o.custom) };
const stId = () => { const r = stRange(), o = STS(); return o.key + '|' + r.from + '|' + r.to + '|' + (o.staff || '') };

/* 시험 모드용 예시 데이터 (석 달치) */
function stDemoLessons() {
  const out = []; let id = 1; const t = schToday(), ex = (a, w, r, feel, pd, se, vas) => ({ id: a, name: WLP_EX[a] ? WLP_EX[a].name : a, feel, pd, se, sets: [{ t: 'M', w, r, done: true, vas }, { t: 'M', w, r, done: true, rpe: 8 }] });
  for (let i = 0; i < 40; i++) {
    const day = schAdd(t, -i * 2), pid = i % 3 === 0 ? 'dp1' : i % 3 === 1 ? 'dp2' : 'dp3', k = pid === 'dp3' && i > 20 ? 'OT' : 'PT';
    out.push({ id: id++, person_id: pid, staff_id: 'demo-tr', kind: k, status: i % 9 === 8 ? '노쇼' : '완료', day, start_min: 360 + (i % 4) * 60, seq: 40 - i,
      slots: [ex('chest0', 40 + Math.floor((40 - i) / 4) * 2.5, 10, i % 4 ? '좋아요' : '무난해요', 6, i % 5 ? 6 : 3, i % 11 === 0 ? 5 : 1), ex('leg0', 50, 8, '무난해요', 4, 6, 0)] });
  }
  return out;
}
const stDemoNames = { dp1: '김하늘', dp2: '정하늘', dp3: '박지성' };

async function stLoad() {
  const o = STS(), r = stRange(), id = stId(); if (o.loading) return; o.loading = true;
  try {
    if (DEMO || !sb) {
      const ls = stDemoLessons(), sc = ls.map(l => ({ kind: l.kind === 'OT' ? 'OT1' : 'PT', status: l.status, day: l.day, staff_id: l.staff_id }));
      o.data = WLP_CALC.statsFrom({ lessons: ls, sched: sc, from: r.from, to: r.to, stageOf: pid => (pid === 'dp1' ? 3 : pid === 'dp2' ? 4 : 0) });
    } else {
      const staff = o.scope === 'me' ? (S.uid || (S.me && S.me.uid) || (typeof schMe === 'function' ? schMe() : null)) : (o.staff || null);
      const q = await sb.rpc('wlp_stats_lessons', { p_from: r.from, p_to: r.to, p_staff: staff });
      o.data = q.error ? { err: q.error.message } : q.data;
    }
  } catch (e) { o.data = { err: String((e && e.message) || e) } }
  o.for = id; o.loading = false; render();
}
function stLater() { const o = STS(); if (o.loading) return; setTimeout(stLoad, 0) }

/* scope: 'me'(트레이너) | 'center'(센터, staffList 로 선생님 고르기) */
function vStats(scope, staffList) {
  const o = STS(); o.scope = scope;
  const r = stRange(), fresh = o.for === stId(), d = fresh ? o.data : null;
  if (!fresh) stLater();
  const chips = `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">${ST_KEYS.map(([k, n]) => `<button class="stc${o.key === k ? ' on' : ''}" data-a="stKey" data-v="${k}">${n}</button>`).join('')}</div>`;
  const custom = o.key === 'custom' ? `<div style="display:flex;gap:6px;align-items:center"><input class="sti" type="date" data-st="from" value="${r.from}"><span>~</span><input class="sti" type="date" data-st="to" value="${r.to}"></div>` : '';
  const staffSel = scope === 'center' ? `<select class="sti" data-st="staff"><option value="">선생님 전체</option>${(staffList || []).map(s => `<option value="${stEsc(s.user_id)}"${o.staff === s.user_id ? ' selected' : ''}>${stEsc(s.name)}</option>`).join('')}</select>` : '';
  const head = `<div class="card" style="display:flex;flex-direction:column;gap:8px"><p class="h" style="margin:0;font-size:15px;font-weight:800">수업 통계 <span style="font-size:12px;font-weight:400;color:#6B6155">${stMD(r.from)} ~ ${stMD(r.to)} (주는 월~일)</span></p>${chips}${custom}${staffSel}</div>`;
  if (!d) return head + `<p class="sub">불러오는 중…</p>`;
  if (d.err) return head + `<div class="card"><p class="sub">${stEsc(d.err)}</p><p class="sub">서버에 wlp-schema-9.sql 을 먼저 실행해 주세요.</p></div>`;
  const sch = d.schedule || {}, f = d.feel || {}, fs = (f['좋아요'] || 0) + (f['무난해요'] || 0) + (f['꺼려져요'] || 0), fp = k => (fs ? Math.round(1000 * (f[k] || 0) / fs) / 10 : null);
  const k = (n, lab, w) => `<div class="stk${w ? ' w' : ''}"><b>${n}</b><span>${lab}</span></div>`;
  const stages = Object.keys(d.by_stage || {}).sort();
  return head + `<div class="stg">${k(stNum(d.lessons), '완료한 수업')}${k(stNum(d.people), '수업한 회원')}${k(stNum(sch.noshow), '노쇼', sch.noshow > 0)}${k(stNum(sch.cancel), '취소')}
    ${k(stNum(d.per_person), '회원 1명당 수업')}${k(stNum(d.ot_to_pt), 'OT 후 개인(PT) 전환')}${k(stNum(d.pr_count), '기록 돌파 (PR)')}${k(stPct(d.pain_ratio), '통증 4 이상 세트', d.pain_ratio > 10)}${k(stPct(d.flow_ratio), '몰입 비율')}</div>
  <div class="card" style="display:flex;flex-direction:column;gap:6px"><p class="h" style="margin:0;font-size:14px;font-weight:800">운동 느낌</p><div class="stg" style="grid-template-columns:repeat(3,minmax(0,1fr))">${[['좋아요', '좋아요'], ['무난해요', '무난해요'], ['꺼려져요', '꺼려져요']].map(q => `<div class="stk"><b>${stPct(fp(q[0]))}</b><span>${q[1]} (${f[q[0]] || 0})</span></div>`).join('')}</div></div>
  ${d.by_note ? `<div class="card" style="display:flex;flex-direction:column;gap:6px"><p class="h" style="margin:0;font-size:14px;font-weight:800">노트·별표·과제</p><div class="stg">${k(stNum(d.by_note.classic), '클래식 노트 수업')}${k(stNum(d.by_note.free), '프리 노트 수업')}${k(stPct(d.star_ratio), '☆ 찍은 수업')}${d.hw_check ? k((d.hw_check.done || 0) + ' / ' + ((d.hw_check.done || 0) + (d.hw_check.fail || 0)), '과제 했어요') : ''}</div></div>` : ''}
  ${stages.length ? `<div class="card"><p class="h" style="margin:0 0 4px;font-size:14px;font-weight:800">판정 여정별</p><table class="stt"><tr><th>여정</th><th>수업</th><th>회원</th></tr>${stages.map(g => `<tr><td>${stEsc(stJNM[g] || g)}</td><td>${d.by_stage[g].lessons}</td><td>${d.by_stage[g].people}</td></tr>`).join('')}</table></div>` : ''}
  <button class="btn" style="min-height:52px;font-size:15px" data-a="stCsv">${o.csvBusy ? '만드는 중…' : '엑셀로 내보내기 (CSV)'}</button>
  <p class="sub" style="font-size:11px">완료한 수업만 셈해요. 노쇼·취소는 스케줄 기준이에요. 숫자는 반올림했어요.</p>`;
}
document.addEventListener('change', e => {
  const d = e.target && e.target.dataset; if (!d || !d.st) return; const o = STS();
  if (d.st === 'staff') o.staff = e.target.value; else { o.custom = Object.assign({}, o.custom, { [d.st]: e.target.value }); o.custom.from = o.custom.from || e.target.value; o.custom.to = o.custom.to || e.target.value }
  o.for = null; render();
});
const ST_A = {
  stKey: (b, v) => { const o = STS(); o.key = v; if (v === 'custom' && !o.custom.from) o.custom = { from: schAdd(schToday(), -27), to: schToday() }; o.for = null; render() },
  stCsv: async () => {
    const o = STS(), r = stRange(); if (o.csvBusy) return; o.csvBusy = true; render();
    try {
      let rows, wide = false;
      if (DEMO || !sb) rows = WLP_CALC.csvRowsFrom({ lessons: stDemoLessons(), from: r.from, to: r.to, nameOf: id => stDemoNames[id] });
      else {
        const staff = o.scope === 'me' ? (S.uid || (typeof schMe === 'function' ? schMe() : null)) : (o.staff || null);
        let q = await sb.rpc('wlp_stats_rows2', { p_from: r.from, p_to: r.to, p_staff: staff }); wide = !q.error;
        if (q.error) q = await sb.rpc('wlp_stats_rows', { p_from: r.from, p_to: r.to, p_staff: staff }); if (q.error) throw q.error;
        rows = (q.data || []).map(x => [x.day, x.start_min != null ? String(Math.floor(x.start_min / 60)).padStart(2, '0') + ':' + String(x.start_min % 60).padStart(2, '0') : '', x.person, x.kind, x.seq, x.status, x.ex_name, x.feel, x.pd, x.se, x.zone, x.sets_done, x.volume, x.top_w, x.top_r, x.e1rm, x.avg_rpe, x.max_vas, x.pr].concat(wide ? [x.qty_unit, x.total_qty, x.top_qty, x.load_unit, x.top_load, x.load_text] : []));
      }
      const blob = new Blob([WLP_CALC.toCsv(rows, wide)], { type: 'text/csv;charset=utf-8' }), a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = 'WLP-수업통계-' + r.from + '~' + r.to + '.csv'; document.body.appendChild(a); a.click();
      setTimeout(() => { URL.revokeObjectURL(a.href); a.remove() }, 1500);
      if (typeof toast === 'function') toast(rows.length + '줄을 내보냈어요');
    } catch (e) { if (typeof toast === 'function') toast('내보내지 못했어요: ' + String((e && e.message) || e).slice(0, 60)) }
    o.csvBusy = false; render();
  }
};
