/* 개편(2026-12): mv.ff{cue,sign} 오늘의 기댓값 · mv.tasks[{name,part,eq,target,why,dose,memo,alias}] · mv.talk[{who,text}] · mv.out{res,newNow,good} 오늘의 결론 */
/* 무브먼트 노트 계산 (화면 없이 테스트 가능): 에피소드 이름 · 오늘 목표 제안 · 안(1·2·3) 기본값 · 대본 · 과제 · 제출 칸 글
   노트 내용 mv 모양:
     {v:1, cond:'good'|'normal'|'bad'|null, condMemo, ep:{id|null, no, name, mode:'new'|'cont'},
      chal:[{name, lv, roles:{1,2,3}, res:'ok'|'part'|'miss'|null}],
      items:[{ci, role:1|2|3, label, exId|null, name}], hw:[글]|null, sat:1~5|null, acc:'납득'|'반쯤'|'아직'|null, next:{name, goal}} */
const WLP_MV = (() => {
  'use strict';
  const LV = ['올리기', '유지', '보완', '빼기', '전환'];
  const COND = [['good', '좋음'], ['normal', '보통'], ['bad', '안 좋음']];
  const RES = [['ok', '성공'], ['part', '부분'], ['miss', '미달']];
  const ACC = ['납득', '반쯤', '아직'];
  const ROLE = { 1: '안정', 2: '도전', 3: '전환' };
  const MAX_EP = 5, MAX_CH = 3, MAX_ITEMS = 6;
  const cut = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
  const epLabel = e => 'ep' + (e && e.no != null ? e.no : '?') + '. ' + ((e && e.name) || '이름을 지어 주세요');
  const visibleEps = list => (list || []).filter(e => !e.hidden).sort((a, b) => b.no - a.no).slice(0, MAX_EP);
  /* 지난 결과와 오늘 컨디션으로 오늘 목표를 제안 (정하는 사람은 트레이너) */
  function suggest(prevRes, cond) {
    if (cond === 'bad') return prevRes === 'miss' ? '빼기' : '보완';
    if (prevRes === 'ok') return '올리기';
    if (prevRes === 'miss') return '보완';
    return '유지';
  }
  /* 결정 → 어떤 안(1 안정·2 도전·3 전환)을 쓸지 기본값 */
  function defRoles(lv) {
    if (lv === '올리기' || lv === '유지') return { 1: false, 2: true, 3: false };
    if (lv === '전환') return { 1: false, 2: false, 3: true };
    return { 1: true, 2: false, 3: false };      // 보완 · 빼기
  }
  const newChal = (name, lv) => ({ name: cut(name, 20), lv: lv || '유지', roles: defRoles(lv || '유지'), res: null });
  function fresh(prev) {      // prev: 지난 수업의 mv (없으면 null)
    const pc = prev && Array.isArray(prev.chal) ? prev.chal.filter(c => c && c.name) : [];
    const chal = pc.length ? pc.slice(0, MAX_CH).map(c => newChal(c.name, suggest(c.res, null))) : [newChal('', '유지')];
    return { v: 1, cond: null, condMemo: '', ep: null, chal, items: [], hw: null, sat: null, acc: null, next: { name: (prev && prev.next && prev.next.name) || '', goal: (prev && prev.next && prev.next.goal) || '' } };
  }
  const included = (mv, it) => { const c = mv.chal[it.ci]; return !!(c && c.lv !== '빼기' && c.roles && c.roles[it.role]) };
  const activeItems = mv => (mv.items || []).filter(it => it.name && included(mv, it));
  /* 오늘 과제 1~3 (타임세이버 서명 칸용): 도전마다 포함된 첫 운동 */
  function homework(mv) {
    if (Array.isArray(mv.hw)) return mv.hw.map(x => cut(x, 60)).filter(Boolean).slice(0, 3);
    const card = coachRows(mv).filter(q => q.t === 'hw').map(q => cut((q.name ? q.name + ' · ' : '') + q.text, 60));   // 루틴 창의 과제 박스
    const tasks = (Array.isArray(mv.tasks) ? mv.tasks : []).map(taskText).filter(Boolean);
    if (card.length || tasks.length) return [...new Set(card.concat(tasks))].slice(0, 3);
    const out = [];
    mv.chal.forEach((c, ci) => { const it = activeItems(mv).filter(x => x.ci === ci).sort((a, b) => a.role - b.role)[0]; if (it) out.push(cut(it.label ? it.name + ' · ' + it.label : it.name, 60)) });
    return out.slice(0, 3);
  }
  function script(mv) {       // 오늘의 대본: 장면(도전)마다 한 줄
    return mv.chal.filter(c => c.name).map((c, ci) => {
      const its = activeItems(mv).filter(x => x.ci === ci);
      const how = c.lv === '빼기' ? '오늘은 쉬어 가요' : its.length ? its.map(x => x.name).join(' → ') : '운동을 아직 안 골랐어요';
      return { title: c.name, lv: c.lv, text: how };
    });
  }
  const condLabel = c => (COND.find(x => x[0] === c) || [0, ''])[1];
  const resLabel = r => (RES.find(x => x[0] === r) || [0, ''])[1];
  function challengeResult(mv) {     // 타임세이버 '도전 결과' 칸
    const o = mv.out;
    if (o && (o.res || o.newNow)) return cut([outLabel(o.res), o.newNow ? '새로 되는 것: ' + String(o.newNow).trim() : ''].filter(Boolean).join(' · '), 200);
    return mv.chal.filter(c => c.name && c.res).map(c => c.name + ' ' + resLabel(c.res)).join(' · ');
  }
  function special(mv) {             // '특이사항' 칸
    return [mv.cond ? '컨디션 ' + condLabel(mv.cond) : '', mv.condMemo || '', (mv.out && mv.out.good) || '', mv.acc ? '납득 ' + mv.acc : '', mv.sat ? '만족 ' + mv.sat + '/5' : ''].filter(Boolean).join(' · ');
  }
  function nextChallenge(mv) {       // '다음 수업 도전(종목/목표)' 칸
    return [cut(mv.next && mv.next.name, 30), cut(mv.next && mv.next.goal, 30)].filter(Boolean).join(' / ');
  }
  /* 다음화 에피소드 제안: 리포트에 적은 글(mv.prop = {text, to:1|2}) → 다음(또는 다다음) 수업의 에피소드 이름 후보 */
  const wa = w => { const c = String(w).trim().slice(-1).charCodeAt(0); return c >= 0xAC00 && c <= 0xD7A3 && (c - 0xAC00) % 28 ? '과' : '와' };
  const propText = mv => (mv && mv.prop && mv.prop.text != null ? String(mv.prop.text) : nextChallenge(mv || { next: {} }));
  function propNames(text) {
    const parts = String(text || '').split(/[\/,·]/).map(x => cut(x, 18)).filter(Boolean).slice(0, 3), out = [];
    if (parts.length >= 2) out.push(parts[0] + wa(parts[0]) + ' ' + parts[1]);
    parts.forEach(x => { if (out.indexOf(x) < 0) out.push(x) });
    return out.slice(0, 4);
  }
  function pickProposal(hist) {       // hist: 이 수업 이전 기록(최신순) [{mv}] → 지금 수업에 적용할 제안 글
    const a = hist && hist[0] && hist[0].mv && hist[0].mv.prop, b = hist && hist[1] && hist[1].mv && hist[1].mv.prop;
    if (a && a.text && a.to !== 2) return String(a.text);
    if (b && b.text && b.to === 2) return String(b.text);
    return '';
  }
  /* 개편 노트(기댓값 → 오늘의 운동 → 결론): 예전 노트에도 빈 칸을 더해 줘요 (있던 내용은 그대로) */
  const OUT = [['over', '기댓값 넘음'], ['same', '기댓값대로'], ['under', '기댓값 못 미침']];
  const outLabel = r => (OUT.find(x => x[0] === r) || [0, ''])[1];
  const taskText = t => cut([t && t.name, t && t.dose].filter(Boolean).join(' '), 60);
  function upgrade(mv) {
    mv.ff = Object.assign({ cue: '', sign: '' }, mv.ff);
    mv.out = Object.assign({ res: null, newNow: '', good: '' }, mv.out);
    if (!Array.isArray(mv.tasks)) mv.tasks = [];
    if (!Array.isArray(mv.talk)) mv.talk = [];
    return mv;
  }
  const lastOut = hist => { const h = (hist || []).find(x => x && x.mv && x.mv.out && (x.mv.out.res || x.mv.out.newNow || x.mv.out.good)) || (hist || []).find(x => x && x.mv && Array.isArray(x.mv.chal) && x.mv.chal.some(c => c.name && c.res));
    return h ? [challengeResult(h.mv), h.mv.out && h.mv.out.good].filter(Boolean).join(' · ') : ''; };
  function pastTasks(hist) {   // 이 회원에게 냈던 과제 (이름이 같으면 가장 최근 것)
    const seen = [], out = [];
    (hist || []).forEach(h => ((h && h.mv && h.mv.tasks) || []).forEach(t => { if (t && t.name && seen.indexOf(t.name) < 0) { seen.push(t.name); out.push(t) } }));
    return out.slice(0, 8);
  }
  function coachRows(mv) {   // 루틴 창의 대화·큐잉·과제·도전 결과를 한 줄씩 (no = 앞선 세트 수, 0 이면 시작 전)
    const out = [];
    Object.keys((mv && mv.coach) || {}).forEach(k => {
      const c = mv.coach[k] || {};
      const log = Array.isArray(c.log) ? c.log : [];
      if (!Array.isArray(c.log)) (c.s || []).forEach((q, j) => ['talk', 'cue'].forEach(t => { if (q && q[t]) log.push({ at: j + 1, t, text: q[t], after: t === 'cue' ? q.after : '', show: q.show }) }));
      log.forEach(e => { if (e && e.text) out.push({ name: c.n || '', no: e.at || 0, t: e.t, text: e.text, after: e.after || '', who: e.who || '', show: e.show !== false, r: e.r || '' }) });
    });
    return out;
  }
  function report(mv, ep) {          // 다음 수업 직전 리포트 한 장
    return { title: epLabel(ep || mv.ep), scenes: mv.chal.filter(c => c.name).map(c => c.name + ' · ' + c.lv + (c.res ? ' · ' + resLabel(c.res) : '')),
      reaction: [mv.cond ? '컨디션 ' + condLabel(mv.cond) : '', mv.acc ? '납득 ' + mv.acc : '', mv.sat ? '만족 ' + mv.sat + '/5' : ''].filter(Boolean),
      hw: homework(mv), next: nextChallenge(mv), prop: propText(mv) };
  }
  return { OUT, outLabel, taskText, upgrade, lastOut, pastTasks, coachRows, LV, COND, RES, ACC, ROLE, MAX_EP, MAX_CH, MAX_ITEMS, epLabel, visibleEps, suggest, defRoles, newChal, fresh, included, activeItems, homework, script, challengeResult, special, nextChallenge, report, propText, propNames, pickProposal, condLabel, resLabel };
})();
if (typeof module !== 'undefined') module.exports = WLP_MV;
