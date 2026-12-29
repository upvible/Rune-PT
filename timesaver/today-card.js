/* 타임세이버 '오늘 수업' 카드. wlp/today.js 의 vToday 만 바꿔 써요 (WLP 화면은 그대로).
   - 잔여 칸 게이지 · 서명받기 · 과제/영상 발송 · 별점 · 노쇼/취소/지우기 · OT 친밀도/다음 약속
   - 카드를 오른쪽으로 밀면 클래식 노트, 왼쪽으로 밀면 무브먼트 노트
   저장 칸은 wlp-schema-29.sql (wlp_class_extra) */
(function (root) {
  'use strict';
  const FACE = ['', '😡', '😭', '😐', '😄', '🤩'];
  const isDone = it => it.status === '완료';
  const unsent = (it, x) => it.kind === 'PT' && (it.status === '예정' || isDone(it)) && !(x && x.hw_sent && x.video_sent);
  /* 완료 구분 · 미발송 · 평점순. 별을 안 매긴 수업은 평점순에서 맨 뒤 */
  function pick(items, extra, f) {
    const shown = items.filter(it => (f.view === 'done' ? isDone(it) : f.view === 'open' ? it.status === '예정' : true) && (!f.unsent || unsent(it, extra[it.id])));
    if (!f.sort) return shown;
    const rate = it => (extra[it.id] && extra[it.id].rating) || 0;
    return shown.slice().sort((a, b) => {
      const x = rate(a), y = rate(b);
      if (!x !== !y) return x ? -1 : 1;
      return (f.sort === 'low' ? x - y : y - x) || a.start_min - b.start_min;
    });
  }
  if (typeof module !== 'undefined') { module.exports = { pick, unsent, FACE }; return; }

  const F = { view: 'all', sort: '', unsent: false };
  let note = null;   // 밀어서 연 클래식 노트의 일정 id
  let waitFor = null;   // 서명 대기 목록을 연 회원 id
  const find = id => TD().items.find(x => String(x.id) === String(id));
  const extraOf = o => o.extra || (o.extra = {});

  async function loadMore(o, items) {   // 저장해 둔 별점·체크와 수업권 (실패해도 카드는 그대로 보여요)
    if (DEMO || !sb) return;
    o.tk = o.tk || {};
    const ids = items.map(i => i.id);
    const people = [...new Set(items.filter(i => i.kind === 'PT').map(i => { const p = tdPerson(i, o.people, o.les); return p && p.id }).filter(Boolean))];
    await Promise.all([
      ids.length ? sb.from('wlp_class_extra').select('*').in('schedule_id', ids).then(r => {
        o.extraErr = !!r.error;
        if (!r.error) { o.extra = {}; (r.data || []).forEach(x => { o.extra[x.schedule_id] = x }) }
      }) : null,
      ...people.map(id => sb.rpc('wlp_ticket_person', { p_person: id }).then(r => { if (!r.error && r.data) o.tk[id] = r.data }))
    ]);
    if (o.items === items) render();
  }

  async function loadWait(o, items) {   // 서명 대기 · 이번 달에 쓴 횟수 (못 읽으면 직전 값 그대로)
    if (DEMO || !sb) return;
    try { o.gx = await TS_GAUGE.load(schMe(), o.people) } catch (e) { return }
    if (o.items === items) render();
  }

  async function save(id, patch) {
    const o = TD(), ex = extraOf(o), old = ex[id];
    ex[id] = Object.assign({ schedule_id: Number(id), hw_sent: false, video_sent: false }, old, patch); render();
    if (DEMO || !sb) return true;
    const row = Object.assign({}, ex[id], { staff_id: schMe(), updated_at: new Date().toISOString() });
    const r = await sb.from('wlp_class_extra').upsert(row, { onConflict: 'schedule_id' });
    if (!r.error) return true;
    if (old) ex[id] = old; else delete ex[id];
    toast(/wlp_class_extra|schema cache/i.test(r.error.message) ? '서버 설정(SQL 29)을 먼저 실행해 주세요' : '저장하지 못했어요: ' + r.error.message.slice(0, 40));
    render(); return false;
  }

  Object.assign(TD_A, {
    tsView: (b, v) => { F.view = v; render() },
    tsSort: (b, v) => { F.sort = F.sort === v ? '' : v; render() },
    tsUnsent: () => { F.unsent = !F.unsent; render() },
    tsStar: (b, v) => { const [id, n] = String(v).split(':'), x = extraOf(TD())[id]; return save(id, { rating: x && x.rating === Number(n) ? null : Number(n) }) },
    tsSend: (b, v) => { const [id, k] = String(v).split(':'), x = extraOf(TD())[id]; return save(id, { [k]: !(x && x[k]) }) },
    tsRapport: (b, v) => { const [id, n] = String(v).split(':'); return save(id, { rapport: Number(n) }) },
    tsPromise: (b, v) => {
      const x = extraOf(TD())[v];
      if (x && x.next_day) return save(v, { next_day: null, next_start: null });
      const o = TD(); o.promise = o.promise === v ? null : v; render();
    },
    tsMake: async (b, v) => {   // 고른 날짜·시간으로 캘린더 일정을 만들어요
      const it = find(v), Sc = window.__tsSch; if (!it || !Sc) return;
      const day = (document.getElementById('tsD' + v) || {}).value, at = (document.getElementById('tsT' + v) || {}).value;
      if (!day || !at) return toast('날짜와 시간을 골라 주세요');
      const [h, m] = at.split(':').map(Number), start = h * 60 + m;
      if (!await save(v, { next_day: day, next_start: start })) return;
      try {
        const made = await Sc.addNext({ day, startMin: start, member: String(it.member_name || '').trim(), kind: /OT/.test(it.kind) ? 'ot' : 'pt' });
        toast(made ? '캘린더에 일정을 만들었어요' : '그 시간에 이미 일정이 있어요');
      } catch (e) { await save(v, { next_day: null, next_start: null }); return toast('일정을 만들지 못했어요') }
      TD().promise = null; render();
    },
    tsNoshow: async (b, v) => {
      const it = find(v); if (!it) return;
      if (!window.confirm(tdHm(it.start_min) + ' ' + (it.member_name || '') + ' 노쇼로 바꿀까요?')) return;
      TD().pop = { kind: 'more', it, comp: false };
      await TD_A.tdMark(null, '노쇼');
      if (TD().pop && TD().pop.it === it) TD().pop = null;
    },
    tsDel: (b, v) => TD_A.tdDel(v),   // tdDel 은 (일정 id) 를 받아요
    tsNoteClose: () => { note = null; render() },
    tsWait: (b, v) => { waitFor = v; render() },
    tsWaitClose: () => { waitFor = null; render() },
    tsSign: async (b, v) => {
      const x = waitList(TD(), waitFor).find(y => String(y.it.id) === String(v)); waitFor = null; render();
      if (x) await WLP_COMPLETE.sign(x.it, x.p).catch(() => toast('서명창을 열지 못했어요'));
    },
    tsGo: async (b, v) => {   // 클래식 노트 안의 지난과제 · 오늘 도전 · 루틴
      const [act, val] = [String(v).slice(0, String(v).indexOf('|')), String(v).slice(String(v).indexOf('|') + 1)];
      note = null; render();
      await TD_A[act](b, val);
    }
  });

  function openNote(id, side) {
    const o = TD(), it = find(id); if (!it) return;
    if (!tdPerson(it, o.people, o.les)) return toast('회원 카드를 먼저 연결해 주세요');
    const go = () => { const cur = find(id); if (!cur) return; if (side === 'mv') return TD_A.tdMv(null, String(cur.id)); note = String(cur.id); render() };
    if (root.TS_WHO) return TS_WHO.ask(it, tdPerson(it, o.people, o.les), go);
    go();
  }
  const waitList = (o, pid) => (o.gx && o.gx.wait[pid]) || [];
  function waitSheet() {
    const o = TD(), list = waitFor ? waitList(o, waitFor) : [];
    if (!list.length) return '';
    const day = d => Number(String(d).slice(5, 7)) + '월 ' + Number(String(d).slice(8, 10)) + '일';
    return `<div class="tdov" data-a="tsWaitClose"></div><div class="tdsh" role="dialog" aria-label="서명 대기 수업"><h2 class="tdh">${tdEsc(list[0].p.name)} · 서명 대기 ${list.length}</h2><div style="display:flex;flex-direction:column;gap:8px">
      ${list.map(x => `<div class="tsc-ln"><span>${day(x.it.day)} ${tdHm(x.it.start_min)}</span><button type="button" class="tdb gr" data-a="tsSign" data-v="${x.it.id}">${TD_IC.pen}서명받기</button></div>`).join('')}
      <button class="btn ghost" data-a="tsWaitClose">닫기</button></div></div>`;
  }
  function noteSheet() {
    const it = note && find(note); if (!it) return '';
    const go = (act, val, label) => `<button class="btn" style="min-height:52px" data-a="tsGo" data-v="${act}|${val}">${label}</button>`;
    return `<div class="tdov" data-a="tsNoteClose"></div><div class="tdsh"><h2 class="tdh">${tdHm(it.start_min)} ${tdEsc(it.member_name || '')} · 클래식 노트</h2><div style="display:flex;flex-direction:column;gap:8px">
      ${go('tdPop', 'hw:' + it.id, '지난과제')}${it.kind === 'PT' && it.status === '예정' ? go('tdPop', 'ch:' + it.id, '오늘 도전') : ''}${window.WLP_ROUTINE && it.status !== '노쇼' && it.status !== '취소' ? go('tdRt', it.id, '루틴') : ''}
      <button class="btn ghost" data-a="tsNoteClose">닫기</button></div></div>`;
  }

  const CHECK = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
  const STAR = '<svg width="22" height="22" viewBox="0 0 24 24" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01z"/></svg>';

  function card(it, o, dups) {
    const g = dups.find(d => d.ids.includes(it.id));
    const p = tdPerson(it, o.people, o.les), done = isDone(it), isPT = it.kind === 'PT', isOT = /OT/.test(it.kind), open = it.status === '예정';
    const x = extraOf(o)[it.id] || {}, id = it.id;
    const left = p && isPT ? (o.remain && o.remain[p.id] != null ? o.remain[p.id] : p.pass_left) : null;
    const gauge = p && isPT ? TS_GAUGE.calc(left, o.tk && o.tk[p.id] && o.tk[p.id].tickets, o.tk && o.tk[p.id] && o.tk[p.id].uses) : null;
    const pend = (o.pend || []).some(q => String(q.schedule_id) === String(id));
    const waits = p && isPT ? waitList(o, p.id).length : 0;
    const shownLeft = gauge ? TS_GAUGE.split(gauge, { wait: waits }).rest : left != null ? Math.max(left - waits, 0) : null;
    const chip = pend ? '<span class="tdchip" style="background:#FEF3C7;color:#92600A">서명 보관</span>' : it.status === '노쇼' || it.status === '취소' ? `<span class="tdchip" style="background:#b4441c;color:#fff">${it.status}</span>` : done ? '<span class="tdchip" style="background:#1F6F5C;color:#fff">완료</span>' : window.__tsGone && window.__tsGone(it) ? '<span class="tdchip" style="background:#6b7280;color:#fff">구글에 없음</span>' : '';
    const canSign = !!p && isPT && open && String(it.day).slice(0, 10) <= schToday() && !pend;
    const canDel = !done && !pend && !(o.signed && o.signed.has(String(id))) && !window.WLP_TODAY.tdDeducted(it, o.les);
    const check = (k, label) => `<button type="button" class="tsc-ck${x[k] ? ' on' : ''}" data-a="tsSend" data-v="${id}:${k}" aria-pressed="${!!x[k]}"><i>${x[k] ? CHECK : ''}</i>${label}</button>`;
    const sends = isPT && (open || done) ? check('hw_sent', '과제 발송') + check('video_sent', '영상 발송') : '';
    const stars = isPT && (open || done) ? `<span class="tsc-st" role="group" aria-label="수업 자가평가"><b aria-hidden="true">${FACE[x.rating || 0]}</b>${[1, 2, 3, 4, 5].map(n => `<button type="button" class="${n <= (x.rating || 0) ? 'on' : ''}" data-a="tsStar" data-v="${id}:${n}" aria-label="별 ${n}개" aria-pressed="${x.rating === n}">${STAR}</button>`).join('')}</span>` : '';
    const acts = (open && !pend ? `<button type="button" class="tsc-s red" data-a="tsNoshow" data-v="${id}">노쇼</button><button type="button" class="tsc-s green" data-a="tdMore" data-v="${id}">취소</button>` : '')
      + (canDel ? `<button type="button" class="tsc-s gray" data-a="tsDel" data-v="${id}">지우기</button>` : '')
      + (!open && !done ? `<button type="button" class="tsc-s" data-a="tdMore" data-v="${id}">되돌리기</button>` : '');
    const link = p ? '' : it.member_name && open
      ? `<button class="tdb" data-a="tdOT" data-v="${id}">OT 회원</button><button class="tdb ye" data-a="tdNew" data-v="${id}">신규 · 수업권</button><button class="tdb" data-a="tdLink" data-v="${id}">${TD_IC.link}기존 회원</button>`
      : `<button class="tdb ye" data-a="tdLink" data-v="${id}">${TD_IC.link}회원 연결</button>`;
    let ot = '';
    if (isOT && (open || done)) {
      const when = x.next_day ? String(x.next_day).slice(5, 10).replace('-', '/') + ' ' + tdHm(x.next_start) : '';
      const picking = !x.next_day && o.promise === String(id);
      ot = `<div class="tsc-rp"><span>친밀도</span>${['낮음', '보통', '높음'].map((l, i) => `<button type="button" class="tsc-s${x.rapport === i + 1 ? ' on' : ''}" data-a="tsRapport" data-v="${id}:${i + 1}" aria-pressed="${x.rapport === i + 1}">${l}</button>`).join('')}</div>
        <button type="button" class="tsc-ck${x.next_day || picking ? ' on' : ''}" style="align-self:flex-start" data-a="tsPromise" data-v="${id}" aria-pressed="${!!x.next_day}"><i>${x.next_day || picking ? CHECK : ''}</i>다음 일정 약속함${when ? ' · ' + when : ''}</button>
        ${picking ? `<div class="tsc-rp"><input type="date" id="tsD${id}" min="${schToday()}" aria-label="다음 수업 날짜"><input type="time" id="tsT${id}" value="${tdHm(it.start_min)}" aria-label="다음 수업 시간"><button type="button" class="tdb gr" data-a="tsMake" data-v="${id}">일정 만들기</button></div>` : ''}`;
    }
    const memo = window.__tsMemo && window.__tsMemo(it);
    return `<div class="tsc" data-id="${id}"><div class="tsc-bg" aria-hidden="true"><span>클래식 노트</span><span>무브먼트 노트</span></div><div class="card tsc-c"${done ? ' style="opacity:.8"' : ''}>
      ${g ? `<div class="tsc-dup"><u>오늘 일정이 중복됩니다</u><button type="button" class="tsc-s" data-a="tdKeep" data-v="${tdEsc(g.key)}">둘 다 맞아요</button></div>` : ''}
      <div class="tsc-hd"><span><b>${tdHm(it.start_min)} ${tdEsc(it.member_name || '')}</b> ${chip}</span><span class="tsc-sd">${sends}</span></div>
      ${isPT && p ? TS_GAUGE.html(gauge, { month: o.gx && o.gx.month[p.id], wait: waits, today: o.gx && o.gx.today }) : ''}
      <div class="tsc-ln"><span class="sub">${isPT ? 'PT' : isOT ? 'OT' : '서비스'}${p && p.temp ? ' · 임시 이름' : ''}${left != null ? ' · 잔여 ' + shownLeft + (gauge && !gauge.guess ? '/' + gauge.total : '') + '회' : ''}${waits ? ` <button type="button" class="tsc-s wait" data-a="tsWait" data-v="${p.id}" aria-haspopup="dialog">서명 대기 ${waits}</button>` : ''}</span>${canSign ? `<button class="tdb gr" data-a="tdDone" data-v="${id}">${TD_IC.pen}서명받기</button>` : ''}</div>
      ${memo ? `<div class="sub" style="color:var(--ink,inherit)">${tdEsc(memo)}</div>` : ''}
      ${link ? `<div class="row" style="gap:8px;flex-wrap:wrap">${link}</div>` : ''}${ot}
      <div class="tsc-ft"><span class="tsc-ac">${acts}</span>${stars}</div>
    </div></div>`;
  }

  const CSS = `<style>.tsc{position:relative;border-radius:14px;overflow:hidden;touch-action:pan-y}.tsc-bg{position:absolute;inset:0;display:none;align-items:center;justify-content:space-between;padding:0 18px;font-weight:800;font-size:14px;background:rgba(127,127,127,.25)}.tsc.drag .tsc-bg{display:flex}
.tsc-c{position:relative;gap:10px;transition:transform .18s}.tsc.drag .tsc-c{transition:none}
.tsc-dup{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#fb923c;font-weight:800;font-size:14px}
.tsc-hd,.tsc-ln,.tsc-ft{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}.tsc-hd b{font-size:17px}.tsc-sd{display:flex;gap:8px;margin-left:auto}
.tsc-ac{display:flex;gap:4px}.tsc-st{display:flex;align-items:center;margin-left:auto}.tsc-st b{width:26px;font-size:21px;text-align:center}
.hm .tsc-st button{width:28px;min-width:0;min-height:36px;padding:0;border:0;background:none;display:flex;align-items:center;justify-content:center;fill:none;stroke:rgba(127,127,127,.8);cursor:pointer}.hm .tsc-st button.on{fill:#facc15;stroke:#facc15}
.hm button.tsc-s{min-height:32px;min-width:0;padding:0 9px;border-radius:8px;border:1px solid rgba(127,127,127,.45);background:none;color:inherit;font:inherit;font-size:12px;font-weight:700;white-space:nowrap;cursor:pointer}
.hm button.tsc-s.red{border-color:#ef4444;color:#ef4444}.hm button.tsc-s.green{border-color:#22c55e;color:#16a34a}.hm button.tsc-s.gray{border-color:rgba(127,127,127,.8);color:var(--sub,#888)}.hm button.tsc-s.wait{border-color:#a855f7;color:#a855f7;border-radius:99px;margin-left:4px}.hm button.tsc-s.on,.hm button.tsv.on{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.hm button.tsc-ck{display:inline-flex;align-items:center;gap:4px;min-height:36px;min-width:0;padding:0;border:0;background:none;color:inherit;font:inherit;font-size:12px;white-space:nowrap;cursor:pointer}.tsc-ck i{width:16px;height:16px;border-radius:5px;border:1px solid rgba(127,127,127,.8);display:flex;align-items:center;justify-content:center}.tsc-ck.on i{background:var(--ink);color:var(--bg);border-color:var(--ink)}
.tsc-rp{display:flex;align-items:center;gap:6px;flex-wrap:wrap;font-size:14px}.tsc-rp input{min-height:44px;width:auto;font-size:16px}
.tsf{display:flex;gap:6px;flex-wrap:wrap}.tsf.end{justify-content:flex-end}
.hm button.tsv{min-height:36px;min-width:0;padding:0 12px;border-radius:99px;border:1px solid rgba(127,127,127,.45);background:none;color:inherit;font:inherit;font-size:13px;font-weight:700;cursor:pointer}</style>`;

  root.vToday = function () {
    const o = TD();
    if (!o.loaded) { if (!o.busy) { o.busy = true; setTimeout(() => tdLoad().finally(() => { o.busy = false }), 0) } return '<div class="wrap"><p class="sub">불러오는 중…</p></div>' }
    if (o.moreFor !== o.items) { o.moreFor = o.items; loadMore(o, o.items); loadWait(o, o.items) }
    const extra = extraOf(o), dups = tdDups(o.items, { les: o.les, signed: o.signed, kept: tdKept(), gone: it => !!(window.__tsGone && window.__tsGone(it)) });
    const chipBtn = (act, v, on, label) => `<button type="button" class="tsv${on ? ' on' : ''}" data-a="${act}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
    const count = v => pick(o.items, extra, { view: v }).length;
    const head = `<div class="tsf end" role="group" aria-label="완료 구분">${[['all', '전체'], ['open', '미완료'], ['done', '완료']].map(([v, l]) => chipBtn('tsView', v, F.view === v, l + ' ' + count(v))).join('')}</div>
      <div class="tsf" role="group" aria-label="필터">${chipBtn('tsSort', 'low', F.sort === 'low', '평점 낮은순')}${chipBtn('tsSort', 'high', F.sort === 'high', '평점 높은순')}${chipBtn('tsUnsent', '', F.unsent, '과제/영상 미발송 ' + o.items.filter(it => unsent(it, extra[it.id])).length)}</div>`;
    const shownItems = pick(o.items, extra, F), list = window.TS_QUICK ? TS_QUICK.list(o, shownItems, it => card(it, o, dups), F.view !== 'all' || !!F.sort || F.unsent) : shownItems.map(it => card(it, o, dups)).join('');
    const pendCard = (o.pend || []).length ? `<div class="card" style="gap:6px"><b>서명 매칭 대기 ${o.pend.length}건</b>${o.pend.map(q => { const nm = (o.people.find(z => z.id === q.person_id) || {}).name || ''; return `<div class="row" style="justify-content:space-between;gap:8px;padding:4px 0;border-top:1px solid rgba(127,127,127,.2)"><span>${tdEsc(String(q.class_day).slice(5, 10).replace('-', '/'))} ${tdHm(q.class_start_min)} <b>${tdEsc(nm)}</b></span><button class="tdb bl" data-a="tdPLink" data-v="${q.schedule_id}">${TD_IC.link}연결</button></div>` }).join('')}</div>` : '';
    return `${TD_CSS}${CSS}<div class="wrap" style="padding-bottom:90px">${o.err ? `<div class="card"><p class="sub">${tdEsc(o.err)}</p></div>` : ''}${pendCard}${head}${list || `<div class="card"><p class="sub">${o.items.length ? '해당하는 수업이 없어요' : '오늘 수업이 없어요'}</p></div>`}${window.TS_QUICK ? TS_QUICK.button() : ''}</div>${noteSheet()}${waitSheet()}${tdSheet()}`;
  };

  /* 카드 밀기: 오른쪽 = 클래식 노트, 왼쪽 = 무브먼트 노트. 화면 가장자리는 휴대폰의 '뒤로 가기'라 건드리지 않아요 */
  let d = null;
  const reset = () => { if (!d) return; d.w.classList.remove('drag'); d.c.style.transform = ''; d = null };
  document.addEventListener('pointerdown', e => {
    const w = e.target.closest && e.target.closest('.tsc');
    if (!w || e.target.closest('button,input,a,select,textarea') || e.clientX < 20 || e.clientX > window.innerWidth - 20) return;
    d = { w, c: w.querySelector('.tsc-c'), x: e.clientX, y: e.clientY, on: false };
  });
  document.addEventListener('pointermove', e => {
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { d = null; return }
      if (Math.abs(dx) <= 12) return;
      d.on = true; d.w.classList.add('drag'); try { d.w.setPointerCapture(e.pointerId) } catch (_) { }
    }
    d.c.style.transform = 'translateX(' + dx + 'px)';
  });
  document.addEventListener('pointerup', e => {
    if (!d) return;
    const dx = e.clientX - d.x, on = d.on, need = Math.min(150, d.w.offsetWidth * 0.4), id = d.w.dataset.id;
    reset();
    if (on && Math.abs(dx) >= need) openNote(id, dx > 0 ? 'classic' : 'mv');
  });
  document.addEventListener('pointercancel', reset);
})(typeof window !== 'undefined' ? window : globalThis);
