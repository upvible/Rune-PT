/* 한 장 수업 노트: 루틴 창 위(에피소드·컨디션·지난 기록)와 아래(도전 결과·다음 과제 안내). 저장 칸은 수업 기록의 mv.
   routine.js 가 st(루틴 창 상태)를 넘겨 줘요: st.nt(노트 값) · st.prevL(지난 수업, 최신 순) */
(function (root) {
  'use strict';
  const FEEL = [['mood', '기분', ['좋음', '보통', '가라앉음', '예민']], ['face', '표정', ['밝음', '보통', '피곤', '굳음']], ['gait', '걸음걸이', ['가벼움', '보통', '무거움', '절뚝']]];
  const COND = [['good', '좋음'], ['normal', '보통'], ['bad', '안 좋음']];
  const RESULT = ['성공', '부분', '다음에'], HW = ['했어요', '못 했어요', '다시 내기'];
  const KIND = { talk: '대화', cue: '큐잉', hw: '과제', res: '도전' };
  const KEYS = ['mood', 'face', 'gait', 'cond', 'condMemo', 'ep', 'out', 'next', 'check'];
  const txt = v => String(v == null ? '' : v).trim();

  const pick = mv => KEYS.reduce((o, k) => { if (mv && mv[k] != null) o[k] = JSON.parse(JSON.stringify(mv[k])); return o }, {});
  /* 지난 수업의 대화·큐잉·과제·도전을 한 줄씩 */
  function rows(mv) {
    const out = [], add = (t, text) => { if (txt(text) && !out.some(r => r.t === t && r.text === txt(text))) out.push({ t, text: txt(text) }) };
    Object.keys((mv && mv.coach) || {}).forEach(k => ((mv.coach[k] || {}).log || []).forEach(e => { if (e) add(e.t, (mv.coach[k].n ? mv.coach[k].n + ' · ' : '') + e.text + (e.r ? ' · ' + e.r : '')) }));
    Object.keys((mv && mv.memo) || {}).forEach(k => { const m = mv.memo[k] || {}; add('hw', m.hw); add('res', m.res) });
    ((mv && mv.talk) || []).forEach(t => add('talk', t && t.text));
    if (Array.isArray(mv && mv.hw)) mv.hw.forEach(h => add('hw', h));
    if (mv && mv.next && txt(mv.next.name)) add('res', '다음 예고 · ' + [mv.next.name, mv.next.goal].map(txt).filter(Boolean).join(' '));
    return out;
  }
  /* 몇 번째 에피소드: 지난 수업에 적은 번호 + 1, 없으면 지난 수업 수 + 1. 직접 고치면 그 번호를 저장해요 */
  function epNo(past) {
    const hit = (past || []).find(l => l.mv && l.mv.ep && l.mv.ep.no);
    return hit ? hit.mv.ep.no + 1 : (past || []).length + 1;
  }
  const lastHw = past => { for (const l of past || []) { const list = rows(l.mv).filter(r => r.t === 'hw'); if (list.length) return list.map(r => r.text).slice(0, 5) } return [] };
  const planText = mv => (mv && mv.next && txt(mv.next.name) ? [mv.next.name, mv.next.goal].map(txt).filter(Boolean).join(' ') : '');
  /* 예고한 도전은 최근 3일치 (같은 말은 한 번만) */
  function lastPlan(past) {
    const out = [];
    for (const l of past || []) { const t = planText(l.mv); if (t && !out.some(x => x.text === t)) out.push({ day: l.day, text: t }); if (out.length === 3) break }
    return out;
  }
  /* 오늘 낸 과제: 위의 과제부여 + 종목 카드의 과제생성 */
  const hwOf = coach => Object.values(coach || {}).flatMap(c => (c.log || []).filter(e => e.t === 'hw').map(e => (c.n ? c.n + ' · ' : '') + e.text));
  function opening(nt) {
    const seen = [nt.face && nt.face !== '보통' && nt.face !== '밝음' ? '표정이 ' + nt.face : '', nt.gait && nt.gait !== '보통' && nt.gait !== '가벼움' ? '걸음걸이가 ' + nt.gait : ''].filter(Boolean).join(', ');
    return '오늘 기분은 어떠세요? ' + (seen ? seen + ' 쪽으로 보이는데, 무슨 일 있으셨나요?' : '표정이랑 걸음걸이 좀 볼게요.');
  }
  /* 다음 과제 = 다음 시간까지 해 와서 검사할 것. 도전 이야기는 넣지 않아요 */
  const closing = hw => (hw.length ? '다음 시간까지 ' + hw.join(', ') + ' 해 오세요. 오시면 확인할게요.' : '다음 시간까지 해 올 과제를 정해 볼까요?');
  const api = { pick, rows, hwOf, epNo, lastHw, lastPlan, opening, closing, RESULT, HW };
  if (typeof module !== 'undefined') { module.exports = api; return; }

  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const md = d => Number(String(d).slice(5, 7)) + '/' + Number(String(d).slice(8, 10));
  const chip = (k, v, label, on) => `<button type="button" class="nt-chip${on ? ' on' : ''}" data-nt="${k}" data-v="${esc(v)}" aria-pressed="${on}">${esc(label)}</button>`;
  const no = st => (st.nt.ep && st.nt.ep.no) || epNo(st.prevL);
  const todayHw = st => hwOf(st.coach);

  function top(st) {
    const nt = st.nt, sum = [nt.mood && '기분 ' + nt.mood, nt.face && '표정 ' + nt.face, nt.gait && '걸음 ' + nt.gait, nt.cond && '컨디션 ' + (COND.find(c => c[0] === nt.cond) || [0, ''])[1]].filter(Boolean).join(' · ');
    const ep = `<div class="nt-ep"><button type="button" class="nt-no" data-nt="noOpen" aria-expanded="${!!st.noOpen}" aria-label="몇 번째인지 수정">${no(st)}번째 ✎</button><b>에피소드 :</b><input class="cp-hw" data-ni="ep" maxlength="40" placeholder="이름" aria-label="에피소드 이름" value="${esc(nt.ep && nt.ep.name)}"></div>`
      + (st.noOpen ? `<div class="nt-ep"><button type="button" class="nt-chip" data-nt="no" data-v="-1" aria-label="하나 줄이기">−</button><input class="cp-hw nt-num" data-ni="no" type="number" inputmode="numeric" min="1" aria-label="몇 번째" value="${no(st)}"><button type="button" class="nt-chip" data-nt="no" data-v="1" aria-label="하나 늘리기">+</button><button type="button" class="nt-chip on" data-nt="noOpen">확인</button></div>` : '');
    const open = st.noteOpen;
    const cond = `<div class="nt-box purple"><button type="button" class="nt-fold" data-nt="fold" aria-expanded="${open}"><span>${esc(!open && sum ? sum : '오늘 컨디션')}</span><span aria-hidden="true">${open ? '▲' : '▼'}</span></button>`
      + (open ? FEEL.map(([k, label, opts]) => `<div class="nt-row"><b>${label}</b>${opts.map(o => chip(k, o, o, nt[k] === o)).join('')}</div>`).join('')
        + `<div class="nt-row"><b>컨디션</b>${COND.map(([v, t]) => chip('cond', v, t, nt.cond === v)).join('')}</div><p class="nt-say">“${esc(opening(nt))}”</p><input class="cp-hw" data-ni="reply" maxlength="60" placeholder="회원 대답" aria-label="회원 대답" value="${esc(nt.condMemo)}">` : '') + '</div>';
    const hist = (st.prevL || []).map((l, i) => ({ l, i, r: rows(l.mv) })).filter(x => x.r.length).slice(0, 5);
    const past = `<button type="button" class="nt-past" data-nt="past" aria-expanded="${!!st.pastOpen}">지난 대화 · 큐잉 · 과제 · 도전 ${st.pastOpen ? '▲' : '▼'}</button>`
      + (st.pastOpen ? '<div class="nt-box">' + (hist.length ? hist.map(({ l, r }) => `<b>${md(l.day)}${l.mv.ep && l.mv.ep.no ? ' · ' + l.mv.ep.no + '번째 에피소드' + (l.mv.ep.name ? ' : ' + esc(l.mv.ep.name) : '') : ''}</b>` + r.map(q => `<span class="nt-line ${q.t}"><b>${KIND[q.t] || ''}</b> ${esc(q.text)}</span>`).join('')).join('') : '<span>지난 기록이 없어요</span>') + '</div>' : '');
    const adds = `<div class="nt-add">${[['talk', '대화'], ['hw', '과제부여'], ['res', '도전관리']].map(([t, l]) => `<button type="button" class="${t}" data-new="-1|${t}">+ ${l}</button>`).join('')}</div>`;
    return ep + cond + past + adds;
  }
  /* 과제부여·도전관리를 눌렀을 때 뜨는 지난 목록 */
  function prevList(st) {
    const t = st.form && st.form.id === '_task' ? st.form.t : '';
    if (t !== 'hw' && t !== 'res') return '';
    const list = t === 'hw' ? lastHw(st.prevL).map(text => ({ text })) : lastPlan(st.prevL), marks = st.nt.check || {};
    if (!list.length) return '';
    return `<div class="nt-box dash"><b>${t === 'hw' ? '지난번에 내 준 과제' : '지난번에 예고한 도전'}</b>` + list.map(({ day, text: x }, i) => `<div class="nt-prev"><span>${day ? md(day) + ' · ' : ''}${esc(x)}</span><span>${(t === 'hw' ? HW : RESULT).map(m => chip('mark', t + '|' + i + '|' + m, m, marks[x] === m)).join('')}</span></div>`).join('') + '</div>';
  }
  function bottom(st) {
    const r = st.nt.out && st.nt.out.chRes;
    return `<div class="nt-box green"><b>오늘 도전 결과</b><div class="nt-row">${RESULT.map(v => chip('res', v, v, r === v)).join('')}</div>`
      + `<b>다음 도전 예고</b><input class="cp-hw" data-ni="next" maxlength="30" placeholder="예: 벤치 42.5kg 8회" aria-label="다음 도전 예고" value="${esc(st.nt.next && st.nt.next.name)}"></div>`
      + `<div class="nt-box pink"><b>다음 과제 (다음 시간에 검사)</b>${todayHw(st).map(t => `<span class="nt-line hw">${esc(t)}</span>`).join('')}<div class="nt-ep"><input class="cp-hw" data-ni="hw" maxlength="60" placeholder="예: 벽 밀기 2세트" aria-label="다음 과제" value="${esc(st.hwDraft)}"><button type="button" class="nt-chip" data-nt="hwadd">넣기</button></div><p class="nt-say">“${esc(closing(todayHw(st)))}”</p></div>`;
  }
  /* ctx: { save(), draw(), addHw(text) } */
  function bind(host, st, ctx) {
    host.querySelectorAll('[data-nt]').forEach(b => b.onclick = () => {
      const k = b.dataset.nt, v = b.dataset.v, nt = st.nt;
      if (k === 'fold') { st.noteOpen = !st.noteOpen; return ctx.draw() }
      if (k === 'past') { st.pastOpen = !st.pastOpen; return ctx.draw() }
      if (k === 'noOpen') { st.noOpen = !st.noOpen; return ctx.draw() }
      if (k === 'hwadd') { const t = txt(st.hwDraft); if (!t) return; st.hwDraft = ''; if (!todayHw(st).includes(t)) ctx.addHw(t); return ctx.draw() }
      if (k === 'no') nt.ep = Object.assign({}, nt.ep, { no: Math.max(1, no(st) + Number(v)) });
      else if (k === 'res') nt.out = Object.assign({}, nt.out, { chRes: nt.out && nt.out.chRes === v ? '' : v });
      else if (k === 'mark') {
        const [t, i, m] = v.split('|'), x = (t === 'hw' ? lastHw(st.prevL) : lastPlan(st.prevL).map(y => y.text))[+i]; if (x == null) return;
        const marks = Object.assign({}, nt.check), was = marks[x] === m;
        if (was) delete marks[x]; else marks[x] = m;
        nt.check = marks;
        if (t === 'res') nt.out = Object.assign({}, nt.out, { chRes: was ? '' : m });
        if (m === '다시 내기' && !was && !todayHw(st).includes(x)) ctx.addHw(x);
      } else nt[k] = nt[k] === v ? null : v;
      ctx.save(); ctx.draw();
    });
    host.querySelectorAll('[data-ni]').forEach(e => e.oninput = () => {
      const k = e.dataset.ni, nt = st.nt;
      if (k === 'hw') { st.hwDraft = e.value; return }
      if (k === 'reply') nt.condMemo = e.value;
      else if (k === 'ep') nt.ep = Object.assign({ no: no(st) }, nt.ep, { name: e.value });
      else if (k === 'no') { const n = parseInt(e.value, 10); if (!(n >= 1)) return; nt.ep = Object.assign({}, nt.ep, { no: n }); const t = host.querySelector('.nt-no'); if (t) t.textContent = n + '번째 ✎' }
      else if (k === 'next') { nt.next = Object.assign({ goal: '' }, nt.next, { name: e.value }) }
      ctx.save(true);
    });
  }
  root.TS_NOTE = Object.assign(api, { top, prevList, bottom, bind });
})(typeof window !== 'undefined' ? window : globalThis);
