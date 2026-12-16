/* 룬PT 쌤 전용 화면 조정 레이어 — ui/path-a.js 다음에 불러와요.
 * Harry님 파일은 고치지 않고, 쌤이 정한 화면 조정은 여기서만 해요.
 * 필요한 함수·요소가 없으면 그 조정만 건너뛰고(원본/Harry 화면 유지), 예외는 try/catch로 감싸요. */
(function () {
  'use strict';
    /* lucide 아이콘 (stroke 2) */
  var LI = {
    chev: '<path d="m9 18 6-6-6-6"/>',
    dna: '<path d="m10 16 1.5 1.5"/><path d="m14 8-1.5-1.5"/><path d="M15 2c-1.798 1.998-2.518 3.995-2.807 5.993"/><path d="m16.5 10.5 1 1"/><path d="m17 6-2.891-2.891"/><path d="M2 15c6.667-6 13.333 0 20-6"/><path d="m20 9 .891.891"/><path d="M3.109 14.109 4 15"/><path d="m6.5 12.5 1 1"/><path d="m7 18 2.891 2.891"/><path d="M9 22c1.798-1.998 2.518-3.995 2.807-5.993"/>',
    trend: '<path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/>',
    sheet: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z"/>'
  };
  function li(k) {
    return '<svg class="rl-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + LI[k] + '</svg>';
  }
function has(name) { try { return Function('return typeof ' + name)() === 'function'; } catch (e) { return false; } }
  function $q(s, r) { return (r || document).querySelector(s); }
  function $all(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function warn(m, e) { try { console.warn('[rune-local] ' + m, e || ''); } catch (x) { /* noop */ } }
  var okA = false;
  try { okA = typeof A === 'object' && typeof VIEWS === 'object' && typeof MU === 'object'; } catch (e) { okA = false; }

  /* ---------- 근육 이름·칩 (원본 exMus/MU를 그대로 써요) ---------- */
  function muName(k) { return MU[k] ? MU[k][0] : k; }
  function isLift(x) { return x && typeof EX === 'object' && EX[x.id] && EX[x.id].part !== 'cardio'; }
  function musUnion(ids) {
    var p = [], s = [];
    ids.forEach(function (id) {
      var m = exMus(id);
      m.p.forEach(function (k) { if (p.indexOf(k) < 0) p.push(k); });
      m.s.forEach(function (k) { if (s.indexOf(k) < 0) s.push(k); });
    });
    s = s.filter(function (k) { return p.indexOf(k) < 0; });
    return { p: p, s: s };
  }
  function chips(m) {
    return m.p.map(function (k) { return '<span class="pa-chip hot">' + esc(muName(k)) + '</span>'; }).join('') +
      m.s.map(function (k) { return '<span class="pa-chip">' + esc(muName(k)) + '</span>'; }).join('');
  }
  var ARROW = '<svg class="pa-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="width:16px;height:16px"><path d="M16.466 7.5C15.643 4.237 13.952 2 12 2 9.239 2 7 6.477 7 12s2.239 10 5 10c.342 0 .677-.069 1-.2"/><path d="m15.194 13.707 3.814 1.86-1.86 3.814"/><path d="M19 15.57c-1.804.885-4.274 1.43-7 1.43-5.523 0-10-2.239-10-5s4.477-5 10-5c4.838 0 8 1.5 9.5 3.5"/></svg>';
  function btn3d(ids, all, spc) {
    return '<button class="btn ghost sm pa-3dbtn" data-act="pa3d"' + (spc ? ' data-spc="1"' : '') + ' data-ids="' + esc(ids) + '" data-all="' + esc(all || ids) + '">' + ARROW + '<span>회전해서 보기</span></button>';
  }

  /* ---------- 1. 오늘 운동: 한 줄 요약 + 바텀시트 ---------- */
  function todayStats() {
    var d = draft(), lifts = d.slots.filter(isLift), ids = lifts.map(function (x) { return x.id; });
    var tv = d.slots.reduce(function (a, x) { return a + (x ? vol(x.sets, x.id) : 0); }, 0);
    var pt = d.slots.reduce(function (a, x) { return a + (x ? pvol(x.sets, x.id) : 0); }, 0);
    return { ids: ids, tv: tv, pt: pt, m: ids.length ? musUnion(ids) : { p: [], s: [] } };
  }
  function summaryHTML() {
    var t = todayStats(), label;
    if (!t.ids.length) label = '담은 운동 없음';
    else {
      var names = t.m.p.map(muName), more = names.length > 3 ? ' 외 ' + (names.length - 3) : '';
      label = esc(names.slice(0, 3).join('·') || '오늘 운동') + more + ' · 볼륨 ' + fmt(t.tv) + 'kg';
    }
    return '<button class="rl-sum" data-act="rlsum" aria-haspopup="dialog"><span>' + label + '</span><i aria-hidden="true">'+li('chev')+'</i></button>';
  }
  function sheetHTML() {
    var t = todayStats(), pct = t.pt > 0 ? Math.min(100, Math.round(t.tv / t.pt * 100)) : 0;
    var body = '<div class="rl-sheet"><img class="rl-poster" src="ui/muscle-poster.webp" alt="">';
    if (t.ids.length) {
      body += '<div class="pa-chips">' + chips(t.m) + '</div>' + btn3d(t.ids[0], t.ids.join(','), true);
    }
    body += '<div class="rl-vol"><span class="mu">완료 볼륨 · 예정 ' + fmt(t.pt) + 'kg</span><b>' + fmt(t.tv) + ' kg</b>' +
      '<div class="rl-bar" role="progressbar" aria-label="완료 볼륨" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div>' +
      '</div></div>';
    return body;
  }
  function wrapToday() {
    if (!has('spOpen') || !has('draft') || !has('exMus') || !has('vol') || !has('pvol') || !has('fmt') || !has('esc')) { warn('오늘 한 줄 요약: 필요한 함수 없음'); return; }
    if (!okA || typeof VIEWS.today !== 'function') { warn('오늘 한 줄 요약: VIEWS.today 없음'); return; }
    var prev = VIEWS.today;
    var next = function () {
      var html = prev.apply(this, arguments);
      try {
        if (typeof ADM === 'object' && ADM.cur) return html;
        var box = document.createElement('div');
        box.innerHTML = html;
        var side = box.querySelector('aside.pa-side'); if (side) side.remove();
        $all('.pa-card.pa-inline, .pa-card.pa-inline-empty', box).forEach(function (n) { n.remove(); });
        var head = box.querySelector('.g4 > .row');
        if (!head) return html;
        head.insertAdjacentHTML('afterend', summaryHTML());
        /* 연결 요청 카드는 오늘 맨 위(요청 있을 때만). 이미 연결된 '내 트레이너' 카드는 내 정보에만 둬요 */
        $all('.pn', box).forEach(function (n) {
          var h = n.querySelector(':scope > .h2');
          if (h && h.textContent.trim() === '내 트레이너' && !n.closest('.g4')) n.remove();
        });
        return box.innerHTML;
      } catch (e) { warn('오늘 한 줄 요약 실패', e); return html; }
    };
    VIEWS.today = next;
    try { viewToday = next; } catch (e) { /* noop */ }
    A.rlsum = function () { try { spOpen(sheetHTML, { t: '오늘 근육 · 볼륨' }); } catch (e) { warn('시트 열기 실패', e); } };
  }

  /* ---------- 2. 기록 창: 회원 / 트레이너 수업 입력 분리 ---------- */
  function stripLike(html) {
    /* 난이도·자신감 카드에서 호감도 줄은 빼요(호감도는 ⋯ 더 보기의 종목 상세에서 보여요) */
    var box = document.createElement('div');
    box.innerHTML = html;
    $all('b', box).forEach(function (b) {
      if (b.textContent.trim() === '운동 호감도') { var p = b.parentElement; if (p && p.parentElement) p.remove(); }
    });
    return box.innerHTML;
  }
  function wrapRec() {
    if (!has('recHTML') || !has('draft') || !has('pdseHTML') || !has('exMus') || !has('esc')) { warn('기록 창 분리: 필요한 함수 없음'); return; }
    var prev = recHTML;
    recHTML = function () {
      var html = prev.apply(this, arguments);
      try {
        var x = draft().slots[RC];
        if (!x || !isLift(x)) return html;
        var trainer = typeof ADM === 'object' && !!ADM.cur;
        var rtop = html.indexOf('<div class="rtop">');
        if (rtop < 0) return html;
        /* Harry님 근육 줄이 이미 있으면 먼저 걷어 내고 모드에 맞게 다시 넣어요 */
        html = html.replace(/<div class="pa-recmus">[\s\S]*?<\/button><\/div>/, '');
        rtop = html.indexOf('<div class="rtop">');
        if (!trainer) {
          html = html.replace(/ · 난이도 \d+ · 자신감 \d+/, '');
          rtop = html.indexOf('<div class="rtop">');
          var m = exMus(x.id);
          if (m.p.length) {
            var row = '<div class="pa-recmus"><div class="pa-chips">' + chips(m) + '</div>' + btn3d(x.id, x.id, false) + '</div>';
            html = html.slice(0, rtop) + row + html.slice(rtop);
          }
        } else {
          var anchor = '<div class="row" style="margin-bottom:8px"><button class="btn ghost" data-act="sadd" data-t="W">';
          var at = html.indexOf(anchor);
          if (at > 0) html = html.slice(0, at) + stripLike(pdseHTML(x)) + html.slice(at);
        }
      } catch (e) { warn('기록 창 분리 실패', e); }
      return html;
    };
  }
  function wrapMenu() {
    if (!has('rvMount') || !has('draft')) { warn('⋯ 더 보기: rvMount 없음'); return; }
    var prev = rvMount;
    rvMount = function () {
      prev.apply(this, arguments);
      try {
        if (RV !== 'menu') return;
        var box = $q('#md .rvo .spbox');
        var x = draft().slots[RC];
        if (!box || !x || box.querySelector('[data-rl]')) return;
        var trainer = typeof ADM === 'object' && !!ADM.cur;
        var items = '';
        if (trainer && isLift(x) && exMus(x.id).p.length) items += '<button class="spa" data-rl="1" data-act="rlmus" data-id="' + esc(x.id) + '">'+li('dna')+'쓰는 근육 · 회전해서 보기</button>';
        if (isLift(x) && typeof A.pxtr1 === 'function') items += '<button class="spa" data-rl="1" data-act="pxtr1" data-id="' + esc(x.id) + '">'+li('trend')+'지난 기록 추이</button>';
        if (typeof A.pxopen === 'function') items += '<button class="spa" data-rl="1" data-act="pxopen">'+li('compass')+'지난 길 탐색</button>';
        if (!items) return;
        var close = box.querySelector(':scope > button.btn.ghost[data-act="rvx"]');
        if (close) close.insertAdjacentHTML('beforebegin', items); else box.insertAdjacentHTML('beforeend', items);
      } catch (e) { warn('⋯ 더 보기 항목 추가 실패', e); }
    };
    if (okA) {
      A.rlmus = function (d) {
        try { RV = null; recRe(); if (typeof A.pa3d === 'function') A.pa3d({ ids: d.id, all: d.id }); } catch (e) { warn('3D 열기 실패', e); }
      };
    }
  }

  /* ---------- 3. 용어: 보이는 글자만 일반어로 (data-act 등 코드 값은 그대로) ---------- */
  var MAP = [
    ['📈 지난 기록 · ', ''],
    ['미니맵 · 오늘 산책로', '오늘 순서'], ['월드맵 · 전체 라인업', '전체 운동 목록'],
    ['수업 룬 페이지', '수업 기록'], ['룬 페이지', '운동 기록'],
    ['이 운동은 숲의 어디쯤?', '이 운동은 어느 분류?'],
    ['Advanced 레이더', '고급 단계'], ['Intermediate 레이더', '중급 단계'], ['Basic 레이더', '기초 단계'],
    ['오늘 운동 산책로', '오늘 운동 순서'], ['오늘 산책로', '오늘 운동 순서'], ['산책로', '운동 순서'], ['지난 길', '지난 기록'],
    ['수업 라인업', '수업 운동 목록'], ['내 라인업', '내 운동 목록'], ['라인업', '운동 목록'],
    ['월드맵', '전체 운동 목록'], ['미니맵', '오늘 순서'], ['레이더', '단계'],
    ['승급전', '승급 도전'], ['퀘스트', '도전 과제'], ['티어', '등급'], ['엠블럼', '배지'],
    ['선물함', '받은 루틴함'], ['숙련도 마일리지', '누적 볼륨 기록'], ['신기록 이펙트', '신기록 효과'],
    ['운동 호감도', '운동 만족도'], ['호감도', '만족도'], ['트쌤', '트레이너']
  ];
  MAP.sort(function (a, b) { return b[0].length - a[0].length; });
  function tr(s) {
    if (!s) return s;
    for (var i = 0; i < MAP.length; i++) { if (s.indexOf(MAP[i][0]) >= 0) s = s.split(MAP[i][0]).join(MAP[i][1]); }
    return s;
  }
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, NOSCRIPT: 1, IFRAME: 1 };
  function fixNode(root) {
    if (!root) return;
    if (root.nodeType === 3) {
      var p = root.parentNode;
      if (p && !SKIP[p.nodeName]) { var v = tr(root.nodeValue); if (v !== root.nodeValue) root.nodeValue = v; }
      return;
    }
    if (root.nodeType !== 1 || SKIP[root.nodeName]) return;
    var w = document.createTreeWalker(root, 4, null), n;
    while ((n = w.nextNode())) {
      var pp = n.parentNode;
      if (!pp || SKIP[pp.nodeName]) continue;
      var nv = tr(n.nodeValue);
      if (nv !== n.nodeValue) n.nodeValue = nv;
    }
    var els = root.querySelectorAll ? $all('[placeholder],[aria-label],[title]', root) : [];
    if (root.matches && root.matches('[placeholder],[aria-label],[title]')) els.push(root);
    els.forEach(function (el) {
      ['placeholder', 'aria-label', 'title'].forEach(function (a) {
        var cur = el.getAttribute(a);
        if (cur) { var nv2 = tr(cur); if (nv2 !== cur) el.setAttribute(a, nv2); }
      });
    });
  }
  function startTerms() {
    var queue = [], scheduled = false;
    function flush() {
      scheduled = false;
      var q = queue; queue = [];
      for (var i = 0; i < q.length; i++) { try { fixNode(q[i]); } catch (e) { warn('용어 바꾸기 실패', e); } }
    }
    function push(n) { queue.push(n); if (!scheduled) { scheduled = true; (window.requestAnimationFrame || setTimeout)(flush); } }
    new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var r = list[i];
        if (r.type === 'characterData') push(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) push(r.addedNodes[j]);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    fixNode(document.body);
    try { document.title = tr(document.title); } catch (e) { /* noop */ }
  }

  /* ---------- 4. 수업 현황 가져오기 (일회성): 엑셀(회원·진행일·회차·정규·서비스)을 붙여넣어 잔여·회차 갱신 ----------
     정규 잔여 → 기존 월별 잔여 칸(rm[월].c) · 서비스 잔여 → m.sv[월] · 회차 → 수업 항목 no (이후 수업은 원본 규칙대로 +1)
     붙여넣은 글은 이 기기 화면에서만 쓰고 저장소·서버로 보내지 않아요. 비어 있는 칸은 건드리지 않아요. */
  var PI = { text: '', pre: null, done: null };
  var PI_YM = '2026-11', PI_LAST = '2026-11-30';
  function piNorm(n) { return String(n || '').replace(/\s+/g, '').replace(/님$/, ''); }
  function piNum(v) { v = String(v == null ? '' : v).trim(); var m = v.match(/^\d+/); return m ? +m[0] : null; }
  function piItems(m) {
    var out = [];
    Object.keys(AD().plans).sort().forEach(function (d) {
      uniqPlan(AD().plans[d]).forEach(function (it) { if (belongs(it, m)) out.push({ d: d, it: it }); });
    });
    return out.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : (a.it.time || '') < (b.it.time || '') ? -1 : (a.it.time || '') > (b.it.time || '') ? 1 : 0; });
  }
  function piParse(text) {
    var rows = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var c = line.split('\t'), nm = (c[0] || '').trim();
      if (!nm || nm === '회원' || nm === '합계') return;
      var dm = String(c[1] || '').match(/\((\d+)일\)/);
      rows.push({ name: nm, days: dm ? +dm[1] : null, no: piNum(c[2]), reg: piNum(c[3]), svc: piNum(c[4]) });
    });
    return rows;
  }
  function piPlan(rows) {
    var mem = AD().members, res = { ok: [], none: [], multi: [], skip: [] };
    rows.forEach(function (r) {
      if (r.no == null && r.reg == null && r.svc == null) { res.skip.push(r); return; }
      var hit = mem.filter(function (m) { return piNorm(m.name) === piNorm(r.name); });
      if (!hit.length) { res.none.push(r); return; }
      if (hit.length > 1) { res.multi.push(r); return; }
      var m = hit[0], its = piItems(m), warns = [], nos = [];
      if (r.reg != null) { var pc = rmN(rmGet(m, PI_YM).c); if (pc != null && pc !== r.reg) warns.push('정규 기존 ' + pc + ' → ' + r.reg); }
      if (r.svc != null && m.sv && m.sv[PI_YM] != null && +m.sv[PI_YM] !== r.svc) warns.push('서비스 기존 ' + m.sv[PI_YM] + ' → ' + r.svc);
      var nov = its.filter(function (e) { return e.d.slice(0, 7) === PI_YM; }).length;
      if (r.days != null && r.days !== nov) warns.push('11월 수업 엑셀 ' + r.days + '일 · 앱 ' + nov + '건');
      if (r.no != null) {
        var before = its.filter(function (e) { return e.d <= PI_LAST; }), after = its.filter(function (e) { return e.d > PI_LAST; }), anchor, base;
        if (before.length) { anchor = before[before.length - 1]; base = r.no; }
        else if (after.length) { anchor = after[0]; base = r.no + 1; }
        if (anchor) {
          nos.push({ it: anchor.it, d: anchor.d, to: base, from: anchor.it.no == null ? null : anchor.it.no });
          var exp = base;
          after.forEach(function (e) {
            if (e.it === anchor.it) return;
            exp += 1;
            if (e.it.no != null && e.it.no !== exp) warns.push(e.d.slice(5).replace('-', '/') + ' 회차 ' + e.it.no + ' ≠ 예상 ' + exp);
            if (e.it.no != null) exp = e.it.no;
          });
          if (anchor.it.no != null && anchor.it.no !== base) warns.push('기준 수업 회차 기존 ' + anchor.it.no + ' → ' + base);
        } else warns.push('앱에 수업 기록 없음 · 회차 건너뜀');
      }
      res.ok.push({ r: r, m: m, nos: nos, warns: warns });
    });
    return res;
  }
  function piRow(o) {
    var r = o.r, bits = [];
    if (r.no != null) bits.push('회차 ' + r.no);
    if (r.reg != null) bits.push('정규 ' + r.reg);
    if (r.svc != null) bits.push('서비스 ' + r.svc);
    return '<div class="rl-pi-row"><b>' + esc(o.m.name) + '</b><span>' + bits.join(' · ') + '</span>' +
      (o.warns.length ? '<em>' + o.warns.map(esc).join(' / ') + '</em>' : '') + '</div>';
  }
  function piHTML() {
    var h = '<div class="rl-pi"><textarea id="rlpt" rows="6" placeholder="엑셀에서 복사해 붙여넣기" autocomplete="off" spellcheck="false">' + esc(PI.text) + '</textarea>' +
      '<div class="row" style="gap:6px;margin-top:8px"><button class="btn sm" data-act="rlpre">미리보기</button>' +
      (PI.pre && PI.pre.ok.length ? '<button class="btn sm" data-act="rlapply">' + PI.pre.ok.length + '명 적용</button>' : '') +
      (piUndoData() ? '<button class="btn ghost sm" data-act="rlundo">되돌리기</button>' : '') + '</div>';
    if (PI.done) h += '<div class="rl-pi-done">' + esc(PI.done) + '</div>';
    if (PI.pre) {
      var p = PI.pre;
      h += '<div class="rl-pi-sum">갱신 ' + p.ok.length + ' · 이름 없음 ' + p.none.length + ' · 이름 중복 ' + p.multi.length + ' · 빈 줄 ' + p.skip.length + '</div>';
      h += p.ok.map(piRow).join('');
      if (p.none.length) h += '<div class="rl-pi-h">앱에 없는 이름</div>' + p.none.map(function (r) { return '<div class="rl-pi-row"><b>' + esc(r.name) + '</b></div>'; }).join('');
      if (p.multi.length) h += '<div class="rl-pi-h">같은 이름이 둘 이상</div>' + p.multi.map(function (r) { return '<div class="rl-pi-row"><b>' + esc(r.name) + '</b></div>'; }).join('');
    }
    return h + '</div>';
  }
  function piUndoData() { try { var v = localStorage.getItem('rl-pass-undo'); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  function piRead() { var t = $q('#rlpt'); if (t) PI.text = t.value; }
  function piRedraw() { try { spOpen(piHTML, { t: '수업 현황 가져오기' }); } catch (e) { warn('가져오기 화면 실패', e); } }
  function wrapPass() {
    if (!okA || !has('viewMem') || !has('spOpen') || !has('uniqPlan') || !has('rmGet') || !has('persist') || !has('belongs')) { warn('수업 현황 가져오기: 필요한 함수 없음'); return; }
    var prev = viewMem;
    var next = function () {
      var html = prev.apply(this, arguments);
      try { return html.replace("<h1 class='h1'>내 회원</h1>", "<h1 class='h1'>내 회원</h1><button class='btn ghost sm rl-pi-open' data-act='rlpass'>" + li('sheet') + "수업 현황 가져오기</button>"); }
      catch (e) { warn('가져오기 버튼 실패', e); return html; }
    };
    try { viewMem = next; } catch (e) { warn('viewMem 교체 실패', e); }
    A.rlpass = function () { PI.pre = null; PI.done = null; piRedraw(); };
    A.rlpre = function () { try { piRead(); PI.done = null; PI.pre = piPlan(piParse(PI.text)); } catch (e) { warn('미리보기 실패', e); PI.done = '미리보기 실패'; } piRedraw(); };
    A.rlapply = function () {
      try {
        piRead(); var p = piPlan(piParse(PI.text)), undo = [], n = 0;
        p.ok.forEach(function (o) {
          var m = o.m, r = o.r, u = { mid: m.id, hadRm: !!(m.rm && m.rm[PI_YM]), prevC: rmGet(m, PI_YM).c, hadSv: !!m.sv, prevSv: m.sv && m.sv[PI_YM], nos: [] };
          if (r.reg != null) { m.rm = m.rm || {}; (m.rm[PI_YM] = m.rm[PI_YM] || {}).c = r.reg; }
          if (r.svc != null) { m.sv = m.sv || {}; m.sv[PI_YM] = r.svc; }
          o.nos.forEach(function (x) { u.nos.push({ d: x.d, id: x.it.id, prev: x.from }); x.it.no = x.to; });
          undo.push(u); n++;
        });
        try { localStorage.setItem('rl-pass-undo', JSON.stringify(undo)); } catch (e) { /* noop */ }
        persist(); PI.pre = null; PI.done = n + '명 적용했어요'; piRedraw();
        try { render(); } catch (e) { /* noop */ }
      } catch (e) { warn('적용 실패', e); PI.done = '적용 실패'; piRedraw(); }
    };
    A.rlundo = function () {
      try {
        var undo = piUndoData(); if (!undo) return;
        undo.forEach(function (u) {
          var m = AD().members.find(function (x) { return x.id === u.mid; }); if (!m) return;
          if (u.prevC == null) { if (m.rm && m.rm[PI_YM]) { delete m.rm[PI_YM].c; if (!Object.keys(m.rm[PI_YM]).length) delete m.rm[PI_YM]; if (!Object.keys(m.rm).length) delete m.rm; } }
          else { m.rm = m.rm || {}; (m.rm[PI_YM] = m.rm[PI_YM] || {}).c = u.prevC; }
          if (m.sv) { if (u.prevSv == null) delete m.sv[PI_YM]; else m.sv[PI_YM] = u.prevSv; if (!Object.keys(m.sv).length) delete m.sv; }
          u.nos.forEach(function (x) {
            var it = (AD().plans[x.d] || []).find(function (q) { return q && q.id === x.id; });
            if (it) { if (x.prev == null) delete it.no; else it.no = x.prev; }
          });
        });
        try { localStorage.removeItem('rl-pass-undo'); } catch (e) { /* noop */ }
        persist(); PI.pre = null; PI.done = '되돌렸어요'; piRedraw();
        try { render(); } catch (e) { /* noop */ }
      } catch (e) { warn('되돌리기 실패', e); }
    };
    if (has('rmMemCard')) {
      var prevCard = rmMemCard;
      var nextCard = function (m) {
        var html = prevCard.apply(this, arguments);
        try {
          if (!m || !m.sv) return html;
          var k = Object.keys(m.sv).sort().pop();
          return html + '<div class="pn rl-sv"><b>서비스 ' + esc(String(m.sv[k])) + '회</b><span class="mu">' + (+k.slice(5)) + '월 말</span></div>';
        } catch (e) { warn('서비스 표시 실패', e); return html; }
      };
      try { rmMemCard = nextCard; } catch (e) { warn('rmMemCard 교체 실패', e); }
    }
  }

  /* ---------- 5. 마지막으로 보던 탭 기억: 휴대폰이 백그라운드 앱을 종료했다가 다시 열어도 그 탭으로 돌아가요 ---------- */
  var LT_KEY = 'rl-last-tab', LT_OK = { member: ['home', 'today', 'cal', 'stat', 'me'], admin: ['acal', 'day', 'quest', 'mem', 'rec', 'cat'] };
  function wrapLastTab() {
    if (!has('render')) { warn('마지막 탭 기억: render 없음'); return; }
    var prev = render, restored = false;
    render = function () {
      try {
        var app = typeof SCR !== 'undefined' && SCR === 'app', mode = typeof S === 'object' && S.mode === 'admin' ? 'admin' : 'member';
        if (app && !restored) {
          restored = true;
          var v = JSON.parse(localStorage.getItem(LT_KEY) || 'null');
          if (v && v.mode === mode && LT_OK[mode].indexOf(v.tab) >= 0 && LT_OK[mode].indexOf(tab) >= 0 && tab !== v.tab && !(typeof ADM === 'object' && ADM.cur)) tab = v.tab;
        }
      } catch (e) { warn('마지막 탭 복원 실패', e); }
      var out = prev.apply(this, arguments);
      try {
        if (typeof SCR !== 'undefined' && SCR === 'app' && restored) {
          var m = S.mode === 'admin' ? 'admin' : 'member';
          if (LT_OK[m].indexOf(tab) >= 0) localStorage.setItem(LT_KEY, JSON.stringify({ mode: m, tab: tab }));
        }
      } catch (e) { /* 저장소를 못 쓰면 기억만 건너뛰어요 */ }
      return out;
    };
  }

  try { if (okA) wrapToday(); else warn('A/VIEWS/MU 없음: 오늘 조정 건너뜀'); } catch (e) { warn('오늘 조정 실패', e); }
  try { wrapPass(); } catch (e) { warn('수업 현황 가져오기 실패', e); }
  try { wrapLastTab(); } catch (e) { warn('마지막 탭 기억 실패', e); }
  try { wrapRec(); } catch (e) { warn('기록 창 조정 실패', e); }
  try { wrapMenu(); } catch (e) { warn('⋯ 메뉴 조정 실패', e); }
  try { if (document.body) startTerms(); } catch (e) { warn('용어 조정 실패', e); }
})();

/* ---------- 타임세이버에서 수업 입력창 열기 ----------
 * 타임세이버가 이 앱을 안쪽 창으로 끼워 열고(주소 끝 #ts), 부모 창이 "이 수업을 열어 줘"라고 보내면
 * 쌤 일일 스케줄의 수업 입력창을 그대로 열어요. 입력은 이 앱이 쓰던 방식 그대로 저장돼서 룬PT에서 켜도 똑같이 보여요.
 * 그냥 열었을 때(안쪽 창이 아닐 때)는 아무것도 하지 않아요. 계산·저장·로그인 코드는 건드리지 않아요. */
(function () {
  'use strict';
  var embedded = false;
  try { embedded = window.parent !== window && location.hash === '#ts'; } catch (e) { embedded = false; }
  if (!embedded) return;
  try { sessionStorage.setItem('rpt-srv', 'admin'); } catch (e) { /* 서버 고르기 화면 없이 쌤 화면으로 들어가요 */ }
  var P = window.parent, ORI = location.origin, cur = null, prevMode = null, lastSent = '', timer = 0, ready = false;
  function post(m) { try { P.postMessage(m, ORI); } catch (e) { /* 부모가 없으면 건너뛰어요 */ } }
  try {
    var st = document.createElement('style');
    st.textContent = '.nav{display:none!important}';   // 아래 메뉴는 숨겨요 (타임세이버 창 안이라 필요 없어요)
    document.head.appendChild(st);
  } catch (e) { /* 스타일을 못 넣어도 진행 */ }

  var nrm = function (s) { return String(s || '').replace(/\s+/g, '').replace(/님$/, ''); };
  var mins = function (t) { var a = String(t || '').split(':'); return (+a[0] || 0) * 60 + (+a[1] || 0); };
  function pick(day, time, name) {   // 같은 날 같은 회원의 가장 가까운 시간 수업 (90분 안), 없으면 이름 없는 같은 시각 칸
    var l = plan(day), nm = nrm(name), tm = mins(time);
    var c = l.filter(function (x) { var n = nrm(pnm(x)); return nm && n && (n === nm || n.indexOf(nm) >= 0 || nm.indexOf(n) >= 0); })
      .sort(function (a, b) { return Math.abs(mins(a.time) - tm) - Math.abs(mins(b.time) - tm); });
    if (c.length && Math.abs(mins(c[0].time) - tm) <= 90) return c[0];
    return l.find(function (x) { return x.time === time && !pnm(x); }) || null;
  }
  function fromSeed(seed) {   // 타임세이버에 적어 둔 루틴을 이 앱 칸 모양으로
    var out = [];
    (seed || []).forEach(function (x) {
      if (!x || !x.id || typeof EX !== 'object' || !EX[x.id] || out.length >= 6) return;
      out.push({ id: x.id, nm: EX[x.id].name, sets: (x.sets && x.sets.length ? x.sets : mkSets(x.id)).map(function (s) { return s.t === 'W' || s.t === 'F' || s.t === 'M' ? { t: s.t, w: s.w == null ? null : s.w, r: s.r == null ? null : s.r, done: !!s.done } : s; }) });
    });
    while (out.length < 6) out.push(null);
    return out;
  }
  function slotsOut(it) {   // 타임세이버로 돌려줄 모양
    return ((it && it.slots) || []).filter(function (x) { return x && x.id; }).map(function (x) {
      return { id: x.id, name: x.nm || (typeof EX === 'object' && EX[x.id] && EX[x.id].name) || '', sets: (x.sets || []).map(function (s) { return { t: s.t === 'W' || s.t === 'F' ? s.t : 'M', w: s.w == null ? null : s.w, r: s.r == null ? null : s.r }; }) };
    });
  }
  function sendSlots(force) {
    if (!cur) return;
    var out = slotsOut(cur), j = JSON.stringify(out);
    if (!force && j === lastSent) return;
    lastSent = j; post({ type: 'ts-embed-slots', slots: out });
  }

  async function openLesson(d) {
    try {
      if (typeof syPull === 'function') { try { await syPull(); } catch (e) { /* 못 불러도 이 기기 내용으로 열어요 */ } }
      prevMode = S.mode; S.mode = 'admin'; tab = 'day'; ADM.date = d.day;
      var it = pick(d.day, d.time, d.name);
      if (!it) {
        var m = AD().members.find(function (x) { return nrm(x.name) === nrm(d.name); });
        it = { id: 'p' + Date.now(), time: d.time, name: d.name || '', mid: m ? m.id : null, no: 0, memo: '', hw: '', goal: '', special: '', slots: Array(6).fill(null), sent: false };
        plan(d.day).push(it);
      }
      if (!(it.slots || []).some(Boolean) && d.seed && d.seed.length) it.slots = fromSeed(d.seed);   // 룬PT 쪽이 비어 있으면 타임세이버에서 적은 것으로 시작
      cur = it; ADM.cur = it; ADM.snapId = it.id; ADM.snap = JSON.stringify(it.slots); ADM.live = innerWidth < 900 && !it.memo; ADM.pop = true;
      persist(); render(); lastSent = JSON.stringify(slotsOut(it));
      requestAnimationFrame(function () { requestAnimationFrame(function () { post({ type: 'ts-embed-opened' }); }); });   // 입력창이 그려졌어요
      clearInterval(timer); timer = setInterval(function () { sendSlots(false); }, 1500);   // 입력하는 대로 타임세이버에도 이어 줘요
    } catch (e) { post({ type: 'ts-embed-error', msg: '수업 입력창을 열지 못했어요' }); }
  }
  async function finish() {
    clearInterval(timer);
    var it = cur; cur = null;
    try { if (typeof syFlush === 'function') await syFlush(); } catch (e) { /* 다음에 올라가요 */ }
    try { if (prevMode && S.mode !== prevMode) { S.mode = prevMode; DB.save(S); } } catch (e) { /* 모드 복원 실패는 건너뛰어요 */ }
    post({ type: 'ts-embed-closed', slots: slotsOut(it) });
  }

  try {   // 입력창을 닫으면 마무리해서 알려요
    var ce = window.closeEdit;
    if (typeof ce === 'function') window.closeEdit = function () { var was = ADM.cur && ADM.cur === cur; var r = ce.apply(this, arguments); if (was) finish(); return r; };
  } catch (e) { /* 감싸지 못해도 부모의 닫기 버튼으로 마무리돼요 */ }

  window.addEventListener('message', function (e) {
    if (e.origin !== ORI || e.source !== P || !e.data) return;
    if (e.data.type === 'ts-open') openLesson(e.data);
    else if (e.data.type === 'ts-close') { if (cur) { if (ADM.cur === cur) { try { closeEdit(); } catch (x) { finish(); } } else finish(); } else post({ type: 'ts-embed-closed', slots: null }); }
  });

  var tries = 0, iv = setInterval(function () {   // 로그인·서버 동기화가 끝나면 부모에게 알려요
    tries++;
    try {
      if (typeof SCR !== 'undefined' && SCR === 'app' && ROLE && typeof SY !== 'undefined' && SY.ready && !ready) {
        ready = true; clearInterval(iv);
        if (ROLE !== 'trainer') post({ type: 'ts-embed-error', msg: '선생님 계정으로 로그인해 주세요' }); else post({ type: 'ts-embed-ready' });
      } else if (typeof SCR !== 'undefined' && SCR === 'auth' && tries > 8) { clearInterval(iv); post({ type: 'ts-embed-error', msg: '룬PT에 로그인되어 있지 않아요' }); }
    } catch (e) { /* 아직 준비 중 */ }
    if (tries > 80 && !ready) { clearInterval(iv); post({ type: 'ts-embed-error', msg: '룬PT를 불러오지 못했어요' }); }
  }, 250);
})();
