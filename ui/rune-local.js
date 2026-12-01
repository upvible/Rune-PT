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

  try { if (okA) wrapToday(); else warn('A/VIEWS/MU 없음: 오늘 조정 건너뜀'); } catch (e) { warn('오늘 조정 실패', e); }
  try { wrapRec(); } catch (e) { warn('기록 창 조정 실패', e); }
  try { wrapMenu(); } catch (e) { warn('⋯ 메뉴 조정 실패', e); }
  try { if (document.body) startTerms(); } catch (e) { warn('용어 조정 실패', e); }
})();
