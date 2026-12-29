(async () => {
  const { api, store, el, button, say, TOKEN } = TDE;
  const m = document.getElementById('m');
  const fromHash = location.hash.slice(1);
  const token = /^[a-f0-9]{64}$/.test(fromHash) ? fromHash : fromHash ? '' : store.get(TOKEN);
  const DRAFT = 'tde-draft-' + (token || '').slice(0, 16);
  let steps = [], at = 0, answers = {}, kept = { drafts: {}, skipped: {} }, name = '', result = null, busy = false;
  const parent = k => (k.match(/^(.+)-[12]$/) || [])[1]; // 이어서 묻는 질문이면 원래 질문 번호
  // 이어서 묻는 질문은 원래 질문 바로 뒤에 둡니다
  function place(s) {
    if (steps.some(x => x.k === s.k)) return;
    const p = parent(s.k);
    let i = p ? steps.findIndex(x => x.k === p) : -1;
    if (i < 0) return steps.push(s);
    while (steps[i + 1] && parent(steps[i + 1].k) === p && steps[i + 1].k < s.k) i++;
    steps.splice(i + 1, 0, s);
  }
  const keep = () => store.set(DRAFT, JSON.stringify(kept));

  function show(...kids) {
    m.replaceChildren(...kids);
    const h = m.querySelector('h1');
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    scrollTo(0, 0);
  }
  const home = () => el('a', { className: 'btn', href: './', textContent: '처음으로' });
  function gone() {
    if (token && store.get(TOKEN) === token) store.del(TOKEN);
    store.del(DRAFT);
    show(el('h1', { textContent: '이 링크는 더 쓸 수 없습니다' }), home());
  }

  // 한 번 누르면 확인을 묻고, 한 번 더 누르면 지웁니다
  function wipeRow() {
    const b = button('내 답변 모두 지우기', 'trash', { className: 'text' }), err = el('p', { className: 'err' });
    err.setAttribute('role', 'alert');
    let armed = false;
    b.onclick = async () => {
      if (busy) return;
      if (!armed) { armed = true; b.querySelector('span').textContent = '되돌릴 수 없습니다. 한 번 더 누르면 지웁니다'; return; }
      b.disabled = true;
      try {
        await api('wipe', {}, token);
        store.del(TOKEN); store.del(DRAFT);
        history.replaceState(null, '', location.pathname);
        show(el('h1', { textContent: '모두 지웠습니다' }), el('p', { textContent: '저장된 답변이 남아 있지 않습니다.' }), home());
      } catch (e) { b.disabled = false; err.textContent = say(e) || '지우지 못했습니다. 다시 눌러 주세요.'; }
    };
    return el('div', {}, el('div', { className: 'row foot' }, b), err);
  }

  function step() {
    if (at >= steps.length) return end();
    const s = steps[at], main = steps.filter(x => !parent(x.k)), total = main.length;
    const nth = main.findIndex(x => x.k === (parent(s.k) || s.k)) + 1;
    const box = el('textarea', { id: 'a', maxLength: 5000, value: kept.drafts[s.k] ?? answers[s.k] ?? '' });
    const err = el('p', { className: 'err' }); err.setAttribute('role', 'alert');
    box.oninput = () => { kept.drafts[s.k] = box.value; keep(); };
    const next = button('저장하고 다음', 'arrow-right'), skip = button('건너뛰기', null, { className: 'line' }), back = button('이전 질문', 'arrow-left', { className: 'text' });
    const label = next.querySelector('span');
    const lock = on => { busy = on; for (const b of [next, skip, back]) b.disabled = on; box.readOnly = on; label.textContent = on ? '저장하는 중' : '저장하고 다음'; };
    back.hidden = at === 0; back.onclick = () => { at--; step(); };
    skip.hidden = !!answers[s.k]; skip.onclick = () => { kept.skipped[s.k] = 1; keep(); at++; step(); };
    next.onclick = async () => {
      if (busy) return;
      const a = box.value.trim(); err.textContent = '';
      if (!a) { err.textContent = '적은 내용이 없습니다. 답하기 어려우면 건너뛰어도 됩니다.'; return box.focus(); }
      if (a !== answers[s.k]) {
        lock(true);
        try { const out = await api('save', { k: s.k, a }, token); if (out.follow) place(out.follow); }
        catch (e) {
          lock(false);
          if (e.code === 'bad_token') return gone();
          err.textContent = say(e) || '저장하지 못했습니다. 적은 내용은 그대로 있으니 다시 눌러 주세요.';
          return;
        }
        busy = false;
        answers[s.k] = a;
      }
      delete kept.drafts[s.k]; delete kept.skipped[s.k]; keep(); at++; step();
    };
    const fill = el('i'); fill.style.width = (nth / total) * 100 + '%';
    const h = el('h1', { id: 'q', textContent: s.q }); box.setAttribute('aria-labelledby', 'q');
    show(el('div', { className: 'soft',  textContent: `${nth} / ${total}` }), el('div', { className: 'bar' }, fill),
      ...(parent(s.k) ? [el('span', { className: 'tag', textContent: '이어서 여쭤봅니다' })] : []), h, ...(s.hint ? [el('p', { className: 'soft', textContent: s.hint })] : []), box, err,
      el('div', { className: 'row' }, next, skip, back), wipeRow());
  }

  async function end() {
    const n = Object.keys(answers).length;
    const back = button('답변 고치기', 'pencil', { className: 'line' }); back.onclick = () => { at = 0; step(); };
    if (!n) return show(el('h1', { textContent: '아직 저장된 답변이 없습니다' }), el('div', { className: 'row' }, back), wipeRow());
    const note = el('p', { className: 'soft' }); note.setAttribute('role', 'status');
    const link = button('이어 쓰기 링크 복사', 'link', { className: 'line' });
    const url = location.origin + location.pathname + '#' + token;
    link.onclick = async () => {
      try { await navigator.clipboard.writeText(url); note.textContent = '복사했습니다. 내 답변이 보이는 링크이니 다른 사람에게 보내지 마세요.'; }
      catch (e) { note.textContent = '복사하지 못했습니다. 주소창의 주소를 복사해 주세요.'; }
    };
    show(el('h1', { textContent: '답변이 모두 전달되었습니다' }),
      el('p', { textContent: `${name} 님의 답변 ${n}개가 저장되었습니다. 이 창은 닫아도 됩니다. 고맙습니다.` }),
      el('h2', { textContent: '결과' }), ...(result ? TDEReport.report(result) : [el('p', { textContent: '아직 준비 중입니다' })]),
      el('div', { className: 'row' }, back, link), note, wipeRow());
    try { await api('finish', {}, token); } catch (e) { /* 다음에 열 때 다시 알립니다 */ }
  }

  async function load() {
    let got;
    try { got = await api('load', {}, token); }
    catch (e) {
      if (e.code === 'bad_token') return gone();
      const b = button('다시 불러오기'); b.onclick = () => location.reload();
      return show(el('h1', { textContent: '저장된 답변을 불러오지 못했습니다' }), b);
    }
    store.set(TOKEN, token);
    if (!fromHash) history.replaceState(null, '', location.pathname + '#' + token);
    try { const v = JSON.parse(store.get(DRAFT)); if (v) kept = { drafts: v.drafts || {}, skipped: v.skipped || {} }; } catch (e) {}
    name = got.name; result = got.result;
    for (const a of got.answers) answers[a.k] = a.a;
    steps = [...got.questions];
    got.extra.forEach(place);
    const open = s => !answers[s.k] && !kept.skipped[s.k];
    const extra = steps.findIndex(s => got.extra.some(x => x.k === s.k) && open(s));
    const first = steps.findIndex(open);
    at = got.finished ? (extra >= 0 && !result ? extra : steps.length) : first < 0 ? steps.length : first;
    step();
  }

  if (!token) return fromHash ? gone() : location.replace('./');
  addEventListener('hashchange', () => location.reload());
  load();
})();
