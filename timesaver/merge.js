/* 회원 합치기 창 (회원 탭). 서버 함수는 wlp-schema-33.sql. 필요: 전역 sb, toast · routine-core.js(저장 문장 합치기) */
(function (root) {
  'use strict';
  const nm = s => String(s || '').replace(/\s+/g, '');
  /* 임시 카드와 이름이 겹치는 정식 PT 카드가 딱 하나면 그 카드를 권해요 */
  function suggest(people, p) {
    if (!p.temp || p.kind === 'OT' || nm(p.name).length < 2) return null;
    const l = people.filter(q => q.id !== p.id && !q.temp && q.kind !== 'OT' && (nm(q.name).includes(nm(p.name)) || nm(p.name).includes(nm(q.name))));
    return l.length === 1 ? l[0] : null;
  }
  /* 저장 문장(큐잉·과제·도전과제) 합치기: 남는 카드 것이 먼저, 빈칸만 채워요 */
  function mergeLib(C, to, from) {
    const a = C.fix(to), b = C.fix(from);
    const join = (x, y, n) => x.concat(y.filter(v => !x.includes(v))).slice(0, n);
    Object.keys(a.cue).forEach(k => { a.cue[k] = join(a.cue[k], b.cue[k], C.CAP.cue) });
    a.hw = join(a.hw, b.hw, C.CAP.hw); a.ch = join(a.ch, b.ch, C.CAP.ch); return a;
  }
  if (typeof module !== 'undefined') { module.exports = { suggest, mergeLib }; return; }

  const E = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const missing = e => e.code === 'PGRST202' || /schema cache|could not find/i.test(e.message);
  const fail = e => toast(missing(e) ? '서버 설정(SQL 33)을 먼저 실행해 주세요' : String(e.message).slice(0, 60));
  let host = null;
  const close = () => { if (host) { host.remove(); host = null } };
  function show(html, on) {
    close();
    host = document.createElement('div'); host.className = 'cp'; host.setAttribute('role', 'dialog'); host.setAttribute('aria-modal', 'true');
    host.innerHTML = '<div class="cp-in">' + html + '</div>';
    host.addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) on(b.dataset.g, b) });
    document.body.append(host);
  }

  async function carryLib(uid, from, to) {   // 실패해도 합치기는 이미 끝났어요
    try {
      const get = async id => { const r = await sb.from('app_state').select('data').eq('owner_id', uid).eq('key', 'tslib:' + id).maybeSingle(); if (r.error) throw r.error; return r.data && r.data.data };
      const a = await get(from); if (!a) return;
      const data = mergeLib(root.WLP_RTC, await get(to), a);
      const w = await sb.from('app_state').upsert({ owner_id: uid, key: 'tslib:' + to, data, updated_at: new Date().toISOString() }, { onConflict: 'owner_id,key' }); if (w.error) throw w.error;
    } catch (e) { toast('저장해 둔 문장은 옮기지 못했어요') }
  }

  /* o = { uid, people, left(p), from, to(없으면 고르기), done() } */
  function open(o) {
    let from = o.from, to = o.to || null, n = null;
    const card = id => o.people.find(x => x.id === id);
    const rows = q => o.people.filter(x => x.id !== from.id && nm(x.name).includes(nm(q))).slice(0, 8)
      .map(x => '<button type="button" class="cp-b" data-g="to" data-id="' + E(x.id) + '">' + E(x.name) + (x.temp ? ' · 임시' : o.left(x) == null ? '' : ' · 잔여 ' + o.left(x)) + '</button>').join('') || '<p class="cp-s">맞는 회원이 없어요</p>';
    function pickView() {
      show('<h2>' + E(from.name) + ' 님과 합칠 회원</h2><input id="mg-q" type="search" autocomplete="off" placeholder="회원 이름 검색" aria-label="회원 이름 검색" style="width:100%;min-height:48px;font-size:17px"><div id="mg-l">' + rows('') + '</div><button type="button" class="cp-b cp-back" data-g="x">닫기</button>', on);
      host.querySelector('#mg-q').addEventListener('input', e => { host.querySelector('#mg-l').innerHTML = rows(e.target.value) });
    }
    async function confirmView() {
      const r = await sb.rpc('wlp_merge_preview', { p_from: from.id, p_to: to.id }); if (r.error) { close(); return fail(r.error) }
      const d = r.data || {}, was = o.left(to) != null ? o.left(to) : o.left(from);
      const line = (k, v) => '<tr><td>' + k + '</td><td>' + v + '</td></tr>';
      show('<div class="mg-pair"><div><b>' + E(from.name) + '</b><small>숨김</small></div><span aria-hidden="true">→</span><div class="keep"><b>' + E(to.name) + '</b><small>남음</small></div></div>'
        + '<table class="mg-t">' + line('수업 기록', (d.lessons || 0) + '건') + line('서명', (d.sign || 0) + '건') + line('과제', (d.hw || 0) + '건') + (d.etc ? line('수업권·그 밖', d.etc + '건') : '')
        + (to.kind === 'OT' ? '' : line('<label for="mg-n">합친 뒤 잔여</label>', '<input id="mg-n" type="number" inputmode="numeric" min="0" value="' + (was == null ? '' : was) + '">회')) + '</table>'
        + '<button type="button" class="cp-b" data-g="swap">남길 카드 바꾸기</button><button type="button" class="cp-b pri" data-g="go">합치기</button><button type="button" class="cp-b cp-back" data-g="x">닫기</button>', on);
    }
    async function on(g, b) {
      if (g === 'x') return close();
      if (g === 'to') {
        to = card(b.dataset.id); if (!to) return;
        if (to.temp && !from.temp) { const x = from; from = to; to = x }   // 임시가 아닌 쪽을 남겨요
        return confirmView();
      }
      if (g === 'swap') { const x = from; from = to; to = x; return confirmView() }
      if (g === 'go') {
        const inp = host.querySelector('#mg-n'), v = inp ? inp.value.trim() : '';
        n = v === '' ? null : Math.floor(+v);
        if (n !== null && !(n >= 0 && n <= 999)) return toast('잔여는 숫자로 넣어 주세요');
        b.disabled = true;
        const r = await sb.rpc('wlp_people_merge_full', { p_from: from.id, p_to: to.id, p_left: n });
        if (r.error) { b.disabled = false; return fail(r.error) }
        await carryLib(o.uid, from.id, to.id);
        close(); toast(to.name + ' 님으로 합쳤어요'); o.done([from.id, to.id]);
      }
    }
    if (to) confirmView(); else pickView();
  }

  /* 7일 안에 합친 것. SQL 33 전이면 빈 목록 */
  async function recent() { try { const r = await sb.rpc('wlp_merge_recent'); return r.error ? [] : r.data || [] } catch (e) { return [] } }
  async function undo(m, done) {
    if (!window.confirm(m.from + ' → ' + m.to + ' 합치기를 되돌릴까요?')) return;
    const r = await sb.rpc('wlp_people_unmerge', { p_log: m.id }); if (r.error) return fail(r.error);
    toast('되돌렸어요'); done();
  }
  root.TS_MERGE = { open, recent, undo, suggest };
})(typeof window !== 'undefined' ? window : globalThis);
