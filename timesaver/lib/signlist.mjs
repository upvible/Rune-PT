// 정산 옵션 "서명 리스트": 한 달 동안 받은 서명을 수업 순서대로 나열하기 위한 순수 계산 (화면·서버와 따로 둔 함수)
// rows  : wlp_class_done 행 [{ schedule_id, person_id, class_day, class_start_min, completed_at, status, stroke_count, duration_ms, signature_path, signature_purged_at }]
// people: wlp_people 행 [{ id, name }]
const p2 = n => String(n).padStart(2, '0');
const hmOf = m => (m == null ? '' : p2(Math.floor(m / 60)) + ':' + p2(m % 60));

// 서명이 저장된 시각을 한국 시간 "MM/DD HH:MM:SS" 로 (초 단위까지)
export function kstStamp(iso) {
  const t = new Date(iso).getTime(); if (!isFinite(t)) return '';
  const d = new Date(t + 9 * 3600e3).toISOString();   // 한국 시간대로 옮긴 뒤 글자만 잘라 써요
  return d.slice(5, 7) + '/' + d.slice(8, 10) + ' ' + d.slice(11, 19);
}

export function buildSignList(rows, people) {
  const name = {}; (people || []).forEach(p => { name[p.id] = p.name; });
  return (rows || []).filter(r => r && r.class_day).map(r => ({
    id: r.schedule_id,
    day: String(r.class_day).slice(0, 10),
    time: hmOf(r.class_start_min),
    name: name[r.person_id] || '',
    signedAt: kstStamp(r.completed_at),
    pending: r.status === 'pending',
    secs: r.duration_ms != null ? Math.round(r.duration_ms / 1000) : null,
    path: r.signature_purged_at ? '' : (r.signature_path || ''),   // 보관기간이 지나 파일을 지운 서명은 이미지 없음
    purged: !!r.signature_purged_at,
    _k: String(r.class_day).slice(0, 10) + (r.class_start_min == null ? '9999' : p2(Math.floor(r.class_start_min / 60)) + p2(r.class_start_min % 60)) + String(r.completed_at || '')
  })).sort((a, b) => (a._k < b._k ? -1 : a._k > b._k ? 1 : 0)).map(({ _k, ...x }) => x);
}

// 복사해 붙여 넣을 글 (한 줄에 수업 하나)
export function signListText(list, month) {
  return month + ' 서명 ' + list.length + '건\n' + list.map(x => `${x.day.slice(5).replace('-', '/')} ${x.time} ${x.name} · 서명 ${x.signedAt}${x.pending ? ' · 보관(회원 연결 전)' : ''}`).join('\n');
}
