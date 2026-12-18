/* 서명 정산 · 회원 화면 공용 순수 함수 (화면 없이 테스트 가능)
   잔여 규칙은 wlp-schema-16.sql 의 wlp__remain 과 같아요. 바꾸면 양쪽을 같이 고쳐요. */
const WLP_SIGN = (() => {
  'use strict';
  /* 신호등: red 임시 이름 · blue 정식 이름 · yellow OT·기타. 서명은 blue 만 가능 */
  function light(sch, person) {
    if (!sch || sch.kind !== 'PT') return 'yellow';
    return person && !person.temp && !person.merged_into ? 'blue' : 'red';
  }
  /* 임시 이름 PT 도 서명은 먼저 받아요(보관). 정산 때 정식 회원에 연결해야 횟수가 줄어요 */
  const canCollect = (sch, person, status) => !!sch && sch.kind === 'PT' && !!person && !person.merged_into && (status || sch.status) !== '완료';
  const canSign = (sch, person, status) => light(sch, person) === 'blue' && (status || sch.status) !== '완료';
  /* 서버 경로와 같아야 해요: YYYY/MM/{schedule_id}.png */
  const sigPath = (day, id) => String(day).slice(0, 4) + '/' + String(day).slice(5, 7) + '/' + id + '.png';
  /* 전날 밤 12시(= 수업 날 00:00 한국시간) 전에 바꾼 노쇼·취소는 차감하지 않아요. 처리 시각(set_at)이 없는 옛 기록은 차감해요 */
  const isFree = l => !!l.set_at && new Date(l.set_at).getTime() < new Date(String(l.day).slice(0, 10) + 'T00:00:00+09:00').getTime();
  /* person: {pass_left, pass_n, pass_base_day, kind}, lessons: [{kind,status,day,schedule_id,set_at,comp}], adj: {schedule_id: 'waive'|'bonus'} (옛 예외) */
  function remain(person, lessons, adj) {
    if (!person || person.kind === 'OT' || person.pass_left == null) return { left: null };
    adj = adj || {};
    const base = person.pass_base_day || '9999-12-31';
    const pt = (lessons || []).filter(l => l.kind === 'PT');
    const done = Math.max(pt.filter(l => l.status === '완료').length - (person.pass_n || 0), 0);
    const nc = pt.filter(l => (l.status === '노쇼' || l.status === '취소') && l.day > base);
    const deducted = nc.filter(l => !adj[l.schedule_id] && !isFree(l)), bonus = nc.filter(l => adj[l.schedule_id] === 'bonus').length;
    const svcBonus = deducted.filter(l => l.status === '취소' && l.comp).length;
    const used = done + deducted.length, total = person.pass_left + bonus;
    return { left: Math.max(total - used, 0), total, used: Math.min(used, total), svcBonus };
  }
  const DOW = ['일', '월', '화', '수', '목', '금', '토'];
  const dt = d => new Date(String(d).slice(0, 10) + 'T00:00:00Z');
  const daysUntil = (day, today) => Math.round((dt(day) - dt(today)) / 864e5);
  const dayLabel = d => { const x = dt(d); return (x.getUTCMonth() + 1) + '월 ' + x.getUTCDate() + '일 (' + DOW[x.getUTCDay()] + ')' };
  const dowLong = d => DOW[dt(d).getUTCDay()] + '요일';
  function timeLabel(min) {
    if (min == null) return '';
    const h = Math.floor(min / 60), m = min % 60, part = h < 6 ? '새벽' : h < 12 ? '오전' : h < 18 ? '오후' : '저녁', h12 = h % 12 === 0 ? 12 : h % 12;
    return part + ' ' + h12 + '시' + (m ? ' ' + m + '분' : '');
  }
  /* 주소 # 뒤의 토큰만 받아요 (base64url 20~64자) */
  const tokenFrom = hash => { const t = String(hash || '').replace(/^#/, ''); return /^[A-Za-z0-9_-]{20,64}$/.test(t) ? t : null };
  return { light, canSign, canCollect, sigPath, remain, isFree, daysUntil, dayLabel, dowLong, timeLabel, tokenFrom };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = WLP_SIGN;
