/* WLP 다음 수업 주제: 화면 · 저장 (규칙은 nexttopic.js, 룬PT와 같은 파일 / 서버는 wlp-schema-15.sql)
   필요: nexttopic.js(NextTopic) · lesson.js(LS, LS_A, lsR, lsEsc, lsMarkDone …) · sched.js(SC_, schMe) · index.html(S, sb, DEMO, toast, render)
   SQL 14 를 아직 안 돌렸으면 읽기·저장이 조용히 건너뛰어지고, 수업 완료는 그대로 돼요. */
const NT_ = window.NextTopic;
const NT_I = {
  target: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/></svg>',
  pencil: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z"/><path d="m15 5 4 4"/></svg>'
};
const ntDayOf = it => it.day || SC_().day;

/* ---------- 저장 ---------- */
/* o = { mode:'out'|'in', sid, day, t, text, later }  out: 이 수업이 정한 다음 주제 · in: 받은 주제 고치기 */
async function ntSet(person, o) {
  const text = NT_.clean(o.text);
  const nt = o.mode === 'in'
    ? (text ? Object.assign({}, person.next_topic, { text, at: Date.now() }) : null)
    : NT_.apply(person.next_topic, { text, from: o.day, lid: o.sid, at: Date.now(), t: o.t });
  person.next_topic = nt;
  if (DEMO || !sb) return true;
  const r = await sb.rpc('wlp_next_topic_set', { p_person: person.id, p_schedule: o.mode === 'in' ? null : o.sid, p_text: o.later ? null : text, p_later: !!o.later, p_nt: nt });
  if (r.error) { toast('주제를 저장하지 못했어요'); return false }
  return true;
}
/* 수업을 완료에서 되돌리면 이 수업이 쓴 주제만 걷어내요 */
async function ntRevokeFor(L) {
  const p = L && L.person; if (!p || !p.next_topic || String(p.next_topic.lid) !== String(L.sid)) return;
  p.next_topic = NT_.revoke(p.next_topic, L.sid);
  if (DEMO || !sb) return;
  const r = await sb.rpc('wlp_next_topic_set', { p_person: p.id, p_schedule: null, p_text: null, p_later: false, p_nt: p.next_topic }); if (r.error) toast('주제를 걷어내지 못했어요');
}
const ntRecentOf = hist => NT_.recent((hist || []).filter(h => h.next_topic).map(h => ({ day: h.day, t: h.start_min, text: h.next_topic })), 3);

/* ---------- 수업 완료 때 입력 창 ---------- */
async function ntDoneStart() {
  const o = LS(), L = o.L; if (!L || !L.person || !NT_) return false;
  const decided = L.nt != null || L.ntLater;
  if (decided) {
    if (L.status !== '완료' && L.nt != null) {   // 완료를 취소했다가 다시 누른 경우: 정해 둔 주제를 되살려요
      await lsMarkDone(); await ntSet(L.person, { mode: 'out', sid: L.sid, day: ntDayOf(o.item), t: o.item.start_min, text: L.nt });
      toast('수업을 마쳤어요 · ' + lsSeqInfo().text); lsBack(); return true;
    }
    return false;
  }
  S.ntm = { flow: 'done', mode: 'out', person: L.person, sid: L.sid, day: ntDayOf(o.item), t: o.item.start_min, text: '', recent: ntRecentOf(o.hist), name: L.person.name, time: schHM(o.item.start_min) };
  lsR(); return true;
}
async function ntmCommit(later) {
  const m = S.ntm; if (!m) return; const text = NT_.clean(m.text); S.ntm = null;
  if (m.flow === 'done') {
    const o = LS(), L = o.L; await lsMarkDone();
    if (L && L.sid === m.sid) { L.nt = later && !text ? null : text; L.ntLater = !!later && !text }
    await ntSet(m.person, { mode: 'out', sid: m.sid, day: m.day, t: m.t, text, later: later && !text });
    toast('수업을 마쳤어요 · ' + lsSeqInfo().text); lsBack(); return;
  }
  const ok = await ntSet(m.person, { mode: m.mode, sid: m.sid, day: m.day, t: m.t, text, later: false });
  if (m.mode === 'out') { const L = S.ls && S.ls.L; if (L && L.sid === m.sid) { L.nt = text; L.ntLater = false } }
  if (ok) toast(text ? '주제를 저장했어요' : '주제를 비웠어요');
  if (typeof ntSchedLoad === 'function' && SC_().loaded) ntSchedLoad(); else render();
}

/* ---------- 화면 ---------- */
function ntmHTML() {
  const m = S.ntm; if (!m) return '';
  const chips = (m.recent || []).map(x => `<button class="ntcp" data-a="ntmChip" data-v="${lsEsc(x)}">${lsEsc(x)}</button>`).join('');
  const done = m.flow === 'done';
  return `<div class="ntov"><div class="ntsheet"><div class="row" style="justify-content:space-between"><b style="font-size:17px">${NT_I.target} 다음 수업 주제</b><button class="link" style="min-height:44px" data-a="ntmClose" aria-label="닫기">✕</button></div>
  <span class="sub">${lsEsc(m.name || '회원')}${m.time ? ' · ' + m.time : ''}</span>
  <input id="ntmIn" type="text" maxlength="${NT_.MAX}" placeholder="하체 위주 · 런지 자세 교정" value="${lsEsc(m.text || '')}">
  ${chips ? `<div>${chips}</div>` : ''}
  <div class="row" style="gap:8px">${done ? `<button class="btn ghost" style="flex:1" data-a="ntmLater">나중에 입력</button><button class="btn" style="flex:1" data-a="ntmSave">저장하고 완료</button>` : `<button class="btn ghost" style="flex:1" data-a="ntmClose">닫기</button><button class="btn" style="flex:1" data-a="ntmSave">저장</button>`}</div></div></div>`;
}
function ntLessonHTML() {
  const o = LS(), L = o.L; if (!L || !L.person || !NT_) return '';
  const nt = L.person.next_topic, inc = NT_.visible(nt, { id: L.sid, day: ntDayOf(o.item), t: o.item.start_min }) ? nt : null;
  return (inc ? `<button class="ntc" data-a="ntIn">${NT_I.target}<span class="ntb"><em>오늘 주제</em><b>${lsEsc(inc.text)}</b><small>${lsEsc(NT_.label(inc))}</small></span></button>` : '')
    + (L.status === '완료' ? `<button class="ntchip" style="align-self:flex-start" data-a="ntOut">${NT_I.pencil} 다음 주제${L.nt ? ' · ' + lsEsc(L.nt) : ''}</button>` : '');
}

/* ---------- 일일 스케줄 칸: 오늘 주제 한 줄 · "다음 주제" 칩 ---------- */
async function ntSchedLoad() {
  const sc = SC_(); sc.nt = sc.nt || {}; if (DEMO || !sb || !NT_) return;
  const day = sc.day, its = (sc.items || []).filter(x => x.staff_id === schMe()); if (!its.length) { sc.nt = {}; return }
  try {
    const lr = await sb.from('wlp_lessons').select('schedule_id,person_id,status,next_topic,next_topic_later').in('schedule_id', its.map(x => x.id)); if (lr.error) throw lr.error;
    const les = {}; (lr.data || []).forEach(x => { les[x.schedule_id] = x });
    const pids = [...new Set((lr.data || []).map(x => x.person_id))], nm = x => WLP_MATCH.parseName(x.member_name).name || x.member_name;
    const names = [...new Set(its.filter(x => !les[x.id] && x.member_name).map(nm))];
    const cols = 'id,name,next_topic';
    const [pr, nr] = await Promise.all([pids.length ? sb.from('wlp_people').select(cols).in('id', pids) : { data: [] }, names.length ? sb.from('wlp_people').select(cols).is('merged_into', null).in('name', names) : { data: [] }]);
    if (pr.error) throw pr.error; if (nr.error) throw nr.error;
    const byId = {}, byName = {}; (pr.data || []).forEach(p => { byId[p.id] = p }); (nr.data || []).forEach(p => { (byName[p.name] = byName[p.name] || []).push(p) });
    const out = {};
    its.forEach(x => {
      const l = les[x.id], p = l ? byId[l.person_id] : ((byName[nm(x)] || []).length === 1 ? byName[nm(x)][0] : null); if (!p) return;
      const topic = NT_.visible(p.next_topic, { id: x.id, day, t: x.start_min }) ? p.next_topic : null;
      const later = !!(l && l.status === '완료' && l.next_topic_later && !l.next_topic);
      if (topic || later) out[x.id] = { person: p, topic, later, day, t: x.start_min, name: p.name, time: schHM(x.start_min) };
    });
    if (sc.day === day) { sc.nt = out; render() }
  } catch (e) { /* SQL 14 전이면 조용히 건너뛰어요 */ }
}
function schNtLine(x) {
  const n = (SC_().nt || {})[x.id]; if (!n) return '';
  return (n.topic ? `<span class="ntl">${NT_I.target} 주제 · ${lsEsc(n.topic.text)}</span>` : '') + (n.later ? `<span class="ntchip" data-a="ntChip" data-v="${x.id}">${NT_I.pencil} 다음 주제</span>` : '');
}

/* ---------- 동작 ---------- */
Object.assign(LS_A, {
  ntIn: () => { const o = LS(), L = o.L, nt = L.person.next_topic; S.ntm = { flow: 'edit', mode: 'in', person: L.person, sid: L.sid, day: ntDayOf(o.item), t: o.item.start_min, text: nt.text, recent: [], name: L.person.name, time: schHM(o.item.start_min) }; lsR() },
  ntOut: () => { const o = LS(), L = o.L; S.ntm = { flow: 'edit', mode: 'out', person: L.person, sid: L.sid, day: ntDayOf(o.item), t: o.item.start_min, text: L.nt || '', recent: ntRecentOf(o.hist), name: L.person.name, time: schHM(o.item.start_min) }; lsR() },
  ntChip: async (b, v) => {
    const n = (SC_().nt || {})[v]; if (!n) return;
    let recent = []; try { const r = await sb.from('wlp_lessons').select('day,start_min,next_topic').eq('person_id', n.person.id).not('next_topic', 'is', null).order('day', { ascending: false }).limit(20); recent = ntRecentOf(r.data || []) } catch (e) { }
    S.ntm = { flow: 'edit', mode: 'out', person: n.person, sid: +v, day: n.day, t: n.t, text: '', recent, name: n.name, time: n.time }; render();
  },
  ntmChip: (b, v) => { if (!S.ntm) return; S.ntm.text = v; render(); const el = document.getElementById('ntmIn'); if (el) el.focus() },
  ntmClose: () => { S.ntm = null; render() },
  ntmLater: () => ntmCommit(true),
  ntmSave: () => ntmCommit(false)
});
document.addEventListener('input', e => { if (e.target && e.target.id === 'ntmIn' && S.ntm) S.ntm.text = e.target.value });
(function () {
  const s = document.createElement('style');
  s.textContent = `.ntc{display:flex;gap:10px;align-items:center;width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--ac);border-radius:12px;background:var(--pn);color:inherit;text-align:left}
  .ntc svg,.ntchip svg,.ntl svg,.ntsheet svg{width:15px;height:15px;flex:none;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-2px}
  .ntc .ntb{display:flex;flex-direction:column;min-width:0;flex:1}.ntc em{font-style:normal;font-size:11px;color:var(--mu)}.ntc b{font-size:16px;line-height:1.35;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ntc small{font-size:11px;color:var(--mu)}
  .ntl{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%;font-size:12px;color:var(--ac2)}
  .ntchip{display:inline-block;margin-top:4px;padding:4px 10px;border:1px solid #D8CCBA;border-radius:999px;font-size:12px;background:#fff;color:var(--tx)}
  .ntcp{display:inline-flex;align-items:center;max-width:100%;min-height:36px;margin:0 6px 6px 0;padding:0 12px;border:1px solid #D8CCBA;border-radius:999px;background:#fff;color:var(--tx);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ntov{position:fixed;inset:0;z-index:60;display:flex;align-items:flex-end;justify-content:center;background:rgba(0,0,0,.4)}
  .ntsheet{width:100%;max-width:520px;box-sizing:border-box;max-height:90vh;overflow:auto;background:var(--pn);border-radius:16px 16px 0 0;padding:16px;display:flex;flex-direction:column;gap:10px}`;
  document.head.appendChild(s);
})();
