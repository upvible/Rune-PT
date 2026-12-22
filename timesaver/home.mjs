/* 타임세이버 첫 화면: 하단 메뉴 4칸(오늘 수업 / 캘린더 / 회원 / 내 실적) + 오늘 수업 탭
   오늘 수업 화면은 WLP 의 today.js 를 그대로 써요(같은 데이터·같은 팝업). 필요한 전역 값만 여기서 맞춰 줘요.
   캘린더 = 지금 타임세이버 스케줄러, 내 실적 = 지금 정산 화면. 로그인한 선생님만 보여요. */
const KST = 9 * 3600e3;
const SVG = p => '<svg class="hmi" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
const IC = {
  today: SVG('<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/>'),
  cal: SVG('<path d="M8 2v4"/><path d="M16 2v4"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 10h18"/>'),
  members: SVG('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'),
  stats: SVG('<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>')
};
const TABS = [['today', '오늘 수업'], ['cal', '캘린더'], ['members', '회원'], ['stats', '내 실적']];
const kstToday = () => new Date(Date.now() + KST).toISOString().slice(0, 10);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const addDay = (day, n) => new Date(new Date(day + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);

export function initHome({ sb, uid }) {
  if (document.getElementById('hnav') || !sb || !uid) return;
  // today.js 가 쓰는 전역 (index.html 의 WLP 화면과 같은 이름)
  const sc = { items: [], feed: null };
  Object.assign(window, {
    S: { tr: { tab: 'today' } }, sb, DEMO: false,
    schMe: () => uid, schToday: kstToday, SC_: () => sc,
    esc: x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])),
    toast: t => { const e = document.getElementById('hm-toast'); e.textContent = t; e.hidden = false; clearTimeout(window.__hmT); window.__hmT = setTimeout(() => { e.hidden = true; }, 3200); },
    lsOpen: async () => {}
  });
  const d = new Date(Date.now() + KST);
  const host = document.createElement('div');
  host.id = 'home'; host.className = 'hm';
  host.innerHTML = '<div class="hm-in"><div class="hm-head"><div class="hm-hr"><h1 id="hm-t">오늘 수업</h1><div class="hm-dn"><button type="button" data-day="-1" aria-label="전날">' + SVG('<path d="m15 18-6-6 6-6"/>') + '</button><button type="button" data-day="0" class="hm-td">오늘</button><button type="button" data-day="1" aria-label="다음 날">' + SVG('<path d="m9 18 6-6-6-6"/>') + '</button></div></div><div class="hm-d" id="hm-dd">' + (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + DOW[d.getUTCDay()] + '요일</div><div class="hm-gc" id="hm-gc"></div></div><button type="button" class="bl-btn" id="hm-bl" hidden></button><div id="hm-body"></div></div><div id="hm-toast" class="hm-toast" role="status" hidden></div>';
  const nav = document.createElement('nav');
  nav.id = 'hnav'; nav.className = 'hnav'; nav.setAttribute('aria-label', '메뉴');
  nav.innerHTML = TABS.map(([k, l], i) => '<button type="button" data-hm="' + k + '" class="' + (i === 0 ? 'on' : '') + '"' + (i === 0 ? ' aria-current="page"' : '') + '>' + IC[k] + '<span>' + l + '</span></button>').join('');
  const mem = document.createElement('div'); mem.id = 'hm-mem'; mem.className = 'hm'; mem.hidden = true;
  document.body.append(host, mem, nav);
  document.body.classList.add('hm-on', 'hm-lock');   // 오늘 수업이 보이는 동안은 뒤의 페이지가 따로 스크롤되지 않게

  TD_A.tdRt = (b, v) => window.WLP_ROUTINE.open(v);   // 루틴 입력 (routine.js)
  TD_A.tdMv = (b, v) => window.WLP_MVTS.open(v);   // 무브먼트 노트 (movement.js) — 회원중심 회원 카드
  TD_A.tdDone = (b, v) => window.WLP_COMPLETE.open(v);   // 수업 완료 = 과제 → 서명 (complete.js)
  const body = host.querySelector('#hm-body');
  window.render = () => { if (document.getElementById('hm-body')) body.innerHTML = window.vToday(); };
  window.render();
  if (window.WLP_BACKLOG) window.WLP_BACKLOG.mount(host.querySelector('#hm-bl'), uid);
  const shownDay = () => (TD().day || kstToday());
  // 구글 캘린더에서 가져온 시각과, 수업이 아닌 걸로 본 일정(없는 줄 알고 넘어가지 않게 눈에 보이게)
  let gcOpen = false;
  const gc = () => {
    const el = host.querySelector('#hm-gc'), Sc = window.__tsSch; if (!el) return;
    if (!Sc || !Sc.SC.loaded) { el.innerHTML = ''; return; }
    if (!Sc.SC.info) {   // 연결이 없으면 조용히 비어 있지 않게 이유를 보여 줘요
      el.innerHTML = Sc.SC.noFeed ? '<div class="hm-ge" role="alert">' + window.esc(Sc.SC.noFeed) + '<div class="hm-gl"><div class="hm-gi"><span>구글 일정은 앱에서 따로 연결해야 가져와요</span><button type="button" data-gc="conn">연결하러 가기</button></div></div></div>' : '';
      return;
    }
    const day = shownDay(), E = window.esc, hmOf = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    const skip = Sc.events().filter(e => e.day === day && e.status !== 'cancel' && (e.kind === 'meal' || e.kind === 'family' || e.kind === 'other')).sort((a, b) => a.startMin - b.startMin);
    const have = new Set(); Sc.events().forEach(e => { if (e.srcKey) have.add(e.srcKey); (e.srcKeys || []).forEach(k => { if (k && k.key) have.add(k.key); }); }); const gl = (Sc.SC.gItems || []).filter(x => x.day === day && !x.cancelled).sort((a, b) => a.startMin - b.startMin);
    const miss = gl.filter(x => !have.has(x.key));   // 구글에는 있는데 앱에는 없는 일정
    const chg = (Sc.SC.changes || []).filter(c => c.day === day).slice(-5), KL = { new: '새 일정', move: '시간이 바뀜', cancel: '취소됨', edit: '제목이 바뀜' };
    const chgHtml = chg.length ? '<div class="hm-gr hm-gn"><span>방금 바뀐 일정</span></div><div class="hm-gl">' + chg.map(c => '<div class="hm-gi"><span><b>' + hmOf(c.startMin) + '</b> ' + E(c.title) + ' · ' + KL[c.k] + '</span></div>').join('') + '</div>' : '';
    el.innerHTML = (Sc.SC.syncErr ? '<div class="hm-ge" role="alert">' + E(Sc.SC.syncErr) + '</div>' : '')
      + (miss.length ? '<div class="hm-ge" role="alert">구글에는 있는데 앱에 없는 일정 ' + miss.length + '개<div class="hm-gl">' + miss.map(x => '<div class="hm-gi"><span><b>' + hmOf(x.startMin) + '</b> ' + E(x.title) + '</span><button type="button" data-gc="add" data-id="' + E(x.key) + '">넣기</button></div>').join('') + '</div></div>' : '')
      + chgHtml + '<div class="hm-gr"><span>구글 캘린더 ' + E(Sc.lastTxt() || '') + (Sc.SC.gItems ? ' · 이 날 ' + gl.length + '개 · 전체 ' + Sc.SC.gItems.length + '개' : '') + (Sc.SC.gMeta && Sc.SC.gMeta.name ? ' · "' + E(Sc.SC.gMeta.name) + '"' : '') + (Sc.SC.gMeta && Sc.SC.gMeta.newest ? ' · 구글 최근 수정 ' + E(Sc.SC.gMeta.newest) : '') + '</span><button type="button" data-gc="sync"' + (Sc.SC.syncing ? ' disabled' : '') + '>' + (Sc.SC.syncing ? '가져오는 중' : '지금 가져오기') + '</button>'
      + (skip.length ? '<button type="button" data-gc="skip" class="hm-gk">수업이 아닌 걸로 본 일정 ' + skip.length + '개</button>' : '') + '</div>'
      + (gcOpen && skip.length ? '<div class="hm-gl">' + skip.map(e => '<div class="hm-gi"><span><b>' + hmOf(e.startMin) + '</b> ' + E(e.title || '') + '</span><button type="button" data-gc="les" data-id="' + E(e.id) + '">수업으로</button></div>').join('') + '</div>' : '');
  };
  window.__tsMemo = it => {   // 오늘 수업 카드에 보일 메모: 스케줄러에 적은 메모 + 구글 제목·설명에서 가져온 글
    const Sc = window.__tsSch; if (!Sc || !Sc.SC.loaded || !it) return '';
    const e = Sc.events().find(x => x.day === String(it.day).slice(0, 10) && x.startMin === it.start_min && x.status !== 'cancel');
    return e && e.note ? [e.note.memo, e.note.gm].filter(Boolean).join(' · ') : '';
  };
  window.__tsGone = it => {   // 오늘 수업 카드: 구글 캘린더에서 사라진 일정인지
    const Sc = window.__tsSch; if (!Sc || !Sc.SC.loaded || !it) return false;
    const e = Sc.events().find(x => x.day === String(it.day).slice(0, 10) && x.startMin === it.start_min && x.status === 'planned');
    return !!(e && e.note && e.note._gone);
  };
  window.addEventListener('ts-info', gc);
  const setDay = day => {   // 오늘 수업 화면의 날짜 넘기기
    const o = TD(), t = kstToday(); o.day = day === t ? null : day; o.loaded = false; o.pop = null;
    const x = new Date(day + 'T00:00:00Z'), rel = day === t ? '오늘 ' : day === addDay(t, 1) ? '내일 ' : day === addDay(t, -1) ? '어제 ' : '';
    host.querySelector('#hm-t').textContent = day === t ? '오늘 수업' : '수업';
    host.querySelector('#hm-dd').textContent = rel + (x.getUTCMonth() + 1) + '월 ' + x.getUTCDate() + '일 ' + DOW[x.getUTCDay()] + '요일';
    host.querySelector('.hm-td').classList.toggle('on', day === t);
    window.render(); gc();
  };
  host.addEventListener('click', async e => {
    const g = e.target.closest('[data-gc]');
    if (g) {
      const Sc = window.__tsSch, k = g.dataset.gc;
      if (k === 'conn') { document.querySelector('#hnav [data-hm=cal]').click(); setTimeout(() => { const b = document.querySelector('[data-sch=feed]'); if (b) b.click(); }, 300); }
      else if (k === 'skip') { gcOpen = !gcOpen; gc(); }
      else if (k === 'sync') { await Sc.refresh(true); gc(); }
      else if (k === 'add') { await Sc.pendDo('', 'g:' + g.dataset.id); if (window.S.td) window.S.td.loaded = false; window.render(); gc(); }
      else if (k === 'les') { await Sc.pendDo(g.dataset.id, 'lesson'); if (window.S.td) window.S.td.loaded = false; window.render(); gc(); }
      return;
    }
    const dn = e.target.closest('[data-day]');
    if (dn) { const s = Number(dn.dataset.day); setDay(s === 0 ? kstToday() : addDay(shownDay(), s)); return; }
    const b = e.target.closest('[data-a]'); if (!b) return;
    const acts = typeof TD_A !== 'undefined' ? TD_A : null, f = acts && acts[b.dataset.a]; if (!f) return;   // TD_A 는 today.js 의 const 라 window 에는 없어요
    e.preventDefault();
    try { await f(b, b.dataset.v); } catch (err) { window.toast('문제가 생겼어요: ' + String((err && err.message) || err).slice(0, 60)); }
  });
  window.addEventListener('ts-synced', () => { if (!host.hidden && window.S.td) { window.S.td.loaded = false; window.render(); } gc(); });   // 구글에서 바뀐 게 있으면 오늘 수업도 다시 읽어요
  nav.addEventListener('click', e => {
    const b = e.target.closest('button[data-hm]'); if (!b) return;
    const k = b.dataset.hm;
    nav.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    host.hidden = k !== 'today'; mem.hidden = k !== 'members';
    document.body.classList.toggle('hm-lock', k === 'today' || k === 'members');
    if (k === 'members') window.WLP_MEMBERS.show(mem, uid);
    if (k === 'cal' || k === 'today') window.dispatchEvent(new Event('ts-cal'));
    if (k === 'today') { if (window.S.td) window.S.td.loaded = false; window.render(); if (window.WLP_BACKLOG) window.WLP_BACKLOG.refresh(); }
    else if (k === 'stats') {   // 내 실적 = 기존 월 정산 화면 (스케줄러의 '정산에 사용'을 대신 눌러 줘요)
      window.scrollTo(0, 0);
      const go = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '정산에 사용'); if (go) go.click();
    } else window.scrollTo(0, 0);
  });
}
