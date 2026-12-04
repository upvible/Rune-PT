// 재등록 예상: 정산표(월말 잔여 + 월 소진)에서 회원별 수업권과 재등록 시점을 계산한다. 순수 함수만 둔다.
import { num, toCSV } from './core.mjs';

// 열 이름 후보. 센터·선생님마다 다른 표도 열을 고르면 읽을 수 있게 한다.
export const FIELDS = {
  name: ['회원', '회원명', '이름', '성명', '고객'],
  reg: ['월말 정규', '정규 잔여', '잔여 정규', '정규잔여', '잔여횟수', '잔여 횟수', '잔여'],
  svc: ['월말 서비스', '서비스 잔여', '잔여 서비스', '서비스잔여'],
  used: ['소진', '월 소진', '월소진', '사용 횟수', '사용횟수'],
  memo: ['비고', '특이사항', '메모'],
};
const SUPPORT = { openReg: ['월초 정규'], openSvc: ['월초 서비스'], adjReg: ['조정 정규(±)', '조정 정규'], adjSvc: ['조정 서비스(±)', '조정 서비스'], pt: ['PT 정산', 'PT정산'], sv: ['서비스'], done: ['진행'] };
const norm = s => String(s == null ? '' : s).replace(/\s+/g, '').toLowerCase();

export function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 10); i++) if ((rows[i] || []).some(c => FIELDS.name.map(norm).includes(norm(c)))) return i;
  return -1;
}
export const pickSheet = sheets => {
  let best = null, score = -1;
  sheets.forEach((s, i) => {
    const h = findHeader(s.rows); if (h < 0) return;
    const sc = s.rows[h].filter(c => [...FIELDS.reg, ...FIELDS.svc, ...Object.values(SUPPORT).flat()].map(norm).includes(norm(c))).length;
    if (sc > score) { score = sc; best = i; }
  });
  return best;
};
export function guessCols(header) {
  const hn = header.map(norm), find = list => { for (const k of list) { const i = hn.indexOf(norm(k)); if (i >= 0) return i; } return -1; };
  const c = {}; Object.entries(FIELDS).forEach(([k, l]) => { c[k] = find(l); });
  Object.entries(SUPPORT).forEach(([k, l]) => { c[k] = find(l); });
  return c;
}

// 표에서 회원 줄을 읽는다. 월말 잔여가 비어 있으면 월초+조정−소진으로 채운다.
export function parseMembers(rows, cols) {
  const h = findHeader(rows), out = [];
  for (let i = h + 1; i < rows.length; i++) {
    const r = rows[i] || [], name = String(r[cols.name] ?? '').trim();
    if (!name || r.filter(v => v !== '' && v != null).length < 3) continue;
    const g = k => cols[k] >= 0 ? num(r[cols[k]]) : null;
    const ptUsed = g('pt') ?? 0, svUsed = g('sv') ?? 0;
    let used = cols.used >= 0 ? g('used') : (cols.pt >= 0 ? ptUsed + svUsed : g('done'));
    let reg = g('reg'), svc = g('svc'), calc = false;
    if (reg == null && g('openReg') != null) { reg = g('openReg') + (g('adjReg') || 0) - ptUsed; calc = true; }
    if (svc == null && g('openSvc') != null) { svc = g('openSvc') + (g('adjSvc') || 0) - svUsed; calc = true; }
    out.push({ name, reg, svc, used, calc, memo: cols.memo >= 0 ? String(r[cols.memo] ?? '') : '' });
  }
  return out;
}

export const addMonths = (ym, k) => { let [y, m] = ym.split('-').map(Number); m += k; y += Math.floor((m - 1) / 12); m = ((m - 1) % 12 + 12) % 12 + 1; return y + '-' + String(m).padStart(2, '0'); };

export const BUCKETS = [['now', '이번 달 재등록 대상'], ['m1', '1달 뒤 재등록 예상'], ['m2', '2달 뒤 재등록 예상'], ['later', '3달 이상'], ['unk', '판정 불가']];
export const ALERT_TEXT = '피티 마법사 및 인바디 중간점검 권장';
const WEEKS_PER_MONTH = 52 / 12;

// base: 정산표의 월(YYYY-MM). hist: { 'YYYY-MM': { 이름: 소진횟수 } } 이전에 저장해 둔 달.
// 소진 속도는 최근 3개월(있는 달만) 평균, 기록이 없으면 정산표 달 하나만 쓴다.
export function forecast(members, base, hist) {
  const H = hist || {};
  return members.map(m => {
    const burns = [];
    [0, -1, -2].forEach(k => {
      const ym = addMonths(base, k), v = k === 0 ? m.used : (H[ym] || {})[m.name];
      if (v != null && !isNaN(v)) burns.push(+v);
    });
    const avg = burns.length ? burns.reduce((a, b) => a + b, 0) / burns.length : null;
    const remain = m.reg == null && m.svc == null ? null : (m.reg || 0) + (m.svc || 0);
    const weekly = avg ? avg / WEEKS_PER_MONTH : null;
    const monthsLeft = remain != null && avg ? remain / avg : null;
    const weeksLeft = remain != null && weekly ? remain / weekly : null;
    let bucket = 'unk';
    if (remain != null) {
      if (remain <= 0) bucket = 'now';
      else if (monthsLeft != null) bucket = monthsLeft < 1 ? 'now' : monthsLeft < 2 ? 'm1' : monthsLeft < 3 ? 'm2' : 'later';
    }
    return Object.assign({}, m, { remain, avg, months: burns.length, weekly, monthsLeft, weeksLeft, bucket, alert: remain != null && remain > 0 && weeksLeft != null && weeksLeft <= 3 });
  }).sort((a, b) => (a.monthsLeft ?? (a.bucket === 'now' ? -1 : 1e9)) - (b.monthsLeft ?? (b.bucket === 'now' ? -1 : 1e9)) || a.name.localeCompare(b.name, 'ko'));
}

export const fmt1 = v => v == null ? '-' : String(Math.round(v * 10) / 10);

export function renewCSV(list) {
  const lab = Object.fromEntries(BUCKETS);
  return toCSV([['회원', '정규 잔여', '서비스 잔여', '수업권 합계', '월 소진(평균)', '기준 개월', '남은 개월', '재등록 예상', '알림', '비고']]
    .concat(list.map(r => [r.name, r.reg ?? '', r.svc ?? '', r.remain ?? '', fmt1(r.avg), r.months, fmt1(r.monthsLeft), lab[r.bucket], r.alert ? ALERT_TEXT : '', r.memo])));
}

// 다른 앱(수업일지·스케줄)이 읽을 수 있게 저장하는 월 기록: 회원명 → 소진, 회원명 → 잔여
export const snapshot = list => ({ used: Object.fromEntries(list.filter(r => r.used != null).map(r => [r.name, r.used])), bal: Object.fromEntries(list.map(r => [r.name, { reg: r.reg, svc: r.svc }])) });
