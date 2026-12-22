/* 오늘 수업 순수 계산 (화면 없이 테스트 가능). WLP 화면(today.js)과 타임세이버 첫 화면(timesaver/home.mjs)이 함께 써요.
   종목 카탈로그(WLP_EX)는 ex.js 가 먼저 불러와져 있으면 부위·이름 계산에 써요. */
(function (root) {
  'use strict';
  const EX = () => (typeof WLP_EX !== 'undefined' ? WLP_EX : null);
const TD_UP = { chest: '상체', back: '상체', shoulder: '상체', arm: '상체', leg: '하체', core: '코어', cardio: '유산소' };

function tdTag(slots) {   // 담은 종목의 부위 다수결 → 상체/하체/코어/유산소. 같으면 먼저 담은 쪽
  const c = {}, order = [];
  (slots || []).forEach(x => { const e = x && x.id && EX() ? EX()[x.id] : null; const t = e && TD_UP[e.part]; if (t) { if (!(t in c)) { c[t] = 0; order.push(t) } c[t]++ } });
  return order.sort((a, b) => c[b] - c[a])[0] || '';
}
function tdSplit(t) { const s = String(t || ''), i = s.indexOf(' / '); return i < 0 ? { ex: '', goal: s.trim() } : { ex: s.slice(0, i).trim(), goal: s.slice(i + 3).trim() } }
const tdJoin = (ex, goal) => [String(ex || '').trim(), String(goal || '').trim()].filter(Boolean).join(' / ');
function tdBest(hist) {   // 세트 기록에서 최고 무게(kg×회) · 최고 볼륨(한 수업 합)
  let bw = null, bv = null;
  (hist || []).forEach(h => {
    let vol = 0;
    (h.slots || []).forEach(x => (x && x.sets || []).forEach(s => {
      const w = Number(s.w), r = Number(s.r); if (!s.done || !(w > 0) || !(r > 0)) return;
      vol += w * r; if (!bw || w > bw.w || (w === bw.w && r > bw.r)) bw = { w, r, name: (EX() && x.id && EX()[x.id] ? EX()[x.id].name : x.name) || '' };
    }));
    if (vol > 0 && (!bv || vol > bv.v)) bv = { v: Math.round(vol), day: h.day };
  });
  return { bw, bv };
}
function tdLastTop(h) {   // 그 수업 첫 종목의 가장 무거운 완료 세트 → 빠른 입력 버튼용
  const x = (h.slots || []).find(s => s && s.id && (s.sets || []).some(t => t.done && t.w > 0 && t.r > 0)); if (!x) return null;
  const t = x.sets.filter(s => s.done && s.w > 0 && s.r > 0).sort((a, b) => b.w - a.w || b.r - a.r)[0];
  return { name: (EX() && EX()[x.id] ? EX()[x.id].name : x.name) || '', w: Number(t.w), r: Number(t.r) };
}
const tdHm = m => m == null ? '' : String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
/* 수업 날 00:00 한국시간(= 전날 밤 12시) 전이면 true: 이때까지 바꾼 노쇼·취소는 차감하지 않아요 */
function tdFree(day, nowMs) { return nowMs < new Date(String(day).slice(0, 10) + 'T00:00:00+09:00').getTime() }
function tdPerson(it, people, les) {
  const l = les[it.id]; if (l && l.person_id) { const p = people.find(x => x.id === l.person_id); if (p) return p }
  const m = people.filter(p => p.name === it.member_name || (p.aliases || []).includes(it.member_name)); return m.find(p => !p.temp) || m[0] || null;
}


  const tdNorm = x => String(x || '').replace(/\s+/g, '');
  /* 취소·노쇼가 이미 1회 차감된 칸인지 (수업 전날 밤 12시 뒤에 바꾼 PT) */
  function tdDeducted(it, les) {
    const l = les && les[it.id];
    return !!(l && it.kind === 'PT' && (it.status === '취소' || it.status === '노쇼') && !(l.status_set_at && tdFree(it.day, Date.parse(l.status_set_at))));
  }
  /* 같은 날 같은 이름 일정 묶음. del: 지울 수 있는 칸, rec: 잘못 등록된 것 같은 칸(없으면 null)
     o: { les, signed: 서명한 칸 id Set, kept: '둘 다 맞아요' 누른 묶음 key 배열, gone: it => 구글에 없음 } */
  function tdDups(items, o) {
    const by = new Map();
    (items || []).forEach(it => { const n = tdNorm(it.member_name); if (n) { const k = String(it.day).slice(0, 10) + '|' + n; by.set(k, (by.get(k) || []).concat([it])) } });
    const out = [];
    by.forEach((list, k) => {
      if (list.length < 2) return;
      const key = k + '|' + list.map(x => x.id).sort().join(',');
      if ((o.kept || []).includes(key)) return;
      const del = list.filter(x => x.status !== '완료' && !(o.signed && o.signed.has(String(x.id))) && !tdDeducted(x, o.les));
      if (!del.length) return;
      const one = a => a.length === 1 ? a[0].id : null;
      const miss = del.filter(x => o.gone && o.gone(x)), cancel = del.filter(x => x.status === '취소');
      out.push({ key, ids: list.map(x => x.id), del: del.map(x => x.id), rec: miss.length ? one(miss) : one(cancel) });
    });
    return out;
  }

  const api = { tdDups, tdDeducted, tdTag, tdSplit, tdJoin, tdBest, tdLastTop, tdHm, tdPerson, tdFree, TD_UP };
  root.WLP_TODAY = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
