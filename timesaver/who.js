/* 동명이인 예방: 4주 넘게 쉰 회원은 노트를 열 때 한 번 묻고, 아니면 이 수업만 임시 회원으로 옮겨요.
   서버 함수는 wlp-schema-31.sql (wlp_lesson_move). 필요: 전역 sb, toast, TD(), tdLoad, tdEsc */
(function (root) {
  'use strict';
  const GAP = 28;
  const days = (a, b) => Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5);
  /* 마지막 수업일이 4주 안이면 묻지 않아요. 기록이 없으면 물어요 */
  const needsAsk = (last, day) => !last || days(last, day) > GAP;
  const title = (name, last, day) => (last ? Math.floor(days(last, day) / 7) + '주 만에 수업하는 회원이에요. ' : '4주 안에 수업 기록이 없어요. ') + name + ' 님 맞나요?';
  if (typeof module !== 'undefined') { module.exports = { needsAsk, title }; return; }

  const okList = () => { try { return JSON.parse(localStorage.getItem('wlp-who-ok') || '[]') } catch (e) { return [] } };
  const remember = id => { try { localStorage.setItem('wlp-who-ok', JSON.stringify(okList().concat(String(id)).slice(-200))) } catch (e) { /* 다음에 한 번 더 물어요 */ } };
  let host = null;
  const close = () => { if (host) { host.remove(); host = null } };
  function show(html, on) {
    close();
    host = document.createElement('div'); host.className = 'cp'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true');
    host.innerHTML = '<div class="cp-in">' + html + '</div>';
    host.addEventListener('click', e => { const b = e.target.closest('[data-w]'); if (b) on(b.dataset.w, b) });
    document.body.append(host);
  }

  /* 노트를 열기 전에. 물을 필요가 없거나 못 읽으면 바로 go() */
  async function ask(it, p, go, moved) {
    const o = TD();
    if (!sb || !p || p.temp || it.status !== '예정' || (o.signed && o.signed.has(String(it.id))) || okList().includes(String(it.id))) return go();
    const day = String(it.day).slice(0, 10);
    let last = null;
    try {
      const r = await sb.from('wlp_lessons').select('day').eq('person_id', p.id).neq('status', '취소').neq('schedule_id', it.id).lt('day', day).order('day', { ascending: false }).limit(1);
      if (r.error) return go();
      last = r.data && r.data[0] && r.data[0].day;
    } catch (e) { return go() }
    if (!needsAsk(last, day)) return go();
    const left = o.remain && o.remain[p.id] != null ? o.remain[p.id] : p.pass_left;
    show('<h2>' + tdEsc(title(p.name, last, day)) + '</h2><p class="cp-s">' + (last ? '마지막 수업 ' + Number(last.slice(5, 7)) + '월 ' + Number(last.slice(8, 10)) + '일' : '지난 수업 없음') + (left != null ? ' · 잔여 ' + left + '회' : '') + '</p>'
      + '<button type="button" class="cp-b pri" data-w="yes">맞아요</button><button type="button" class="cp-b" data-w="no">아니에요 · 임시 기록</button><button type="button" class="cp-b cp-back" data-w="x">닫기</button>', w => {
        close();
        if (w === 'yes') { remember(it.id); go() }
        if (w === 'no') rename(it, p, moved || go);
      });
  }

  /* 이름 바꾸기: 이 수업만 임시 회원으로 옮겨요. 옮긴 뒤 after() */
  function rename(it, p, after) {
    show('<h2>임시 회원으로 옮기기</h2><p class="cp-s">이 수업에 적은 내용도 함께 옮겨요. ' + tdEsc(p.name) + ' 님의 예전 기록은 그대로예요.</p>'
      + '<label class="cp-s">이름<input id="who-nm" maxlength="40" value="' + tdEsc(p.temp ? p.name : '') + '" style="width:100%;min-height:48px;font-size:17px"></label>'
      + '<button type="button" class="cp-b pri" data-w="save">임시로 저장</button><button type="button" class="cp-b cp-back" data-w="x">닫기</button>', async (w, b) => {
        if (w === 'x') return close();
        const name = host.querySelector('#who-nm').value.trim();
        if (!name) return toast('이름을 써 주세요');
        b.disabled = true;
        const r = await sb.rpc('wlp_lesson_move', { p_schedule: it.id, p_name: name });
        if (r.error) { b.disabled = false; return toast(r.error.code === 'PGRST202' || /schema cache|could not find/i.test(r.error.message) ? '서버 설정(SQL 31)을 먼저 실행해 주세요' : r.error.message.slice(0, 60)) }
        try {   // 룬PT 수업표의 같은 칸도 새 이름으로 (실패해도 수업 일지는 이미 옮겨졌어요)
          const [T, s] = await Promise.all([import('./lib/tpdoc.mjs?v=47'), sb.auth.getSession()]);
          await T.renameItem(sb, s.data.session.user.id, String(it.day).slice(0, 10), tdHm(it.start_min), p.name, name);
        } catch (e) { toast('룬PT 수업표의 이름은 바꾸지 못했어요') }
        remember(it.id); close(); window.dispatchEvent(new Event('ts-moved')); toast(name + ' 임시 회원으로 옮겼어요');
        const o = TD(); o.loaded = false; await tdLoad(); if (typeof render === 'function') render();
        if (after) after();
      });
  }
  root.TS_WHO = { ask, rename, needsAsk };
})(typeof window !== 'undefined' ? window : globalThis);
