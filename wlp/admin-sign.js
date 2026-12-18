/* 룬PT 관리자 화면 "서명받기": 수업 항목 → 스케줄 칸·회원 카드 찾기(wlp_schedule_for_plan) → 서명판 → 서명 저장
   정식 회원은 바로 수업 완료(wlp_complete_class), 임시 카드는 서명만 보관(wlp_complete_class_pending, 정산 때 연결).
   필요: sign-core.js(WLP_SIGN) · 전역 sb, toast. 서명판 그리는 방식은 timesaver/complete.js 와 같아요. */
(function () {
  'use strict';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const W = 600, H = 300;
  let host = null, busy = false;
  const CSS = `.asg{position:fixed;inset:0;z-index:95;background:rgba(0,0,0,.55);display:flex;align-items:flex-end;justify-content:center}
.asg-in{width:100%;max-width:520px;background:var(--bg,#fff);color:inherit;border-radius:18px 18px 0 0;padding:16px 16px calc(16px + env(safe-area-inset-bottom,0px))}
.asg h2{font-size:17px;margin:0 0 10px}.asg canvas{width:100%;aspect-ratio:2/1;border:1px dashed #8886;border-radius:12px;background:#fff;touch-action:none;display:block}
.asg-cv{position:relative}.asg-h{position:absolute;inset:0;display:grid;place-items:center;color:#9a9a9a;pointer-events:none}.asg-h[hidden]{display:none}
.asg-a{display:flex;gap:8px;margin-top:10px}.asg-b{flex:1;min-height:48px;border-radius:10px;border:1px solid #8886;background:transparent;color:inherit;font:600 14px inherit;font-family:inherit;display:inline-flex;align-items:center;justify-content:center;gap:6px}
.asg-b.pri{background:#171717;color:#fff;border-color:#171717}.asg-b:disabled{opacity:.4}.asg svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}`;
  const svg = p => '<svg viewBox="0 0 24 24">' + p + '</svg>';
  const ICO = { undo: svg('<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>'), check: svg('<path d="M20 6 9 17l-5-5"/>') };
  const startMin = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null };
  const deviceId = () => { let d = localStorage.getItem('wlp-device'); if (!d) { d = 'dev-' + Math.random().toString(36).slice(2, 8); localStorage.setItem('wlp-device', d) } return d };
  function close() { if (host) { host.remove(); host = null } }

  /* 서명판: 획 목록을 모아서 PNG 로 내보내요 */
  function pad(name, onDone) {
    close();
    if (!document.getElementById('asg-css')) { const st = document.createElement('style'); st.id = 'asg-css'; st.textContent = CSS; document.head.append(st) }
    host = document.createElement('div'); host.className = 'asg'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true');
    host.innerHTML = `<div class="asg-in"><h2>${esc(name)} 회원님</h2><div class="asg-cv"><canvas id="asg-cv" aria-label="서명 칸"></canvas><div class="asg-h" id="asg-h">여기에 서명해 주세요</div></div>
      <div class="asg-a"><button type="button" class="asg-b" data-k="no">닫기</button><button type="button" class="asg-b" data-k="und">${ICO.undo}한 획 취소</button><button type="button" class="asg-b pri" data-k="ok" disabled>${ICO.check}완료</button></div></div>`;
    document.body.append(host);
    const cv = host.querySelector('#asg-cv'), ctx = cv.getContext('2d'), ok = host.querySelector('[data-k=ok]');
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
    const redraw = () => { ctx.clearRect(0, 0, cv.width, cv.height); const all = stroke ? strokes.concat([stroke]) : strokes; draw(ctx, all, cv.width / W, 3 * cv.width / 450); host.querySelector('#asg-h').hidden = all.length > 0; ok.disabled = !strokes.length || busy };
    const fit = () => { const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1; cv.width = Math.round(r.width * d); cv.height = Math.round(r.width / 2 * d); redraw() };
    const pos = e => { const r = cv.getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * W), Math.round((e.clientY - r.top) / r.height * H)] };
    cv.addEventListener('pointerdown', e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); if (!strokes.length && !t0) t0 = performance.now(); const q = pos(e); stroke = [[q[0], q[1]]]; redraw() });
    cv.addEventListener('pointermove', e => { if (!stroke) return; const q = pos(e), l = stroke[stroke.length - 1]; if (Math.abs(q[0] - l[0]) + Math.abs(q[1] - l[1]) >= 2) stroke.push(q); redraw() });
    const end = () => { if (!stroke) return; strokes.push(stroke); stroke = null; redraw() };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    host.querySelector('[data-k=no]').onclick = close;
    host.querySelector('[data-k=und]').onclick = () => { strokes.pop(); if (!strokes.length) t0 = 0; redraw() };
    ok.onclick = () => {
      if (!strokes.length) return;
      ok.disabled = true;
      const c = document.createElement('canvas'); c.width = 450; c.height = 225;
      const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 450, 225); draw(x, strokes, 450 / W, 3);
      const ms = Math.round(performance.now() - t0), cnt = strokes.length;
      c.toBlob(blob => onDone(blob, cnt, ms).catch(e => { ok.disabled = false; toast('저장하지 못했어요: ' + String((e && e.message) || e).slice(0, 60)) }), 'image/png');
    };
    requestAnimationFrame(fit);
  }

  /* it: 관리자 화면의 수업 항목(id, time, name, mid) · day: 'YYYY-MM-DD' · 반환: 'done'|'pending'|null */
  async function open(it, day) {
    if (!it || busy) return null;
    if (typeof sb === 'undefined' || !sb) { toast('로그인한 뒤에 서명받을 수 있어요'); return null }
    if (it.sg) { toast('이미 서명받은 수업이에요'); return null }
    const sm = startMin(it.time), nm = String(it.name || '').trim();
    if (sm == null || !nm) { toast('회원 이름과 시간이 있어야 서명받을 수 있어요'); return null }
    busy = true;
    try {
      const r0 = await sb.rpc('wlp_schedule_for_plan', { p_plan: String(it.id), p_day: day, p_start: sm, p_name: nm, p_mid: it.mid ? String(it.mid) : null });
      if (r0.error) { toast(/wlp_schedule_for_plan|schema cache/i.test(r0.error.message) ? '서버 설정(SQL 25)을 먼저 실행해 주세요' : '준비하지 못했어요: ' + r0.error.message.slice(0, 50)); busy = false; return null }
      const sch = r0.data, pending = !!sch.temp, path = WLP_SIGN.sigPath(day, sch.schedule_id);
      return await new Promise(res => {
        busy = false;
        pad(nm, async (blob, strokes, ms) => {
          busy = true;
          try {
            const up = await sb.storage.from('signatures').upload(path, blob, { contentType: 'image/png', upsert: false });   // 서명 파일이 먼저, 수업 기록은 그 다음
            if (up.error && !/already exists|duplicate|409/i.test((up.error.message || '') + (up.error.statusCode || ''))) throw up.error;
            const r = await sb.rpc(pending ? 'wlp_complete_class_pending' : 'wlp_complete_class', { p_schedule: sch.schedule_id, p_person: sch.person_id, p_sig_path: path, p_device: deviceId(), p_strokes: strokes, p_ms: ms, p_hw: [] });
            if (r.error && r.error.code !== 'P0409') throw r.error;
            close(); it.sg = pending ? 'pending' : 'done';
            const left = r.data && r.data.remain && r.data.remain.left;
            toast(r.error ? '이미 서명받은 수업이에요' : pending ? '서명을 보관했어요 · 정산 때 회원에 연결해요' : '서명받았어요' + (left != null ? ' · 잔여 ' + left + '회' : ''));
            res(it.sg);
          } finally { busy = false }
        });
      });
    } catch (e) { busy = false; toast('서명받지 못했어요: ' + String((e && e.message) || e).slice(0, 60)); return null }
  }
  window.WLP_ASIGN = { open, _startMin: startMin };
})();
