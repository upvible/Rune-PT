/* 룬PT 회원 앱과 기록 주고받기 (룬PT 가 이미 쓰는 서버 함수·표를 그대로 써요. 새 SQL 은 없어요)
   - 연결: 룬PT 에서 연결이 수락된 회원 목록(trainer_link_list)에서 회원 카드에 맞는 분을 골라 wlp_people.member_id 에 저장
   - 보내기: 수업을 완료하면 그 수업 루틴을 routine_gifts 로 보내요 (룬PT 가 보내는 것과 같은 모양, 같은 제목이면 덮어쓰기)
   - 보기: 그 회원이 룬PT 에 남긴 운동 기록(trainer_member_sessions)을 읽기만 해요
   필요: 전역 sb, WLP_EX(ex.js). 로그인한 선생님이 룬PT 선생님 계정과 같아야 해요. */
(function () {
  const p2 = n => String(n).padStart(2, '0');
  const exName = x => ((window.WLP_EX || {})[x && x.id] || {}).name || (x && (x.nm || x.name)) || '종목';
  const err = e => String((e && e.message) || e || '').slice(0, 60);

  async function members() {   // 룬PT 에서 연결이 수락된 회원
    const r = await sb.rpc('trainer_link_list'); if (r.error) throw r.error;
    return (r.data || []).filter(x => x.status === 'active').map(x => ({ id: x.member_id, name: x.nickname || '회원' }));
  }

  async function sessions(uid, n) {   // 룬PT 에서 그 회원이 남긴 운동 기록 (최근 순)
    const r = await sb.rpc('trainer_member_sessions', { p_member: uid, p_limit: n || 20 }); if (r.error) throw r.error;
    return (r.data || []).map(s => ({ day: String(s.session_date).slice(0, 10), no: s.session_no, items: (s.items || []).filter(x => x && x.sets && x.sets.length) })).filter(s => s.items.length);
  }

  function core(slots) {   // 룬PT 의 coreIds 와 같은 규칙: 별표가 있으면 그것, 아니면 부피 큰 순 2개 (운동이 2~4개일 때만)
    const sl = slots.filter(Boolean); if (sl.length < 2 || sl.length > 4) return [];
    const st = sl.filter(x => x.star).map(x => x.id); if (st.length) return st.slice(0, 2);
    const vol = x => (x.sets || []).reduce((a, s) => a + (s.done ? (+s.w || 0) * (+s.r || 0) : 0), 0);
    return sl.map(x => ({ id: x.id, v: vol(x) })).sort((a, b) => b.v - a.v).slice(0, 2).map(x => x.id);
  }

  async function send(it, person) {   // 수업 완료 뒤 루틴을 회원 앱으로. 반환: 'ok' | 'upd' | 'none'(보낼 게 없음) | 오류 글
    if (!person || !person.member_id) return 'none';
    try {
      const l = await sb.from('wlp_lessons').select('slots,hw,goal,seq').eq('schedule_id', it.id).maybeSingle();
      if (l.error) throw l.error;
      const slots = ((l.data && l.data.slots) || []).filter(x => x && x.id && (x.sets || []).length); if (!slots.length) return 'none';
      const day = String(it.day).slice(0, 10), time = p2(Math.floor(it.start_min / 60)) + ':' + p2(it.start_min % 60);
      const title = day.slice(5).replace('-', '/') + ' ' + time + ' 수업 루틴';
      const payload = { from: '선생님', time, no: (l.data && l.data.seq) || 0, memo: '', goal: (l.data && l.data.goal) || '', hw: (l.data && l.data.hw) || '', slots, core: core(slots) };
      const old = await sb.from('routine_gifts').select('id').eq('member_id', person.member_id).eq('gift_date', day).eq('title', title).eq('status', 'sent').limit(1);
      if (old.data && old.data.length) {
        const u = await sb.from('routine_gifts').update({ payload, title }).eq('id', old.data[0].id).eq('status', 'sent').select('id');
        if (u.error) throw u.error; if (u.data && u.data.length) return 'upd';
      }
      const r = await sb.from('routine_gifts').insert({ member_id: person.member_id, gift_date: day, title, payload }).select('id').single();
      if (r.error) throw r.error; return 'ok';
    } catch (e) { return err(e) || '알 수 없는 오류'; }
  }

  function html(list, E) {   // 지난과제 팝업에 넣을 룬PT 기록 상자
    if (!list || !list.length) return '<p class="sub">룬PT에 남긴 기록이 없어요</p>';
    return list.map(s => '<div style="margin:6px 0"><b>' + E(s.day.slice(5).replace('-', '/')) + '</b>' + (s.no ? ' · ' + s.no + '회차' : '') + s.items.map(x => '<div>' + E(exName(x)) + ' <span class="sub">' + x.sets.filter(t => t && t.t !== 'W').map(t => (t.w != null ? t.w : '-') + '×' + (t.r != null ? t.r : '-')).join(', ') + '</span></div>').join('') + '</div>').join('');
  }

  window.WLP_RUNE = { members, sessions, send, html };
})();
