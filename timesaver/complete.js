/* 타임세이버 첫 화면의 "수업 완료": 과제 3칸 → 회원 서명 → 완료 (wlp/sign.html 과 같은 서버 함수 wlp_complete_class 를 써요)
   필요: today.js(TD, tdPerson) · sign-core.js(WLP_SIGN) · 전역 sb, toast */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const IC = {
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"/>',
    eraser: '<path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/>',
    check: '<path d="M20 6 9 17l-5-5"/>'
  };
  const svg = k => '<svg class="cpi" viewBox="0 0 24 24">' + IC[k] + '</svg>';
  const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const W = 600, H = 300;
  let host = null, draft = {};

  function close() { if (host) { host.remove(); host = null } document.body.classList.add('hm-lock') }
  function mount(html) {
    if (!host) { host = document.createElement('div'); host.className = 'cp'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.append(host) }
    host.innerHTML = html;
  }

  function open(id) {
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    const p = tdPerson(it, o.people, o.les);
    if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    if (it.status === '완료') return toast('이미 완료된 수업이에요');
    if (!WLP_SIGN.canSign(it, p) && !WLP_SIGN.canCollect(it, p)) return toast(it.kind !== 'PT' ? 'OT·서비스 수업은 서명 없이 기록만 해요' : '이미 완료된 수업이에요');
    draft = {};
    const mv = p.note_mode === 'member' && o.les && o.les[it.id] && o.les[it.id].mv;   // 회원중심 노트가 있으면 서명 칸을 노트 내용으로 채워요
    if (mv && typeof WLP_MV !== 'undefined') { const h = WLP_MV.homework(mv); draft = { hw1: h[0] || '', hw2: h[1] || '', hw3: h[2] || '', res: WLP_MV.challengeResult(mv), spe: WLP_MV.special(mv), nx: (mv.next && mv.next.name) || '', ng: (mv.next && mv.next.goal) || '' } }
    hwStep(it, p);
  }

  function hwStep(it, p) {
    const v = k => esc(draft[k] || '');
    mount(`<div class="cp-in"><h2>${esc(p.name)} · ${hm(it.start_min)}</h2>
      <p class="cp-s">오늘 과제</p>
      ${[1, 2, 3].map(i => `<input class="cp-hw" type="text" maxlength="60" placeholder="과제 ${i}" aria-label="과제 ${i}" value="${v('hw' + i)}">`).join('')}
      <p class="cp-s">도전 결과</p>
      <input class="cp-hw" id="cp-res" type="text" maxlength="200" aria-label="도전 결과" value="${v('res')}">
      <p class="cp-s">특이사항</p>
      <input class="cp-hw" id="cp-spe" type="text" maxlength="200" aria-label="특이사항" value="${v('spe')}">
      <p class="cp-s">다음 수업 도전</p>
      <input class="cp-hw" id="cp-nx" type="text" maxlength="60" placeholder="종목" aria-label="다음 수업 도전 종목" value="${v('nx')}">
      <input class="cp-hw" id="cp-ng" type="text" maxlength="120" placeholder="목표" aria-label="다음 수업 도전 목표" value="${v('ng')}">
      <div class="cp-acts"><button type="button" class="cp-b" data-k="no">닫기</button><button type="button" class="cp-b pri" data-k="next">서명하기</button></div></div>`);
    host.querySelector('[data-k=no]').onclick = () => { draft = {}; close() };
    host.querySelector('[data-k=next]').onclick = () => {
      const ins = [...host.querySelectorAll('.cp-hw')].slice(0, 3).map(i => i.value);
      draft = { hw1: ins[0], hw2: ins[1], hw3: ins[2], res: host.querySelector('#cp-res').value, spe: host.querySelector('#cp-spe').value, nx: host.querySelector('#cp-nx').value, ng: host.querySelector('#cp-ng').value };
      const hw = ins.map(x => x.trim()).filter(Boolean);
      const extra = { p_result: draft.res.trim() || null, p_special: draft.spe.trim() || null, p_next: WLP_TODAY.tdJoin(draft.nx, draft.ng) || null };
      padStep(it, p, hw, extra);
    };
  }

  function padStep(it, p, hw, extra) {
    mount(`<div class="cp-in cp-pad"><h2>${esc(p.name)} 회원님</h2>
      <div class="cp-cv"><canvas id="cp-cv" aria-label="서명 칸"></canvas><div class="cp-hint" id="cp-hint">여기에 서명해 주세요</div></div>
      <div class="cp-acts"><button type="button" class="cp-b" data-k="clr">${svg('eraser')}지우기</button><button type="button" class="cp-b" data-k="und">${svg('undo')}한 획 취소</button>
      <button type="button" class="cp-b pri" data-k="ok" disabled>${svg('check')}완료</button></div>
      <button type="button" class="cp-b cp-back" data-k="back">뒤로</button></div>`);
    const cv = host.querySelector('#cp-cv'), ctx = cv.getContext('2d'), ok = host.querySelector('[data-k=ok]');
    let strokes = [], stroke = null, t0 = 0;
    const draw = (c, list, s, lw) => {
      c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#111'; c.fillStyle = '#111'; c.lineWidth = lw;
      list.forEach(st => {
        if (!st.length) return;
        if (st.length === 1) { c.beginPath(); c.arc(st[0][0] * s, st[0][1] * s, lw / 2, 0, Math.PI * 2); c.fill(); return }
        c.beginPath(); c.moveTo(st[0][0] * s, st[0][1] * s);
        for (let i = 1; i < st.length - 1; i++) c.quadraticCurveTo(st[i][0] * s, st[i][1] * s, (st[i][0] + st[i + 1][0]) / 2 * s, (st[i][1] + st[i + 1][1]) / 2 * s);
        const l = st[st.length - 1]; c.lineTo(l[0] * s, l[1] * s); c.stroke();
      });
    };
    const redraw = () => {
      ctx.clearRect(0, 0, cv.width, cv.height);
      const all = stroke ? strokes.concat([stroke]) : strokes;
      draw(ctx, all, cv.width / W, 3 * cv.width / 450);
      host.querySelector('#cp-hint').hidden = all.length > 0; ok.disabled = !strokes.length;
    };
    const fit = () => { const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = Math.round(r.width * d); cv.height = Math.round(r.width / 2 * d); redraw() };
    const pos = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)] };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); if (!strokes.length && !t0) t0 = performance.now(); const q = pos(e); stroke = [[q[0], q[1]]]; redraw() });
    cv.addEventListener('pointermove', e => {
      if (!stroke) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      (evs.length ? evs : [e]).forEach(ev => { const q = pos(ev), l = stroke[stroke.length - 1]; if (Math.abs(q[0] - l[0]) + Math.abs(q[1] - l[1]) >= 2) stroke.push(q) });
      redraw();
    });
    const end = () => { if (!stroke) return; strokes.push(stroke); stroke = null; redraw() };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    host.querySelector('[data-k=clr]').onclick = () => { strokes = []; stroke = null; t0 = 0; redraw() };
    host.querySelector('[data-k=und]').onclick = () => { strokes.pop(); if (!strokes.length) t0 = 0; redraw() };
    host.querySelector('[data-k=back]').onclick = () => hwStep(it, p);
    requestAnimationFrame(fit);
    ok.onclick = () => {
      if (!strokes.length) return toast('먼저 서명해 주세요');
      ok.disabled = true;
      const c = document.createElement('canvas'); c.width = 450; c.height = 225;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 450, 225); draw(x, strokes, 450 / W, 3);
      const ms = Math.round(performance.now() - t0), cnt = strokes.length;
      c.toBlob(blob => send(it, p, hw, blob, cnt, ms, extra).catch(e => { ok.disabled = false; toast('저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 60)) }), 'image/png');
    };
  }

  const deviceId = () => { let d = localStorage.getItem('wlp-device'); if (!d) { d = 'dev-' + Math.random().toString(36).slice(2, 8); localStorage.setItem('wlp-device', d) } return d };

  async function send(it, p, hw, blob, strokes, ms, extra) {
    try { if (window.WLP_ROUTINE) await WLP_ROUTINE.pull(it, p) } catch (e) { /* 룬PT 쪽 최신 운동을 못 가져와도 완료는 진행해요 */ }
    const path = WLP_SIGN.sigPath(it.day, it.id);
    const up = await sb.storage.from('signatures').upload(path, blob, { contentType: 'image/png', upsert: false });   // 서명 파일이 먼저, 수업 기록은 그 다음
    if (up.error && !/already exists|duplicate|409/i.test((up.error.message || '') + (up.error.statusCode || ''))) throw up.error;
    const base = { p_schedule: it.id, p_person: p.id, p_sig_path: path, p_device: deviceId(), p_strokes: strokes, p_ms: ms, p_hw: hw };
    const more = Object.fromEntries(Object.entries(extra || {}).filter(([, v]) => v));
    const pending = !!p.temp;   // 임시 이름이면 서명만 보관하고, 정산 때 회원에 연결해요 (wlp-schema-23.sql)
    let r = await sb.rpc(pending ? 'wlp_complete_class_pending' : 'wlp_complete_class', pending ? base : Object.assign(base, more)), skipped = false;
    if (r.error && !pending && Object.keys(more).length && (r.error.code === 'PGRST202' || /could not find|schema cache/i.test(r.error.message || ''))) {   // 19단계 SQL 실행 전: 예전 방식으로 완료하고 안내만
      r = await sb.rpc('wlp_complete_class', base); skipped = true;
    }
    if (r.error && r.error.code !== 'P0409') throw r.error;
    close(); draft = {};
    if (!pending) it.status = '완료';
    const left = r.data && r.data.remain && r.data.remain.left;
    toast(r.error ? '이미 서명을 받은 수업이에요' : pending ? '서명을 보관했어요 · 정산 때 회원에 연결해요' : skipped ? '완료했어요 · 도전 결과·특이사항은 저장하지 못했어요 (SQL 19단계 필요)' : '수업을 완료했어요' + (left != null ? ' · 잔여 ' + left + '회' : ''));
    const o = TD(); o.loaded = false; if (typeof render === 'function') render();
    if (!r.error && !pending && p.member_id && window.WLP_RUNE) WLP_RUNE.send(it, p).then(x => { if (x === 'ok' || x === 'upd') toast('룬PT 회원 앱으로 루틴을 보냈어요'); else if (x !== 'none') toast('룬PT 회원 앱으로 보내지 못했어요: ' + x); });
  }

  window.WLP_COMPLETE = { open };
})();
