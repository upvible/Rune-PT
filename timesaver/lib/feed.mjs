// 캘린더 주소(ICS) 연결: 주소 확인, 일정 변환, 기존 일정과 맞추기. 읽기만 하므로 원본 캘린더는 바뀌지 않는다.
import { parseICS, instances, dayStart, ymd, DAY } from './core.mjs';
import { newEvent } from './cell.mjs';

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

// ICS 글 → 셀 일정(아직 id 없는 초안). from/to 는 'YYYY-MM-DD'.
export function feedEvents(text, from, to) {
  const raw = parseICS(text), warns = [];
  const rs = Date.parse(from + 'T00:00:00Z'), re = Date.parse(to + 'T00:00:00Z') + DAY;
  const out = instances(raw, rs, re, warns).map(i => {
    const d0 = dayStart(i.start);
    const startMin = Math.round((i.start - d0) / 6e4);
    const endMin = Math.min(1440, Math.max(startMin + 1, Math.round((i.end - d0) / 6e4)));
    return { key: i.uid + '@' + i.start, title: i.title || '', day: ymd(i.start), startMin, endMin, cancelled: !!i.cancelled };
  });
  return { items: out, warns };
}

// 기존 일정(source 'ics')과 새로 가져온 일정을 맞춘다. 반환: { add, update, cancel } (모두 셀 일정 배열)
export function planSync(existing, items, from, to) {
  const byKey = new Map(); existing.filter(e => e.source === 'ics' && e.srcKey).forEach(e => byKey.set(e.srcKey, e));
  const seen = new Set(), add = [], update = [], cancel = [];
  const untouched = e => e.status === 'planned' && e.note && e.note._sig === sigOf(e) && !e.note.memo && !e.note.task && !e.note.next && !e.note.cat;
  for (const it of items) {
    seen.add(it.key);
    const cur = byKey.get(it.key);
    if (!cur) {
      if (it.cancelled) continue;
      add.push(newEvent({ day: it.day, startMin: it.startMin, endMin: it.endMin, title: it.title, kind: 'pt', source: 'ics', srcKey: it.key, kindSure: false,
        note: { _sig: sigOf(it) } }));
    } else if (untouched(cur)) {
      if (it.cancelled) { cancel.push(Object.assign({}, cur, { status: 'cancel' })); continue; }
      if (sigOf(cur) !== sigOf(it)) update.push(Object.assign({}, cur, { title: it.title, day: it.day, startMin: it.startMin, endMin: it.endMin, note: Object.assign({}, cur.note, { _sig: sigOf(it) }) }));
    }
  }
  // 캘린더에서 사라진 일정: 기간 안이고 손대지 않았으면 취소로 남긴다
  for (const [k, e] of byKey) {
    if (seen.has(k) || e.day < from || e.day > to || !untouched(e)) continue;
    cancel.push(Object.assign({}, e, { status: 'cancel' }));
  }
  return { add, update, cancel };
}
