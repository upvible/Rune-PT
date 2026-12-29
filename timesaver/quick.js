/* 임시 노트: 예정에 없던 수업을 먼저 적고, '수업 확정'을 누르면 캘린더에 올려요.
   확정 전에는 app_state 'tsdraft:번호' 에만 있어요 (ts 를 넣지 않아서 룬PT 동기화는 건너뛰어요). SQL 은 필요 없어요. */
(function (root) {
  'use strict';
  const KINDS = [['pt', 'PT'], ['sv', '서비스'], ['ot', 'OT']];
  const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const toMin = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? Math.min(1439, +m[1] * 60 + +m[2]) : null };
  /* 수업(1시간으로 봐요) 사이에 1시간 이상 비면 그 구간 */
  function gaps(starts) {
    const a = [...new Set(starts)].sort((x, y) => x - y), out = [];
    for (let i = 1; i < a.length; i++) if (a[i] - a[i - 1] >= 120) out.push({ from: a[i - 1] + 60, to: a[i] });
    return out;
  }
  /* 수업 카드 · 임시 카드 · 빈 시간 칸을 시각 순서로. cards: [{start, html}], drafts: [{start, html}] */
  function arrange(cards, drafts, gapHTML, starts) {
    const all = cards.concat(drafts, gaps(starts.concat(drafts.map(d => d.start))).map(g => ({ start: g.from, html: gapHTML(g), gap: true })));
    return all.sort((a, b) => a.start - b.start).map(x => x.html).join('');
  }
  if (typeof module !== 'undefined') { module.exports = { gaps, arrange, toMin, hm }; return; }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const svg = p => '<svg class="cpi" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
  const PEN = svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'), PLUS = svg('<path d="M5 12h14"/><path d="M12 5v14"/>');
  let drafts = [], loaded = false, loading = false, chain = Promise.resolve();

  const key = d => 'tsdraft:' + d.n;
  function save(d) {   // 한 번에 하나씩 저장해요. 성공하면 true
    const data = JSON.parse(JSON.stringify(d));
    return (chain = chain.then(async () => {
      try {
        const r = await sb.from('app_state').upsert({ owner_id: schMe(), key: key(d), data, updated_at: new Date().toISOString() }, { onConflict: 'owner_id,key' });
        if (r.error) throw r.error; return true;
      } catch (e) { toast('임시 노트를 저장하지 못했어요'); return false }
    }));
  }
  async function load() {
    if (loading) return; loading = true;
    try {
      const r = await sb.from('app_state').select('data').eq('owner_id', schMe()).like('key', 'tsdraft:%');
      if (r.error) throw r.error;
      drafts = (r.data || []).map(x => x.data).filter(d => d && d.n && !d.gone);
      loaded = true; render();
    } catch (e) { toast('임시 노트를 불러오지 못했어요') }
    loading = false;
  }
  async function drop(d) {
    d.gone = true; d.list = []; d.mv = {};
    const ok = await save(d);
    if (ok) drafts = drafts.filter(x => x.n !== d.n); else delete d.gone;
    return ok;
  }

  const shown = o => o.day || schToday();
  const md = day => +day.slice(5, 7) + '/' + +day.slice(8, 10);
  const card = (d, day) => `<button type="button" class="card tsq-c" data-a="tsQOpen" data-v="${d.n}"><b>${day ? md(d.day) + ' ' : ''}${hm(d.start)}</b><span>${esc(d.name)}</span><i>임시</i></button>`;
  const gapHTML = g => `<button type="button" class="tsq-gap" data-a="tsQNew" data-v="${g.from}"><span>${hm(g.from)} – ${hm(g.to)}</span>${PLUS}</button>`;
  const button = () => `<button type="button" class="tsq-new" data-a="tsQNew" data-v="">${PEN}임시 노트</button>`;
  /* 오늘 수업 목록. plain: 걸러 보기·정렬 중이면 빈 시간 칸은 넣지 않아요 */
  function list(o, items, cardHTML, plain) {
    if (!loaded) load();
    const day = shown(o), mine = drafts.filter(d => d.day === day).map(d => ({ start: d.start, html: card(d) }));
    const old = drafts.filter(d => d.day !== day && d.day < day).sort((a, b) => (a.day + hm(a.start)).localeCompare(b.day + hm(b.start))).map(d => card(d, true)).join('');
    const cards = items.map(it => ({ start: it.start_min, html: cardHTML(it) }));
    return old + (plain ? cards.map(c => c.html).join('') + mine.map(c => c.html).join('') : arrange(cards, mine, gapHTML, o.items.map(i => i.start_min)));
  }

  /* ---------- 새 임시 노트: 시간과 회원 고르기 ---------- */
  let sheet = null;
  const shut = () => { if (sheet) { sheet.remove(); sheet = null } };
  function start(startMin) {
    shut();
    const o = TD(), day = shown(o), now = new Date(Date.now() + 9 * 3600e3);
    const t0 = startMin != null ? startMin : day === schToday() ? Math.floor((now.getUTCHours() * 60 + now.getUTCMinutes()) / 30) * 30 : 1080;
    const people = (o.people || []).slice();
    const names = q => {
      const k = q.replace(/\s/g, ''), hit = people.filter(p => !k || p.name.replace(/\s/g, '').includes(k)).slice(0, 12);
      return hit.map(p => `<button type="button" class="cp-b" data-q="who" data-id="${esc(p.id)}">${esc(p.name)}${p.temp ? ' · 임시' : ''}</button>`).join('')
        + (k && !people.some(p => p.name === q) ? `<button type="button" class="cp-b" data-q="new">${PLUS}${esc(q)}</button>` : '');
    };
    sheet = document.createElement('div'); sheet.className = 'cp'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
    sheet.innerHTML = `<div class="cp-in"><h2>임시 노트 · ${md(day)}</h2><input type="time" class="cp-hw" id="tsq-t" value="${hm(t0)}" aria-label="수업 시각">
      <input type="search" class="cp-hw" id="tsq-q" autocomplete="off" placeholder="회원 이름" aria-label="회원 이름"><div class="tsq-names" id="tsq-l">${names('')}</div><button type="button" class="cp-b cp-back" data-q="x">닫기</button></div>`;
    document.body.append(sheet);
    const q = sheet.querySelector('#tsq-q');
    q.addEventListener('input', () => { sheet.querySelector('#tsq-l').innerHTML = names(q.value.trim()) });
    sheet.addEventListener('click', async e => {
      const b = e.target.closest('[data-q]'); if (!b) return;
      if (b.dataset.q === 'x') return shut();
      const min = toMin(sheet.querySelector('#tsq-t').value); if (min == null) return toast('수업 시각을 골라 주세요');
      const box = sheet; if (box.dataset.busy) return; box.dataset.busy = '1';
      try {
        let p = people.find(x => String(x.id) === b.dataset.id);
        if (b.dataset.q === 'new') {
          const r = await sb.from('wlp_people').insert({ name: q.value.trim(), kind: 'PT', temp: true, owner_id: schMe(), source: 'schedule' }).select('*').single(); if (r.error) throw r.error;
          p = r.data; o.people.push(p);
        }
        if (!p) return;
        const d = { n: Date.now(), day, start: min, personId: p.id, name: p.name, list: [], mv: {} };
        if (!await save(d)) return;
        drafts.push(d); shut(); render();
        await openNote(d);
      } catch (err) { toast('임시 노트를 만들지 못했어요: ' + String((err && err.message) || err).slice(0, 50)) }
      finally { delete box.dataset.busy }
    });
  }
  async function openNote(d) {
    let p = (TD().people || []).find(x => x.id === d.personId);
    if (!p) { const r = await sb.from('wlp_people').select('*').eq('id', d.personId).maybeSingle(); p = r.data }
    if (!p || p.merged_into) {   // 그 사이 회원 카드를 합쳤으면 남은 카드로
      const r = p && p.merged_into ? await sb.from('wlp_people').select('*').eq('id', p.merged_into).maybeSingle() : null;
      if (!r || !r.data) return toast('회원 카드를 찾지 못했어요');
      p = r.data; d.personId = p.id; d.name = p.name;
    }
    await root.WLP_ROUTINE.openDraft(d, p, schMe());
  }

  /* ---------- 노트 창 위쪽: 시각 · 버리기 · 확정 ---------- */
  const bar = st => `<div class="tsq-bar"><i>임시</i><input type="time" id="tsq-bt" value="${hm(st.it.start_min)}" aria-label="수업 시각"><button type="button" class="cp-b" data-qb="del">${st.qdel ? '한 번 더 누르면 버려요' : '노트 버리기'}</button><button type="button" class="cp-b pri" data-qb="ok">수업 확정</button></div>`
    + (st.qok ? `<div class="tsq-kinds" role="group" aria-label="수업 종류">${KINDS.map(([v, l]) => `<button type="button" class="cp-b" data-qb="kind" data-v="${v}"${st.qbusy ? ' disabled' : ''}>${l}</button>`).join('')}</div>` : '');
  function bind(host, st, draw) {
    const t = host.querySelector('#tsq-bt');
    if (t) t.onchange = async () => { const m = toMin(t.value); if (m == null || !st.draft) return; st.draft.start = st.it.start_min = m; st.time = hm(m); await save(st.draft); draw(); render() };
    host.querySelectorAll('[data-qb]').forEach(b => b.onclick = async () => {
      const k = b.dataset.qb;
      if (k === 'ok') { st.qok = !st.qok; st.qdel = false; return draw() }
      if (k === 'del') {
        if (!st.qdel) { st.qdel = true; st.qok = false; return draw() }
        const d = st.draft; if (!await root.WLP_ROUTINE.hold()) return;
        if (await drop(d)) { root.WLP_ROUTINE.close(); render(); toast('임시 노트를 버렸어요') }
        return;
      }
      if (k === 'kind' && !st.qbusy) {
        st.qbusy = true; draw();
        try { await confirm(st, b.dataset.v) } catch (e) { toast('확정하지 못했어요: ' + String((e && e.message) || e).slice(0, 60)) }
        st.qbusy = false; if (st.draft) draw();
      }
    });
  }
  async function find(d) {
    const r = await sb.from('wlp_schedule').select('*').eq('staff_id', schMe()).eq('day', d.day).eq('start_min', d.start).eq('member_name', d.name).neq('status', '취소');
    if (r.error) throw r.error; return (r.data || [])[0];
  }
  async function confirm(st, kind) {
    const d = st.draft, Sc = root.__tsSch;
    if (!await root.WLP_ROUTINE.hold()) return;
    let row = await find(d);
    if (row && d.sid !== row.id) {   // 이미 있는 수업에 적은 것이 있으면 덮어쓰지 않아요
      const l = await sb.from('wlp_lessons').select('slots,mv').eq('schedule_id', row.id).maybeSingle(); if (l.error) throw l.error;
      if (l.data && ((l.data.slots || []).length || Object.keys(l.data.mv || {}).length)) return toast('같은 시간에 이미 적은 수업이 있어요. 시각을 바꿔 주세요');
    }
    if (!row) {   // 캘린더에서 일정을 만들 때와 같은 길로 올려요
      if (!Sc) return toast('캘린더를 아직 불러오는 중이에요. 잠시 뒤 다시 눌러 주세요');
      await Sc.addNext({ day: d.day, startMin: d.start, member: d.name, kind });
      row = await find(d);
      if (!row) return toast('캘린더에 올리지 못했어요. 지난달 날짜는 확정할 수 없어요');
    }
    d.sid = row.id; if (!await save(d)) return;
    if (!await root.WLP_ROUTINE.publish(row)) return;
    await drop(d);
    const o = TD(); o.loaded = false; render();
    root.dispatchEvent(new Event('ts-moved'));
    toast(d.name + ' ' + hm(d.start) + ' 수업을 확정했어요');
  }

  Object.assign(TD_A, {
    tsQNew: (b, v) => start(v === '' ? null : +v),
    tsQOpen: (b, v) => { const d = drafts.find(x => String(x.n) === String(v)); if (d) return openNote(d) }
  });
  root.TS_QUICK = { save, list, button, bar, bind };
})(typeof window !== 'undefined' ? window : globalThis);
