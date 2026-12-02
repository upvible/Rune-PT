/* WLP 수업 기록 계산 (순수 함수 — 화면 없이 테스트 가능)
   서버 wlp-schema-9.sql 의 wlp_e1of · wlp_recalc_person · wlp_person_progress 와 같은 규칙이에요.
   서버에 연결되면 서버 계산을 쓰고, 시험 모드·테스트에서는 이 파일로 계산해요. */
const WLP_CALC = (() => {
  'use strict';
  const RX = [1, 3, 5, 7, 8, 10, 12, 15, 20, 25, 30], RP = [1, .93, .87, .82, .80, .75, .70, .66, .60, .55, .50];
  function rmPct(r) {
    if (r <= 1) return 1;
    for (let i = 1; i < RX.length; i++) if (r <= RX[i]) return RP[i - 1] + (RP[i] - RP[i - 1]) * (r - RX[i - 1]) / (RX[i] - RX[i - 1]);
    return RP[RP.length - 1];
  }
  /* 추정 최대 무게 (룬PT e1of 와 같은 식) */
  function e1of(w, r) {
    w = +w; r = +r; if (!(w > 0) || !(r >= 1)) return 0;
    if (r === 1) return w; return r <= 20 ? w / rmPct(r) : w * (1 + r / 30);
  }
  const real = s => s && s.done && (s.t || 'M') !== 'W' && +s.w > 0 && +s.r >= 1;   // 준비 세트는 통계에서 뺌
  const mean = a => (a.length ? a.reduce((p, c) => p + c, 0) / a.length : null);
  const r1 = n => (n == null ? null : Math.round(n * 10) / 10);

  /* 한 수업의 운동 1개 요약 */
  function exRow(x) {
    const ss = (x.sets || []).filter(real);
    if (!ss.length) return null;
    let tw = null, tr = null;
    ss.forEach(s => { if (tw == null || s.w > tw || (s.w === tw && s.r > tr)) { tw = +s.w; tr = +s.r } });
    const rp = (x.sets || []).filter(s => s.done && s.rpe != null).map(s => +s.rpe);
    return { id: x.id, name: x.name, e1: Math.max.apply(null, ss.map(s => e1of(s.w, s.r))), tw, tr, vol: ss.reduce((a, s) => a + s.w * s.r, 0), rpe: mean(rp), se: x.se == null ? null : +x.se, feel: x.feel || null, sets: ss };
  }
  const order = (a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : (a.start_min || 0) - (b.start_min || 0) || (a.id || 0) - (b.id || 0));

  /* PR: 같은 운동의 그날 이전 기록과 비교. 처음 기록한 운동은 기준선만 만들고 PR 없음 → {lessonId: {exId: [{type,set_no,w,r,text}]}} */
  function prs(lessons) {
    const out = [], bestE = {}, bestR = {};
    lessons.filter(l => l.status === '완료').slice().sort(order).forEach(l => {
      (l.slots || []).forEach((x, slotIdx) => {
        if (!x || !x.id) return; const list = [], had = bestE[x.id] != null, nr = {}; let eDone = false;
        (x.sets || []).forEach((s, j) => {
          if (!real(s)) return; const e = e1of(s.w, s.r), key = x.id + '|' + s.w;
          if (had) {
            if (e > bestE[x.id] + .001 && !eDone) { eDone = true; list.push({ type: 'e1rm', set_no: j + 1, w: s.w, r: s.r, text: '추정 최대 무게 신기록 ' + Math.round(e) + 'kg' }) }
            if (bestR[key] == null) { if (!nr['n' + key]) { nr['n' + key] = 1; list.push({ type: 'new_w', set_no: j + 1, w: s.w, r: s.r, text: '처음 해 본 무게 ' + s.w + 'kg' }) } }
            else if (s.r > bestR[key] && !nr[key]) { nr[key] = 1; list.push({ type: 'reps', set_no: j + 1, w: s.w, r: s.r, text: s.w + 'kg 에서 ' + s.r + '회 신기록' }) }
          }
        });
        (x.sets || []).forEach(s => { if (!real(s)) return; const e = e1of(s.w, s.r), key = x.id + '|' + s.w; if (e > (bestE[x.id] || 0)) bestE[x.id] = e; if (s.r > (bestR[key] || 0)) bestR[key] = s.r });
        if (list.length) out.push({ lesson_id: l.id, day: l.day, slot_no: slotIdx + 1, ex_id: x.id, ex_name: x.name, pr: list });
      });
    });
    return out;
  }

  /* 기간 고르기: last4 · last8 · days30 · weeks8 · all (완료된 수업만) */
  function pick(lessons, mode, today) {
    const done = lessons.filter(l => l.status === '완료').slice().sort(order).reverse();
    const t = new Date(today + 'T00:00:00Z').getTime(), age = l => (t - new Date(l.day + 'T00:00:00Z').getTime()) / 864e5;
    if (mode === 'last4') return done.slice(0, 4);
    if (mode === 'last8') return done.slice(0, 8);
    if (mode === 'days30') return done.filter(l => age(l) < 30);
    if (mode === 'weeks8') return done.filter(l => age(l) < 56);
    return done;
  }

  /* 수행능력 변화: 운동별 처음 → 지금 */
  function progress(lessons, mode, today) {
    const sel = pick(lessons, mode, today).slice().sort(order), by = {}, ids = [];
    sel.forEach(l => (l.slots || []).forEach(x => {
      if (!x || !x.id) return; const r = exRow(x); if (!r) return;
      if (!by[x.id]) { by[x.id] = []; ids.push(x.id) }
      by[x.id].push({ l, r });
    }));
    const ex = ids.map(id => {
      const a = by[id], f = a[0].r, la = a[a.length - 1].r, best = a.map(q => q.r).sort((p, q) => q.tw - p.tw || q.tr - p.tr)[0];
      const rp = a.map(q => q.r.rpe).filter(v => v != null), se = a.map(q => q.r.se).filter(v => v != null), fe = a.map(q => q.r.feel).filter(Boolean);
      return { ex_id: id, ex_name: f.name, first_e1rm: f.e1, last_e1rm: la.e1, best_w: best.tw, best_w_reps: best.tr, total_volume: a.reduce((p, q) => p + q.r.vol, 0),
        avg_rpe: r1(mean(rp)), avg_se: r1(mean(se)), first_feel: fe[0] || null, last_feel: fe[fe.length - 1] || null, times: a.length, last_day: a[a.length - 1].l.day,
        series: a.map(q => ({ day: q.l.day, seq: q.l.seq, e1rm: q.r.e1 })) };
    });
    return { mode, lessons: sel.map(l => l.id), ex, prs: prs(lessons) };
  }

  /* ---------- 통계 (3.6) : 서버 wlp_stats_lessons 와 같은 모양으로 돌려줘요 ---------- */
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate());
  const addDays = (day, n) => { const d = new Date(day + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return ymd(d) };
  const monday = day => { const d = new Date(day + 'T00:00:00Z'), w = (d.getUTCDay() + 6) % 7; return addDays(day, -w) };   // 주는 월~일 (한국 날짜 기준)
  /* 기간: month 이번 달 · lastmonth 지난 달 · w4/w8/w12 = 이번 주를 포함한 최근 N주(월~일) · custom */
  function range(key, today, custom) {
    const y = +today.slice(0, 4), m = +today.slice(5, 7), first = (yy, mm) => yy + '-' + pad(mm) + '-01', last = (yy, mm) => ymd(new Date(Date.UTC(yy, mm, 0)));
    if (key === 'month') return { from: first(y, m), to: last(y, m) };
    if (key === 'lastmonth') { const yy = m === 1 ? y - 1 : y, mm = m === 1 ? 12 : m - 1; return { from: first(yy, mm), to: last(yy, mm) } }
    const n = { w4: 4, w8: 8, w12: 12 }[key];
    if (n) { const mon = monday(today); return { from: addDays(mon, -7 * (n - 1)), to: addDays(mon, 6) } }
    const c = custom || {}; let f = c.from || today, t = c.to || today; if (f > t) { const x = f; f = t; t = x } return { from: f, to: t };
  }
  const zoneKey = (pd, se, vas) => (vas != null && vas >= 4 ? 'pain' : pd == null || se == null ? null : pd >= 6 && se <= 4 ? 'anx' : pd >= 6 && se >= 6 ? 'flow' : pd <= 4 && se >= 6 ? 'ctl' : pd <= 4 && se <= 4 ? 'low' : 'mid');
  const pct = (a, b) => (b ? Math.round(1000 * a / b) / 10 : null);
  /* lessons: [{id,person_id,staff_id,kind,status,day,slots}], sched: [{kind,status,day,staff_id}], 해당 기간·선생님 걸러서 셈 */
  function statsFrom(o) {
    const inR = d => d >= o.from && d <= o.to, okS = x => !o.staff || x.staff_id === o.staff;
    const sch = (o.sched || []).filter(x => inR(x.day) && okS(x) && ['PT', 'OT1', 'OT2'].indexOf(x.kind) >= 0);
    const all = o.lessons || [], L = all.filter(l => l.status === '완료' && inR(l.day) && okS(l));
    let setsDone = 0, pain = 0, zones = 0, flow = 0, prc = 0; const feel = { '좋아요': 0, '무난해요': 0, '꺼려져요': 0 }, people = {};
    const prIds = {}; prs(all).forEach(p => { prIds[p.lesson_id] = (prIds[p.lesson_id] || 0) + p.pr.length });
    L.forEach(l => {
      people[l.person_id] = 1; prc += prIds[l.id] || 0;
      (l.slots || []).forEach(x => {
        if (!x || !x.id) return; const ss = (x.sets || []).filter(s => s.done); if (!ss.length) return;
        ss.forEach(s => { setsDone++; if (s.vas != null && s.vas >= 4) pain++ });
        const mv = ss.reduce((a, s) => (s.vas != null && (a == null || s.vas > a) ? s.vas : a), null), z = zoneKey(x.pd, x.se, mv);
        if (z) { zones++; if (z === 'flow') flow++ }
        if (x.feel && feel[x.feel] != null) feel[x.feel]++;
      });
    });
    const n = Object.keys(people).length, byStage = {};
    L.forEach(l => { const k = String((o.stageOf && o.stageOf(l.person_id)) || '미판정'), b = byStage[k] || (byStage[k] = { lessons: 0, ppl: {} }); b.lessons++; b.ppl[l.person_id] = 1 });
    Object.keys(byStage).forEach(k => { byStage[k] = { lessons: byStage[k].lessons, people: Object.keys(byStage[k].ppl).length } });
    const conv = {}; L.forEach(l => { if (l.kind === 'PT' && all.some(q => q.person_id === l.person_id && q.kind === 'OT' && q.status === '완료' && q.day < l.day)) conv[l.person_id] = 1 });
    return { from: o.from, to: o.to, schedule: { total: sch.length, done: sch.filter(x => x.status === '완료').length, noshow: sch.filter(x => x.status === '노쇼').length, cancel: sch.filter(x => x.status === '취소').length },
      lessons: L.length, people: n, per_person: n ? Math.round(10 * L.length / n) / 10 : null, ot_to_pt: Object.keys(conv).length, pr_count: prc,
      pain_sets: pain, sets_done: setsDone, pain_ratio: pct(pain, setsDone), flow_ratio: pct(flow, zones), feel, by_stage: byStage };
  }
  /* CSV: 엑셀에서 한글이 깨지지 않게 맨 앞에 BOM 을 붙여요 */
  const CSV_HEAD = ['날짜', '시작시각', '회원', '구분', '회차', '상태', '운동', '느낌', '기술 난이도', '자신감', '구간', '완료 세트', '총 볼륨', '최고 무게', '최고 무게 횟수', '추정 최대', '평균 힘든 정도', '최고 통증', 'PR 수'];
  const CSV_HEAD2 = CSV_HEAD.concat(['단위', '총량', '최고 양', '부하 단위', '최고 부하', '글자 부하']);
  function toCsv(rows, wide) {
    const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v };
    return '﻿' + [wide ? CSV_HEAD2 : CSV_HEAD].concat(rows).map(r => r.map(q).join(',')).join('\r\n');
  }
  function csvRowsFrom(o) {   // 시험 모드·테스트용 (서버는 wlp_stats_rows)
    const rows = [], inR = d => d >= o.from && d <= o.to, prIds = {}; prs(o.lessons).forEach(p => { prIds[p.lesson_id + '|' + p.ex_id] = p.pr.length });
    o.lessons.filter(l => inR(l.day) && (!o.staff || l.staff_id === o.staff)).sort(order).forEach(l => {
      const nm = (o.nameOf && o.nameOf(l.person_id)) || '', hm = l.start_min != null ? pad(Math.floor(l.start_min / 60)) + ':' + pad(l.start_min % 60) : '';
      const xs = (l.slots || []).filter(x => x && x.id);
      if (!xs.length) rows.push([l.day, hm, nm, l.kind, l.seq, l.status]);
      xs.forEach(x => { const r = exRow(x), ss = (x.sets || []).filter(s => s.done), mv = ss.reduce((a, s) => (s.vas != null && (a == null || s.vas > a) ? s.vas : a), null);
        rows.push([l.day, hm, nm, l.kind, l.seq, l.status, x.name, x.feel, x.pd, x.se, zoneKey(x.pd, x.se, mv), ss.length, r ? r.vol : 0, r ? r.tw : '', r ? r.tr : '', r ? Math.round(r.e1 * 10) / 10 : '', r && r.rpe != null ? r1(r.rpe) : '', mv, prIds[l.id + '|' + x.id] || 0]) });
    });
    return rows;
  }

  /* ---------- 룬PT 기록 가져오기 (7장): app_state 줄들 → WLP 모양 ---------- */
  // 룬PT 는 문서마다 data = {v: 값, ts: 시각} (지운 건 {del:1}). tm:<회원id> = 회원, tp:<날짜> = 그날 수업 목록
  const LK = { g: '좋아요', n: '무난해요', b: '꺼려져요' };
  const hasContent = it => (it.slots || []).some(Boolean) || !!(it.memo || it.hw || it.goal || it.special || it.done || it.sent);
  function runeSlots(raw, nameOf) {
    return (raw || []).map(x => {
      if (!x || !x.id) return null;
      return { id: x.id, name: (nameOf && nameOf(x.id)) || x.name || '', feel: LK[x.lk] || null, pd: x.pd == null ? null : +x.pd, se: x.se == null ? null : +x.se,
        sets: (x.sets || []).map(q => ({ t: q.t === 'W' || q.t === 'F' ? q.t : 'M', w: q.w === '' || q.w == null ? null : +q.w, r: q.r === '' || q.r == null ? null : +q.r, done: !!q.done, rpe: q.rpe == null ? null : +q.rpe, vas: q.vas == null ? null : +q.vas })) };
    });
  }
  function runeParse(rows, nameOf) {
    const members = [], items = []; let skipTime = 0, skipBlank = 0;
    (rows || []).forEach(r => {
      const d = r.data; if (!d || d.del || d.v == null) return;
      if (String(r.key).indexOf('tm:') === 0) { const m = d.v; if (m && m.id && m.name) members.push({ id: String(m.id), name: String(m.name).trim(), temp: !!(m.temp && m.temp !== '0'), note: m.note || '' }); return }
      if (String(r.key).indexOf('tp:') === 0) {
        const day = String(r.key).slice(3); if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Array.isArray(d.v)) return;
        d.v.forEach(it => {
          if (!it || !it.id) return;
          const name = String(it.name || '').trim(); if (!name && !it.mid) { skipBlank++; return }
          const m = /^(\d{1,2}):(\d{2})/.exec(it.time || ''); if (!m) { skipTime++; return }
          const mins = +m[1] * 60 + (+m[2] >= 30 ? 30 : 0); if (mins < 360 || mins > 1410) { skipTime++; return }
          items.push({ plan_id: day + '|' + it.id, day, start_min: mins, name, mid: it.mid ? String(it.mid) : null, status: it.done || it.sent ? '완료' : '예정',
            memo: it.memo || '', hw: it.hw || '', goal: it.goal || '', special: it.special || '', slots: runeSlots(it.slots, nameOf), has_lesson: hasContent(it) });
        });
      }
    });
    const days = items.map(i => i.day).sort();
    return { members, items, skipTime, skipBlank, from: days[0] || null, to: days[days.length - 1] || null };
  }
  return { rmPct, e1of, exRow, prs, pick, progress, r1, range, zoneKey, statsFrom, toCsv, csvRowsFrom, addDays, runeParse, runeSlots };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WLP_CALC;
