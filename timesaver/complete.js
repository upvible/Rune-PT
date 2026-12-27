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
  let host = null;

  function close() { if (host) { host.remove(); host = null } document.body.classList.add('hm-lock') }
  function mount(html) {
    if (!host) { host = document.createElement('div'); host.className = 'cp'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true'); document.body.append(host) }
    host.innerHTML = html;
  }

  const cut = (t, n) => String(t == null ? '' : t).trim().slice(0, n);
  /* 서명 칸은 화면에 따로 안 보여 줘요: 무브먼트 노트(회원중심)와 루틴 창의 운동별 메모(과제 부여·도전 결과·특이사항)를 모아서 같이 저장해요 */
  function collect(p, mv) {
    const hw = [], res = [], spe = [], nx = [];
    if (p.mv_mode === 'member' && mv && Array.isArray(mv.chal) && typeof WLP_MV !== 'undefined') {
      WLP_MV.homework(mv).forEach(h => hw.push(h)); const r = WLP_MV.challengeResult(mv), s = WLP_MV.special(mv), n = WLP_MV.nextChallenge(mv);
      if (r) res.push(r); if (s) spe.push(s); if (n) nx.push(n);
    }
    Object.keys((mv && mv.memo) || {}).forEach(k => {
      const m = mv.memo[k] || {}, n = m.n ? m.n + ' · ' : '';
      if (m.hw) hw.push(cut(n + m.hw, 60)); if (m.res) res.push(cut(n + m.res, 200)); if (m.sp) spe.push(cut(n + m.sp, 200)); if (m.next) nx.push(cut(m.next, 60));
    });
    const nxt = cut(mv && mv.next && mv.next.name, 60); if (nxt && !nx.some(v => v.startsWith(nxt))) nx.push(nxt);   // 한 장 노트의 다음 도전
    if (typeof WLP_MV !== 'undefined') WLP_MV.coachRows(mv).forEach(q => {   // 루틴 창의 과제·도전 결과 박스
      const n = q.name ? q.name + ' · ' : '';
      if (q.t === 'hw') hw.push(cut(n + q.text, 60)); else if (q.t === 'res') res.push(cut(n + q.text + (q.r ? ' · ' + q.r : ''), 200));
    });
    return { hw: [...new Set(hw)].slice(0, 3), extra: { p_result: cut(res.join(' · '), 200) || null, p_special: cut(spe.join(' · '), 200) || null, p_next: cut(nx.join(' / '), 120) || null } };
  }

  async function sign(it, p) {   // 지난 수업(밀린 서명)도 같은 서명창을 써요
    let mv = null;
    try { const r = await sb.from('wlp_lessons').select('mv').eq('schedule_id', it.id).maybeSingle(); if (r.data) mv = r.data.mv } catch (e) { /* 메모 없이 서명만 받아요 */ }
    const c = collect(p, mv);
    padStep(it, p, c.hw, c.extra);
  }
  const clockText = () => {
    const d = new Date(), two = v => String(v).padStart(2, '0');
    return { day: (d.getMonth() + 1) + '월 ' + d.getDate() + '일 (' + '일월화수목금토'[d.getDay()] + ')', time: two(d.getHours()) + ':' + two(d.getMinutes()) + ':' + two(d.getSeconds()) };
  };
  const lessonText = it => { const x = new Date(String(it.day).slice(0, 10) + 'T00:00:00Z'); return (x.getUTCMonth() + 1) + '월 ' + x.getUTCDate() + '일 (' + '일월화수목금토'[x.getUTCDay()] + ') ' + hm(it.start_min) + ' 수업' };

  async function open(id) {
    const o = TD(), it = o.items.find(x => String(x.id) === String(id)); if (!it) return;
    const p = tdPerson(it, o.people, o.les);
    if (!p) return toast('회원 카드를 먼저 연결해 주세요');
    if (it.status === '완료') return toast('이미 완료된 수업이에요');
    if (!WLP_SIGN.canSign(it, p) && !WLP_SIGN.canCollect(it, p)) return toast(it.kind !== 'PT' ? 'OT·서비스 수업은 서명 없이 기록만 해요' : '이미 완료된 수업이에요');
    let mv = o.les && o.les[it.id] && o.les[it.id].mv;
    try { const r = await sb.from('wlp_lessons').select('mv').eq('schedule_id', it.id).maybeSingle(); if (r.data) mv = r.data.mv } catch (e) { /* 못 읽으면 불러 둔 내용으로 해요 */ }
    const c = collect(p, mv);
    padStep(it, p, c.hw, c.extra);
  }

  function padStep(it, p, hw, extra) {
    mount(`<div class="cp-in cp-pad"><div class="cp-clock"><svg class="cpi" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg><div><span id="cp-day"></span><time id="cp-time"></time></div></div>
      <div><h2>${esc(p.name)} 회원님</h2><p class="cp-s">${lessonText(it)}</p></div>
      <div class="cp-cv"><canvas id="cp-cv" aria-label="서명 칸"></canvas><div class="cp-hint" id="cp-hint">여기에 서명해 주세요</div></div>
      <div class="cp-acts"><button type="button" class="cp-b" data-k="clr">${svg('eraser')}지우기</button><button type="button" class="cp-b" data-k="und">${svg('undo')}한 획 취소</button>
      <button type="button" class="cp-b pri" data-k="ok" disabled>${svg('check')}완료</button></div>
      <button type="button" class="cp-b cp-back" data-k="back">닫기</button></div>`);
    const cv = host.querySelector('#cp-cv'), ctx = cv.getContext('2d'), ok = host.querySelector('[data-k=ok]');
    let strokes = [], stroke = null, t0 = 0;
    const tick = () => { const t = clockText(), a = host && host.querySelector('#cp-day'); if (!a || !cv.isConnected) return clearInterval(timer); a.textContent = t.day; host.querySelector('#cp-time').textContent = t.time };
    const timer = setInterval(tick, 500); tick();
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
    host.querySelector('[data-k=back]').onclick = () => close();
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
    close();
    if (!pending) it.status = '완료';
    const left = r.data && r.data.remain && r.data.remain.left;
    toast(r.error ? '이미 서명을 받은 수업이에요' : pending ? '서명을 보관했어요 · 정산 때 회원에 연결해요' : skipped ? '완료했어요 · 도전 결과·특이사항은 저장하지 못했어요 (SQL 19단계 필요)' : '수업을 완료했어요' + (left != null ? ' · 잔여 ' + left + '회' : ''));
    const o = TD(); o.loaded = false; if (typeof render === 'function') render();
    window.dispatchEvent(new Event('ts-signed'));
    if (!r.error && !pending && p.member_id && window.WLP_RUNE) WLP_RUNE.send(it, p).then(x => { if (x === 'ok' || x === 'upd') toast('룬PT 회원 앱으로 루틴을 보냈어요'); else if (x !== 'none') toast('룬PT 회원 앱으로 보내지 못했어요: ' + x); });
  }

  window.WLP_COMPLETE = { open, sign };
})();
