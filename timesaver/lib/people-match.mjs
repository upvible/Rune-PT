// 가져온 일정 제목 → 회원 카드 찾기. 순수 함수만 둔다(화면·저장은 sch.mjs).
// 수업권(잔여 횟수)이 있는 회원을 먼저 보고, 하나로 정해지면 자동 연결, 여럿이면 선생님이 고르게 한다.
import { findPerson, emptyCfg } from './classify.mjs';

const CFG = emptyCfg();
const sq = s => String(s || '').replace(/\s+/g, '');
export const nameOf = title => { const p = findPerson(title || '', CFG); return p ? p.name : null; };
// 남은 횟수: 화면에서 계산해 둔 left 가 있으면 그것, 없으면 입력해 둔 pass_left
export const hasPass = p => (Number(p.left != null ? p.left : p.pass_left) || 0) > 0;
export const livePeople = ps => (ps || []).filter(p => p && p.name && !p.merged_into && !p.ended);   // 임시 이름 회원도 포함 (목록에 있는 회원은 모두 후보)

// 이름(두 글자면 성 뺀 이름, 세 글자 이상이면 같거나 포함)이 맞는 회원. 수업권 있는 사람이 먼저.
export function candidates(nm, people) {
  const n = sq(nm); if (!n) return [];
  return livePeople(people).filter(p => {
    const a = sq(p.name);
    return a === n || (p.aliases || []).some(x => sq(x) === n) || (n.length === 2 && a.length === 3 && a.slice(1) === n) || (n.length >= 3 && a.includes(n));
  }).sort((a, b) => (hasPass(b) - hasPass(a)) || a.name.localeCompare(b.name, 'ko'));
}

// 한 글자만 다른 비슷한 이름(문회숙/문희숙): 성이 같고 길이가 같을 때만. 자동으로 연결하지 않고 선생님이 고르게 한다.
export function similarOf(nm, people) {
  const n = sq(nm); if (n.length < 2) return [];
  return livePeople(people).filter(p => {
    const a = sq(p.name); if (a.length !== n.length || a === n || (n.length >= 3 && a[0] !== n[0])) return false;
    let d = 0; for (let i = 0; i < n.length; i++) if (a[i] !== n[i]) d++;
    return d === 1;
  }).sort((a, b) => (hasPass(b) - hasPass(a)) || a.name.localeCompare(b.name, 'ko'));
}

// state: none(이름 없음) · auto(수업권 있는 회원이 딱 한 명) · pick(수업권 있는 회원이 여럿 → 고르기) · ot(수업권 있는 회원이 없음 → OT 회원인지 묻기)
export function decide(title, people) {
  const name = nameOf(title); if (!name) return { state: 'none' };
  let all = candidates(name, people), sim = false;
  if (!all.length) { all = similarOf(name, people); sim = all.length > 0; }   // 정확히 맞는 회원이 없을 때만 비슷한 이름을 제안
  const paid = all.filter(hasPass);
  if (paid.length === 1) return sim ? { state: 'pick', name, picks: paid, sim } : { state: 'auto', name, person: paid[0], picks: paid };
  if (paid.length > 1) return { state: 'pick', name, picks: paid, sim };
  return { state: 'ot', name, picks: all, sim };
}
