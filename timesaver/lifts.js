/* 타임세이버 "회원" 탭의 "종목별": 종목을 누르면 회원별 실시 날짜와 기록을 보여 줘요 (읽기만 해요. 새 SQL 은 없어요)
   - 원본: wlp_lesson_ex (수업일지 루틴에서 만들어지는 종목별 표). 실천 체크한 세트가 있는 것만, 취소·노쇼 수업은 빼요
   필요: 전역 sb, 선택: WLP_EX(ex.js). members.js 가 WLP_LIFTS.render(자리, 회원 목록, 요즘 수업하는 회원) 으로 불러요 */
(function () {
  'use strict';
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cat = () => (typeof WLP_EX !== 'undefined' ? WLP_EX : {});   // ex.js 의 WLP_EX 는 const 라 window 에는 없어요
  const exName = (id, nm) => { const e = id && cat()[id]; return (e && !e.missing && e.name) || nm || '종목' };
  const GROUPS = {
    sq: { name: '스쿼트', match: /스[쿼퀏]트/, ids: { leg0: '바벨', leg11: '스미스', leg8: '핵' }, vars: ['바벨', '스미스', '핵', '기타'],
      typed: n => /스미스/.test(n) ? '스미스' : /핵/.test(n) ? '핵' : /^(바벨|백)?스[쿼퀏]트$/.test(n) ? '바벨' : '기타' },
    dl: { name: '데드리프트', match: /데드|rdl/i, ids: { back0: '컨벤셔널', leg2: '루마니안' }, vars: ['컨벤셔널', '루마니안', '기타'],
      typed: n => /루마니|rdl/i.test(n) ? '루마니안' : /^(컨벤셔널|바벨)?데드(리프트)?$/.test(n) ? '컨벤셔널' : '기타' }
  };
  const PERIODS = [['month', ''], ['q', '3개월'], ['all', '전체']];

  /* ---------- 계산 (화면 없이 시험할 수 있게 따로 둬요) ---------- */
  const keyOf = r => r.ex_id ? String(r.ex_id) : 'n:' + String(r.ex_name || '').replace(/\s+/g, '');
  function variantOf(gid, r) {   // 이 종목 묶음에 들어가면 변형 이름, 아니면 null. 'x:키' 는 종목 하나만 볼 때예요
    if (gid.slice(0, 2) === 'x:') return keyOf(r) === gid.slice(2) ? '' : null;
    const g = GROUPS[gid]; if (!g) return null;
    if (r.ex_id && g.ids[r.ex_id]) return g.ids[r.ex_id];
    const known = r.ex_id && cat()[r.ex_id]; if (known && !known.missing) return null;   // 목록에 있는 다른 운동 (예: 핵 스쿼트가 아닌 것)
    const n = String(r.ex_name || '').replace(/\s+/g, '');
    return g.match.test(n) ? g.typed(n) : null;
  }
  const counted = r => Number(r.sets_done) > 0 && !(r.wlp_lessons && /취소|노쇼/.test(r.wlp_lessons.status || ''));

  function since(period, today) {   // 이 날짜부터 (전체면 빈 문자열)
    if (period === 'all') return '';
    let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - (period === 'q' ? 2 : 0);
    if (m < 1) { m += 12; y-- }
    return y + '-' + String(m).padStart(2, '0') + '-01';
  }

  // 최고·변화량은 같은 변형끼리만 비교해요 (핵 스쿼트 100kg 과 바벨 80kg 을 섞지 않아요)
  function build(rows, gid, variant, from, today) {
    const by = {};
    (rows || []).forEach(r => {
      if (!counted(r)) return;
      const v = variantOf(gid, r); if (v === null || (variant && v !== variant)) return;
      const day = String(r.day).slice(0, 10); if (day < from || day > today) return;
      (by[r.person_id] || (by[r.person_id] = [])).push({ day, start: (r.wlp_lessons && r.wlp_lessons.start_min) || 0, v, name: exName(r.ex_id, r.ex_name),
        w: r.top_w == null ? null : Number(r.top_w), r: r.top_r, sets: Number(r.sets_done),
        load: r.top_load == null ? null : Number(r.top_load), lu: r.load_unit || '', qty: r.top_qty == null ? null : Number(r.top_qty), qu: r.qty_unit || '' });
    });
    const order = gid.slice(0, 2) === 'x:' ? [''] : GROUPS[gid].vars;
    return Object.keys(by).map(pid => {
      const list = by[pid].sort((a, b) => b.day.localeCompare(a.day) || b.start - a.start);
      const main = order.find(v => list.some(x => x.v === v && x.w > 0));
      const same = main === undefined ? [] : list.filter(x => x.v === main && x.w > 0);
      const best = same.reduce((m, x) => !m || x.w > m.w || (x.w === m.w && x.r > m.r) ? x : m, null);
      const days = new Set(same.map(x => x.day));
      const delta = days.size > 1 ? Math.round((same[0].w - same[same.length - 1].w) * 100) / 100 : null;
      return { pid, list, last: list[0].day, n: new Set(list.map(x => x.day)).size, best: best || list[0], delta };
    }).sort((a, b) => b.last.localeCompare(a.last));
  }

  function others(rows) {   // 두 묶음에 없는 종목: 회원 수 많은 순
    const m = {};
    (rows || []).forEach(r => {
      if (!counted(r) || Object.keys(GROUPS).some(g => variantOf(g, r) !== null)) return;
      const k = keyOf(r), o = m[k] || (m[k] = { key: k, name: exName(r.ex_id, r.ex_name), who: new Set() });
      o.who.add(r.person_id);
    });
    return Object.keys(m).map(k => ({ key: k, name: m[k].name, n: m[k].who.size })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'ko'));
  }

  const amount = x => {   // '60kg × 8' · 무게가 없는 기록은 양(회·초 등)
    if (x.w > 0) return x.w + 'kg' + (x.r ? ' × ' + x.r : '');
    const load = x.load != null ? x.load + x.lu : '', qty = x.qty != null ? x.qty + (x.qu || '회') : '';
    return [load, qty].filter(Boolean).join(' × ') || x.sets + '세트';
  };
  const md = (d, today) => { const t = new Date(d + 'T00:00:00Z'); return (d.slice(0, 4) !== today.slice(0, 4) ? d.slice(2, 4) + '/' : '') + (t.getUTCMonth() + 1) + '/' + t.getUTCDate() + ' (' + '일월화수목금토'[t.getUTCDay()] + ')' };

  /* ---------- 화면 ---------- */
  const I = {
    down: '<path d="m6 9 6 6 6-6"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    dumb: '<path d="M14.4 14.4 9.6 9.6"/><path d="M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z"/><path d="m21.5 21.5-1.4-1.4"/><path d="M3.9 3.9 2.5 2.5"/><path d="M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z"/>'
  };
  const ic = k => '<svg class="lf-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + I[k] + '</svg>';
  const CSS = '.lf-ch{display:flex;gap:6px;overflow-x:auto;padding-bottom:4px;margin-bottom:8px}.lf-wrap{flex-wrap:wrap}.lf-i{width:18px;height:18px;flex:none}.lf-ch .mb-fb{flex:none;display:inline-flex;align-items:center;gap:6px}' +
    '.lf-tiles{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 10px}.lf-tile{border:1px solid var(--line);border-radius:12px;background:var(--surface);color:var(--ink);font:inherit;text-align:left;padding:8px 12px;cursor:pointer}.lf-tile b{display:block;font-size:20px}.lf-tile span{font-size:13px;color:var(--muted)}.lf-tile.on{border-color:var(--ink);box-shadow:0 0 0 1px var(--ink)}' +
    '.lf-card{border:1px solid var(--line);border-radius:12px;background:var(--surface);margin-bottom:8px}.lf-row{width:100%;min-height:62px;display:flex;align-items:center;gap:10px;padding:10px 12px;border:0;background:none;color:var(--ink);font:inherit;text-align:left}button.lf-row{cursor:pointer}.lf-row b{display:block}.lf-row small,.lf-day small{display:block;color:var(--muted);font-size:13px}.lf-end{margin-left:auto;text-align:right;font-variant-numeric:tabular-nums}' +
    '.lf-day{display:flex;justify-content:space-between;gap:10px;padding:8px 12px;border-top:1px solid var(--line);font-variant-numeric:tabular-nums}.lf-day .lf-end b{display:block}';
  const S = { el: null, uid: null, rows: null, busy: false, err: '', people: [], active: [], gid: 'sq', variant: '', period: 'month', view: 'done', open: null, more: false, stale: true };
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
  const chip = (k, v, on, label) => '<button type="button" class="mb-fb' + (on ? ' on' : '') + '" data-l="' + k + '" data-v="' + E(v) + '" aria-pressed="' + on + '">' + label + '</button>';

  function html() {
    if (!S.rows) return '<p class="sub">' + E(S.err || '불러오는 중…') + '</p>';
    const t = today(), list = build(S.rows, S.gid, S.variant, since(S.period, t), t), extra = others(S.rows);
    const custom = S.gid.slice(0, 2) === 'x:' ? extra.find(x => 'x:' + x.key === S.gid) : null;
    const name = Object.fromEntries(S.people.map(p => [p.id, p.name]));
    const did = new Set(list.map(o => o.pid)), none = S.active.filter(p => !did.has(p.id));
    let h = '<div class="lf-ch">' + Object.keys(GROUPS).map(k => chip('g', k, S.gid === k, ic('dumb') + GROUPS[k].name)).join('') +
      (custom ? chip('g', S.gid, true, ic('dumb') + E(custom.name)) : '') + chip('more', '', S.more, ic('plus') + '종목') + '</div>';
    if (S.more) h += '<div class="lf-ch lf-wrap">' + (extra.map(x => chip('g', 'x:' + x.key, false, E(x.name) + ' ' + x.n)).join('') || '<p class="sub">다른 종목 기록이 없어요</p>') + '</div>';
    if (GROUPS[S.gid]) h += '<div class="lf-ch">' + [''].concat(GROUPS[S.gid].vars).map(v => chip('var', v, S.variant === v, v || '전체')).join('') + '</div>';
    h += '<div class="mb-sort" role="group" aria-label="기간">' + PERIODS.map(([k, l]) => '<button type="button" aria-pressed="' + (S.period === k) + '" class="' + (S.period === k ? 'on' : '') + '" data-l="per" data-v="' + k + '">' + (l || Number(t.slice(5, 7)) + '월') + '</button>').join('') + '</div>';
    h += '<div class="lf-tiles">' + [['done', list.length, '실시'], ['none', none.length, '미실시']].map(([k, n, l]) => '<button type="button" class="lf-tile' + (S.view === k ? ' on' : '') + '" data-l="view" data-v="' + k + '" aria-pressed="' + (S.view === k) + '"><b>' + n + '명</b><span>' + l + '</span></button>').join('') + '</div>';
    if (S.err) h += '<p class="sub">' + E(S.err) + '</p>';
    if (S.view === 'none') return h + none.map(p => '<div class="lf-card"><div class="lf-row"><b>' + E(p.name) + '</b></div></div>').join('');
    if (!list.length) return h + '<p class="sub">기록이 없어요</p>';
    return h + list.map(o => {
      const open = S.open === o.pid;
      const sign = o.delta > 0 ? '+' : '';
      return '<div class="lf-card"><button type="button" class="lf-row" data-l="op" data-v="' + E(o.pid) + '" aria-expanded="' + open + '"><span><b>' + E(name[o.pid] || '이름 없음') + '</b><small>' + md(o.last, t) + ' · ' + o.n + '회</small></span>' +
        '<span class="lf-end"><b>' + E(amount(o.best)) + '</b><small>' + E([o.best.v && o.best.v !== '바벨' && o.best.v !== '컨벤셔널' ? o.best.v : '', o.delta ? sign + o.delta + 'kg' : ''].filter(Boolean).join(' · ')) + '</small></span>' + ic(open ? 'up' : 'down') + '</button>' +
        (open ? o.list.map(x => '<div class="lf-day"><span><b>' + md(x.day, t) + '</b><small>' + E(x.name) + '</small></span><span class="lf-end"><b>' + E(amount(x)) + '</b><small>' + x.sets + '세트</small></span></div>').join('') : '') + '</div>';
    }).join('');
  }

  function draw() {
    if (!S.el) return;
    S.el.innerHTML = html();
  }

  function click(e) {
    const b = e.target.closest('[data-l]'); if (!b) return;
    const k = b.dataset.l, v = b.dataset.v;
    if (k === 'g') { S.gid = v; S.variant = ''; S.open = null; S.more = false }
    else if (k === 'more') S.more = !S.more;
    else if (k === 'var') { S.variant = v; S.open = null }
    else if (k === 'per') S.period = v;
    else if (k === 'view') S.view = v;
    else if (k === 'op') S.open = S.open === v ? null : v;
    draw();
  }

  async function load() {
    if (S.busy) return; S.busy = true; S.stale = false; S.err = '';
    const uid = S.uid;
    try {
      let rows = [];   // 서버가 한 번에 1000건까지만 줘서 나눠 읽어요
      for (let i = 0; i < 50000; i += 1000) {
        const r = await sb.from('wlp_lesson_ex').select('person_id,day,ex_id,ex_name,sets_done,top_w,top_r,top_load,load_unit,top_qty,qty_unit,wlp_lessons(status,start_min)').eq('staff_id', uid).gt('sets_done', 0).order('day', { ascending: false }).order('id').range(i, i + 999);
        if (r.error) throw r.error;
        rows = rows.concat(r.data || []);
        if ((r.data || []).length < 1000) break;
      }
      S.rows = rows;
    } catch (e) { S.err = '기록을 불러오지 못했어요: ' + String((e && e.message) || e).slice(0, 50) }
    S.busy = false; draw();
  }

  function render(el, uid, people, active) {
    if (!document.getElementById('lf-css')) { const st = document.createElement('style'); st.id = 'lf-css'; st.textContent = CSS; document.head.appendChild(st) }
    if (S.uid !== uid) { S.uid = uid; S.rows = null; S.stale = true }
    S.el = el; S.people = people; S.active = active; el.onclick = click;
    draw();
    if (S.stale) load();
  }
  const refresh = () => { S.stale = true };   // 다음에 그릴 때 다시 읽어요

  window.WLP_LIFTS = { render, refresh, _t: { build, others, since, variantOf, amount } };
})();
