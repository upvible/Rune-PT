/* WLP 트레이너 · 오늘 수업 탭 (v0.2 1단계)
   오늘 수업 카드 → 지난과제 · 오늘 도전(이어받기 동그라미 3개) · 수업 완료(수업일지 열기)
   데이터는 기존 wlp_lessons(과제 hw · 목표 goal · 특이사항 special · 다음 주제 next_topic · 운동 칸 slots)를 읽어요.
   오늘 도전 저장만 wlp-schema-17.sql 의 wlp_lesson_goal_set 을 써요 (실행 전에는 저장 시 안내만 떠요).
   필요: index.html(S, render, esc, toast, sb, DEMO) · sched.js(SC_, schMe, schToday) · lesson.js(lsOpen) · ex.js(WLP_EX) */

const TD = () => S.td || (S.td = { loaded: false, items: [], people: [], les: {}, pop: null, err: '' });
const tdEsc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const TD_IC = {
  hist: '<svg class="tdi" viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>',
  target: '<svg class="tdi" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  check: '<svg class="tdi" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5"/></svg>',
  link: '<svg class="tdi" viewBox="0 0 24 24"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  more: '<svg class="tdi" style="margin:0" viewBox="0 0 24 24"><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/></svg>',
  list: '<svg class="tdi" viewBox="0 0 24 24"><path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/></svg>',
  pen: '<svg class="tdi" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.376 3.622a1 1 0 0 1 3.002 3.002L7.368 18.635a2 2 0 0 1-.855.506l-2.872.838a.5.5 0 0 1-.62-.62l.838-2.872a2 2 0 0 1 .506-.854z"/></svg>',
  warn: '<svg class="tdi" viewBox="0 0 24 24"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>'
};
const { tdTag, tdSplit, tdJoin, tdBest, tdLastTop, tdHm, tdPerson, tdFree, tdDups } = window.WLP_TODAY;   // 순수 계산은 today-core.js

const tdKept = () => { try { return JSON.parse(localStorage.getItem('wlp-dup-ok') || '[]') } catch (e) { return [] } };
async function tdMake(it, extra) {   // 회원 카드를 만들고 이 수업에 연결
  const o = TD(), row = Object.assign({ name: String(it.member_name).trim(), temp: false, owner_id: schMe(), source: 'manual' }, extra);
  let person;
  if (DEMO || !sb) person = Object.assign({ id: 'dp' + Date.now() }, row);
  else {
    const r = await sb.from('wlp_people').insert(row).select('*').single();
    if (r.error) { toast('카드를 만들지 못했어요: ' + r.error.message.slice(0, 40)); return }
    person = r.data;
  }
  o.people.push(person); o.pop = { kind: 'link', it };
  await TD_A.tdLinkTo(null, person.id);
  o.loaded = false; render();   // 잔여·버튼을 다시 읽어요
}

/* ---------- 불러오기 ---------- */
async function tdLoad() {
  const o = TD(); o.err = '';
  try {
    if (typeof schFeedRun === 'function' && !DEMO && sb) { const f = SC_().feed; if (f && f.info && !f.busy) schFeedRun('') }   // 연결된 캘린더가 있으면 최신으로
    if (!DEMO && sb && typeof wlpCatLoad === 'function') wlpCatLoad(sb).then(ch => { if (ch) render() });   // 커스텀 종목 이름
    const t = o.day || schToday();   // 오늘 수업 화면에서 다른 날을 골랐으면 그날
    if (DEMO || !sb) {
      o.people = [{ id: 'd1', name: '김영희', kind: 'PT', temp: false, pass_left: 12 }, { id: 'd2', name: '이철수', kind: 'PT', temp: false, pass_left: 4 }];
      o.items = [{ id: 1, kind: 'PT', day: t, start_min: 420, member_name: '김영희', status: '예정' }, { id: 2, kind: 'PT', day: t, start_min: 540, member_name: '이철수', status: '완료' }, { id: 3, kind: 'OT1', day: t, start_min: 660, member_name: '박오티', status: '예정' }];
      o.demoHist = { d1: [
        { id: 11, day: t, seq: 11, status: '완료', hw: '계단 10분\n스트레칭', goal: '', special: '왼쪽 골반이 올라감', next_topic: '스쿼트 / 60kg 8회', slots: [{ id: 'leg0', sets: [{ t: 'M', w: 55, r: 8, done: true }, { t: 'M', w: 60, r: 6, done: true }] }, { id: 'leg1', sets: [{ t: 'M', w: 100, r: 10, done: true }] }] },
        { id: 10, day: t, seq: 10, status: '완료', hw: '걷기 30분', goal: '', special: '', next_topic: '벤치프레스 / 40kg 10회', slots: [{ id: 'chest0', sets: [{ t: 'M', w: 40, r: 8, done: true }] }, { id: 'back0', sets: [{ t: 'M', w: 30, r: 10, done: true }] }] },
        { id: 9, day: t, seq: 9, status: '완료', hw: '', goal: '', special: '', next_topic: '', slots: [{ id: 'leg0', sets: [{ t: 'M', w: 50, r: 8, done: true }] }] }] };
      o.les = {}; o.loaded = true; render(); return;
    }
    const me = schMe();
    const [a, b, c] = await Promise.all([
      sb.from('wlp_schedule').select('*').eq('staff_id', me).eq('day', t).order('start_min'),
      sb.from('wlp_people').select('*').eq('owner_id', me).is('merged_into', null).order('name'),
      sb.from('wlp_lessons').select('id,schedule_id,person_id,status,status_set_at,goal,hw,special,next_topic,mv').eq('staff_id', me).eq('day', t)]);
    const bad = [a, b, c].find(x => x.error); if (bad) throw bad.error;
    o.items = a.data || []; o.people = b.data || []; o.les = {}; (c.data || []).forEach(l => { o.les[l.schedule_id] = l });
    o.remain = {};   // 카드의 잔여는 서버 계산(노쇼·취소 규칙 포함)을 써요. 못 읽으면 입력해 둔 값을 그대로 보여요
    const ids = [...new Set(o.items.filter(i => i.kind === 'PT').map(i => { const p = tdPerson(i, o.people, o.les); return p && p.id }).filter(Boolean))];
    await Promise.all(ids.map(async id => { try { const r = await sb.rpc('wlp_person_remain', { p_person: id }); if (!r.error && r.data && r.data.left != null) o.remain[id] = r.data.left } catch (e) { } }));
    o.pend = [];   // 서명만 받고 회원 연결을 기다리는 수업 (wlp-schema-23.sql 실행 전이면 비어 있어요)
    try { const pr = await sb.from('wlp_class_done').select('schedule_id,person_id,class_day,class_start_min').eq('staff_id', me).eq('status', 'pending').order('class_day', { ascending: false }); if (!pr.error) o.pend = pr.data || [] } catch (e) { }
    o.signed = new Set();   // 서명한 칸은 지울 수 없어요
    try { const sr = await sb.from('wlp_class_done').select('schedule_id').eq('staff_id', me).in('schedule_id', o.items.map(i => i.id)); if (!sr.error) (sr.data || []).forEach(x => o.signed.add(String(x.schedule_id))) } catch (e) { }
    o.loaded = true;
  } catch (e) { o.err = String((e && e.message) || e).slice(0, 80); o.loaded = true }
  render();
}
async function tdHist(pid) {
  const o = TD(); if (DEMO || !sb) return (o.demoHist && o.demoHist[pid]) || [];
  const r = await sb.from('wlp_lessons').select('id,day,seq,status,hw,goal,special,next_topic,slots').eq('person_id', pid).eq('status', '완료').order('day', { ascending: false }).order('start_min', { ascending: false }).limit(40);
  if (r.error) throw r.error; return r.data || [];
}

/* ---------- 화면 ---------- */
function vToday() {
  const o = TD();
  if (!o.loaded) { if (!o.busy) { o.busy = true; setTimeout(() => tdLoad().finally(() => { o.busy = false }), 0) } return '<div class="wrap"><p class="sub">불러오는 중…</p></div>' }
  const dups = tdDups(o.items, { les: o.les, signed: o.signed, kept: tdKept(), gone: x => !!(window.__tsGone && window.__tsGone(x)) });
  const cards = o.items.map(it => {
    const g = dups.find(d => d.ids.includes(it.id)), canDel = !!g && g.del.includes(it.id), rec = !!g && g.rec === it.id;
    const p = tdPerson(it, o.people, o.les), done = it.status === '완료', isPT = it.kind === 'PT';
    const kind = isPT ? 'PT' : /OT/.test(it.kind) ? 'OT' : '서비스', rm = p && o.remain && o.remain[p.id] != null ? o.remain[p.id] : p && p.pass_left, left = rm != null && isPT ? ` · 잔여 ${rm}회` : '';
    const pend = (o.pend || []).some(x => String(x.schedule_id) === String(it.id));
    const chip = pend ? `<span class="tdchip" style="background:#FEF3C7;color:#92600A">${TD_IC.pen}서명 보관</span>` : it.status === '노쇼' ? '<span class="tdchip" style="background:#b4441c;color:#fff">노쇼</span>' : it.status === '취소' ? '<span class="tdchip" style="background:#b4441c;color:#fff">취소</span>' : done ? `<span class="tdchip" style="background:#1F6F5C;color:#fff">${TD_IC.check}완료</span>` : (window.__tsGone && window.__tsGone(it) ? '<span class="tdchip" style="background:#6b7280;color:#fff">구글에 없음</span>' : '');
    const more = done ? '' : `<button class="tdb" data-a="tdMore" data-v="${it.id}" aria-label="더 보기">${TD_IC.more}</button>`;
    const mvBtns = () => { const m = o.les && o.les[it.id] && o.les[it.id].mv, noted = tdNoted(m); return `<button class="tdb ${noted || done ? 'bl' : 'ye'}" data-a="tdMv" data-v="${it.id}">${TD_IC.list}${noted || done ? '노트 보기' : '무브먼트 노트'}</button>` + more };
    const canSign = !!p && isPT && it.status === '예정' && String(it.day).slice(0, 10) <= schToday() && !pend;   // 서명받기 = 수업 완료 (서명을 받으면 그 수업이 완료돼요)
    const signBtn = canSign ? `<button class="tdb gr" data-a="tdDone" data-v="${it.id}">${TD_IC.pen}${window.WLP_COMPLETE ? '서명받기' : '수업 완료'}</button>` : '';
    const mvOn = !!(p && p.mv_mode === 'member'), mvSw = p && isPT && it.status === '예정' ? `<span class="tdmv"><span class="sub">무브먼트</span><button type="button" class="tdsw${mvOn ? ' on' : ''}" role="switch" aria-checked="${mvOn}" aria-label="${tdEsc(it.member_name || '')} 무브먼트 노트" data-a="tdMvMode" data-v="${it.id}"><i></i></button></span>` : '';
    const fresh = !p && !!it.member_name && it.status === '예정';   // 회원 카드에 없는 이름: OT / 신규(수업권 발행) / 기존 회원
    const btns = p && p.mv_mode === 'member' && isPT ? mvBtns() : (!p ? (fresh ? `<button class="tdb" data-a="tdOT" data-v="${it.id}">OT 회원</button><button class="tdb ye" data-a="tdNew" data-v="${it.id}">신규 · 수업권</button><button class="tdb" data-a="tdLink" data-v="${it.id}">${TD_IC.link}기존 회원</button>` : `<button class="tdb ye" data-a="tdLink" data-v="${it.id}">${TD_IC.link}회원 연결</button>`) :
      `<button class="tdb ye" data-a="tdPop" data-v="hw:${it.id}">${TD_IC.hist}지난과제</button>` +
      (isPT && it.status === '예정' ? `<button class="tdb bl" data-a="tdPop" data-v="ch:${it.id}">${TD_IC.target}오늘 도전</button>` : '')) + (p && window.WLP_ROUTINE && it.status !== '노쇼' && it.status !== '취소' ? `<button class="tdb ye" data-a="tdRt" data-v="${it.id}">${TD_IC.list}루틴</button>` : '') + more;
    const html = `<div class="card" style="gap:10px${done ? ';opacity:.75' : ''}${rec ? ';border-color:#b91c1c' : ''}"><div class="row" style="justify-content:space-between;gap:8px"><span><b style="font-size:17px">${tdHm(it.start_min)}</b> <b style="font-size:17px">${tdEsc(it.member_name || '')}</b></span>${rec ? '<span class="tdchip" style="background:#7f1d1d;color:#fff;margin-left:auto">삭제 추천</span>' : ''}${chip || mvSw}</div>
      <div class="row" style="justify-content:space-between;align-items:center;gap:8px"><span class="sub">${kind}${p && p.temp ? ' · 임시 이름' : ''}${left}</span>${signBtn}</div>${(() => { const mm = window.__tsMemo && window.__tsMemo(it); return mm ? `<div class="sub" style="color:var(--ink,inherit)">${tdEsc(mm)}</div>` : ''; })()}<div class="row" style="gap:8px;flex-wrap:wrap">${btns}${canDel ? `<button class="tdb" style="margin-left:auto;${rec ? 'background:#b4441c;border-color:#b4441c;color:#fff' : 'color:#e0663c'}" data-a="tdDel" data-v="${it.id}">삭제</button>` : ''}</div></div>`;
    // 같은 시간·같은 이름의 칸이 둘 이상이면(중복), 오른쪽으로 밀어서 그 칸 하나를 지울 수 있어요
    const dup = !done && !pend && o.items.filter(x => x.start_min === it.start_min && (x.member_name || '') === (it.member_name || '') && x.kind === it.kind).length > 1;
    const last = g && o.items.filter(x => g.ids.includes(x.id)).pop().id === it.id;
    const keep = last ? `<button class="tdb" style="align-self:flex-end" data-a="tdKeep" data-v="${tdEsc(g.key)}">${tdEsc(it.member_name)} · 둘 다 맞아요</button>` : '';
    return (dup && canDel ? `<div class="tdsl" data-sw="${it.id}"><div class="tdsl-bg">${TD_IC.more}삭제</div>${html}</div>` : html) + keep;
  }).join('');
  const pendCard = (o.pend || []).length ? `<div class="card" style="gap:6px"><b>서명 매칭 대기 ${o.pend.length}건</b>${o.pend.map(x => { const nm = (o.people.find(q => q.id === x.person_id) || {}).name || ''; return `<div class="row" style="justify-content:space-between;gap:8px;padding:4px 0;border-top:1px solid rgba(127,127,127,.2)"><span>${tdEsc(String(x.class_day).slice(5, 10).replace('-', '/'))} ${tdHm(x.class_start_min)} <b>${tdEsc(nm)}</b></span><button class="tdb bl" data-a="tdPLink" data-v="${x.schedule_id}">${TD_IC.link}연결</button></div>` }).join('')}</div>` : '';
  return `${TD_CSS}<div class="wrap" style="padding-bottom:90px">${o.err ? `<div class="card"><p class="sub">${tdEsc(o.err)}</p></div>` : ''}${pendCard}${cards || '<div class="card"><p class="sub">오늘 수업이 없어요</p></div>'}</div>${tdSheet()}`;
}
function tdSheet() {
  const o = TD(), p = o.pop; if (!p) return '';
  const close = '<button class="btn ghost" data-a="tdClose">닫기</button>';
  let body = '';
  if (p.loading) body = '<p class="sub">불러오는 중…</p>';
  else if (p.err) body = `<p class="sub">${tdEsc(p.err)}</p>`;
  else if (p.kind === 'more') {
    const st = p.it.status, nm = tdEsc(p.it.member_name || '');
    body = `<h2 class="tdh">${tdHm(p.it.start_min)} ${nm}</h2>
      <div style="display:flex;flex-direction:column;gap:8px;margin-top:8px">
      ${st === '예정' ? `<button class="btn" style="min-height:52px" data-a="tdMark" data-v="노쇼">노쇼</button>
      <div class="row" style="gap:8px"><button class="tdq${p.comp ? ' on' : ''}" style="min-height:52px;flex:1" data-a="tdComp" aria-pressed="${p.comp ? 'true' : 'false'}">보상 서비스권 +1</button><button class="btn" style="min-height:52px;flex:1" data-a="tdMark" data-v="취소">취소</button></div>`
      : `<button class="btn" style="min-height:52px" data-a="tdMark" data-v="예정">예정으로 되돌리기</button>`}
      <button class="btn" style="min-height:48px" data-a="tdClose">닫기</button></div>`;
  } else if (p.kind === 'link' || p.kind === 'plink') {
    const nm = String(p.it.member_name || '').replace(/\s+/g, ''), score = x => { const n = x.name.replace(/\s+/g, ''); return n === nm ? 0 : (nm && (n.includes(nm) || nm.includes(n))) ? 1 : nm && n.slice(-nm.length) === nm ? 1 : 2 };
    const list = o.people.filter(x => !x.merged_into && (p.kind === 'link' || !x.temp)).slice().sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name, 'ko'));
    body = `<h2 class="tdh">회원 연결 · ${tdEsc(p.it.member_name || '')}</h2>
      <input id="tdQ" type="text" placeholder="회원 이름 검색" autocomplete="off" oninput="TD_A.tdQ(this.value)" style="margin:4px 0 8px">
      <div id="tdLinkList">${list.map(x => `<div class="row" data-nm="${tdEsc(x.name)}" style="justify-content:space-between;gap:8px;padding:6px 0;border-top:1px solid rgba(127,127,127,.2)"><span style="min-width:0"><b>${tdEsc(x.name)}</b>${x.temp ? ' <span class="sub">임시</span>' : ''}${x.pass_left != null && x.kind !== 'OT' ? ` <span class="sub">잔여 ${x.pass_left}회</span>` : ''}</span><button class="tdb bl" style="min-height:44px;flex:none" data-a="tdLinkTo" data-v="${tdEsc(x.id)}">연결</button></div>`).join('') || '<p class="sub">담당 회원이 없어요</p>'}</div>
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn" style="flex:1" data-a="tdClose">닫기</button>${p.kind === 'link' ? '<button class="btn pri" style="flex:2" data-a="tdLinkNew">새 회원 카드 만들기</button>' : ''}</div>`;
  } else if (p.kind === 'new') {
    body = `<h2 class="tdh">${tdEsc(p.it.member_name)} · 수업권</h2>
      <div class="row" style="gap:8px">${[10, 20, 30].map(n => `<button class="tdq${p.n === n ? ' on' : ''}" style="min-height:48px;flex:1" data-a="tdCount" data-v="${n}" aria-pressed="${p.n === n}">${n}회</button>`).join('')}</div>
      <input id="tdN" type="number" inputmode="numeric" min="1" value="${p.n}" aria-label="횟수" style="margin-top:8px">
      <div class="row" style="gap:8px;margin-top:12px"><button class="btn" style="flex:1" data-a="tdClose">닫기</button><button class="btn pri" style="flex:2" data-a="tdIssue">발행</button></div>`;
  } else if (p.kind === 'hw') {
    const h = p.hist, last = h[0], ladder = last ? tdLadder(last) : '';
    body = `<h2 class="tdh">지난과제 · ${tdEsc(p.person.name)}</h2>` +
      (last ? `<div class="tdhw">${tdEsc(last.hw || '').split('\n').filter(Boolean).map(x => `<div>${tdEsc(x)}</div>`).join('') || '<span class="sub">적힌 과제가 없어요</span>'}</div>` : '<p class="sub">지난 수업 기록이 없어요</p>') +
      (last ? `<div class="row" style="gap:8px;margin-top:10px"><button class="tdb ye" data-a="tdTog" data-v="ladder">지난 수업 루틴 보기</button><button class="tdb ye" data-a="tdTog" data-v="all">전체 이력</button>${window.WLP_REC ? '<button class="tdb ye" data-a="tdRec">기록·그래프</button>' : ''}${p.person.member_id && window.WLP_RUNE ? '<button class="tdb ye" data-a="tdTog" data-v="runeBox">룬PT 운동 기록</button>' : ''}</div>` : '') +
      (p.ladder && ladder ? `<div class="tdbox ye">${ladder}</div>` : '') +
      (p.runeBox ? `<div class="tdbox ye">${p.runeErr ? '<p class="sub">룬PT 기록을 불러오지 못했어요</p>' : p.rune ? WLP_RUNE.html(p.rune, tdEsc) : '<p class="sub">불러오는 중…</p>'}</div>` : '') +
      (p.all ? `<div class="tdbox ye">${h.map(x => `<div style="margin:4px 0"><b>${x.seq || ''}회차</b> ${tdEsc(String(x.day).slice(5).replace('-', '/'))} · ${tdEsc((x.hw || '').split('\n').filter(Boolean).join(', ') || '과제 없음')}</div>`).join('')}</div>` : '');
  } else {
    const h3 = p.hist.slice(0, 3), s = h3[p.sel], best = tdBest(p.hist);
    const circles = [0, 1, 2].map(i => { const x = h3[i]; return x ? `<button class="tdc${p.sel === i ? ' on' : ''}" data-a="tdSel" data-v="${i}"><b>${x.seq || '-'}</b><span>${tdEsc(tdTag(x.slots) || ['지난', '지지난', '3번째'][i])}</span></button>` : `<button class="tdc" disabled><b>-</b><span>${['지난', '지지난', '3번째'][i]}</span></button>` }).join('');
    const top = s ? tdLastTop(s) : null, nt = s ? tdSplit(s.next_topic) : { ex: '', goal: '' };
    body = `<h2 class="tdh">오늘 도전 · ${p.seq}회차 · ${tdEsc(p.person.name)}</h2><div class="row" style="gap:10px;justify-content:center;margin:6px 0 10px">${circles}</div>` +
      (s ? `<div class="tdbox bl"><div><div class="sub" style="color:#1D4ED8">이어받은 도전</div><div style="font-size:16px;font-weight:600">${tdEsc(s.next_topic || '없음')}</div>
        ${top ? `<div class="row" style="gap:6px;flex-wrap:wrap;margin-top:8px"><button class="tdq" data-a="tdFill" data-v="same">같은 무게 +2회</button><button class="tdq" data-a="tdFill" data-v="plus">+5kg 도전</button></div>` : ''}
        ${s.special ? `<div class="tdwarn">${TD_IC.warn}${tdEsc(s.special)}</div>` : ''}</div>
        <div class="tdlad">${tdLadder(s)}</div></div>` : '<p class="sub">이어받을 수업 기록이 없어요</p>') +
      `<div class="sub" style="margin:8px 0">${best.bw ? `최고 무게 ${tdEsc(best.bw.name)} ${best.bw.w}kg × ${best.bw.r}` : '최고 무게 기록 없음'}<br>${best.bv ? `최고 볼륨 ${best.bv.v.toLocaleString()}kg` : '최고 볼륨 기록 없음'}</div>
      <input id="tdEx" type="text" maxlength="60" placeholder="도전 종목 (또는 집중과제)" value="${tdEsc(p.ex)}" style="margin:4px 0">
      <input id="tdGoal" type="text" maxlength="120" placeholder="도전 사항 또는 디테일 코칭" value="${tdEsc(p.goal)}" style="margin:4px 0">` +
      `<div class="row" style="gap:8px;margin-top:10px"><button class="btn" style="flex:1" data-a="tdClose">취소</button><button class="btn pri" style="flex:2" data-a="tdSave">저장</button></div>`;
  }
  return `<div class="tdov" data-a="tdClose"></div><div class="tdsh" role="dialog" aria-modal="true">${body}${p.kind === 'hw' ? `<div class="row" style="margin-top:12px">${close}</div>` : ''}</div>`;
}
function tdLadder(l) {
  const xs = (l.slots || []).filter(x => x && x.id).map(x => ((typeof WLP_EX !== 'undefined' && WLP_EX[x.id]) ? WLP_EX[x.id].name : x.name) || '');
  return xs.length ? xs.map((n, i) => `<div class="tdl"><i>${i + 1}</i><span>${tdEsc(n)}</span></div>`).join('') : '<span class="sub">담은 운동이 없어요</span>';
}
// 무브먼트 노트에 적은 내용이 있는지 (예전 노트의 도전 결과 · 개편 노트의 결론·과제·대화록)
const tdNoted = m => !!(m && ((Array.isArray(m.chal) && m.chal.some(c => c.res)) || (m.out && (m.out.res || m.out.newNow)) || (m.tasks && m.tasks.length) || (m.talk && m.talk.length)));
const TD_CSS = `<style>.tdsl{position:relative;border-radius:14px;overflow:hidden;touch-action:pan-y}.tdsl>.card{position:relative;transition:transform .18s}.tdsl-bg{position:absolute;inset:0;background:#c4524f;color:#fff;font-weight:800;display:flex;align-items:center;justify-content:flex-start;gap:6px;padding-left:20px}.tdsl-bg svg{display:none}.tdmv{display:inline-flex;align-items:center;gap:6px}.hm button.tdsw,.tdsw{min-height:0;min-width:0;box-sizing:border-box}.tdsw{position:relative;width:30px;height:16px;border-radius:99px;border:0;padding:0;background:rgba(127,127,127,.45);flex:none;cursor:pointer;transition:background .15s}.tdsw::before{content:'';position:absolute;inset:-12px -6px}.tdsw i{position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#fff;transition:left .15s}.tdsw.on{background:#34c759}.tdsw.on i{left:16px}.tdi{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;margin-right:4px}
.tdb{min-height:44px;padding:0 14px;border-radius:10px;border:1px solid transparent;font-weight:700;font-size:14px;cursor:pointer}.tdb.ye{background:#FEF3C7;color:#92600A;border-color:#F3D98B}.tdb.bl{background:#DBEAFE;color:#1D4ED8;border-color:#B9D2F8}.tdb.gr{background:#1F6F5C;color:#fff}
.tdchip{display:inline-flex;align-items:center;border-radius:99px;padding:3px 10px;font-size:12px;font-weight:700}
.tdq.on{background:#1F6F5C;color:#fff;border-color:#1F6F5C}.tdov{position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:60}.tdsh{position:fixed;left:0;right:0;bottom:0;max-height:88vh;overflow:auto;background:var(--bg,#fff);color:inherit;z-index:61;border-radius:18px 18px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom));box-shadow:0 -8px 30px rgba(0,0,0,.25)}
.tdh{font-size:18px;margin:0 0 8px}.tdbox{border-radius:12px;padding:12px;margin-top:10px}.tdbox.ye{background:#FEF9E7;color:#5B4A12}.tdbox.bl{background:#EAF2FE;color:#10306B;display:grid;grid-template-columns:1fr 1fr;gap:12px}
.tdhw div{padding:6px 0;border-bottom:1px solid rgba(0,0,0,.08);font-size:16px}.tdc{width:78px;min-height:64px;border-radius:14px;border:2px solid rgba(0,0,0,.15);background:transparent;color:inherit;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer}.tdc b{font-size:20px}.tdc span{font-size:12px}.tdc.on{border-color:#1D4ED8;background:#DBEAFE;color:#1D4ED8}.tdc:disabled{opacity:.35;cursor:default}
.tdq{min-height:40px;padding:0 10px;border-radius:99px;border:1px solid #B9D2F8;background:#fff;color:#1D4ED8;font-size:13px;font-weight:700;cursor:pointer}.tdwarn{margin-top:8px;color:#b4441c;font-weight:700;font-size:14px}
.tdl{display:flex;align-items:center;gap:8px;padding:3px 0;position:relative}.tdl i{width:22px;height:22px;border-radius:50%;background:#1D4ED8;color:#fff;font-style:normal;font-size:12px;display:flex;align-items:center;justify-content:center;flex:none}.tdl span{font-size:14px}</style>`;

/* ---------- 동작 ---------- */
const TD_A = {
  tdMore: (b, v) => { const o = TD(), it = o.items.find(x => String(x.id) === String(v)); if (!it) return; o.pop = { kind: 'more', it, comp: true }; render() },   // 취소 보상은 켜 둔 채로 시작
  tdComp: () => { const p = TD().pop; if (p && p.kind === 'more') { p.comp = !p.comp; render() } },
  tdDel: async (id) => {   // 중복 칸 하나 지우기 (서명으로 완료된 칸·완료 수업은 지우지 않아요)
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    if (it.status === '완료') { toast('완료된 수업은 지울 수 없어요'); return }
    if (window.WLP_TODAY.tdDeducted(it, o.les)) { toast('이미 차감된 칸은 지울 수 없어요'); render(); return }
    if (!window.confirm(tdHm(it.start_min) + ' ' + (it.member_name || '') + ' 일정을 지울까요?\n이 칸의 노트·루틴 기록은 함께 사라져요.')) { render(); return }
    if (!DEMO && sb) {
      const d = await sb.from('wlp_class_done').select('schedule_id').eq('schedule_id', it.id).limit(1);
      if (d.data && d.data.length) { toast('서명으로 완료된 칸은 지울 수 없어요'); render(); return }
      // 타임세이버 일정에 표시를 남기면 서버가 그 일정을 '취소'로 남겨요. 그래야 구글 캘린더에서 다시 들어오지 않아요
      const c = await sb.from('cell_events').select('id,note').eq('wlp_id', it.id);
      for (const e of (c.data || [])) {
        const u = await sb.from('cell_events').update({ note: Object.assign({}, e.note, { _del: 1 }) }).eq('id', e.id);
        if (u.error) { toast('지우지 못했어요: ' + u.error.message.slice(0, 50)); render(); return }
      }
      const r = await sb.from('wlp_schedule').delete().eq('id', it.id).select('id');
      if (r.error || !(r.data && r.data.length)) { toast('지우지 못했어요' + (r.error ? ': ' + r.error.message.slice(0, 50) : ' (권한이 없어요)')); render(); return }
    }
    o.items = o.items.filter(x => x.id !== it.id); toast('일정을 지웠어요'); render();
  },
  tdKeep: (b, v) => { try { localStorage.setItem('wlp-dup-ok', JSON.stringify(tdKept().concat([v]).slice(-200))) } catch (e) { toast('이 기기에 저장하지 못했어요') } render() },
  tdOT: async (b, v) => {   // 회원 카드에 없는 이름을 OT 회원으로: 일정 종류를 OT 로 바꾸고 OT 카드를 만들어 연결
    const o = TD(), it = o.items.find(x => String(x.id) === String(v)); if (!it || o.making) return;
    if (!window.confirm(it.member_name + '님을 OT 회원으로 등록할까요?')) return;
    o.making = true;
    try {
      if (!/OT/.test(it.kind)) {
        if (!DEMO && sb) { const r = await sb.from('wlp_schedule').update({ kind: 'OT1', updated_at: new Date().toISOString() }).eq('id', it.id).select('id'); if (r.error || !(r.data && r.data.length)) { toast('바꾸지 못했어요' + (r.error ? ': ' + r.error.message.slice(0, 40) : '')); return } }
        it.kind = 'OT1';
      }
      await tdMake(it, { kind: 'OT' });
    } finally { o.making = false }
  },
  tdNew: (b, v) => { const o = TD(), it = o.items.find(x => String(x.id) === String(v)); if (!it) return; o.pop = { kind: 'new', it, n: 10 }; render() },
  tdCount: (b, v) => { const p = TD().pop; if (p && p.kind === 'new') { p.n = Number(v); render() } },
  tdIssue: async () => {
    const o = TD(), p = o.pop; if (!p || p.kind !== 'new' || o.making) return;
    const n = Math.floor(Number((document.getElementById('tdN') || {}).value));
    if (!(n > 0 && n <= 500)) { toast('횟수를 넣어 주세요'); return }
    o.making = true;
    try {
      if (/OT/.test(p.it.kind)) {   // OT 로 적힌 일정을 신규 PT 로
        if (!DEMO && sb) { const r = await sb.from('wlp_schedule').update({ kind: 'PT', updated_at: new Date().toISOString() }).eq('id', p.it.id).select('id'); if (r.error || !(r.data && r.data.length)) { toast('바꾸지 못했어요'); return } }
        p.it.kind = 'PT';
      }
      await tdMake(p.it, { kind: 'PT', pass_left: n, pass_n: 0, pass_base_day: schToday() });
    } finally { o.making = false }
  },
  tdMark: async (b, v) => {   // 노쇼·취소로 바꾸기 / 예정으로 되돌리기 (서버 함수 wlp_lesson_mark, SQL 18)
    const o = TD(), p = o.pop; if (!p || p.kind !== 'more') return;
    const it = p.it, person = tdPerson(it, o.people, o.les), comp = v === '취소' && p.comp;
    let left = null;
    if (!DEMO && sb) {
      const r = await sb.rpc('wlp_lesson_mark', { p_schedule: it.id, p_person: person ? person.id : null, p_status: v, p_comp: comp });
      if (r.error) { toast(/wlp_lesson_mark|schema cache/i.test(r.error.message) ? '서버 설정(SQL 18)을 먼저 실행해 주세요' : '바꾸지 못했어요: ' + r.error.message.slice(0, 50)); return }
      left = r.data && r.data.remain && r.data.remain.left;
    }
    it.status = v; o.pop = null;
    const free = v !== '예정' && it.kind === 'PT' && tdFree(it.day, Date.now());
    toast(v === '예정' ? '예정으로 되돌렸어요' : v + '로 바꿨어요' + (it.kind !== 'PT' ? '' : free ? ' · 전날 밤 12시 전이라 차감하지 않아요' : (left != null ? ' · 잔여 ' + left + '회' : '') + (comp ? ' · 서비스권 +1' : '')));
    o.loaded = false; render();
  },
  tdLink: (b, v) => { const o = TD(), it = o.items.find(x => String(x.id) === String(v)); if (!it) return; o.pop = { kind: 'link', it }; render() },
  tdPLink: (b, v) => { const o = TD(), x = (o.pend || []).find(q => String(q.schedule_id) === String(v)); if (!x) return; const nm = (o.people.find(q => q.id === x.person_id) || {}).name || ''; o.pop = { kind: 'plink', it: { id: x.schedule_id, member_name: nm } }; render() },
  tdQ: v => {   // 글자를 칠 때 목록만 걸러요 (다시 그리지 않아서 입력이 끊기지 않아요)
    const q = String(v || '').replace(/\s+/g, '');
    document.querySelectorAll('#tdLinkList [data-nm]').forEach(r => { r.style.display = !q || r.dataset.nm.replace(/\s+/g, '').includes(q) ? '' : 'none' });
  },
  tdLinkTo: async (b, v) => {   // 이 수업을 고른 회원 카드에 연결 (수업일지 칸에 회원만 이어 둬요 · 오늘 도전 저장과 같은 함수)
    const o = TD(), p = o.pop; if (!p || (p.kind !== 'link' && p.kind !== 'plink')) return;
    const person = o.people.find(x => x.id === v); if (!person) return;
    if (p.kind === 'plink') {   // 보관해 둔 서명을 이 회원의 정식 수업으로 확정 (wlp-schema-23.sql)
      if (!DEMO && sb) {
        const r = await sb.rpc('wlp_link_signature', { p_schedule: p.it.id, p_person: person.id });
        if (r.error) { toast(/wlp_link_signature|schema cache/i.test(r.error.message) ? '서버 설정(SQL 23)을 먼저 실행해 주세요' : '연결하지 못했어요: ' + r.error.message.slice(0, 50)); return }
        const left = r.data && r.data.remain && r.data.remain.left;
        toast(person.name + ' 회원 수업으로 확정했어요' + (left != null ? ' · 잔여 ' + left + '회' : ''));
      }
      o.pop = null; o.loaded = false; render(); return;
    }
    if (!DEMO && sb) {
      const r = await sb.rpc('wlp_lesson_goal_set', { p_schedule: p.it.id, p_person: person.id, p_goal: null });
      if (r.error) { toast(/function .*wlp_lesson_goal_set|schema cache/i.test(r.error.message) ? '서버 설정(SQL 17)을 먼저 실행해 주세요' : '연결하지 못했어요: ' + r.error.message.slice(0, 50)); return }
    }
    o.les[p.it.id] = Object.assign(o.les[p.it.id] || { schedule_id: p.it.id }, { person_id: person.id });
    o.pop = null; toast(person.name + ' 회원에 연결했어요'); render();
  },
  tdLinkNew: async () => {   // 일정 이름 그대로 정식 이름 PT 회원 카드를 만들고 연결
    const o = TD(), p = o.pop; if (!p || p.kind !== 'link') return;
    const name = String(p.it.member_name || '').trim(); if (!name) { toast('일정에 이름이 없어요'); return }
    if (o.people.some(x => !x.merged_into && x.name === name && !x.temp) && !window.confirm(name + ' 정식 카드가 이미 있어요. 그래도 새로 만들까요?')) return;
    const row = { name, kind: /OT/.test(p.it.kind) ? 'OT' : 'PT', temp: false, owner_id: schMe(), source: 'manual' };
    let person;
    if (DEMO || !sb) { person = Object.assign({ id: 'dp' + Date.now() }, row) }
    else {
      const r = await sb.from('wlp_people').insert(row).select('*').single();
      if (r.error) { toast('카드를 만들지 못했어요: ' + r.error.message.slice(0, 40)); return }
      person = r.data;
    }
    o.people.push(person);
    await TD_A.tdLinkTo(null, person.id);
  },
  tdPop: async (b, v) => {
    const [kind, id] = String(v).split(':'), o = TD(), it = o.items.find(x => String(x.id) === id); if (!it) return;
    const person = tdPerson(it, o.people, o.les); if (!person) { toast('회원 카드를 먼저 연결해 주세요'); return }
    o.pop = { kind, it, person, loading: true, hist: [], sel: 0 }; render();
    try {
      const hist = await tdHist(person.id), p = o.pop; if (!p || p.it !== it) return;
      p.hist = hist; p.loading = false; p.seq = (hist[0] && hist[0].seq != null ? hist[0].seq : hist.length) + 1;
      const cur = o.les[it.id], first = hist[0];
      const pre = cur && cur.goal ? tdSplit(cur.goal) : tdSplit(first && first.next_topic);
      p.ex = pre.ex; p.goal = pre.goal; p.sel = 0;
      if (person.member_id && window.WLP_RUNE) WLP_RUNE.sessions(person.member_id, 20).then(l => { p.rune = l; render() }, () => { p.rune = null; p.runeErr = 1; render() });   // 룬PT 에 남긴 운동 기록 (읽기만)
    } catch (e) { if (o.pop) { o.pop.loading = false; o.pop.err = String((e && e.message) || e).slice(0, 80) } }
    render();
  },
  tdRec: () => { const p = TD().pop; if (p && p.person && window.WLP_REC) WLP_REC.open(p.person, 'graph') },
  tdClose: () => { TD().pop = null; render() },
  tdTog: (b, v) => {   // 펼친 상자가 팝업 아래쪽에 숨지 않게, 다시 그린 뒤 펼친 상자로 내려가요
    const p = TD().pop; if (!p) return; p[v] = !p[v]; render();
    if (p[v]) setTimeout(() => { const bx = document.querySelectorAll('.tdsh .tdbox'); const t = bx[bx.length - 1]; if (t && t.scrollIntoView) t.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, 30);
  },
  tdSel: (b, v) => {
    const p = TD().pop; if (!p || !p.hist[v]) return; p.sel = Number(v);
    const t = tdSplit(p.hist[p.sel].next_topic); p.ex = t.ex; p.goal = t.goal; render();   // 고르면 입력 줄이 그 수업의 다음 도전으로 바뀌어요
  },
  tdFill: (b, v) => {
    const p = TD().pop; if (!p) return; const s = p.hist[p.sel], t = s && tdLastTop(s); if (!t) return;
    p.ex = t.name; p.goal = v === 'same' ? `${t.w}kg ${t.r + 2}회` : `${t.w + 5}kg ${t.r}회`; render();
  },
  tdSave: async () => {
    const o = TD(), p = o.pop; if (!p) return;
    const ex = (document.getElementById('tdEx') || {}).value || '', goal = (document.getElementById('tdGoal') || {}).value || '', text = tdJoin(ex, goal);
    if (!DEMO && sb) {
      const r = await sb.rpc('wlp_lesson_goal_set', { p_schedule: p.it.id, p_person: p.person.id, p_goal: text });
      if (r.error) { toast(/function .*wlp_lesson_goal_set|schema cache/i.test(r.error.message) ? '서버 설정(SQL 17)을 먼저 실행해 주세요' : '저장하지 못했어요: ' + r.error.message.slice(0, 50)); return }
    }
    o.les[p.it.id] = Object.assign(o.les[p.it.id] || { schedule_id: p.it.id, person_id: p.person.id }, { goal: text });
    o.pop = null; toast('오늘 도전을 저장했어요'); render();
  },
  tdMvMode: async (b, v) => {   // 오늘 수업 카드의 스위치: 이 회원의 노트 방식(mv_mode)을 바로 바꿔요 (회원 카드의 체크박스와 같은 값)
    const o = TD(), it = o.items.find(x => String(x.id) === String(v)); if (!it) return;
    const p = tdPerson(it, o.people, o.les); if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    const to = p.mv_mode === 'member' ? 'exercise' : 'member', m = o.les && o.les[it.id] && o.les[it.id].mv;
    if (to === 'exercise' && tdNoted(m) && !window.confirm('이 수업에 적은 무브먼트 노트가 있어요. 운동중심으로 바꿀까요? (적은 내용은 그대로 남아요)')) return;
    const old = p.mv_mode; p.mv_mode = to; render();
    const r = await sb.from('wlp_people').update({ mv_mode: to, updated_at: new Date().toISOString() }).eq('id', p.id).select('id');
    if (r.error || !r.data || !r.data.length) { p.mv_mode = old; render(); toast(r.error ? '바꾸지 못했어요: ' + String(r.error.message).slice(0, 40) : '저장 권한이 없어요 (담당 선생님만 바꿀 수 있어요)') }
  },
  tdMv: async (b, v) => {   // 무브먼트 노트: 타임세이버는 home.mjs 가 전용 창(WLP_MVTS)을 연결해요. 그 밖의 화면은 수업일지(회원중심 화면)를 열어요
    const it = TD().items.find(x => String(x.id) === String(v)); if (!it) return;
    const sc = SC_(); if (!sc.items.find(x => x.id === it.id)) sc.items.push(it);
    S.tr.tab = 'sched'; render(); await lsOpen(it.id);
  },
  tdDone: async (b, v) => {   // 수업 완료 = 기존 수업일지 열기 (서명 연결은 3단계)
    const it = TD().items.find(x => String(x.id) === String(v)); if (!it) return;
    const sc = SC_(); if (!sc.items.find(x => x.id === it.id)) sc.items.push(it);
    S.tr.tab = 'sched'; render(); await lsOpen(it.id);
  }
};

// 오른쪽으로 밀기 (카드 한 장을 옆으로 끌면 삭제 칸이 나와요. 세로 스크롤은 그대로 돼요)
if (!window.__tdSwipe) {
  window.__tdSwipe = 1;
  let g = null;
  document.addEventListener('pointerdown', e => { const w = e.target.closest && e.target.closest('.tdsl'); if (!w || e.target.closest('button,input,a')) return; g = { w, c: w.firstElementChild.nextElementSibling, x: e.clientX, y: e.clientY, on: false } });
  document.addEventListener('pointermove', e => { if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (!g.on) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { g = null; return } if (dx > 10) { g.on = true; try { g.w.setPointerCapture(e.pointerId) } catch (_) {} } else return } g.c.style.transition = 'none'; g.c.style.transform = 'translateX(' + Math.max(0, dx) + 'px)' });
  const end = e => { if (!g) return; const dx = e.clientX - g.x, g0 = g; g = null; if (!g0.on) return; g0.c.style.transition = ''; g0.c.style.transform = ''; if (dx > Math.min(120, g0.w.offsetWidth * 0.35)) TD_A.tdDel(g0.w.dataset.sw) };
  document.addEventListener('pointerup', end); document.addEventListener('pointercancel', () => { if (g) { g.c.style.transition = ''; g.c.style.transform = ''; g = null } });
}
