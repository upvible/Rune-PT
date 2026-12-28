/* 타임세이버 첫 화면의 "회원" 탭: 목록(잔여 막대·재등록 칩·링크 상태) · 잔여 입력 · 링크 만들기 · 회원 등록
   필요: member-list-core.js(WLP_MLIST) · merge.js(TS_MERGE) · 전역 sb, toast, esc */
(function () {
  'use strict';
  const M = { el: null, uid: null, loaded: false, busy: false, err: '', people: [], done: {}, last: null, sort: 'name', links: null, q: '', sheet: null, view: 'people', open: new Set(), tk: {}, gx: null, booked: {}, pace: {}, past: {}, merges: [] };
  const IC = {
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
    ok: '<path d="M20 6 9 17l-5-5"/>',
    pen: '<path d="M21.2 8.8 15.2 2.8 3 15v6h6z"/><path d="m14 4 6 6"/>',
    copy: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    chart: '<path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>',
    ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/>',
    cal: '<path d="M8 2v4M16 2v4M3 10h18"/><rect width="18" height="18" x="3" y="4" rx="2"/><path d="m9 16 2 2 4-4"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    gift: '<path d="M20 12v10H4V12"/><path d="M2 7h20v5H2z"/><path d="M12 22V7"/>',
    merge: '<path d="m8 6 4-4 4 4"/><path d="M12 2v10.3a4 4 0 0 1-1.2 2.9L4 22"/><path d="m20 22-5-5"/>',
    undo: '<path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/>',
    ext: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>'
  };
  const ic = k => '<svg class="mbi" viewBox="0 0 24 24">' + IC[k] + '</svg>';
  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const left = p => p.kind === 'OT' || p.pass_left == null ? null : Math.max(p.pass_left - Math.max((M.done[p.id] || 0) - (p.pass_n || 0), 0), 0);
  const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') };
  const md = d => { const x = new Date(d + 'T00:00:00Z'); return (x.getUTCMonth() + 1) + '/' + (x.getUTCDate()) };
  const lastHtml = p => { if (!M.last) return ''; const d = M.last[p.id], y = d && d.slice(0, 4) !== today().slice(0, 4) ? d.slice(2, 4) + '/' : '';
    return `<span class="mb-last${d ? '' : ' none'}" role="img" aria-label="마지막 수업일 ${d || '데이터 없음'}">${ic('cal')}${d ? y + md(d) + ' (' + '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()] + ')' : '-'}</span>` };

  async function load() {
    if (M.busy) return; M.busy = true; M.err = '';
    try {
      const [a, b] = await Promise.all([
        sb.from('wlp_people').select('*').eq('owner_id', M.uid).is('merged_into', null).order('name'),
        sb.from('wlp_lessons').select('person_id,kind,status,day').eq('staff_id', M.uid).order('day', { ascending: false }).limit(4000)
      ]);
      if (a.error) throw a.error;
      M.people = a.data || []; M.done = {};
      ((b && b.data) || []).forEach(l => { if (l.status === '완료' && l.kind !== 'OT') { M.done[l.person_id] = (M.done[l.person_id] || 0) + 1 } });
      const pm = WLP_TKVIEW.prevMonth(today()); M.pace = {};
      ((b && b.data) || []).forEach(l => { if (l.status === '완료' && l.kind !== 'OT' && String(l.day).slice(0, 7) === pm) M.pace[l.person_id] = (M.pace[l.person_id] || 0) + 1 });
      M.past = {}; const f28 = WLP_TKVIEW.addDays(today(), -27);
      ((b && b.data) || []).forEach(l => { if (l.status === '완료' && l.kind !== 'OT' && l.day >= f28) (M.past[l.person_id] = M.past[l.person_id] || new Set()).add(l.day) });
      M.loaded = true;
      draw();
      loadLinks(); loadBooked(); loadLast(); loadTk(); loadGx(); loadMerges();
    } catch (e) { M.err = '회원을 불러오지 못했어요: ' + String((e && e.message) || e).slice(0, 60); M.loaded = true; draw() }
    M.busy = false;
  }
  async function loadMerges() { if (window.TS_MERGE) { M.merges = await TS_MERGE.recent(); draw() } }
  function mergeOpen(id, toId) {
    const p = M.people.find(x => x.id === id); if (!p) return;
    TS_MERGE.open({ uid: M.uid, people: M.people, left, from: p, to: toId ? M.people.find(x => x.id === toId) : null, done: ids => { ids.forEach(i => { delete M.tk[i]; M.open.delete(i) }); refresh() } });
  }
  function refresh() { M.busy = false; load() }
  async function pages(q) {   // 서버가 한 번에 1000건까지만 줘서 나눠 읽어요
    let rows = [];
    for (let i = 0; i < 10000; i += 1000) {
      const r = await q().range(i, i + 999);
      if (r.error) throw r.error;
      rows = rows.concat(r.data || []);
      if ((r.data || []).length < 1000) break;
    }
    return rows;
  }
  async function loadLast() {   // 마지막 수업일: 루틴 작성 또는 서명. 실패하면 날짜 자리를 비워 둬요
    try {
      const [l, s] = await Promise.all([
        pages(() => sb.from('wlp_lessons').select('person_id,day,status,mv,s0:slots->0->>id').eq('staff_id', M.uid).lte('day', today()).order('day', { ascending: false }).order('id')),
        pages(() => sb.from('wlp_class_done').select('person_id,class_day').eq('staff_id', M.uid).order('class_day', { ascending: false }).order('schedule_id'))
      ]);
      M.last = WLP_MLIST.lastDates(l, s, today()); draw();
    } catch (e) { /* 이전 값을 그대로 둬요 */ }
  }
  async function loadBooked() {   // 캘린더에 예약된 앞으로의 PT. 실패해도 목록은 그대로 보여요
    try {
      const f28 = WLP_TKVIEW.addDays(today(), -27);
      let rows = [];   // 서버가 한 번에 1000건까지만 줘서 나눠 읽어요
      for (let i = 0; i < 5000; i += 1000) {
        const r = await sb.from('wlp_schedule').select('day,member_name,person_id,status').eq('staff_id', M.uid).eq('kind', 'PT').in('status', ['예정', '완료']).gte('day', f28).order('day').order('id').range(i, i + 999);
        if (r.error) throw r.error;
        rows = rows.concat(r.data || []);
        if ((r.data || []).length < 1000) break;
      }
      const nm = WLP_TKVIEW.nameMap(M.people); M.booked = {};
      rows.forEach(x => {
        const id = x.person_id || nm[String(x.member_name || '').replace(/\s+/g, '')]; if (!id) return;
        if (x.status === '예정' && x.day >= today()) (M.booked[id] = M.booked[id] || []).push(x.day);
        else if (x.status === '완료' && x.day <= today()) (M.past[id] = M.past[id] || new Set()).add(x.day);
      });
    } catch (e) { M.booked = {} }
    draw();
  }
  async function loadLinks() {   // 정식 PT 회원마다 링크 상태. 실패하면 칩만 안 보여요
    const links = {}; let bad = false;
    await Promise.all(M.people.filter(WLP_MLIST.eligible).map(async p => { try { const r = await sb.rpc('wlp_member_link_state', { p_person: p.id }); if (r.error) bad = true; else links[p.id] = r.data } catch (e) { bad = true } }));
    M.links = bad && !Object.keys(links).length ? null : links; draw();
  }

  async function loadGx() {   // 서명 대기 · 이번 달에 쓴 횟수
    try { M.gx = await TS_GAUGE.load(M.uid, M.people); draw() } catch (e) { }
  }
  window.addEventListener('ts-signed', () => { if (M.uid) { M.loaded = false; loadGx() } });
  async function loadTk() {   // 잔여 칸 게이지용 수업권. 못 읽으면 회색 칸으로 둬요
    await Promise.all(M.people.filter(WLP_MLIST.eligible).filter(p => !M.tk[p.id]).map(async p => { try { const r = await sb.rpc('wlp_ticket_person', { p_person: p.id }); if (!r.error && r.data) M.tk[p.id] = r.data } catch (e) { } }));
    draw();
  }

  function weekOf(p) {   // 주당 횟수: 최근 4주 평균, 없으면 지난달 소진
    const pm = WLP_TKVIEW.prevMonth(today()), mine = p.pace_month === pm ? (Number(p.pace_n) || 0) : 0, pace = Math.max(mine, M.pace[p.id] || 0);
    const dim = new Date(+pm.slice(0, 4), +pm.slice(5, 7), 0).getDate();
    return WLP_TKVIEW.weekRate([...(M.past[p.id] || [])], M.booked[p.id], today()) || pace * 7 / dim;
  }
  function row(p) {
    const l = left(p), tk = M.tk[p.id], g = TS_GAUGE.calc(l, tk && tk.tickets, tk && tk.uses), pw = weekOf(p), wait = (M.gx && M.gx.wait[p.id] || []).length, rest = l == null ? null : Math.max(l - wait, 0), fc = p.ended ? null : WLP_TKVIEW.forecast(rest, M.booked[p.id], pw, today()), lk = M.links && WLP_MLIST.linkText(M.links[p.id]);
    const renew = l != null && !p.ended && l <= WLP_TKVIEW.renewAt(weekOf(p));   // 수업 기록이 없어도 잔여가 적으면 보라색
    const chips = [p.temp ? '<span class="mb-chip">임시</span>' : '', renew ? '<span class="mb-chip soon">재등록</span>' : '', lk ? '<span class="mb-chip">' + lk + '</span>' : ''].join('');
    return `<div class="card mb-row"><div class="mb-top">${p.kind !== 'OT' && window.WLP_REC ? `<button type="button" class="mb-name" data-m="rec" data-v="${E(p.id)}">${E(p.name)}<svg viewBox="0 0 24 24"><path d="m9 18 6-6-6-6"/></svg></button>` : `<b>${E(p.name)}</b>`}<span class="mb-k">${p.kind === 'OT' ? 'OT' : 'PT'}</span><span class="mb-sp"></span>${p.kind === 'OT' ? chips : ''}${lastHtml(p)}</div>
      ${p.kind === 'OT' ? '' : `${TS_GAUGE.html(g, { month: M.gx && M.gx.month[p.id], wait, today: M.gx && M.gx.today })}
      <div class="mb-sub">${l == null ? '잔여 미입력' : '잔여 ' + (g && !g.guess ? g.left + '/' + g.total : l) + '회'}${fc && fc.date ? ' · 재등록 ' + Math.max(1, Math.ceil((Date.parse(fc.date) - Date.parse(today())) / 6048e5)) + '주 뒤 예상' : ''}${p.pass_svc ? ' · 서비스 ' + p.pass_svc + '회' : ''}<span class="mb-sp"></span>${chips}</div>`}
      ${sugHtml(p)}
      <div class="mb-acts">${p.kind === 'OT' ? '' : `<button type="button" class="mb-b${M.open.has(p.id) ? ' on' : ''}" data-m="tk" data-v="${E(p.id)}" aria-expanded="${M.open.has(p.id)}">${ic('ticket')}수업권</button><button type="button" class="mb-b" data-m="pass" data-v="${E(p.id)}">${ic('pen')}잔여 입력</button>`}${p.temp && p.kind !== 'OT' ? `<button type="button" class="mb-b" data-m="formal" data-v="${E(p.id)}">${ic('ok')}정식 회원으로</button>` : ''}${WLP_MLIST.eligible(p) ? `<button type="button" class="mb-b" data-m="link" data-v="${E(p.id)}">${ic('link')}링크</button>` : ''}<button type="button" class="mb-b" data-m="edit" data-v="${E(p.id)}">${ic('pen')}수정</button><button type="button" class="mb-b" data-m="merge" data-v="${E(p.id)}">${ic('merge')}합치기</button>${p.kind !== 'OT' && window.WLP_REC ? `<button type="button" class="mb-b" data-m="rec" data-v="${E(p.id)}">${ic('chart')}기록</button>` : ''}${p.kind !== 'OT' && window.WLP_RUNE ? `<button type="button" class="mb-b" data-m="rune" data-v="${E(p.id)}">${ic('link')}${p.member_id ? '룬PT 연결됨' : '룬PT 연결'}</button>` : ''}</div>${p.kind !== 'OT' && M.open.has(p.id) ? tkHtml(p) : ''}</div>`;
  }
  const sugHtml = p => { const q = window.TS_MERGE && TS_MERGE.suggest(M.people, p); return q ? `<button type="button" class="mb-sug" data-m="sug" data-v="${E(p.id)}">${ic('merge')}${E(q.name)} 님과 합치기</button>` : '' };
  const mergesHtml = () => M.merges.slice(0, 3).map(x => `<div class="mb-undo"><span>${E(x.from)} → ${E(x.to)}</span><button type="button" class="mb-b" data-m="undo" data-v="${E(x.id)}">${ic('undo')}되돌리기</button></div>`).join('');
  function tkHtml(p) {   // 수업권 펼침: 재등록 예상 알림 + 장별 (기준)(현재)
    const t = M.tk[p.id];
    if (!t || t === 'loading') return '<div class="tk"><p class="mb-sub">불러오는 중…</p></div>';
    if (t.err) return `<div class="tk"><p class="mb-sub">${E(t.err)}</p></div>`;
    const R = WLP_TKVIEW.rows(t.tickets, t.uses, left(p));
    if (!R.list.length) return '<div class="tk"><p class="mb-sub">등록된 수업권이 없어요</p></div>';
    const wk = weekOf(p);
    const fc = WLP_TKVIEW.forecast(R.cur, M.booked[p.id], wk, today(), WLP_TKVIEW.renewAt(wk));
    const ban = !fc ? '' : fc.state === 'out' ? `<div class="tk-ban soon">${ic('clock')}수업권을 다 썼어요. 재등록 시점이에요</div>` : `<div class="tk-ban${fc.state === 'soon' ? ' soon' : ''}">${ic('clock')}전월과 비슷하게 수업하면 재등록 예상 시점은 ${E(fc.label)} 정도예요</div>`;
    const num = (a, b) => `<div class="tk-n"><span>(기준 11말 <b>${a}회</b>)</span><span>(현재 잔여 <b>${b}회</b>)</span></div>`;
    const cards = R.list.map(r => `<div class="tk-c"><div class="tk-h"><b>${md(r.date)} 등록</b><span>${r.total}회 · ${r.price.toLocaleString('ko-KR')}원/회</span><span class="mb-sp"></span>${r.first ? '<span class="mb-chip">먼저 차감</span>' : ''}</div><div class="mb-bar"><i style="width:${r.total ? Math.round(r.cur / r.total * 100) : 0}%"></i></div>${num(r.base, r.cur)}</div>`).join('');
    const sv = R.service ? `<div class="tk-sv">${ic('gift')}서비스 ${R.service}회<span class="mb-sp"></span><span>정산 제외</span></div>` : '';
    return `<div class="tk">${ban}${num(R.base, R.cur)}${cards}${sv}</div>`;
  }
  const hasLeft = p => p.kind !== 'OT' && (left(p) || 0) > 0;
  function rowsHtml() {
    const q = M.q.replace(/\s+/g, ''), list = M.people.filter(p => (!q || p.name.replace(/\s+/g, '').includes(q)) && (!M.pass || hasLeft(p)));
    return !M.loaded ? '<p class="sub">불러오는 중…</p>' : list.length ? WLP_MLIST.sortByLast(list, M.last || {}, M.last ? M.sort : 'name').map(row).join('') : `<div class="card"><p class="sub">${q ? '찾는 회원이 없어요' : '아직 회원이 없어요'}</p></div>`;
  }
  // 종목별 "미실시"에 올리는 회원: 정식·임시 PT 중 끝나지 않았고, 잔여가 있거나 최근 60일 안에 수업한 사람
  const activePeople = () => { const from = WLP_TKVIEW.addDays(today(), -59); return M.people.filter(p => p.kind !== 'OT' && !p.ended && ((left(p) || 0) > 0 || ((M.last && M.last[p.id]) || '') >= from)) };
  const viewTabs = () => window.WLP_LIFTS ? `<div class="mb-sort" role="group" aria-label="보기">${[['people', '회원별'], ['lift', '종목별']].map(([k, t]) => `<button type="button" aria-pressed="${M.view === k}" class="${M.view === k ? 'on' : ''}" data-m="view" data-v="${k}">${t}</button>`).join('')}</div>` : '';
  function draw() {
    if (!M.el) return;
    const sheet = M.sheet ? sheetHtml() : '';
    if (M.view === 'lift' && window.WLP_LIFTS) {
      M.el.innerHTML = `<div class="hm-in"><div class="hm-head"><h1>회원</h1></div>${viewTabs()}<div id="lf-host"></div></div>`;
      return WLP_LIFTS.render(M.el.querySelector('#lf-host'), M.uid, M.people, activePeople());
    }
    M.el.innerHTML = `<div class="hm-in"><div class="hm-head"><h1>회원</h1></div>${viewTabs()}
      <div class="mb-tool"><label class="mb-q">${ic('search')}<input id="mb-q" type="text" placeholder="이름 검색" value="${E(M.q)}" autocomplete="off" aria-label="이름 검색"></label>
        <button type="button" class="mb-b pri" data-m="new">${ic('plus')}회원 등록</button></div>
      <div class="mb-flt"><button type="button" class="mb-fb${M.pass ? '' : ' on'}" data-m="flt" data-v="all">전체 ${M.people.length}</button><button type="button" class="mb-fb${M.pass ? ' on' : ''}" data-m="flt" data-v="pass">수업권 있는 회원 ${M.people.filter(hasLeft).length}</button></div>
      ${M.err ? `<div class="card"><p class="sub">${E(M.err)}</p></div>` : ''}
      <div class="mb-sort" role="group" aria-label="정렬">${[['name', '이름순'], ['recent', '최근 수업순'], ['old', '오래된 순']].map(([k, t]) => `<button type="button" aria-pressed="${M.sort === k}" class="${M.sort === k ? 'on' : ''}" data-m="sort" data-v="${k}">${t}</button>`).join('')}</div>
      ${mergesHtml()}<div id="mb-rows">${rowsHtml()}</div>
      <a class="mb-more" href="../wlp/trainer/">${ic('ext')}수업 기록은 WLP에서</a></div>${sheet}`;
    const qi = M.el.querySelector('#mb-q'); if (qi && M.focusQ) { qi.focus(); qi.setSelectionRange(qi.value.length, qi.value.length) }
  }
  function sheetHtml() {
    const s = M.sheet, p = s.id && M.people.find(x => x.id === s.id);
    if (s.kind === 'pass') return `<div class="mb-sh" data-m="x"><div class="mb-card"><h2>${E(p.name)} · 잔여</h2><input id="mb-n" type="number" inputmode="numeric" min="0" value="${left(p) == null ? '' : left(p)}" aria-label="잔여 횟수">
      <div class="cp-acts"><button type="button" class="mb-b" data-m="x">닫기</button><button type="button" class="mb-b pri" data-m="passok">저장</button></div></div></div>`;
    if (s.kind === 'new') return `<div class="mb-sh" data-m="x"><div class="mb-card"><h2>회원 등록</h2><input id="mb-nm" type="text" maxlength="30" placeholder="이름" aria-label="이름"><input id="mb-n" type="number" inputmode="numeric" min="0" placeholder="잔여 횟수 (선택)" aria-label="잔여 횟수">
      <div class="cp-acts"><button type="button" class="mb-b" data-m="x">닫기</button><button type="button" class="mb-b pri" data-m="newok">등록</button></div></div></div>`;
    if (s.kind === 'edit') return `<div class="mb-sh" data-m="x"><div class="mb-card"><h2>${E(p.name)} · 정보 수정</h2>
      <label class="mb-l">이름<input id="mb-en" type="text" maxlength="30" value="${E(p.name)}" autocomplete="off"></label>
      <label class="mb-l">구글 캘린더에 적는 다른 표기 (쉼표로 구분)<input id="mb-ea" type="text" maxlength="80" value="${E((p.aliases || []).join(', '))}" autocomplete="off"></label>
      <label class="mb-l">메모<textarea id="mb-eno" rows="3" maxlength="300">${E(p.note || '')}</textarea></label>
      <div class="cp-acts"><button type="button" class="mb-b" data-m="x">닫기</button><button type="button" class="mb-b pri" data-m="editok">저장</button></div></div></div>`;
    if (s.kind === 'rune') {
      const q = (s.q || '').replace(/\s+/g, ''), L = (s.list || []).filter(x => !q || x.name.replace(/\s+/g, '').includes(q)).sort((a, b) => (b.name === p.name) - (a.name === p.name));
      return `<div class="mb-sh" data-m="x"><div class="mb-card"><h2>${E(p.name)} · 룬PT 연결</h2>${p.member_id ? '<p class="mb-sub">룬PT 회원과 연결되어 있어요</p>' : ''}
      ${s.err ? `<p class="mb-sub">${E(s.err)}</p>` : s.list ? `<input id="mb-rq" type="text" placeholder="룬PT 회원 이름 검색" value="${E(s.q || '')}" autocomplete="off" aria-label="룬PT 회원 검색">
      <div class="mb-rl">${L.map(x => `<div class="mb-gi"><span><b>${E(x.name)}</b>${x.id === p.member_id ? ' 연결됨' : ''}</span><button type="button" class="mb-b${x.name === p.name ? ' pri' : ''}" data-m="runeto" data-v="${E(x.id)}">연결</button></div>`).join('') || '<p class="mb-sub">연결이 수락된 룬PT 회원이 없어요</p>'}</div>` : '<p class="mb-sub">불러오는 중</p>'}
      <div class="cp-acts"><button type="button" class="mb-b" data-m="x">닫기</button>${p.member_id ? '<button type="button" class="mb-b" data-m="runeoff">연결 끊기</button>' : ''}</div></div></div>`;
    }
    if (s.kind === 'link') return `<div class="mb-sh" data-m="x"><div class="mb-card"><h2>${E(p.name)} 회원 링크</h2><div class="mb-url">${E(s.url)}</div>
      <div class="cp-acts"><button type="button" class="mb-b" data-m="x">닫기</button><button type="button" class="mb-b pri" data-m="copy">${ic('copy')}복사</button></div></div></div>`;
    return '';
  }
  const A = {
    async tk(v) {
      if (M.open.has(v)) { M.open.delete(v); return draw() }
      M.open.add(v);
      if (!M.tk[v] || M.tk[v].err) { M.tk[v] = 'loading'; draw(); try { const r = await sb.rpc('wlp_ticket_person', { p_person: v }); if (r.error) throw r.error; M.tk[v] = r.data || { tickets: [], uses: [] } } catch (e) { M.tk[v] = { err: '수업권을 불러오지 못했어요' } } }
      draw();
    },
    merge: v => mergeOpen(v),
    sug: v => { const p = M.people.find(x => x.id === v), q = p && TS_MERGE.suggest(M.people, p); if (q) mergeOpen(v, q.id) },
    undo: v => { const x = M.merges.find(y => String(y.id) === v); if (x) return TS_MERGE.undo(x, () => { M.tk = {}; refresh() }) },
    view: v => { M.view = v; if (v === 'lift') WLP_LIFTS.refresh(); draw() },
    flt: v => { M.pass = v === 'pass'; draw() },
    sort: v => { M.sort = v; draw() },
    x: () => { M.sheet = null; draw() },
    pass: (v) => { M.sheet = { kind: 'pass', id: v }; draw(); setTimeout(() => { const i = document.getElementById('mb-n'); i && i.focus() }, 30) },
    new: () => { M.sheet = { kind: 'new' }; draw(); setTimeout(() => { const i = document.getElementById('mb-nm'); i && i.focus() }, 30) },
    async passok() {
      const p = M.people.find(x => x.id === M.sheet.id), v = document.getElementById('mb-n').value.trim(), n = v === '' ? null : Math.max(0, Math.floor(+v));
      if (n !== null && !isFinite(n)) return toast('숫자로 넣어 주세요');
      // 지금까지 완료한 만큼을 더해서 저장해요 (목록의 잔여 계산이 pass_left − (완료 − pass_n) 이라서, 새 기준으로 맞춰요)
      const r = await sb.from('wlp_people').update({ pass_left: n, pass_n: n == null ? null : (M.done[p.id] || 0), updated_at: new Date().toISOString() }).eq('id', p.id);
      if (r.error) return toast('저장하지 못했어요: ' + r.error.message.slice(0, 40));
      p.pass_left = n; p.pass_n = n == null ? null : (M.done[p.id] || 0); M.sheet = null; draw(); toast('잔여를 저장했어요');
    },
    async newok() {
      const name = document.getElementById('mb-nm').value.trim(), v = document.getElementById('mb-n').value.trim(); if (!name) return toast('이름을 입력해 주세요');
      if (M.people.some(x => x.name === name) && !window.confirm(name + ' 카드가 이미 있어요. 그래도 새로 만들까요?')) return;
      const n = v === '' ? null : Math.max(0, Math.floor(+v));
      const r = await sb.from('wlp_people').insert({ name, kind: 'PT', temp: false, owner_id: M.uid, source: 'manual', pass_left: n, pass_n: n == null ? null : 0 }).select('*').single();
      if (r.error) return toast('등록하지 못했어요: ' + r.error.message.slice(0, 40));
      M.people.push(r.data); M.people.sort((a, b) => a.name.localeCompare(b.name, 'ko')); M.sheet = null; draw(); toast(name + ' 회원을 등록했어요');
    },
    async formal(v) {   // 임시 이름 회원을 정식 회원으로 바꿔요 (그래야 링크·서명이 열려요)
      const p = M.people.find(x => x.id === v); if (!p || !window.confirm(p.name + '님을 정식 회원으로 바꿀까요?')) return;
      const r = await sb.from('wlp_people').update({ temp: false, updated_at: new Date().toISOString() }).eq('id', v);
      if (r.error) return toast('바꾸지 못했어요: ' + r.error.message.slice(0, 40));
      p.temp = false; draw(); toast(p.name + '님을 정식 회원으로 바꿨어요');
    },
    edit: v => { M.sheet = { kind: 'edit', id: v }; draw(); },
    async editok() {
      const p = M.people.find(x => x.id === M.sheet.id), g = id => document.getElementById(id).value.trim(); if (!p) return;
      const name = g('mb-en'), note = g('mb-eno'); if (!name) return toast('이름을 입력해 주세요');
      const al = g('mb-ea').split(/[,，]/).map(x => x.trim()).filter(x => x && x !== name);
      if (name !== p.name && !al.includes(p.name)) al.push(p.name);   // 이름을 바꾸면 옛 이름도 구글 표기로 남겨요 (캘린더에 옛 이름으로 적혀 있어도 알아봐요)
      if (name !== p.name && M.people.some(x => x.id !== p.id && x.name === name) && !window.confirm(name + ' 카드가 이미 있어요. 그래도 이름을 바꿀까요?')) return;
      const base = { name, note: note || null, updated_at: new Date().toISOString() };
      let r = await sb.from('wlp_people').update(Object.assign({ aliases: al }, base)).eq('id', p.id), noAl = false;
      if (r.error && /aliases/i.test(r.error.message || '')) { r = await sb.from('wlp_people').update(base).eq('id', p.id); noAl = true; }
      if (r.error) return toast('저장하지 못했어요: ' + r.error.message.slice(0, 40));
      Object.assign(p, base, noAl ? {} : { aliases: al });
      toast(noAl && al.length ? '저장했어요 · 구글 표기는 서버 설정(SQL 8단계) 뒤에 저장돼요' : '저장했어요');
    },
    rec(v) { const p = M.people.find(x => x.id === v); if (p && window.WLP_REC) WLP_REC.open(p) },
    async rune(v) {   // 룬PT 에서 연결이 수락된 회원 중에서 고르기
      M.sheet = { kind: 'rune', id: v, list: null, q: '' }; draw();
      try { M.sheet.list = await WLP_RUNE.members(); } catch (e) { M.sheet.err = '룬PT 회원 목록을 불러오지 못했어요: ' + String((e && e.message) || e).slice(0, 50); }
      draw();
    },
    async runeto(v) {
      const p = M.people.find(x => x.id === M.sheet.id), m = (M.sheet.list || []).find(x => x.id === v); if (!p || !m) return;
      const used = M.people.find(x => x.member_id === v && x.id !== p.id);
      if (used && !window.confirm(m.name + '님은 이미 ' + used.name + ' 카드와 연결되어 있어요. 이 카드로 옮길까요?')) return;
      if (used) { const u = await sb.from('wlp_people').update({ member_id: null, updated_at: new Date().toISOString() }).eq('id', used.id); if (u.error) return toast('옮기지 못했어요: ' + u.error.message.slice(0, 40)); used.member_id = null; }
      const r = await sb.from('wlp_people').update({ member_id: v, updated_at: new Date().toISOString() }).eq('id', p.id);
      if (r.error) return toast('연결하지 못했어요: ' + r.error.message.slice(0, 40));
      p.member_id = v; M.sheet = null; draw(); toast(p.name + ' 카드를 룬PT ' + m.name + '님과 연결했어요');
    },
    async runeoff() {
      const p = M.people.find(x => x.id === M.sheet.id); if (!p || !window.confirm('룬PT 연결을 끊을까요? 이미 보낸 루틴은 그대로 남아요.')) return;
      const r = await sb.from('wlp_people').update({ member_id: null, updated_at: new Date().toISOString() }).eq('id', p.id);
      if (r.error) return toast('끊지 못했어요: ' + r.error.message.slice(0, 40));
      p.member_id = null; M.sheet = null; draw(); toast('연결을 끊었어요');
    },
    async link(v) {
      const r = await sb.rpc('wlp_member_link_issue', { p_person: v });
      if (r.error) return toast(r.error.message.slice(0, 60));
      M.sheet = { kind: 'link', id: v, url: new URL('../wlp/member.html', location.href).href.split('#')[0] + '#' + r.data }; draw(); loadLinks();
    },
    copy: () => { const t = M.sheet.url; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('복사했어요'), () => toast('길게 눌러 직접 복사해 주세요')) }
  };
  function show(el, uid) {
    if (!M.el) {
      M.el = el;
      el.addEventListener('click', e => { const b = e.target.closest('[data-m]'); if (!b || (b.dataset.m === 'x' && e.target !== b && b.classList.contains('mb-sh') && e.target.closest('.mb-card'))) return; const f = A[b.dataset.m]; if (f) { e.preventDefault(); Promise.resolve(f(b.dataset.v)).catch(err => toast('문제가 생겼어요: ' + String((err && err.message) || err).slice(0, 60))) } });
      el.addEventListener('input', e => { if (e.target.id === 'mb-rq' && M.sheet && M.sheet.kind === 'rune') { M.sheet.q = e.target.value; const v = e.target.value; draw(); const i = M.el.querySelector('#mb-rq'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length) } return; }
        if (e.target.id === 'mb-q') { M.q = e.target.value; const r = M.el.querySelector('#mb-rows'); if (r) r.innerHTML = rowsHtml() } });
    }
    if (window.WLP_LIFTS) WLP_LIFTS.refresh();   // 회원 탭을 누를 때마다 기록을 새로 읽어요
    M.uid = uid; draw(); load();
  }
  window.addEventListener('ts-signed', () => { if (M.el && M.uid) loadLast() });
  window.WLP_MEMBERS = { show };
})();
