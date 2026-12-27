/* 동명이인 예방: 4주 넘게 쉰 회원은 노트를 열 때 한 번 묻고, 아니면 이 수업만 임시 회원으로 옮겨요.
   서버 함수는 wlp-schema-31.sql (wlp_lesson_move) · 32 (wlp_lesson_reassign). 필요: 전역 sb, toast, TD(), tdLoad, tdEsc */
(function (root) {
  'use strict';
  const GAP = 28;
  const days = (a, b) => Math.round((Date.parse(String(b).slice(0, 10)) - Date.parse(String(a).slice(0, 10))) / 864e5);
  /* 마지막 수업일이 4주 안이면 묻지 않아요. 기록이 없으면 물어요 */
  const needsAsk = (last, day) => !last || days(last, day) > GAP;
  const title = (name, last, day) => (last ? Math.floor(days(last, day) / 7) + '주 만에 수업하는 회원이에요. ' : '4주 안에 수업 기록이 없어요. ') + name + ' 님 맞나요?';
  /* 옮길 회원 후보: 지금 회원은 빼고, 적은 글자가 이름에 들어 있는 사람. 정식 회원 먼저 */
  const pick = (people, curId, q) => { const k = String(q || '').replace(/\s+/g, ''); return people.filter(x => x.id !== curId && x.name.replace(/\s+/g, '').includes(k)).sort((a, b) => (a.temp ? 1 : 0) - (b.temp ? 1 : 0) || a.name.localeCompare(b.name, 'ko')).slice(0, 8) };
  if (typeof module !== 'undefined') { module.exports = { needsAsk, title, pick }; return; }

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

  const missing = e => e.code === 'PGRST202' || /schema cache|could not find/i.test(e.message);
  async function moved(it, p, name, after) {
    try {   // 룬PT 수업표의 같은 칸도 새 이름으로 (실패해도 수업 일지는 이미 옮겨졌어요)
      const [T, s] = await Promise.all([import('./lib/tpdoc.mjs?v=47'), sb.auth.getSession()]);
      await T.renameItem(sb, s.data.session.user.id, String(it.day).slice(0, 10), tdHm(it.start_min), p.name, name);
    } catch (e) { toast('룬PT 수업표의 이름은 바꾸지 못했어요') }
    remember(it.id); close(); window.dispatchEvent(new Event('ts-moved'));
    const o = TD(); o.loaded = false; await tdLoad(); if (typeof render === 'function') render();
    if (after) after();
  }

  /* 회원 바꾸기: 이 수업만 다른 회원(또는 새 임시 이름)에게 옮겨요. 옮긴 뒤 after() */
  async function rename(it, p, after) {
    let people = [];
    try { const r = await sb.from('wlp_people').select('id,name,temp').eq('owner_id', it.staff_id).is('merged_into', null); if (!r.error) people = r.data || [] } catch (e) { /* 목록을 못 읽어도 임시 이름으로는 옮길 수 있어요 */ }
    const rows = q => pick(people, p.id, q).map(x => '<button type="button" class="cp-b" data-w="to" data-id="' + tdEsc(x.id) + '">' + tdEsc(x.name) + (x.temp ? ' · 임시' : '') + '</button>').join('') || '<p class="cp-s">맞는 회원이 없어요</p>';
    const first = () => {
      show('<h2>회원 바꾸기</h2><p class="cp-s">이 수업에 적은 내용만 옮겨요. ' + tdEsc(p.name) + ' 님의 다른 기록은 그대로예요.</p>'
        + '<input id="who-q" type="search" autocomplete="off" placeholder="회원 이름 검색" aria-label="회원 이름 검색" style="width:100%;min-height:48px;font-size:17px"><div id="who-list">' + rows('') + '</div>'
        + '<label class="cp-s">새 임시 이름<input id="who-nm" maxlength="40" style="width:100%;min-height:48px;font-size:17px"></label>'
        + '<button type="button" class="cp-b" data-w="save">임시로 저장</button><button type="button" class="cp-b cp-back" data-w="x">닫기</button>', on);
      host.querySelector('#who-q').addEventListener('input', e => { host.querySelector('#who-list').innerHTML = rows(e.target.value) });
    };
    let to = null;
    const on = async (w, b) => {
      if (w === 'x') return close();
      if (w === 'back') return first();
      if (w === 'to') {
        to = people.find(x => x.id === b.dataset.id); if (!to) return;
        return show('<h2>' + tdEsc(p.name) + ' → ' + tdEsc(to.name) + '</h2><p class="cp-s">' + Number(String(it.day).slice(5, 7)) + '월 ' + Number(String(it.day).slice(8, 10)) + '일 ' + tdHm(it.start_min) + ' 수업을 옮겨요. 서명한 수업이면 차감 1회도 같이 옮겨 가요.</p>'
          + '<button type="button" class="cp-b pri" data-w="go">옮기기</button><button type="button" class="cp-b" data-w="back">뒤로</button>', on);
      }
      if (w === 'go') {
        b.disabled = true;
        const r = await sb.rpc('wlp_lesson_reassign', { p_schedule: it.id, p_person: to.id });
        if (r.error) { b.disabled = false; return toast(missing(r.error) ? '서버 설정(SQL 32)을 먼저 실행해 주세요' : r.error.message.slice(0, 60)) }
        const left = (n, x) => (x && x.left != null ? n + ' 잔여 ' + x.left + '회' : ''), d = r.data || {};
        toast([left(p.name, d.from), left(to.name, d.to)].filter(Boolean).join(' · ') || to.name + ' 님에게 옮겼어요');
        return moved(it, p, to.name, after);
      }
      const name = host.querySelector('#who-nm').value.trim();
      if (!name) return toast('이름을 써 주세요');
      b.disabled = true;
      const r = await sb.rpc('wlp_lesson_move', { p_schedule: it.id, p_name: name });
      if (r.error) { b.disabled = false; return toast(missing(r.error) ? '서버 설정(SQL 31)을 먼저 실행해 주세요' : /정식 회원이 있어요/.test(r.error.message) ? '위 목록에서 그 회원을 골라 주세요' : r.error.message.slice(0, 60)) }
      toast(name + ' 임시 회원으로 옮겼어요');
      return moved(it, p, name, after);
    };
    first();
  }
  root.TS_WHO = { ask, rename, needsAsk, pick };
})(typeof window !== 'undefined' ? window : globalThis);
