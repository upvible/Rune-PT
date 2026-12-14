// 타임세이버 순수 로직 3: 회원별 집계와 월말 잔여 계산, 내보내기 표 만들기.
import { dayStart, mdw, ymd, hm, WD, num, lev1, toCSV } from './core.mjs';
import { PAID, CATN } from './classify.mjs';

export const ST_NAME = { done: '진행', noshow: '노쇼', cancel: '취소' };

// opt.nsInPT: 차감된 노쇼를 "PT 정산" 수치에 포함할지(기본 포함)
// opt.cancels: {회원이름: {ded: 차감된 취소 수, comp: 보상(서비스권) 수}}  앱에서 취소로 바꾼 기록(전날 밤 12시 전 변경은 빠짐). 없으면 취소는 차감하지 않아요
// opt.nsDefaultDed: 노쇼 차감 기본값(기본 차감). 일정별 수정 ov[id].ded 가 있으면 그것이 우선.
export function computeAll(res, names, st, opt) {
  opt = Object.assign({ nsInPT: true, nsDefaultDed: true }, opt || {});
  const by = new Map();
  names.forEach(n => { if (n) by.set(n, []); });
  res.forEach(e => { if (!PAID(e.cat)) return; const k = e.member || '(이름 미지정)'; if (!by.has(k)) by.set(k, []); by.get(k).push(e); });
  const rows = [];
  for (const [name, list0] of by) { let list = list0;
    list.sort((a, b) => a.start - b.start);
    const m = Object.assign({ openReg: '', openSvc: '', adjReg: '', adjSvc: '', memo: '', ok: false }, st.members[name] || {});
    const c = { pt: 0, ot: 0, sv: 0, nsPT: 0, nsSV: 0, ns: 0, cancel: 0 };
    const dayMap = new Map();
    // 도중에 서비스로 전환: 진행한 PT 중 마지막 N회를 서비스로 본다 (N은 진행한 PT 수를 넘지 못한다)
    const donePT = list.filter(e => e.status === 'done' && e.cat === 'pt');
    const shift = Math.max(0, Math.min(Math.floor(num(m.svShift) || 0), donePT.length));
    if (shift) { const ids = new Set(donePT.slice(-shift).map(e => e.id)); list = list.map(e => ids.has(e.id) ? Object.assign({}, e, { cat: 'sv', shifted: true }) : e); }
    list.forEach(e => {
      const o = st.ov[e.id] || {}, s = e.status, type = e.cat;
      if (s === 'done') { c[type]++; const k = dayStart(e.start); dayMap.set(k, (dayMap.get(k) || 0) + 1); }
      else if (s === 'noshow') {
        c.ns++;
        const ded = o.ded !== undefined ? !!o.ded : opt.nsDefaultDed;
        if (ded) { if (type === 'pt') c.nsPT++; else if (type === 'sv') c.nsSV++; }
      } else c.cancel++;
    });
    const cx = (opt.cancels && opt.cancels[name]) || { ded: 0, comp: 0 };
    c.cancelDed = cx.ded; c.cancelComp = cx.comp;
    const n = c.pt + c.ot + c.sv;
    const oR = num(m.openReg), oS = num(m.openSvc);
    rows.push({
      name, m, c, n, list, shift, dates: [...dayMap].map(([k, v]) => mdw(k) + (v > 1 ? '×' + v : '')), dayCount: dayMap.size,
      settle: c.pt + (opt.nsInPT ? c.nsPT : 0),
      closeReg: oR == null ? null : oR - c.pt - c.nsPT - cx.ded + (num(m.adjReg) || 0),
      closeSvc: oS == null ? null : oS - c.sv - c.nsSV + cx.comp + (num(m.adjSvc) || 0),
      needReview: !m.ok && c.pt >= 1 && c.pt <= 2, similar: [],
    });
  }
  rows.forEach(r => { rows.forEach(o => { if (o !== r && lev1(r.name, o.name)) r.similar.push(o.name); }); });
  rows.sort((a, b) => (b.needReview - a.needReview) || a.name.localeCompare(b.name, 'ko'));
  return rows;
}

// OT만 있는 회원: 진행·노쇼한 PT·서비스가 하나도 없고 OT가 있다.
export const isOTOnly = r => r.c.ot > 0 && r.c.pt + r.c.sv + r.c.ns === 0;
// 정규가 모자라고 서비스가 남을 때 전환하면 맞는 횟수
export const suggestShift = r => (r.closeReg != null && r.closeSvc != null && r.closeReg < 0 && r.closeSvc > 0) ? Math.min(-r.closeReg, r.closeSvc) : 0;

export function levelLabel(r) {
  if (r.name === '(이름 미지정)') return ['이름 지정 필요', 'c-bad'];
  if (r.m.ok) return ['확인 완료', 'c-ok'];
  if (r.c.pt === 1) return ['OT 가능성 높음 (PT 1회)', 'c-ot'];
  if (r.c.pt === 2) return ['OT 가능성 (PT 2회·검토)', 'c-warn'];
  if (r.c.pt >= 3) return ['PT 가능성 높음', 'c-pt'];
  return [r.n ? 'PT 없음' : '진행 없음', 'c-warn'];
}

export function summaryLine(r, nl) {
  const t = [r.name + ': ' + (r.dates.length ? r.dates.join(', ') + ' (' + r.dayCount + '일)' : '진행 없음')];
  t.push('총 ' + r.n + '회 진행 [PT ' + r.c.pt + ' / OT ' + r.c.ot + ' / 서비스 ' + r.c.sv + ']');
  if (r.c.ns) t.push('노쇼 ' + r.c.ns + '회(차감 ' + (r.c.nsPT + r.c.nsSV) + ')');
  if (r.c.cancel) t.push('취소 ' + r.c.cancel + '회' + (r.c.cancelDed || r.c.cancelComp ? '(차감 ' + (r.c.cancelDed || 0) + ' · 보상 ' + (r.c.cancelComp || 0) + ')' : ''));
  if (r.closeReg != null || r.closeSvc != null) t.push(nl + ' 잔여 정규 ' + (r.closeReg == null ? '-' : r.closeReg) + '회 / 서비스 ' + (r.closeSvc == null ? '-' : r.closeSvc) + '회');
  if (r.m.memo) t.push('특이사항: ' + r.m.memo);
  return t.join(' · ');
}

export const nextLabel = month => ((+month.slice(5) % 12) + 1) + '월';
const blank = v => v == null ? '' : v;

export function summaryCSV(calc) {
  const rows = [['회원', '진행일', '진행일수', '총 진행', 'PT 정산', 'PT', 'OT', '서비스', '노쇼', '노쇼 차감', '취소', '월초 정규', '월초 서비스', '조정 정규', '조정 서비스', '월말 정규', '월말 서비스', '특이사항']];
  calc.forEach(r => rows.push([r.name, r.dates.join(' '), r.dayCount, r.n, r.settle, r.c.pt, r.c.ot, r.c.sv, r.c.ns, r.c.nsPT + r.c.nsSV, r.c.cancel, r.m.openReg, r.m.openSvc, r.m.adjReg, r.m.adjSvc, blank(r.closeReg), blank(r.closeSvc), r.m.memo]));
  return toCSV(rows);
}
export function carryCSV(calc, month) {
  const nl = nextLabel(month);
  const rows = [['회원명', nl + ' 시작 정규 잔여', nl + ' 시작 서비스 잔여', '특이사항']];
  calc.forEach(r => rows.push([r.name, blank(r.closeReg), blank(r.closeSvc), r.m.memo]));
  return toCSV(rows);
}
export function pureCSV(res) {
  const rows = [['회원', '날짜', '요일', '시작', '종료', '구분', '상태', '원래 제목']];
  res.filter(e => PAID(e.cat)).sort((a, b) => (a.member || '').localeCompare(b.member || '', 'ko') || a.start - b.start)
    .forEach(e => rows.push([e.member || '', ymd(e.start), WD[new Date(e.start).getUTCDay()], hm(e.start), hm(e.end), CATN[e.cat], ST_NAME[e.status], e.title]));
  return toCSV(rows);
}
export const reportText = (calc, month) => calc.filter(r => r.list.length || r.n).map(r => summaryLine(r, nextLabel(month))).join('\n');

// 회원목록 CSV(imp = {rows, nameCol, regCol, svcCol})에 월말 잔여를 넣은 갱신본
export function updatedListCSV(imp, calc) {
  if (!imp) return '';
  const map = new Map(calc.map(r => [r.name, r]));
  const out = [imp.rows[0].slice()];
  for (let i = 1; i < imp.rows.length; i++) {
    const row = imp.rows[i].slice(), r = map.get((row[imp.nameCol] || '').trim());
    if (r) { if (imp.regCol >= 0 && r.closeReg != null) row[imp.regCol] = r.closeReg; if (imp.svcCol >= 0 && r.closeSvc != null) row[imp.svcCol] = r.closeSvc; }
    out.push(row);
  }
  return toCSV(out);
}
export function importReport(imp, calc) {
  if (!imp) return '';
  const names = new Set(imp.rows.slice(1).map(r => (r[imp.nameCol] || '').trim()));
  const cl = calc.filter(r => r.list.length).map(r => r.name), miss = [], sim = [];
  cl.forEach(n => { if (!names.has(n)) { const s = [...names].filter(x => lev1(x, n)); (s.length ? sim : miss).push(n + (s.length ? ' ↔ ' + s.join(', ') : '')); } });
  return '회원목록 ' + (imp.rows.length - 1) + '명 중 이번 달 수업 회원 ' + (cl.length - miss.length - sim.length) + '/' + cl.length + '명 이름 일치'
    + (sim.length ? ' · 이름이 비슷해 확인 필요: ' + sim.join(' / ') : '') + (miss.length ? ' · 회원목록에 없음: ' + miss.join(', ') : '');
}
// 회원목록 CSV 헤더에서 열 자동 추정
export function guessColumns(rows) {
  const H = rows[0].map(x => x.trim()), find = re => H.findIndex(h => re.test(h));
  return { rows, nameCol: Math.max(0, find(/이름|성명|회원/)), regCol: H.findIndex(h => /정규|잔여|남은/.test(h) && !/서비스/.test(h)), svcCol: find(/서비스/) };
}
// 불러온 회원목록의 잔여를 월초 칸에 채운다. 채운 사람 수를 돌려준다.
export function fillOpening(imp, calc, st) {
  let n = 0;
  imp.rows.slice(1).forEach(row => {
    const nm = (row[imp.nameCol] || '').trim(), r = calc.find(x => x.name === nm); if (!r) return;
    const m = st.members[nm] || (st.members[nm] = {});
    if (imp.regCol >= 0) m.openReg = String(row[imp.regCol] || '').trim();
    if (imp.svcCol >= 0) m.openSvc = String(row[imp.svcCol] || '').trim();
    n++;
  });
  return n;
}
