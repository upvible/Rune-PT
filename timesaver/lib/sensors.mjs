// 타임세이버 센서: 수업수를 눈으로 일일이 보지 않게 확실한 것만 자동으로 분류하고, 애매한 것은 검토 목록으로 모은다.
// 모든 함수는 순수 함수다. 결과(패치)는 확정 전까지 저장하지 않고 시뮬레이션으로만 보여 준다.
import { PAID, resolveAll, buildClusters } from './classify.mjs';

export const STRONG_NOISE = /탈의실|수건|바구니|비품|세탁|비교|반차|당직|대청소|정기\s*미팅|회의|미팅/;
export const OT_TEXT = /오티|(^|[^a-z])ot(?![a-z])/i;
const PHONE = /01[016-9]\d{5,}/;
const SEQ = /(\d{1,3})\s*(?:회차|차시|차(?![가-힣]))|(\d{1,3})\s*\/\s*\d{1,3}/;
const MICRO_MIN = 15;

export const hasPhone = t => PHONE.test((t || '').replace(/[\s-]/g, ''));
export const otSignal = t => OT_TEXT.test(t || '') || hasPhone(t);
export const seqNum = t => { const m = SEQ.exec(t || ''); return m ? +(m[1] || m[2]) : null; };

// ② 이름 자동 학습: "[PT] 김정순 회원님" 같은 줄의 전체 이름으로 성 없는 두 글자 이름을 잇는다.
export function learnAliases(res, existing) {
  const full = new Set();
  res.forEach(e => { const m = (e.title || '').match(/\[(?:PT|OT|SV)\]\s*([가-힣]{3})\s*회원님/i); if (m) full.add(m[1]); });
  const byGiven = new Map();
  full.forEach(f => { const g = f.slice(1); if (!byGiven.has(g)) byGiven.set(g, []); byGiven.get(g).push(f); });
  const alias = {}, ambiguous = [], seen = new Set();
  res.forEach(e => {
    const n = e.member; if (!n || seen.has(n)) return; seen.add(n);
    if (n.length !== 2 || (existing && existing[n])) return;
    const c = byGiven.get(n); if (!c) return;
    if (c.length === 1) alias[n] = c[0]; else ambiguous.push({ name: n, cands: c });
  });
  return { alias, ambiguous };
}

// ④ 잔노이즈: 이름 단서가 약한데 짧거나, 청소·비교 같은 단어가 있거나, 이름 없이 4번 이상 반복되는 일정
export function noiseIds(res) {
  const rep = new Map();
  res.forEach(e => rep.set(e.key, (rep.get(e.key) || 0) + 1));
  const out = new Map();
  res.forEach(e => {
    if (e.conf || (!PAID(e.cat) && e.cat !== 'unk')) return;
    if (e.sg.how === '명단') return;
    const t = e.title || '', dur = (e.end - e.start) / 6e4;
    if (STRONG_NOISE.test(t)) out.set(e.id, '단어');
    else if (dur > 0 && dur <= MICRO_MIN) out.set(e.id, '짧음');
    else if (rep.get(e.key) >= 4 && e.cat === 'unk' && !e.sg.person) out.set(e.id, '반복');
  });
  return out;
}

// ① 자동으로 합쳐도 되는 겹침: 모두 같은 시각·같은 사람
const autoOK = c => c.items.every(e => e.start === c.items[0].start && e.member && e.member === c.items[0].member && !e.conf);

// ⑤ 제목의 회차 번호로 빠진 수업이 없는지 점검
export function sequenceCheck(res) {
  const by = new Map();
  res.forEach(e => { if (!PAID(e.cat) || !e.member || e.status === 'cancel') return; if (!by.has(e.member)) by.set(e.member, []); by.get(e.member).push(e); });
  const out = [];
  for (const [member, list] of by) {
    list.sort((a, b) => a.start - b.start);
    const marks = [];
    list.forEach((e, i) => { if (OT_TEXT.test(e.title || '')) return; const n = seqNum(e.title); if (n != null) marks.push({ i, n, e }); });
    for (let k = 1; k < marks.length; k++) {
      const a = marks[k - 1], b = marks[k], expect = b.n - a.n, actual = b.i - a.i;
      if (expect > 0 && expect !== actual) out.push({ member, from: a.e.start, to: b.e.start, fromN: a.n, toN: b.n, expect, actual });
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

// ③ OT 후보: 명단 밖이고 한 달에 1~3번, 회차 표시 없는 이름 (제안만 한다)
export function otCandidates(res, cfg) {
  const by = new Map();
  res.forEach(e => { if (e.cat !== 'pt' || !e.member || e.status !== 'done') return; if (!by.has(e.member)) by.set(e.member, []); by.get(e.member).push(e); });
  const out = [];
  for (const [member, list] of by) {
    if ((cfg.members || []).includes(member) || list.length > 3) continue;
    if (list.some(e => seqNum(e.title) != null || e.conf)) continue;
    out.push({ member, n: list.length, ids: list.map(e => e.id) });
  }
  return out.sort((a, b) => a.member.localeCompare(b.member, 'ko'));
}

const merge = (st, vov) => { const ov = Object.assign({}, st.ov); Object.keys(vov).forEach(id => { ov[id] = Object.assign({}, vov[id], st.ov[id]); }); return Object.assign({}, st, { ov }); };

// 전체 흐름. on=false면 센서 없이 기존 분류만 돌려준다.
export function analyze(evs, DB, st, cfg, on) {
  const base = resolveAll(evs, DB, st, cfg);
  if (!on) return { res: base, base, sim: null };
  const L = learnAliases(base, DB.alias);
  const DB2 = Object.assign({}, DB, { alias: Object.assign({}, L.alias, DB.alias) });
  const r1 = resolveAll(evs, DB2, st, cfg);
  const vov = {}, kind = {};
  noiseIds(r1).forEach((why, id) => { vov[id] = { cat: 'other' }; kind[id] = 'noise'; });
  r1.forEach(e => { if (!vov[e.id] && !e.conf && e.cat === 'pt' && otSignal(e.title)) { vov[e.id] = { cat: 'ot' }; kind[e.id] = 'ot'; } });
  const r2 = resolveAll(evs, DB2, merge(st, vov), cfg);
  buildClusters(r2, merge(st, vov)).forEach(c => {
    if (!autoOK(c)) return;
    const ot = c.items.some(e => e.cat === 'ot' || otSignal(e.title));
    c.items.forEach(e => { if (e.id === c.keep) { if (ot && e.cat !== 'ot') { vov[e.id] = { cat: 'ot' }; kind[e.id] = 'ot'; } } else { vov[e.id] = { cat: 'dup' }; kind[e.id] = 'dup'; } });
  });
  const st3 = merge(st, vov), res = resolveAll(evs, DB2, st3, cfg);
  const k = { dup: 0, ot: 0, noise: 0 }; Object.values(kind).forEach(v => k[v]++);
  const count = list => list.filter(e => e.cat === 'pt' && e.status === 'done').length;
  const sim = {
    vov, kind, alias: L.alias, ambiguous: L.ambiguous,
    stats: { dup: k.dup, ot: k.ot, noise: k.noise, alias: Object.keys(L.alias).length, pt0: count(base), pt1: count(res) },
    review: { clusters: buildClusters(res, st3), otCand: otCandidates(res, cfg), unk: res.filter(e => e.cat === 'unk').length, seq: sequenceCheck(res) },
  };
  return { res, base, sim };
}
