// "확인이 필요한 일정" 일괄 처리의 계산 (화면·저장과 따로 둔 순수 함수)
// picks: [{ id, op, patch }]  op: 'ot' | 'no' | 'p:<회원 id>'.  patch 는 화면 쪽이 회원·종류로 만들어 넘겨요.

const norm = t => String(t || '').trim().toLowerCase();

// "수업 아님"을 고르면 같은 제목의 아직 확정 안 된 가져온 일정도 함께 바뀌어요
export const sameTitleTargets = (events, title) => {
  const k = norm(title); if (!k) return [];
  return events.filter(x => x.source === 'ics' && x.status === 'planned' && !x.kindSure && norm(x.title) === k);
};

// 적용할 것 계산. 직접 고른 줄이 "수업 아님"의 같은 제목 묶음보다 먼저예요.
// 반환: writes(저장할 새 일정) · prev(되돌릴 때 쓸 원래 일정) · exclude(새로 넣을 "비수업 제목") · extra("수업 아님"으로 함께 바뀌는 다른 일정 수)
export function planBatch(events, picks, applyEdit) {
  const byId = new Map(events.map(e => [e.id, e])), out = new Map(), prev = new Map(), exclude = [];
  let extra = 0;
  const put = (e, patch) => { if (!e || out.has(e.id)) return false; prev.set(e.id, e); out.set(e.id, applyEdit(e, patch)); return true; };
  const chosen = new Set(picks.map(p => p.id));
  picks.filter(p => p.op !== 'no').forEach(p => put(byId.get(p.id), p.patch));
  picks.filter(p => p.op === 'no').forEach(p => {
    const e = byId.get(p.id); if (!e) return;
    put(e, { kind: 'other' });
    const k = norm(e.title); if (k && !exclude.includes(k)) exclude.push(k);
    sameTitleTargets(events, e.title).forEach(t => { if (!chosen.has(t.id) && put(t, { kind: 'other' })) extra++; });
  });
  return { writes: [...out.values()], prev: [...prev.values()], exclude, extra };
}

// 되돌리기: 원래 일정으로 다시 저장하고, 이번에 새로 넣은 "비수업 제목"만 뺀다 (원래부터 있던 것은 남긴다)
export const undoPlan = (batch, existingExclude) => ({
  writes: batch.prev,
  dropExclude: (batch.exclude || []).filter(k => !(batch.hadExclude || []).includes(k) && (existingExclude || []).includes(k)),
});
