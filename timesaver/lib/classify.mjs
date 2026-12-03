// 타임세이버 순수 로직 2: 이름 찾기 → 수업 분류 → 회원 묶기(별칭) → 중복 판정.
import { dayStart, lev1 } from './core.mjs';

export const CATS = [['pt', 'PT'], ['ot', 'OT'], ['sv', '서비스'], ['meal', '식사'], ['family', '가정'], ['other', '기타 노이즈'], ['dup', '중복']];
export const CATN = Object.fromEntries(CATS); CATN.unk = '미분류';
export const PAID = c => c === 'pt' || c === 'ot' || c === 'sv';
export const NOISE = c => c === 'meal' || c === 'family' || c === 'other';
export const titleKey = t => (t || '').replace(/\s+/g, ' ').trim();

export const KW = {
  meal: /식사|점심|저녁|아침|런치|디너|밥|커피|간식/,
  family: /가정|육아|어린이집|유치원|가족|아내|와이프|아이|딸|등원|하원|장보기/,
  other: /회의|미팅|청소|교육|세미나|휴무|휴식|점검|병원|출근|퇴근|이동|개인운동|휴가|연차/,
};
export const NOT_NAME = ['회원', '고객', '선생', '쌤', '트레이너', '센터', '수업', '보강', '오티', '서비스', '무료', '체험', '노쇼', '취소', '캔슬', '불참', '펑크', '당일', '스쿼트', '벤치', '데드', '런지', '플랭크', '스트레칭', '운동', '루틴', '상담', '점검', '스케줄'];
export const ALIAS_MAX_STEPS = 6;

export const emptyCfg = () => ({ members: [], noshow: ['노쇼', 'no show', 'noshow', '불참', '펑크'], cancel: ['취소', '캔슬', 'cancel'], exclude: ['상담', '점검', '정리'], notName: [] });

const isNoiseWord = w => KW.meal.test(w) || KW.family.test(w) || KW.other.test(w);

// 별칭 따라가기. 단계 제한(순환·체인 방지).
export function aliasOf(m, alias) {
  for (let i = 0; i < ALIAS_MAX_STEPS && m && alias[m] && alias[m] !== m; i++) m = alias[m];
  return m;
}

// 별칭 추가. 순환이면 거부한다. from을 to로 합친다.
export function setAlias(alias, from, to) {
  if (!from || !to || from === to) return { ok: false, why: '같은 이름이에요' };
  const target = aliasOf(to, alias);
  if (target === from) return { ok: false, why: '서로를 가리키는 순환이라 합칠 수 없어요' };
  // from을 가리키던 기존 별칭은 새 대상으로 옮겨 체인을 짧게 유지한다.
  for (const k of Object.keys(alias)) if (alias[k] === from) alias[k] = target;
  alias[from] = target;
  return { ok: true };
}

// 합치면 안 될 수 있는 이름인가: 성만 다르거나 글자 하나만 다르면 경고 문구를 돌려준다.
export function mergeWarning(a, b) {
  if (!a || !b || a === b) return null;
  const sameGiven = a.length === 3 && b.length === 3 && a.slice(1) === b.slice(1) && a[0] !== b[0];
  if (sameGiven) return a + '와 ' + b + '는 성이 달라요. 다른 사람일 수 있어요.';
  if (lev1(a, b)) return a + '와 ' + b + '는 글자 하나만 달라요. 다른 사람일 수 있어요.';
  return null;
}

// 1단계: 사람 이름 찾기 — 명단 → 'OO님' → 3글자 → (수업 표기가 있으면) 2~4글자
export function findPerson(title, cfg) {
  const stop = [...NOT_NAME, ...(cfg.notName || [])];
  for (const m of [...cfg.members].sort((a, b) => b.length - a.length)) { if (m && title.includes(m)) return { name: m, how: '명단' }; }
  const nim = [...title.matchAll(/([가-힣]{2,4})\s*님/g)].map(m => m[1]).find(n => !stop.includes(n) && !isNoiseWord(n));
  if (nim) return { name: nim, how: '님' };
  let c = title.replace(/\b(PT|OT|SV)\b/gi, ' ');
  [...stop, ...cfg.noshow, ...cfg.cancel].filter(Boolean).forEach(k => { c = c.split(k).join(' '); });
  const toks = (c.match(/[가-힣]{2,4}/g) || []).filter(w => !isNoiseWord(w) && !cfg.exclude.some(k => w.includes(k)));
  const t3 = toks.find(w => w.length === 3);
  if (t3) return { name: t3, how: '3글자' };
  const tagged = /\b(PT|OT|SV)\b|오티|서비스|노쇼|취소|캔슬|불참|펑크/i.test(title);
  if (tagged && toks[0]) return { name: toks[0], how: '수업표기' };
  return null;
}

// 2단계: 수업/수업 아님 + 유형 추정. 명단 밖에서 찾은 이름은 guess(추정)로 표시한다.
export function suggest(ev, cfg) {
  const title = ev.title || '', low = title.toLowerCase();
  const p = findPerson(title, cfg);
  let cat = null; const member = p ? p.name : null;
  if (/서비스|\bsv\b/i.test(title)) cat = 'sv';
  else if (/오티|\bot\b|무료|체험/i.test(title)) cat = 'ot';
  if (!cat && p) cat = 'pt';
  if (!cat) {
    const n = ['meal', 'family', 'other'].find(k => KW[k].test(title));
    if (n) cat = n; else if (cfg.exclude.some(k => low.includes(k))) cat = 'other';
  }
  if (!cat) cat = 'unk';
  return { cat, member: PAID(cat) ? member : null, guess: !!p && p.how !== '명단', how: p ? p.how : null, person: !!p };
}

// 상태: 완료 / 취소 / 노쇼. 제목에 노쇼와 취소가 같이 있으면 노쇼가 우선.
export function statusOf(ev, cfg) {
  const low = (ev.title || '').toLowerCase(); let s = 'done';
  if (ev.cancelled || cfg.cancel.some(k => low.includes(k))) s = 'cancel';
  if (cfg.noshow.some(k => low.includes(k))) s = 'noshow';
  return s;
}

// 규칙(제목→분류·회원)·별칭·일정별 수정(ov)을 겹쳐 최종 분류를 만든다. 우선순위: 일정별 수정 > 규칙 > 추정.
export function resolveAll(evs, DBx, st, cfg) {
  return evs.map(ev => {
    const sg = suggest(ev, cfg), key = titleKey(ev.title), r = DBx.rules[key] || {}, o = st.ov[ev.id] || {};
    const gcat = r.cat || sg.cat;
    const gmember = aliasOf(r.member !== undefined ? r.member : sg.member, DBx.alias);
    const cat = o.cat || gcat;
    let member = o.member !== undefined ? aliasOf(o.member, DBx.alias) : gmember;
    if (!PAID(cat)) member = null;
    const autoStatus = statusOf(ev, cfg);
    return Object.assign({}, ev, { key, sg, gcat, gmember, rule: !!r.cat, cat, member, conf: !!(o.cat || r.cat), status: o.status || autoStatus, autoStatus });
  });
}

// 이름 없이 남은 일정(누락 검토): 수업이 아니라고 분류됐지만 사람 이름도 없는 미분류.
export const unnamed = res => res.filter(e => e.cat === 'unk' && !e.sg.person);

// 제목이 같은 일정끼리 묶는다. 확정 안 된 것·건수 많은 것이 먼저.
export function buildGroups(res) {
  const m = new Map();
  res.forEach(e => {
    let g = m.get(e.key);
    if (!g) { g = { key: e.key, title: e.title || '(제목 없음)', n: 0, first: e.start, last: e.start, cat: e.gcat, member: e.gmember, conf: e.rule, guess: e.sg.guess && !e.rule, how: e.sg.how, person: e.sg.person }; m.set(e.key, g); }
    g.n++; g.first = Math.min(g.first, e.start); g.last = Math.max(g.last, e.start);
  });
  return [...m.values()].sort((a, b) => (a.conf - b.conf) || (b.n - a.n) || a.title.localeCompare(b.title, 'ko'));
}

// 비슷한 제목 묶음 제안: 공백·대소문자·기호 차이만 있는 키를 한 묶음으로 본다.
export function similarTitleSets(groups) {
  const norm = t => t.toLowerCase().replace(/[\s\-_.,()[\]/]+/g, '');
  const m = new Map();
  groups.forEach(g => { const k = norm(g.key); if (!m.has(k)) m.set(k, []); m.get(k).push(g.key); });
  return [...m.values()].filter(l => l.length > 1);
}

// 중복 판정: 시간이 겹치거나, 같은 회원·같은 날 90분 이내
export const link = (a, b) => (a.start < b.end && b.start < a.end) || (a.member && a.member === b.member && dayStart(a.start) === dayStart(b.start) && Math.abs(a.start - b.start) <= 90 * 6e4);

export function buildClusters(res, st) {
  const L = res.filter(e => PAID(e.cat) && !(st.ov[e.id] && st.ov[e.id].sep)).sort((a, b) => a.start - b.start);
  const cl = [];
  for (const e of L) { const h = cl.find(c => c.some(x => link(x, e))); if (h) h.push(e); else cl.push([e]); }
  const score = e => (e.desc || '').length * 2 + (e.title || '').length + (e.member ? 5 : 0);
  return cl.filter(c => c.length > 1).map(c => {
    let keep = c[0]; c.forEach(e => { if (score(e) > score(keep) || (score(e) === score(keep) && e.start > keep.start)) keep = e; });
    return { items: c, keep: keep.id, id: c.map(e => e.id).join('|') };
  });
}

// 겹침 정리: 남길 일정 외는 dup으로 표시하는 수정(ov) 조각을 돌려준다.
export function clusterPatch(cl, keepId) {
  const p = {};
  cl.items.forEach(e => { if (e.id !== keepId) p[e.id] = { cat: 'dup' }; });
  return p;
}
// "둘 다 유지": 모두 별개 수업으로 본다.
export function clusterKeepBoth(cl) {
  const p = {};
  cl.items.forEach(e => { p[e.id] = { sep: true }; });
  return p;
}
