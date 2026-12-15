/* 회원의 회차별 기록 보기 · 종목별 성장 그래프 (읽기만 해요. 새 SQL 은 없어요)
   - 회차별: wlp_lessons 의 완료된 수업을 최근 순으로, 누르면 그날 종목·세트·과제
   - 그래프: wlp_lesson_ex 의 종목별 추정 1RM·최고 무게·총 볼륨 (회차별/월별), 룬PT 에 남긴 본인 기록은 다른 색으로 합쳐요
   필요: 전역 sb, 선택: WLP_EX(ex.js), WLP_RUNE(rune.js). 열기: WLP_REC.open(person) — person 은 {id, name, member_id} */
(function () {
  'use strict';
  const COL = { wlp: '#1F6F5C', rune: '#D9731A' };
  const MET = { e1rm: '추정 1RM', top_w: '최고 무게', volume: '총 볼륨' };
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const num = x => { const n = Number(x); return isFinite(n) ? n : 0 };
  const r1 = n => Math.round(n * 10) / 10;
  const fmt = n => String(r1(n));
  const md = d => { const s = String(d).slice(5, 10).split('-'); return Number(s[0]) + '/' + Number(s[1]) };
  const exName = (id, nm) => ((window.WLP_EX || {})[id] || {}).name || nm || '종목';

  /* ---------- 계산 (화면 없이 시험할 수 있게 따로 둬요) ---------- */
  const epley = (w, r) => (w > 0 && r > 0) ? w * (1 + r / 30) : 0;

  function fromRune(list) {   // 룬PT 기록 → 종목별 한 줄 {id,name,day,e1rm,top_w,volume,src}
    const out = [];
    (list || []).forEach(s => (s.items || []).forEach(x => {
      let top = 0, vol = 0, e = 0;
      (x.sets || []).forEach(t => {
        if (!t || t.t === 'W') return;
        const w = num(t.w), r = num(t.r); if (!(w > 0) || !(r > 0)) return;
        if (t.done === false) return;
        vol += w * r; if (w > top) top = w; const k = epley(w, r); if (k > e) e = k;
      });
      if (top > 0) out.push({ id: String(x.id || x.nm || x.name || ''), name: exName(x.id, x.nm || x.name), day: s.day, e1rm: e, top_w: top, volume: vol, src: 'rune', pr: false });
    }));
    return out;
  }

  function fromWlp(rows) {   // wlp_lesson_ex 행 → 같은 모양
    return (rows || []).filter(x => num(x.top_w) > 0 || num(x.e1rm) > 0).map(x => ({
      id: String(x.ex_id), name: exName(x.ex_id, x.ex_name), day: String(x.day).slice(0, 10),
      e1rm: num(x.e1rm) || epley(num(x.top_w), num(x.top_r)), top_w: num(x.top_w), volume: num(x.volume), src: 'wlp',
      pr: Array.isArray(x.pr) && x.pr.length > 0
    }));
  }

  function exList(pts) {   // 종목 목록: 기록 많은 순
    const m = {};
    pts.forEach(p => { const o = m[p.id] || (m[p.id] = { id: p.id, name: p.name, n: 0 }); o.n++; if (p.src === 'wlp') o.name = p.name; });
    return Object.keys(m).map(k => m[k]).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko'));
  }

  function series(pts, exId, metric, mode) {   // → {wlp:[{x,day,v,pr}], rune:[…]} 날짜 오름차순. 월별은 e1rm·최고무게는 그달 최고, 볼륨은 합
    const res = { wlp: [], rune: [] };
    ['wlp', 'rune'].forEach(src => {
      const rows = pts.filter(p => p.id === exId && p.src === src && num(p[metric]) > 0).sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
      if (mode !== 'month') { res[src] = rows.map(p => ({ day: p.day, v: p[metric], pr: !!p.pr })); return; }
      const g = {};
      rows.forEach(p => {
        const k = p.day.slice(0, 7), o = g[k] || (g[k] = { day: k + '-01', v: 0, pr: false });
        o.v = metric === 'volume' ? o.v + p[metric] : Math.max(o.v, p[metric]); o.pr = o.pr || !!p.pr;
      });
      res[src] = Object.keys(g).sort().map(k => g[k]);
    });
    return res;
  }

  function summary(s) {   // 가장 기록이 많은 쪽 줄의 처음 → 최근 변화
    const a = s.wlp.length >= s.rune.length ? s.wlp : s.rune;
    if (a.length < 2) return null;
    const f = a[0].v, l = a[a.length - 1].v; if (!(f > 0)) return null;
    return { first: f, last: l, pct: Math.round((l - f) / f * 100), n: a.length };
  }

  function chart(s, metric, mode) {   // 인라인 SVG
    const all = s.wlp.concat(s.rune); if (!all.length) return '';
    const W = 320, H = 170, L = 40, R = 12, T = 12, B = 26;
    const t = d => new Date(d + 'T00:00:00Z').getTime();
    let t0 = Math.min.apply(null, all.map(p => t(p.day))), t1 = Math.max.apply(null, all.map(p => t(p.day)));
    if (t1 === t0) { t0 -= 864e5 * 7; t1 += 864e5 * 7 }
    let lo = Math.min.apply(null, all.map(p => p.v)), hi = Math.max.apply(null, all.map(p => p.v));
    if (hi === lo) { lo = Math.max(0, lo - 1); hi += 1 }
    const pad = (hi - lo) * 0.12; lo = Math.max(0, lo - pad); hi += pad;
    const X = d => L + (t(d) - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
    let g = '';
    [0, 0.5, 1].forEach(k => { const v = lo + (hi - lo) * k, y = Y(v); g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" stroke="currentColor" stroke-opacity=".12"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".6">' + Math.round(v) + '</text>' });
    const lab = d => mode === 'month' ? String(d).slice(2, 7).replace('-', '.') : md(d);
    g += '<text x="' + L + '" y="' + (H - 6) + '" font-size="10" fill="currentColor" fill-opacity=".6">' + lab(all.map(p => p.day).sort()[0]) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".6">' + lab(all.map(p => p.day).sort().pop()) + '</text>';
    ['wlp', 'rune'].forEach(src => {
      const a = s[src]; if (!a.length) return;
      if (a.length > 1) g += '<polyline fill="none" stroke="' + COL[src] + '" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" points="' + a.map(p => r1(X(p.day)) + ',' + r1(Y(p.v))).join(' ') + '"/>';
      a.forEach(p => {
        const cx = r1(X(p.day)), cy = r1(Y(p.v));
        g += (p.pr && src === 'wlp' ? '<circle cx="' + cx + '" cy="' + cy + '" r="8" fill="none" stroke="' + COL[src] + '" stroke-width="2"/>' : '') + '<circle cx="' + cx + '" cy="' + cy + '" r="4" fill="' + COL[src] + '"><title>' + E(md(p.day) + ' · ' + fmt(p.v)) + '</title></circle>';
      });
    });
    return '<svg class="rc-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + E(MET[metric]) + ' 그래프">' + g + '</svg>';
  }

  function lessonHtml(l) {   // 한 회차의 종목·세트·과제
    const sl = (l.slots || []).filter(x => x && x.id && (x.sets || []).length);
    const ex = sl.map(x => '<div class="rc-ex"><b>' + E(exName(x.id, x.nm || x.name)) + '</b> <span>' + (x.sets || []).filter(t => t && t.t !== 'W' && t.done !== false).map(t => (t.w != null && t.w !== '' ? E(t.w) : '-') + '×' + (t.r != null && t.r !== '' ? E(t.r) : '-')).join(', ') + '</span></div>').join('');
    const hw = String(l.hw || '').trim();
    return (ex || '<div class="rc-sub">남은 종목 기록이 없어요</div>') + (hw ? '<div class="rc-hw"><b>과제</b> ' + E(hw).replace(/\n/g, '<br>') + '</div>' : '');
  }

  /* ---------- 화면 ---------- */
  const I = {
    chart: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
    list: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>'
  };
  const ic = k => '<svg class="rc-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + I[k] + '</svg>';
  const CSS = '.rc-sh{position:fixed;inset:0;z-index:95;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center}.rc-card{width:100%;max-width:520px;max-height:92vh;overflow:auto;background:var(--surface,var(--bg,#fff));color:var(--ink,inherit);border-radius:18px 18px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom))}.rc-h{display:flex;align-items:center;justify-content:space-between;gap:8px}.rc-h h2{margin:0;font-size:18px}.rc-i{width:18px;height:18px;flex:none}.rc-b{min-height:44px;padding:0 14px;border:1px solid var(--line,rgba(127,127,127,.35));border-radius:10px;background:var(--surface,transparent);color:inherit;font:inherit;font-weight:700;display:inline-flex;align-items:center;gap:6px;cursor:pointer}.rc-b.on{background:var(--ink,#111);color:var(--bg,#fff);border-color:var(--ink,#111)}.rc-row{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}.rc-sub{color:var(--muted,#777);font-size:14px}.rc-ls{border-top:1px solid var(--line,rgba(127,127,127,.25))}.rc-lh{width:100%;min-height:48px;display:flex;justify-content:space-between;align-items:center;gap:8px;border:0;background:none;color:inherit;font:inherit;padding:8px 0;text-align:left;cursor:pointer}.rc-lb{padding:0 0 10px}.rc-ex{margin:3px 0}.rc-ex span{color:var(--muted,#777)}.rc-hw{margin-top:6px;font-size:14px}.rc-svg{width:100%;height:auto;display:block;color:inherit}.rc-sm{font-size:15px;margin:4px 0 0}.rc-lg{display:flex;gap:14px;font-size:13px;margin:6px 0}.rc-dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:5px}.rc-ch{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px}.rc-ch .rc-b{min-height:40px;flex:none}';
  const S = { el: null, person: null, tab: 'list', lessons: null, pts: null, err: '', open: null, ex: null, metric: 'e1rm', mode: 'visit', runeErr: false };

  function body() {
    if (S.err) return '<p class="rc-sub">' + E(S.err) + '</p>';
    if (!S.lessons) return '<p class="rc-sub">불러오는 중…</p>';
    if (S.tab === 'list') {
      if (!S.lessons.length) return '<p class="rc-sub">완료한 수업 기록이 아직 없어요</p>';
      return '<div class="rc-ls">' + S.lessons.map(l => '<div class="rc-ls"><button type="button" class="rc-lh" data-rc="op" data-v="' + E(l.id) + '"><span><b>' + (l.seq ? l.seq + '회차' : '수업') + '</b> · ' + E(md(l.day)) + '</span><span class="rc-sub">' + (S.open === String(l.id) ? '접기' : '보기') + '</span></button>' + (S.open === String(l.id) ? '<div class="rc-lb">' + lessonHtml(l) + '</div>' : '') + '</div>').join('') + '</div>';
    }
    const L = exList(S.pts || []);
    if (!L.length) return '<p class="rc-sub">그래프로 볼 종목 기록이 아직 없어요</p>';
    if (!S.ex || !L.some(x => x.id === S.ex)) S.ex = L[0].id;
    const s = series(S.pts, S.ex, S.metric, S.mode), sm = summary(s), unit = S.metric === 'volume' ? '' : 'kg';
    return '<div class="rc-ch">' + L.map(x => '<button type="button" class="rc-b' + (x.id === S.ex ? ' on' : '') + '" data-rc="ex" data-v="' + E(x.id) + '">' + E(x.name) + '</button>').join('') + '</div>' +
      '<div class="rc-row">' + Object.keys(MET).map(k => '<button type="button" class="rc-b' + (S.metric === k ? ' on' : '') + '" data-rc="met" data-v="' + k + '">' + MET[k] + '</button>').join('') + '</div>' +
      '<div class="rc-row" style="margin-top:0"><button type="button" class="rc-b' + (S.mode === 'visit' ? ' on' : '') + '" data-rc="mode" data-v="visit">회차별</button><button type="button" class="rc-b' + (S.mode === 'month' ? ' on' : '') + '" data-rc="mode" data-v="month">월별</button></div>' +
      (chart(s, S.metric, S.mode) || '<p class="rc-sub">이 지표로 볼 기록이 없어요</p>') +
      '<div class="rc-lg"><span><i class="rc-dot" style="background:' + COL.wlp + '"></i>선생님 수업</span>' + (s.rune.length ? '<span><i class="rc-dot" style="background:' + COL.rune + '"></i>룬PT 본인 기록</span>' : '') + '</div>' +
      (sm ? '<p class="rc-sm">' + fmt(sm.first) + unit + ' → <b>' + fmt(sm.last) + unit + '</b> (' + (sm.pct > 0 ? '+' : '') + sm.pct + '%, ' + sm.n + '번 기록)</p>' : '<p class="rc-sub">기록이 2번 이상 쌓이면 변화가 보여요</p>') +
      (S.runeErr ? '<p class="rc-sub">룬PT 기록은 불러오지 못했어요</p>' : '');
  }

  function draw() {
    if (!S.el) return;
    S.el.innerHTML = '<div class="rc-card" role="dialog" aria-label="회차별 기록"><div class="rc-h"><h2>' + E(S.person.name) + ' · 기록</h2><button type="button" class="rc-b" data-rc="x" aria-label="닫기">' + ic('x') + '</button></div>' +
      '<div class="rc-row"><button type="button" class="rc-b' + (S.tab === 'list' ? ' on' : '') + '" data-rc="tab" data-v="list">' + ic('list') + '회차별 기록</button><button type="button" class="rc-b' + (S.tab === 'graph' ? ' on' : '') + '" data-rc="tab" data-v="graph">' + ic('chart') + '종목별 그래프</button></div>' + body() + '</div>';
  }

  function close() { if (S.el) { S.el.remove(); S.el = null } }

  async function open(person, tab) {
    if (!person || !person.id) return;
    close();
    if (!document.getElementById('rc-css')) { const st = document.createElement('style'); st.id = 'rc-css'; st.textContent = CSS; document.head.appendChild(st) }
    Object.assign(S, { person, tab: tab || 'list', lessons: null, pts: null, err: '', open: null, ex: null, runeErr: false });
    const el = document.createElement('div'); el.className = 'rc-sh'; S.el = el; document.body.appendChild(el);
    el.addEventListener('click', e => {
      if (e.target === el) return close();
      const b = e.target.closest('[data-rc]'); if (!b) return;
      const k = b.dataset.rc, v = b.dataset.v;
      if (k === 'x') return close();
      if (k === 'tab') S.tab = v; else if (k === 'op') S.open = S.open === v ? null : v; else if (k === 'ex') S.ex = v; else if (k === 'met') S.metric = v; else if (k === 'mode') S.mode = v;
      draw();
    });
    draw();
    try {
      const [a, b] = await Promise.all([
        sb.from('wlp_lessons').select('id,day,seq,kind,status,slots,hw').eq('person_id', person.id).eq('status', '완료').order('day', { ascending: false }).limit(300),
        sb.from('wlp_lesson_ex').select('lesson_id,day,ex_id,ex_name,volume,top_w,top_r,e1rm,pr').eq('person_id', person.id).order('day', { ascending: true }).limit(5000)
      ]);
      if (a.error) throw a.error; if (b.error) throw b.error;
      if (S.person !== person) return;
      S.lessons = a.data || []; S.pts = fromWlp(b.data);
      draw();
      if (person.member_id && window.WLP_RUNE) {
        try { const r = await WLP_RUNE.sessions(person.member_id, 200); if (S.person === person) { S.pts = S.pts.concat(fromRune(r)); draw() } }
        catch (e) { if (S.person === person) { S.runeErr = true; draw() } }
      }
    } catch (e) { if (S.person === person) { S.err = '기록을 불러오지 못했어요: ' + String((e && e.message) || e).slice(0, 50); draw() } }
  }

  window.WLP_REC = { open, close, _t: { fromRune, fromWlp, exList, series, summary, chart, epley } };
})();
