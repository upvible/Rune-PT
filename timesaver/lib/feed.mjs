// 캘린더 주소(ICS) 연결: 주소 확인, 일정 변환, 기존 일정과 맞추기. 읽기만 하므로 원본 캘린더는 바뀌지 않는다.
import { parseICS, instances, dayStart, ymd, DAY } from './core.mjs';
import { newEvent } from './cell.mjs';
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
    return { key: i.uid + '@' + i.start, title: i.title || '', day: ymd(i.start), startMin, endMin, cancelled: !!i.cancelled, gm: gmemoOf(i.title, i.desc) };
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

// 기존 일정(source 'ics')과 새로 가져온 일정을 맞춘다. 반환: { add, update, cancel } (모두 셀 일정 배열)
export function planSync(existing, items, from, to, opts) {
  const no = (opts && opts.no) || [];
  const byKey = new Map(); existing.filter(e => e.source === 'ics' && e.srcKey).forEach(e => byKey.set(e.srcKey, e));
  const seen = new Set(), add = [], update = [], cancel = [];
  const uniq = new Map(); for (const it of items) if (!uniq.has(it.key)) uniq.set(it.key, it);   // 같은 번호가 둘이면 하나만 (저장할 때 중복 오류로 전체가 막히지 않게)
  items = [...uniq.values()];
  const untouched = e => e.status === 'planned' && e.note && e.note._sig === sigOf(e) && !e.note.memo && !e.note.task && !e.note.next && !e.note.cat;
  for (const it of items) {
    seen.add(it.key);
    const cur = byKey.get(it.key);
    if (!cur) {
      if (it.cancelled) continue;
      const g = guessKind(it.title, no);
      add.push(newEvent({ day: it.day, startMin: it.startMin, endMin: it.endMin, title: it.title, kind: g.kind, member: !g.sure && PAID(g.kind) ? nameOf(it.title) || '' : '', source: 'ics', srcKey: it.key, kindSure: g.sure,
        note: withGm({ _sig: sigOf(it) }, PAID(g.kind) || nameOf(it.title) ? it.gm : '') }));
    } else if (cur.status === 'cancel' && cur.note && cur.note._gc && !it.cancelled) {   // 가져오기가 취소로 바꿨던 일정이 구글에 다시 나타나면 되살린다
      const note = Object.assign({}, cur.note); delete note._gc;
      update.push(reclass(Object.assign({}, cur, { status: 'planned', title: it.title, day: it.day, startMin: it.startMin, endMin: it.endMin, note: withGm(Object.assign(note, { _sig: sigOf(it) }), it.gm) }), no));
    } else if (untouched(cur)) {
      if (it.cancelled) { cancel.push(Object.assign({}, cur, { status: 'cancel', note: Object.assign({}, cur.note, { _gc: 1 }) })); continue; }
      if (sigOf(cur) !== sigOf(it) || (cur.note.gm || '') !== (it.gm || '')) update.push(reclass(Object.assign({}, cur, { title: it.title, day: it.day, startMin: it.startMin, endMin: it.endMin, note: withGm(Object.assign({}, cur.note, { _sig: sigOf(it) }), it.gm) }), no));
      else { const r = reclass(cur, no); if (r !== cur) update.push(r); }
    }
  }
  // 캘린더에서 사라진 일정: 기간 안이고 손대지 않았으면 취소로 남긴다
  for (const [k, e] of byKey) {
    if (seen.has(k) || e.day < from || e.day > to || !untouched(e)) continue;
    cancel.push(Object.assign({}, e, { status: 'cancel', note: Object.assign({}, e.note, { _gc: 1 }) }));   // _gc: 가져오기가 취소한 표시 (사람이 취소한 것과 구분)
  }
  return { add, update, cancel };
}
