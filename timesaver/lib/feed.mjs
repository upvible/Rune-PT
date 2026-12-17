// 캘린더 주소(ICS) 연결: 주소 확인, 일정 변환, 기존 일정과 맞추기. 읽기만 하므로 원본 캘린더는 바뀌지 않는다.
import { parseICS, instances, dayStart, ymd, DAY } from './core.mjs?v=38';
import { newEvent, sameName, isPaidKind } from './cell.mjs?v=38';
import { suggest, emptyCfg, NOISE, PAID } from './classify.mjs';
import { nameOf } from './people-match.mjs';

// 서버가 가져와도 되는 주소 (구글·애플·삼성(구글)·아웃룩 공유 주소). 그 밖의 주소는 막는다.
export const FEED_HOSTS = ['calendar.google.com', 'www.google.com', 'p01-caldav.icloud.com', 'icloud.com', 'outlook.live.com', 'outlook.office365.com', 'calendar.live.com'];
const hostOk = h => FEED_HOSTS.some(a => h === a || (a.indexOf('icloud.com') >= 0 && h.endsWith('.icloud.com') && a === 'icloud.com'));

// 주소 정리: webcal:// 은 https:// 로 바꾸고, 허용 목록에 없으면 오류.
export function normalizeFeedUrl(raw) {
  let s = String(raw || '').trim();
  if (!s) return { ok: false, error: '주소를 붙여 넣어 주세요' };
  s = s.replace(/^webcal:\/\//i, 'https://');
  let u; try { u = new URL(s); } catch (e) { return { ok: false, error: '주소 모양이 올바르지 않아요' }; }
  if (u.protocol !== 'https:') return { ok: false, error: 'https 주소만 쓸 수 있어요' };
  if (!hostOk(u.hostname.toLowerCase())) return { ok: false, error: '구글·애플·아웃룩 캘린더 주소만 연결할 수 있어요' };
  return { ok: true, url: u.href };
}

// 가져온 값이 그대로인지 확인하는 표식. 사용자가 고치면 달라져서 덮어쓰지 않는다.
export const sigOf = e => [e.title || '', e.day, e.startMin, e.endMin].join('|');

// 받은 ICS 가 어떤 캘린더이고 언제 마지막으로 바뀌었는지 (잘못된 주소·구글 지연을 눈으로 확인하는 용도)
export function feedMeta(text) {
  const s = String(text || ''), nm = (s.match(/^X-WR-CALNAME[^:\r\n]*:(.*)$/mi) || [])[1] || '';
  let last = 0; const re = /^(?:LAST-MODIFIED|DTSTAMP|CREATED)[^:\r\n]*:(\d{8})T(\d{6})Z/gmi; let m;
  while ((m = re.exec(s))) { const t = Date.UTC(+m[1].slice(0, 4), +m[1].slice(4, 6) - 1, +m[1].slice(6, 8), +m[2].slice(0, 2), +m[2].slice(2, 4), +m[2].slice(4, 6)); if (t > last) last = t; }
  const k = last ? new Date(last + 9 * 36e5) : null, z = n => String(n).padStart(2, '0');
  return { name: nm.replace(/\\,/g, ',').trim(), newest: k ? (k.getUTCMonth() + 1) + '/' + k.getUTCDate() + ' ' + z(k.getUTCHours()) + ':' + z(k.getUTCMinutes()) : '' };
}

// 구글 일정을 포스트잇처럼 쓰는 글: 제목에서 이름·'님'·PT/OT 표기를 뺀 나머지 + 구글 '설명' 칸. 오늘 수업 카드에 메모로 보여 줘요.
export function gmemoOf(title, desc) {
  let t = String(title || ''); const nm = nameOf(t);
  if (nm) t = t.replace(nm, ' ');
  t = t.replace(/님/, ' ').replace(/\b(PT|OT|SV)\b/gi, ' ').replace(/오티|서비스/g, ' ').replace(/[()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
  const d = String(desc || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return [nm ? t : '', d].filter(Boolean).join(' · ').slice(0, 200);
}
const withGm = (note, gm) => { const n = Object.assign({}, note); if (gm) n.gm = gm; else delete n.gm; return n; };

// ICS 글 → 셀 일정(아직 id 없는 초안). from/to 는 'YYYY-MM-DD'.
export function feedEvents(text, from, to) {
  const raw = parseICS(text), warns = [];
  const rs = Date.parse(from + 'T00:00:00Z'), re = Date.parse(to + 'T00:00:00Z') + DAY;
  const out = instances(raw, rs, re, warns).map(i => {
    const d0 = dayStart(i.start);
    const startMin = Math.round((i.start - d0) / 6e4);
    const endMin = Math.min(1440, Math.max(startMin + 1, Math.round((i.end - d0) / 6e4)));
    return { key: i.uid + '@' + i.start, uid: i.uid, rid: i.rid == null ? null : i.rid, nonrec: !i.rec && i.rid == null, title: i.title || '', day: ymd(i.start), startMin, endMin, cancelled: !!i.cancelled, gm: gmemoOf(i.title, i.desc) };
  });
  return { items: out, warns };
}

// 제목으로 처음 분류: 식사·가정·기타·이름 없는 일정은 수업이 아닌 것으로 확정, 서비스는 서비스, 이름이 있으면 PT(OT 표시가 있으면 OT) — 회원 확인 전이라 kindSure 는 false.
const CFG0 = emptyCfg();
export function guessKind(title, no) {   // no: '수업 아님'으로 정해 둔 제목 조각들
  const low = String(title || '').toLowerCase();
  if ((no || []).some(k => k && low.includes(String(k).toLowerCase()))) return { kind: 'other', sure: true };
  const g = suggest({ title: title || '' }, CFG0);
  if (g.cat === 'sv') return { kind: 'sv', sure: false };
  if (NOISE(g.cat)) return { kind: g.cat, sure: true };
  if (g.cat === 'ot') return { kind: 'ot', sure: false };
  if (g.cat === 'pt') return { kind: 'pt', sure: false };
  return { kind: 'other', sure: true };   // 이름도 표시도 없는 일정
}
// 이미 가져온 손대지 않은 일정 중 아직 확인 안 된 것을 다시 분류한다 (예전엔 전부 PT 로 들어왔어요)
const reclass = (e, no) => {
  if (e.kindSure) return e;
  let r = e;
  if (e.kind === 'pt' && !e.member) { const g = guessKind(e.title, no); if (g.kind !== 'pt') r = Object.assign({}, e, { kind: g.kind, kindSure: g.sure }); }
  if (!r.kindSure && !r.member && PAID(r.kind)) { const nm = nameOf(r.title); if (nm) r = Object.assign({}, r, { member: nm }); }   // 회원 확인 전에도 오늘 수업에 이름이 보이게
  return r;
};

// ---- 같은 수업 알아보기 ----
const keysOf = e => { const a = []; if (e.source === 'ics' && e.srcKey) a.push(e.srcKey); (e.srcKeys || []).forEach(k => { if (k && k.src === 'ics' && k.key && !a.includes(k.key)) a.push(k.key); }); return a; };
const uidOf = k => String(k).slice(0, String(k).lastIndexOf('@'));
const nameKey = e => e.member || nameOf(e.title) || '';
const hasContent = e => e.status !== 'planned' || !!(e.note && (e.note.memo || e.note.task || e.note.next || e.note.cat));
const near = (a, b) => a.day === b.day && (Math.abs(a.startMin - b.startMin) <= 30 || (a.startMin < b.endMin && b.startMin < a.endMin));   // 30분 이내이거나 시간이 겹치면 같은 수업 후보
const twinOf = (a, b) => near(a, b) && isPaidKind(a.kind) && isPaidKind(b.kind) && !!nameKey(a) && !!nameKey(b) && sameName(nameKey(a), nameKey(b));
const withKey = (e, key) => keysOf(e).includes(key) ? e.srcKeys : (e.srcKeys || []).concat([{ src: 'ics', key }]);
// 앱에서 시간·제목을 직접 바꾸지 않은 일정만 구글의 시간 변경을 따라간다 (메모·숙제는 그대로 둔다)
const follows = e => e.status === 'planned' && !!e.note && e.note._sig === sigOf(e);

// 기존 일정(source 'ics')과 새로 가져온 일정을 맞춘다. 반환: { add, update, cancel, remove } (모두 셀 일정 배열)
// - 구글에서 시간을 옮기면 같은 일정으로 보고 시간만 바꾼다 (같은 번호의 일정·반복 일정의 한 회차 이동)
// - 다른 곳(WLP·룬PT·직접 입력)에서 온 같은 수업이 있으면 새로 만들지 않고 이어 붙인다
// - 이미 같은 수업이 둘로 들어와 있으면 하나만 남긴다 (내용이 없는 쪽만 지운다)
export function planSync(existing, items, from, to, opts) {
  const no = (opts && opts.no) || [];
  const byKey = new Map(), byUid = new Map(); existing.forEach(e => keysOf(e).forEach(k => { byKey.set(k, e); const u = uidOf(k); byUid.set(u, (byUid.get(u) || []).concat([e])); }));
  const seen = new Set(), claimed = new Set(), out = new Map(), add = [], cancel = [], gone = new Set(), taken = new Set();
  const uniq = new Map(); for (const it of items) if (!uniq.has(it.key)) uniq.set(it.key, it);   // 같은 번호가 둘이면 하나만 (저장할 때 중복 오류로 전체가 막히지 않게)
  items = [...uniq.values()];
  const itemKeys = new Set(items.map(i => i.key));
  const untouched = e => e.status === 'planned' && e.note && e.note._sig === sigOf(e) && !e.note.memo && !e.note.task && !e.note.next && !e.note.cat;
  const put = e => out.set(e.id, e);
  const moved = (cur, it) => {   // 구글의 새 시간·제목을 반영 (번호도 새 것으로)
    const note = withGm(Object.assign({}, cur.note, { _sig: sigOf(it) }), it.gm);
    return reclass(Object.assign({}, cur, { title: it.title, day: it.day, startMin: it.startMin, endMin: it.endMin, note, srcKey: cur.source === 'ics' ? it.key : cur.srcKey, srcKeys: withKey(cur, it.key) }), no);
  };
  for (const it of items) {
    seen.add(it.key);
    let cur = byKey.get(it.key);
    if (!cur && it.rid != null) cur = byKey.get(it.uid + '@' + it.rid);   // 반복 일정의 한 회차를 옮긴 경우: 원래 회차의 번호를 이어 쓴다
    if (!cur && it.nonrec) cur = (byUid.get(it.uid) || []).find(e => !claimed.has(e.id) && !keysOf(e).some(k => itemKeys.has(k)));   // 반복 없는 일정을 옮긴 경우: 같은 번호의 옛 일정
    if (cur && claimed.has(cur.id)) cur = null;
    if (!cur) {
      if (it.cancelled) continue;
      const g = guessKind(it.title, no), cand = { day: it.day, startMin: it.startMin, endMin: it.endMin, title: it.title, kind: g.kind, member: '' };
      const twin = PAID(g.kind) ? existing.find(e => !claimed.has(e.id) && !taken.has(e.id) && e.source !== 'ics' && keysOf(e).length === 0 && e.status !== 'cancel' && twinOf(e, cand)) : null;
      if (twin) {   // 같은 수업이 이미 다른 곳에서 들어와 있다: 새로 만들지 않고 이어 붙인다
        taken.add(twin.id);
        const t2 = Object.assign({}, twin, { srcKeys: withKey(twin, it.key) });
        put(!hasContent(twin) && !(twin.note && twin.note._sig) && twin.source !== 'manual' ? moved(t2, it) : t2);
        continue;
      }
      add.push(newEvent({ day: it.day, startMin: it.startMin, endMin: it.endMin, title: it.title, kind: g.kind, member: !g.sure && PAID(g.kind) ? nameOf(it.title) || '' : '', source: 'ics', srcKey: it.key, kindSure: g.sure,
        note: withGm({ _sig: sigOf(it) }, PAID(g.kind) || nameOf(it.title) ? it.gm : '') }));
      continue;
    }
    claimed.add(cur.id);
    if (cur.note && (cur.note._gone || cur.note._keep)) { const n2 = Object.assign({}, cur.note); delete n2._gone; delete n2._keep; cur = Object.assign({}, cur, { note: n2 }); put(cur); }   // 구글에 다시 나타나면 '구글에 없음' 표시를 걷는다
    if (cur.status === 'cancel' && cur.note && cur.note._gc && !it.cancelled) {   // 가져오기가 취소로 바꿨던 일정이 구글에 다시 나타나면 되살린다
      const note = Object.assign({}, cur.note); delete note._gc;
      put(moved(Object.assign({}, cur, { status: 'planned', note }), it));
    } else if (untouched(cur) || follows(cur)) {
      if (it.cancelled) { if (untouched(cur)) cancel.push(Object.assign({}, cur, { status: 'cancel', note: Object.assign({}, cur.note, { _gc: 1 }) })); continue; }
      if (sigOf(cur) !== sigOf(it) || (cur.note.gm || '') !== (it.gm || '') || !keysOf(cur).includes(it.key)) put(moved(cur, it));
      else { const r = reclass(cur, no); if (r !== cur) put(r); }
    }
  }
  // 캘린더에서 사라진 일정: 기간 안이고 손대지 않았으면 취소로 남긴다
  for (const e of new Set(byKey.values())) {
    if (claimed.has(e.id) || keysOf(e).some(k => seen.has(k)) || e.day < from || e.day > to) continue;
    if (!untouched(e)) {   // 기록이 있거나 직접 만든 일정은 지우거나 취소하지 않고 '구글에 없음' 표시만 붙인다 (사람이 '그대로 두기'를 누른 것은 다시 붙이지 않는다)
      if (e.status === 'planned' && !(e.note && (e.note._gone || e.note._keep))) put(Object.assign({}, e, { note: Object.assign({}, e.note, { _gone: 1 }) }));
      continue;
    }
    cancel.push(Object.assign({}, e, { status: 'cancel', note: Object.assign({}, e.note, { _gc: 1 }) }));   // _gc: 가져오기가 취소한 표시 (사람이 취소한 것과 구분)
  }
  // 구글과 한 번도 이어지지 않은 수업(WLP·룬PT)이 오늘까지 예정인 채로 남아 있고 같은 시간대 구글에 같은 사람이 없으면 '구글에 없음' 표시만 붙인다 (지우지 않는다)
  const today = opts && opts.today;
  if (today && items.length) for (const e of existing) {
    if (keysOf(e).length || claimed.has(e.id) || taken.has(e.id) || out.has(e.id) || e.source === 'ics' || e.source === 'manual' || e.status !== 'planned' || !isPaidKind(e.kind) || !nameKey(e)) continue;
    if (e.day < from || e.day > today || (e.note && (e.note._gone || e.note._keep))) continue;
    if (items.some(i => !i.cancelled && i.day === e.day && twinOf(e, { day: i.day, startMin: i.startMin, endMin: i.endMin, title: i.title, kind: guessKind(i.title, no).kind, member: '' }))) continue;
    put(Object.assign({}, e, { note: Object.assign({}, e.note, { _gone: 1 }) }));
  }
  // 이미 같은 수업이 둘로 들어와 있으면 하나로 합친다
  const cancelIds = new Set(cancel.map(e => e.id));
  const view = existing.filter(e => !cancelIds.has(e.id)).map(e => out.get(e.id) || e).concat(add);
  const live = view.filter(e => e.status !== 'cancel' && isPaidKind(e.kind) && nameKey(e));
  const seenNow = e => keysOf(e).some(k => itemKeys.has(k));
  const score = e => (hasContent(e) ? 8 : 0) + (e.source !== 'ics' ? 6 : 0) + (seenNow(e) ? 4 : 0);
  const done = new Set(), remove = [];
  live.slice().sort((a, b) => score(b) - score(a) || String(a.id).localeCompare(String(b.id))).forEach(k => {
    if (done.has(k.id) || gone.has(k.id)) return;
    live.forEach(l => {
      if (l === k || done.has(l.id) || gone.has(l.id) || done.has(k.id) || !twinOf(k, l)) return;
      if (!keysOf(k).length && !keysOf(l).length) return;   // 구글과 관계없는 둘(WLP·룬PT 끼리)은 건드리지 않는다
      if (hasContent(l)) return;   // 내용이 적힌 쪽은 지우지 않는다
      let kk = Object.assign({}, out.get(k.id) || k);
      const lk = keysOf(l); lk.forEach(key => { kk.srcKeys = withKey(kk, key); });
      const gl = items.find(i => lk.includes(i.key));
      if (gl && !hasContent(kk) && kk.status === 'planned' && (kk.note && kk.note._sig === sigOf(kk) || (!(kk.note && kk.note._sig) && kk.source !== 'manual'))) kk = moved(kk, gl);
      if (add.includes(k)) add[add.indexOf(k)] = kk; else put(kk);
      if (add.includes(l)) add.splice(add.indexOf(l), 1); else remove.push(l);
      gone.add(l.id); done.add(l.id);
    });
  });
  const update = [...out.values()].filter(e => !gone.has(e.id) && !cancelIds.has(e.id));
  return { add, update, cancel, remove };
}
