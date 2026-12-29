/* 룬PT 선생님 수업표(서버 app_state 의 'tp:날짜' 문서)를 타임세이버에서 읽고 쓰는 순수 계산 + 서버 입출력.
   문서 모양: { v: [ {id,time,name,mid,no,memo,hw,goal,special,slots:[6칸],sent,...} ], ts: 시각 }  (최신 ts 가 이겨요)
   원칙: 수업 한 건의 운동 칸(slots)만 바꾸고, 메모·과제·다른 수업은 그대로 둬요. 룬PT 코드는 건드리지 않아요. */

export const MAX = 6;
const nrm = s => String(s || '').replace(/\s+/g, '').replace(/님$/, '');
const mins = t => { const a = String(t || '').split(':'); return (+a[0] || 0) * 60 + (+a[1] || 0); };

// 같은 날 같은 회원의 가장 가까운 시간 수업(90분 안). 없으면 이름 없는 같은 시각 칸. 없으면 null
export function pickItem(list, time, name) {
  const l = Array.isArray(list) ? list : [], nm = nrm(name), tm = mins(time);
  const c = l.filter(x => { const n = nrm(x && x.name); return nm && n && (n === nm || n.includes(nm) || nm.includes(n)); })
    .sort((a, b) => Math.abs(mins(a.time) - tm) - Math.abs(mins(b.time) - tm));
  if (c.length && Math.abs(mins(c[0].time) - tm) <= 90) return c[0];
  return l.find(x => x && x.time === time && !x.name) || null;
}

// 룬PT 칸 → 타임세이버 입력창 모양 (통증 vas · 힘든 정도 rpe · 난이도 pd · 자신감 se 도 같이)
// 푸시업 자세(v) · 유산소 단위(car) · 덤벨 좌우(lr, w2, r2): 타임세이버가 몰라도 지우지 않고 그대로 이어 가요
const XK = ['v', 'car', 'lr', 'w2', 'r2'];
const xcopy = (q, s) => { XK.forEach(k => { if (s[k] != null) q[k] = s[k] }); return q; };
const num = v => (v == null || v === '' || isNaN(+v) ? null : +v);
export function toEditor(slots, exName) {
  return (slots || []).filter(x => x && x.id).slice(0, MAX).map(x => {
    const o = {
      id: x.id,
      name: (exName && exName(x.id)) || x.nm || x.name || '',
      sets: (x.sets || []).map(s => {
        const q = { t: s.t === 'W' || s.t === 'F' ? s.t : 'M', w: s.w == null ? null : s.w, r: s.r == null ? null : s.r, done: !!s.done };   // done = 선생님이 체크한 세트
        if (num(s.vas) != null) q.vas = +s.vas; if (num(s.rpe) != null) q.rpe = +s.rpe;
        xcopy(q, s);
        return q;
      })
    };
    if (num(x.pd) != null) o.pd = +x.pd; if (num(x.se) != null) o.se = +x.se;
    return o;
  });
}

// 타임세이버 입력창 → 룬PT 칸 (예전 칸의 별표·rid 같은 덧붙은 값은 같은 운동이면 이어 가요). 항상 6칸
export function toSlots(list, old) {
  const prev = {}; (old || []).forEach(x => { if (x && x.id) (prev[x.id] || (prev[x.id] = [])).push(x); });   // 같은 운동이 두 칸이면 순서대로 짝지어요
  const out = (list || []).filter(x => x && x.id).slice(0, MAX).map(x => {
    const p = (prev[x.id] && prev[x.id].shift()) || {};
    const sets = (x.sets || []).map(s => {
      const w = s.w == null ? null : s.w, r = s.r == null ? null : s.r, q = { t: s.t === 'W' || s.t === 'F' ? s.t : 'M', w, r, done: s.done == null ? (w != null && r != null) : !!s.done };   // 체크 값이 없는 옛 임시 저장만 예전 규칙(무게·횟수 있으면 완료)
      if (num(s.vas) != null) q.vas = +s.vas; if (num(s.rpe) != null) q.rpe = +s.rpe;
      xcopy(q, s);
      return q;
    });
    const o = Object.assign({}, p, { id: x.id, nm: x.name || p.nm || '', sets });
    if (num(x.pd) != null) o.pd = +x.pd; else delete o.pd;
    if (num(x.se) != null) o.se = +x.se; else delete o.se;
    return o;
  });
  while (out.length < MAX) out.push(null);
  return out;
}

// 문서 값(v) 에 이 수업의 운동 칸을 반영한 새 목록. 원본은 바꾸지 않아요
export function applyTo(v, o) {
  const list = (Array.isArray(v) ? v : []).map(x => Object.assign({}, x));
  let it = pickItem(list, o.time, o.name);
  if (it) { it.slots = toSlots(o.list, it.slots); }
  else {
    it = { id: 'p' + (o.now || Date.now()), time: o.time, name: o.name || '', mid: o.mid || null, no: 0, memo: '', hw: '', goal: '', special: '', slots: toSlots(o.list, []), sent: false };
    list.push(it);
  }
  return list.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
}

export const nextTs = (oldTs, now) => Math.max(now || Date.now(), (oldTs || 0) + 1);
const key = day => 'tp:' + String(day).slice(0, 10);

// ---- 서버 입출력 (sb: supabase 클라이언트, uid: 로그인한 선생님) ----
export async function readDay(sb, uid, day) {
  const r = await sb.from('app_state').select('data').eq('owner_id', uid).eq('key', key(day)).maybeSingle();
  if (r.error) throw r.error;
  const d = r.data && r.data.data;
  if (!d || d.del || !Array.isArray(d.v)) return { v: [], ts: (d && d.ts) || 0 };
  return { v: d.v, ts: d.ts || 0 };
}

export async function readItem(sb, uid, day, time, name) {
  const doc = await readDay(sb, uid, day);
  const it = pickItem(doc.v, time, name);
  return { ts: doc.ts, item: it };
}

// 읽고 → 이 수업 칸만 바꾸고 → 시각을 올려 저장 (룬PT 가 실시간으로 받아 가요)
export async function writeItem(sb, uid, day, o) {
  const doc = await readDay(sb, uid, day);
  const v = applyTo(doc.v, o);
  const ts = nextTs(doc.ts, o.now);
  const r = await sb.from('app_state').upsert({ owner_id: uid, key: key(day), data: { v, ts }, updated_at: new Date(ts).toISOString() }, { onConflict: 'owner_id,key' });
  if (r.error) throw r.error;
  return ts;
}

// 이 수업 칸의 이름을 바꾸고 회원 연결(mid)을 끊어요. 바꾼 게 없으면 null
export function renameIn(v, time, from, to) {
  const list = (Array.isArray(v) ? v : []).map(x => Object.assign({}, x)), it = pickItem(list, time, from);
  if (!it || nrm(it.name) !== nrm(from)) return null;
  it.name = to; it.mid = null;
  return list;
}
export async function renameItem(sb, uid, day, time, from, to) {
  const doc = await readDay(sb, uid, day), v = renameIn(doc.v, time, from, to);
  if (!v) return false;
  const ts = nextTs(doc.ts);
  const r = await sb.from('app_state').upsert({ owner_id: uid, key: key(day), data: { v, ts }, updated_at: new Date(ts).toISOString() }, { onConflict: 'owner_id,key' });
  if (r.error) throw r.error;
  return true;
}

// 새 수업 칸을 만들 때 회원 id(mid)를 이름으로 찾아요 (tm:회원 문서). 못 찾으면 null
export async function findMid(sb, uid, name) {
  const nm = nrm(name); if (!nm) return null;
  const r = await sb.from('app_state').select('data').eq('owner_id', uid).like('key', 'tm:%').limit(500);
  if (r.error) return null;
  const m = (r.data || []).map(x => x.data && x.data.v).filter(Boolean).find(x => nrm(x.name) === nm);
  return m ? m.id : null;
}
