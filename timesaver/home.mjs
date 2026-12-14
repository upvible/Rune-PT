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
  host.innerHTML = '<div class="hm-in"><div class="hm-head"><h1>오늘 수업</h1><div class="hm-d">' + (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + DOW[d.getUTCDay()] + '요일</div></div><div id="hm-body"></div></div><div id="hm-toast" class="hm-toast" role="status" hidden></div>';
  const nav = document.createElement('nav');
  nav.id = 'hnav'; nav.className = 'hnav'; nav.setAttribute('aria-label', '메뉴');
  nav.innerHTML = TABS.map(([k, l], i) => '<button type="button" data-hm="' + k + '" class="' + (i === 0 ? 'on' : '') + '"' + (i === 0 ? ' aria-current="page"' : '') + '>' + IC[k] + '<span>' + l + '</span></button>').join('');
  const mem = document.createElement('div'); mem.id = 'hm-mem'; mem.className = 'hm'; mem.hidden = true;
  document.body.append(host, mem, nav);
  document.body.classList.add('hm-on', 'hm-lock');   // 오늘 수업이 보이는 동안은 뒤의 페이지가 따로 스크롤되지 않게

  TD_A.tdDone = (b, v) => window.WLP_COMPLETE.open(v);   // 수업 완료 = 과제 → 서명 (complete.js)
  const body = host.querySelector('#hm-body');
  window.render = () => { if (document.getElementById('hm-body')) body.innerHTML = window.vToday(); };
  window.render();
  host.addEventListener('click', async e => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const acts = typeof TD_A !== 'undefined' ? TD_A : null, f = acts && acts[b.dataset.a]; if (!f) return;   // TD_A 는 today.js 의 const 라 window 에는 없어요
    e.preventDefault();
    try { await f(b, b.dataset.v); } catch (err) { window.toast('문제가 생겼어요: ' + String((err && err.message) || err).slice(0, 60)); }
  });
  nav.addEventListener('click', e => {
    const b = e.target.closest('button[data-hm]'); if (!b) return;
    const k = b.dataset.hm;
    nav.querySelectorAll('button').forEach(x => { const on = x === b; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'page'); else x.removeAttribute('aria-current'); });
    host.hidden = k !== 'today'; mem.hidden = k !== 'members';
    document.body.classList.toggle('hm-lock', k === 'today' || k === 'members');
    if (k === 'members') window.WLP_MEMBERS.show(mem, uid);
    if (k === 'today') { if (window.S.td) window.S.td.loaded = false; window.render(); }
    else if (k === 'stats') {   // 내 실적 = 기존 월 정산 화면 (스케줄러의 '정산에 사용'을 대신 눌러 줘요)
      window.scrollTo(0, 0);
      const go = [...document.querySelectorAll('button')].find(x => x.textContent.trim() === '정산에 사용'); if (go) go.click();
    } else window.scrollTo(0, 0);
  });
}
