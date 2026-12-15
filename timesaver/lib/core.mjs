// 타임세이버 순수 로직 1: 날짜·.ics·반복 일정·CSV. 화면·저장 코드와 섞지 않는다.
// 시각은 모두 "한국 시간으로 밀어 둔 UTC 밀리초"로 다룬다. (getUTC* 로 읽으면 한국 시각)

export const DAY = 864e5;
export const KST = 9 * 36e5;
export const MAX_DAYS = 5000; // 반복 일정 한 건당 확장 한도(일)
export const pad = n => String(n).padStart(2, '0');
export const WD = ['일', '월', '화', '수', '목', '금', '토'];
export const ymd = t => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
export const ym = t => ymd(t).slice(0, 7);
export const hm = t => { const d = new Date(t); return pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };
export const mdw = t => { const d = new Date(t); return (d.getUTCMonth() + 1) + '/' + d.getUTCDate() + '(' + WD[d.getUTCDay()] + ')'; };
export const dayStart = t => Math.floor(t / DAY) * DAY;
export const monthRange = m => { const [y, mo] = m.split('-').map(Number); return [Date.UTC(y, mo - 1, 1), Date.UTC(y, mo, 1)]; };
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// 다른 시간대의 벽시계 시각 t(UTC로 읽은 값)를 한국 시간으로 바꾼다.
function tzToKst(t, tz) {
  const f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map(x => [x.type, x.value]));
  const wall = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return t - (wall - t) + KST;
}

export function parseDT(val, params) {
  params = params || '';
  let m = val.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return { t: Date.UTC(+m[1], m[2] - 1, +m[3]), allDay: true };
  m = val.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/);
  if (!m) return null;
  let t = Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  if (m[7]) t += KST;
  else {
    const tz = (params.match(/TZID=([^;:]+)/) || [])[1];
    if (tz && tz !== 'Asia/Seoul') { try { t = tzToKst(t, tz); } catch (e) { /* 모르는 시간대는 한국 시간으로 본다 */ } }
  }
  return { t, allDay: false };
}

const unesc = s => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

export function parseRule(s) {
  const r = {};
  s.split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) r[p.slice(0, i)] = p.slice(i + 1); });
  const dmap = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };
  let until = null;
  if (r.UNTIL) { const u = parseDT(r.UNTIL, ''); if (u) until = u.allDay ? u.t + DAY - 1 : u.t; }
  const unsupported = [];
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.FREQ)) unsupported.push('FREQ=' + r.FREQ);
  if (r.BYDAY && /\d/.test(r.BYDAY)) unsupported.push('BYDAY=' + r.BYDAY + ' (N번째 요일)');
  if (r.FREQ === 'MONTHLY' && r.BYDAY) unsupported.push('MONTHLY+BYDAY');
  for (const k of ['BYSETPOS', 'BYMONTH', 'BYWEEKNO', 'BYYEARDAY']) if (r[k]) unsupported.push(k);
  return {
    freq: r.FREQ, int: +(r.INTERVAL || 1), count: r.COUNT ? +r.COUNT : 0, until,
    byday: r.BYDAY ? r.BYDAY.split(',').map(x => dmap[x.replace(/[^A-Z]/g, '')]).filter(x => x != null) : null,
    bymd: r.BYMONTHDAY ? r.BYMONTHDAY.split(',').map(Number) : null,
    unsupported,
  };
}

export function parseICS(text) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const evs = []; let cur = null;
  for (const ln of lines) {
    if (ln === 'BEGIN:VEVENT') { cur = { ex: new Set(), title: '', desc: '', status: '', uid: '' }; continue; }
    if (ln === 'END:VEVENT') {
      if (cur && cur.s) {
        const end = cur.e ? cur.e.t : cur.s.t + 36e5;
        evs.push({
          uid: cur.uid || ('u' + evs.length), title: cur.title, desc: cur.desc, status: cur.status,
          start: cur.s.t, end: end > cur.s.t ? end : cur.s.t + 36e5, allDay: cur.s.allDay,
          rrule: cur.rrule || null, ex: cur.ex, rid: cur.rid == null ? null : cur.rid,
        });
      }
      cur = null; continue;
    }
    if (!cur) continue;
    const i = ln.indexOf(':'); if (i < 0) continue;
    const head = ln.slice(0, i), val = ln.slice(i + 1);
    const parts = head.split(';'), N = parts[0].toUpperCase(), params = parts.slice(1).join(';');
    if (N === 'SUMMARY') cur.title = unesc(val);
    else if (N === 'DESCRIPTION') cur.desc = unesc(val);
    else if (N === 'UID') cur.uid = val;
    else if (N === 'STATUS') cur.status = val.toUpperCase();
    else if (N === 'DTSTART') cur.s = parseDT(val, params);
    else if (N === 'DTEND') cur.e = parseDT(val, params);
    else if (N === 'RRULE') cur.rrule = val;
    else if (N === 'EXDATE') val.split(',').forEach(v => { const d = parseDT(v, params); if (d) cur.ex.add(d.t); });
    else if (N === 'RECURRENCE-ID') { const d = parseDT(val, params); if (d) cur.rid = d.t; }
  }
  return evs;
}

// 종일 일정은 수업에서 제외한다. 건수는 알려 준다.
export const countAllDay = raw => raw.filter(e => e.allDay).length;

// [rs, re) 범위에 "시작 시각이 속한" 일정만 펼친다. warns 배열에 지원하지 않는 반복 규칙을 모은다.
export function instances(raw, rs, re, warns) {
  warns = warns || [];
  const out = [], ovr = new Map();
  raw.forEach(e => { if (e.rid != null) ovr.set(e.uid + '|' + e.rid, e); });
  const mk = (e, s, en) => ({ id: e.uid + '@' + s, uid: e.uid, title: e.title, desc: e.desc, start: s, end: en, cancelled: e.status === 'CANCELLED', rec: !!e.rrule, rid: e.rid });
  const inMonth = s => s >= rs && s < re;
  for (const e of raw) {
    if (e.allDay) continue;
    if (e.rid != null || !e.rrule) { if (inMonth(e.start)) out.push(mk(e, e.start, e.end)); continue; }
    const r = parseRule(e.rrule), dur = e.end - e.start, s0 = dayStart(e.start), tod = e.start - s0;
    if (r.unsupported.length) { warns.push({ title: e.title, why: '지원하지 않는 반복 규칙: ' + r.unsupported.join(', ') }); }
    const sd = new Date(s0), sdow = sd.getUTCDay(), wk0 = s0 - ((sdow + 6) % 7) * DAY, days = r.byday || [sdow];
    let cnt = 0, guard = 0, hitGuard = false;
    for (let d = s0; d < re; d += DAY, guard++) {
      if (guard >= MAX_DAYS) { hitGuard = true; break; }
      const dd = new Date(d); let ok = false;
      if (r.freq === 'DAILY') ok = Math.round((d - s0) / DAY) % r.int === 0;
      else if (r.freq === 'WEEKLY') { const wk = Math.floor((d - wk0) / (7 * DAY)); ok = wk % r.int === 0 && days.includes(dd.getUTCDay()); }
      else if (r.freq === 'MONTHLY') { const md = (dd.getUTCFullYear() - sd.getUTCFullYear()) * 12 + dd.getUTCMonth() - sd.getUTCMonth(); ok = md % r.int === 0 && (r.bymd || [sd.getUTCDate()]).includes(dd.getUTCDate()); }
      else if (r.freq === 'YEARLY') ok = dd.getUTCMonth() === sd.getUTCMonth() && dd.getUTCDate() === sd.getUTCDate() && (dd.getUTCFullYear() - sd.getUTCFullYear()) % r.int === 0;
      if (!ok) continue;
      const st = d + tod;
      if (r.until != null && st > r.until) break;
      cnt++; if (r.count && cnt > r.count) break;
      if (e.ex.has(st) || ovr.has(e.uid + '|' + st)) continue;
      if (inMonth(st)) out.push(mk(e, st, st + dur));
    }
    if (hitGuard) warns.push({ title: e.title, why: MAX_DAYS + '일 한도에 걸려 뒤쪽 일정이 빠졌을 수 있어요' });
  }
  return out.sort((a, b) => a.start - b.start);
}

export const num = v => (v === '' || v == null || isNaN(+v)) ? null : +v;

// 글자 하나만 다른 같은 길이 이름인가 (김수진/박수진)
export function lev1(a, b) {
  if (a === b || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i] && ++d > 1) return false;
  return d === 1;
}

export function parseCSV(t) {
  t = t.replace(/^﻿/, '');
  const rows = []; let row = [], f = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(f); f = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(f); f = ''; rows.push(row); row = []; }
    else f += ch;
  }
  if (f !== '' || row.length) { row.push(f); rows.push(row); }
  return rows.filter(r => r.some(x => x !== ''));
}

// 한글 깨짐 방지로 맨 앞에 BOM을 붙인다.
export const toCSV = rows => '﻿' + rows.map(r => r.map(v => { v = v == null ? '' : String(v); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\r\n');
