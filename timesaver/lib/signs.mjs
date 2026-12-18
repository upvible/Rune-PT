// 일정 칸의 "루틴 입력됨 · 서명 받음" 표시를 위한 계산 (읽어 온 기록 → 표시 값). 화면·서버와 따로 둔 순수 함수
// lessons: wlp_lessons 행 [{ day, start_min, status, kind, slots }]
// tpRows : 룬PT 수업 칸 app_state 행 [{ key:'tp:YYYY-MM-DD', data:{ v:[{ time, slots }] } }]

const toMin = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null; };
const hasRoutine = slots => Array.isArray(slots) && slots.some(s => s && s.id);

// 반환: { 'YYYY-MM-DD|시작분': { rt: 루틴 입력됨, sg: 서명 받음(수업 완료) } }
// pending: wlp_class_done 중 status='pending' 행 [{ class_day, class_start_min }] — 서명은 받았고 회원 연결만 기다리는 수업(sp)
export function buildMarks(lessons, tpRows, pending) {
  const m = {}, at = (day, min) => m[day + '|' + min] || (m[day + '|' + min] = { rt: false, sg: false });
  (lessons || []).forEach(l => {
    if (!l || !l.day || l.start_min == null) return;
    const x = at(String(l.day).slice(0, 10), +l.start_min);
    if (hasRoutine(l.slots)) x.rt = true;
    if (l.status === '완료' && (l.kind || 'PT') === 'PT') x.sg = true;   // 서명은 PT 수업을 완료할 때만 받아요
  });
  (pending || []).forEach(p => {
    if (!p || !p.class_day || p.class_start_min == null) return;
    const x = at(String(p.class_day).slice(0, 10), +p.class_start_min); x.sg = true; x.sp = true;
  });
  (tpRows || []).forEach(r => {
    const mm = /^tp:(\d{4}-\d{2}-\d{2})$/.exec((r && r.key) || ''); if (!mm) return;
    const d = r.data, list = d && typeof d === 'object' && 'v' in d ? d.v : d; if (!Array.isArray(list)) return;
    list.forEach(it => { const t = toMin(it && it.time); if (t != null && hasRoutine(it.slots)) at(mm[1], t).rt = true; });
  });
  return m;
}

// 일정 하나의 표시 값. 수업이 아니거나 취소·노쇼면 null(표시 안 함). sg 가 null 이면 서명 대상이 아니에요(OT·서비스)
export function marksOf(marks, e) {
  if (!marks || !e || (e.kind !== 'pt' && e.kind !== 'ot' && e.kind !== 'sv')) return null;
  if (e.status === 'cancel' || e.status === 'noshow') return null;
  const x = marks[e.day + '|' + e.startMin] || { rt: false, sg: false };
  const r = { rt: !!x.rt, sg: e.kind === 'pt' ? !!x.sg : null };
  if (x.sp && e.kind === 'pt') r.sp = true;   // 서명 보관(회원 연결 전)
  return r;
}
