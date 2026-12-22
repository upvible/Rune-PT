/* 밀린 서명 다시 받기: 첫 화면의 "밀린 서명" 버튼과 목록. 고르는 규칙은 sign-core.js 의 backlog
   필요: sign-core.js(WLP_SIGN) · complete.js(WLP_COMPLETE) · 전역 sb, toast */
(function () {
  'use strict';
  const DAYS = 31;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const PEN = '<svg class="cpi" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  const hm = m => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const label = d => { const x = new Date(String(d).slice(0, 10) + 'T00:00:00Z'); return (x.getUTCMonth() + 1) + '/' + x.getUTCDate() + ' (' + '일월화수목금토'[x.getUTCDay()] + ')' };
  let uid = null, list = [], host = null, btn = null;

  async function load(me) {   // → [{it, p}] 최근 것부터
    const now = new Date(Date.now() + 9 * 3600e3), today = now.toISOString().slice(0, 10);
    const from = new Date(now.getTime() - DAYS * 864e5).toISOString().slice(0, 10);
    const [a, b, c] = await Promise.all([
      sb.from('wlp_schedule').select('*').eq('staff_id', me).eq('kind', 'PT').gte('day', from).lte('day', today).order('day', { ascending: false }).limit(1000),
      sb.from('wlp_class_done').select('schedule_id').eq('staff_id', me).gte('class_day', from),
      sb.from('wlp_people').select('*').eq('owner_id', me).is('merged_into', null)]);
    const bad = [a, b, c].find(x => x.error); if (bad) throw bad.error;
    return WLP_SIGN.backlog(a.data, b.data, c.data, { from, today, nowMin: now.getUTCHours() * 60 + now.getUTCMinutes() });
  }
  function drawBtn() {
    if (!btn) return;
    btn.hidden = !list.length;
    btn.innerHTML = PEN + '밀린 서명 <b>' + list.length + '</b>';
  }
  function draw() {
    if (!host) return;
    host.innerHTML = '<div class="cp-in"><h2>밀린 서명 ' + list.length + '건</h2>'
      + list.map(x => '<div class="bl-row"><div><b>' + esc(x.p.name) + '</b><span>' + label(x.it.day) + ' ' + hm(x.it.start_min) + '</span></div><button type="button" class="cp-b pri" data-bl="' + esc(x.it.id) + '">' + PEN + '서명받기</button></div>').join('')
      + '<button type="button" class="cp-b cp-back" data-bl="">닫기</button></div>';
  }
  function close() { if (host) { host.remove(); host = null } }
  function open() {
    close();
    host = document.createElement('div'); host.className = 'cp'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true');
    host.addEventListener('click', e => {
      const b = e.target.closest('[data-bl]'); if (!b) return;
      if (!b.dataset.bl) return close();
      const x = list.find(y => String(y.it.id) === b.dataset.bl);
      if (x) WLP_COMPLETE.sign(x.it, x.p).catch(() => toast('서명창을 열지 못했어요'));
    });
    document.body.append(host); draw();
  }
  async function refresh() {
    if (!uid) return;
    try { list = await load(uid) } catch (e) { return }   // 못 읽으면 직전 목록을 그대로 둬요
    drawBtn(); draw();
  }
  function mount(el, me) {
    uid = me; btn = el; btn.addEventListener('click', open); refresh();
  }
  window.addEventListener('ts-signed', refresh);
  window.WLP_BACKLOG = { mount, refresh, load };
})();
