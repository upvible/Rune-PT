// 공통 셀: 룬PT·WLP·타임세이버가 같이 읽는 선생님별 일정. 이 파일은 순수 함수만 둔다(저장은 cellstore.mjs).
// 일정 = { id, day:'YYYY-MM-DD', startMin, endMin, kind, status, title, member, note:{memo,...}, source, srcKey, srcKeys:[{src,key}], kindSure, submittedAt, rev, updatedAt }
import { lev1 } from './core.mjs';
import { otSignal } from './sensors.mjs';

export const KINDS = [['pt', 'PT'], ['ot', 'OT'], ['sv', '서비스'], ['meal', '식사'], ['family', '가정'], ['other', '기타']];
// 빠른 전환 칩. 취소는 상태, 일상·회의·약속·사랑은 종류 '기타'에 note.cat 으로 붙인다(DB 종류 제한을 건드리지 않으려고).
export const CAT_CHIPS = [['daily', '일상'], ['pt', 'PT'], ['ot', 'OT'], ['cancel', '취소'], ['meeting', '회의'], ['appt', '약속'], ['love', '사랑']];
const NOTE_CATS = new Set(['daily', 'meeting', 'appt', 'love']);
// 일정이 지금 어느 칩인가: 취소 > 기타+note.cat > 종류
export const catOf = e => e.status === 'cancel' ? 'cancel' : (e.kind === 'other' && e.note && NOTE_CATS.has(e.note.cat)) ? e.note.cat : e.kind;
// 칩을 눌렀을 때 바꿀 값(applyEdit 에 그대로 넘긴다). 취소에서 다른 칩으로 가면 예정으로 되돌린다.
export function catPatch(e, c) {
  if (c === 'cancel') return { status: 'cancel' };
  const p = { status: e.status === 'cancel' ? 'planned' : e.status };
  if (NOTE_CATS.has(c)) { p.kind = 'other'; p.note = { cat: c }; } else { p.kind = c; p.note = { cat: '' }; }   // applyEdit 은 note 를 합치므로 지울 땐 빈 값
  return p;
}
export const STATUSES = [['planned', '예정'], ['done', '완료'], ['noshow', '노쇼'], ['cancel', '취소']];
export const AUTO_SUBMIT_MS = 3 * 3600e3;
export const DEFAULT_LEN = 60;

const WLP_KIND = { PT: ['pt', true], OT1: ['ot', true], OT2: ['ot', true], 상담: ['other', true], 개인운동: ['other', true], 식사: ['meal', true], 청소: ['other', true], 기타: ['other', true] };
const WLP_STATUS = { 예정: 'planned', 완료: 'done', 노쇼: 'noshow', 취소: 'cancel' };
const pad = n => String(n).padStart(2, '0');
export const hmOf = m => pad(Math.floor(m / 60)) + ':' + pad(m % 60);
export const parseHM = s => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s || '')); return m ? +m[1] * 60 + +m[2] : null; };
export const uuid = () => (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
export const dayMs = day => { const [y, m, d] = day.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const dayOf = ms => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day, n) => dayOf(dayMs(day) + n * 864e5);

// ---- 가져오기 ----
// 룬PT: app_state 행 [{key:'tp:2026-11-03', data:{v:[{id,time,name,mid,done,memo}]}}, {key:'tm:ID', data:{v:{id,name}}}]
export function fromRune(rows) {
  const unwrap = d => (d && typeof d === 'object' && 'v' in d) ? d.v : d;
  const names = {}; let skipped = 0; const out = [];
  (rows || []).forEach(r => { if (/^tm:/.test(r.key)) { const m = unwrap(r.data); if (m && m.name) names[r.key.slice(3)] = m.name; } });
  (rows || []).forEach(r => {
    const mm = /^tp:(\d{4}-\d{2}-\d{2})$/.exec(r.key); if (!mm) return;
    const list = unwrap(r.data); if (!Array.isArray(list)) return;
    list.forEach(it => {
      const start = parseHM(it && it.time), name = String((it && (it.name || names[it.mid])) || '').trim();
      if (start == null || !name) { skipped++; return; }
      const memo = String(it.memo || '').trim();
      out.push({ id: uuid(), day: mm[1], startMin: start, endMin: Math.min(1440, start + DEFAULT_LEN), kind: otSignal(name + ' ' + memo) ? 'ot' : 'pt', kindSure: false, status: it.done ? 'done' : 'planned',
        title: name, member: name, note: memo ? { memo } : {}, source: 'rune', srcKey: mm[1] + '|' + it.id, srcKeys: [{ src: 'rune', key: mm[1] + '|' + it.id }], runeMid: it.mid || null, rev: 1 });
    });
  });
  return { events: out, skipped };
}
// WLP: wlp_schedule 행 [{id, day, start_min, kind, member_name, status, memo}]
export function fromWlp(rows) {
  return (rows || []).filter(r => r && r.day && r.start_min != null).map(r => {
    const [kind, sure] = WLP_KIND[r.kind] || ['other', false], start = +r.start_min, name = String(r.member_name || '').trim();
    return { id: uuid(), day: String(r.day).slice(0, 10), startMin: start, endMin: Math.min(1440, start + DEFAULT_LEN), kind, kindSure: sure, status: WLP_STATUS[r.status] || 'planned',
      title: name || r.kind || '', member: PAIDK.has(kind) ? name : '', note: r.memo ? { memo: String(r.memo) } : {}, source: 'wlp', srcKey: String(r.id), srcKeys: [{ src: 'wlp', key: String(r.id) }], rev: 1 };
  });
}
const PAIDK = new Set(['pt', 'ot', 'sv']);
export const isPaidKind = k => PAIDK.has(k);

// ---- 이름 ----
const strip = s => String(s || '').replace(/님$/, '').trim();
export function sameName(a, b) {
  a = strip(a); b = strip(b); if (!a || !b) return false;
  if (a === b) return true;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  return s.length === 2 && l.length === 3 && l.slice(1) === s;
}
// 합치거나 나눌지 물어볼 이름 쌍. apart: 이미 "다른 사람"이라고 한 쌍('가|나'), alias: 이미 합친 이름
export function nameSuggestions(names, apart, alias) {
  const cnt = new Map(); names.forEach(n => { n = strip(n); if (n) cnt.set(n, (cnt.get(n) || 0) + 1); });
  const list = [...cnt.keys()].sort((a, b) => a.localeCompare(b, 'ko')), out = [], ap = new Set(apart || []);
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (ap.has(a + '|' + b) || ap.has(b + '|' + a) || (alias && (alias[a] === b || alias[b] === a))) continue;
    let why = null;
    if (sameName(a, b)) why = '성이 빠진 이름';
    else if (a.length === 3 && b.length === 3 && a.slice(1) === b.slice(1)) why = '성만 달라요';
    else if (lev1(a, b)) why = '글자 하나 차이';
    if (why) out.push({ a, b, why, na: cnt.get(a), nb: cnt.get(b) });
  }
  return out;
}

// ---- 두 곳 합치기 ----
const SRC_RANK = { wlp: 3, manual: 3, google: 2, ics: 2, rune: 1 };
// 서로 다른 원천에서 온 같은 수업(같은 날·시작 30분 이내·같은 사람)을 하나로 합친다. 같은 원천끼리는 합치지 않는다(진짜 이중 수업일 수 있어서).
export function mergeEvents(list, slack) {
  slack = slack == null ? 30 : slack;
  const out = []; let merged = 0;
  [...list].sort((a, b) => a.day.localeCompare(b.day) || a.startMin - b.startMin).forEach(e => {
    const h = out.find(o => o.day === e.day && Math.abs(o.startMin - e.startMin) <= slack && PAIDK.has(o.kind) === PAIDK.has(e.kind) && (sameName(o.member, e.member) || (!o.member && !e.member && o.title === e.title))
      && !o.srcKeys.some(k => k.src === e.source));
    if (!h) { out.push(Object.assign({}, e, { srcKeys: [...e.srcKeys] })); return; }
    merged++;
    const [hi, lo] = (SRC_RANK[e.source] || 0) > (SRC_RANK[h.source] || 0) ? [e, h] : [h, e];
    const memo = [...new Set([hi.note && hi.note.memo, lo.note && lo.note.memo].filter(Boolean))].join('\n');
    const st = hi.status === 'planned' && lo.status !== 'planned' ? lo.status : hi.status;
    const idx = out.indexOf(h);
    out[idx] = Object.assign({}, hi, { id: h.id, status: st, note: Object.assign({}, lo.note, hi.note, memo ? { memo } : {}), srcKeys: [...h.srcKeys, ...e.srcKeys], runeMid: hi.runeMid || lo.runeMid || null, member: hi.member || lo.member, title: hi.member ? hi.title : lo.title });
  });
  return { events: out, merged };
}
export const keySet = events => { const s = new Set(); events.forEach(e => (e.srcKeys || []).forEach(k => s.add(k.src + '|' + k.key))); return s; };
// 이미 공통 셀에 있는 것은 빼고 새로 들어갈 것만 고른다 (다시 가져와도 고친 내용은 그대로)
export const onlyNew = (incoming, existing) => { const have = keySet(existing); return incoming.filter(e => !e.srcKeys.some(k => have.has(k.src + '|' + k.key))); };

// ---- 수정 (옮기면 같은 수업이 그대로 따라가고, 수업 내용(note)은 남는다) ----
export function applyEdit(ev, patch) {
  const e = Object.assign({}, ev, patch);
  const len = ev.endMin - ev.startMin;
  if ('startMin' in patch && !('endMin' in patch)) e.endMin = Math.min(1440, e.startMin + len);
  if (e.endMin <= e.startMin) e.endMin = Math.min(1440, e.startMin + DEFAULT_LEN);
  if (e.startMin >= 1440) e.startMin = 1439;
  if (e.endMin <= e.startMin) e.startMin = e.endMin - 1;
  if ('kind' in patch) e.kindSure = true;
  e.note = Object.assign({}, ev.note, patch.note || {});
  e.rev = (ev.rev || 1) + 1; e.submittedAt = null; e.updatedAt = patch.updatedAt || ev.updatedAt;
  return e;
}
export const newEvent = o => Object.assign({ id: uuid(), kind: 'pt', status: 'planned', title: '', member: '', note: {}, source: 'manual', srcKey: null, srcKeys: [], kindSure: true, rev: 1, submittedAt: null }, o,
  { endMin: o.endMin || Math.min(1440, o.startMin + DEFAULT_LEN) });
// 마지막 입력 3시간이 지나면 자동 제출 대상
export const dueForSubmit = (e, now) => !e.submittedAt && e.updatedAt != null && now - new Date(e.updatedAt).getTime() >= AUTO_SUBMIT_MS;
export const submitState = (e, now) => e.submittedAt ? 'done' : dueForSubmit(e, now) ? 'due' : 'wait';

// ---- DB 행 <-> 일정 ----
export const toRow = e => ({ id: e.id, day: e.day, start_min: e.startMin, end_min: e.endMin, kind: e.kind, status: e.status, title: e.title || '', member_name: e.member || null, note: e.note || {},
  source: e.source, src_key: e.srcKey || null, src_keys: e.srcKeys || [], kind_sure: !!e.kindSure });
export const fromRow = r => ({ id: r.id, ownerId: r.owner_id, day: String(r.day).slice(0, 10), startMin: r.start_min, endMin: r.end_min, kind: r.kind, status: r.status, title: r.title || '', member: r.member_name || '',
  note: r.note || {}, source: r.source, srcKey: r.src_key, srcKeys: r.src_keys || [], kindSure: !!r.kind_sure, submittedAt: r.submitted_at || null, rev: r.rev || 1, updatedAt: r.updated_at || null });

// ---- 정산과 이어 붙이기: 타임세이버가 읽는 일정 모양으로 바꾼다 (시각은 한국시간을 UTC처럼 담는다) ----
export function toTS(e) {
  const base = dayMs(e.day);
  return { id: e.id, uid: e.id, title: e.title || e.member || '', desc: (e.note && e.note.memo) || '', start: base + e.startMin * 6e4, end: base + e.endMin * 6e4, cancelled: e.status === 'cancel', rec: false, cellKind: e.kind, cellStatus: e.status, cellMember: e.member };
}
// 종류를 사람이 정했거나 원천이 알려 준 일정만 확정(ov)으로 넘긴다. 룬PT에서 온 "PT"는 추정이라 센서가 다시 판단한다.
export function cellOv(events) {
  const ov = {};
  events.forEach(e => {
    const o = {};
    if (e.kindSure || e.rev > 1) { o.cat = e.kind; if (isPaidKind(e.kind) && e.member) o.member = e.member; }
    if (e.status === 'noshow' || e.status === 'cancel') o.status = e.status; else if (e.status === 'done') o.status = 'done';
    if (Object.keys(o).length) ov[e.id] = o;
  });
  return ov;
}
export const inRange = (events, fromMs, toMs) => events.filter(e => { const t = dayMs(e.day) + e.startMin * 6e4; return t >= fromMs && t < toMs; });
