// 공통 셀 저장소: 같은 모양의 두 어댑터. 브라우저(시험·오프라인)와 서버(cell_events). 어느 쪽이든 메서드가 같다.
import { fromRow, toRow, dueForSubmit, keySet } from './cell.mjs';

export const EVENTS = 'cell_events';
const LS_KEY = 'timesaver_cell_v1';

// 브라우저 저장: 이 기기에만. 서버가 없을 때 쓴다.
export function cellLocal(ls) {
  const read = () => { try { return JSON.parse(ls.getItem(LS_KEY) || '[]'); } catch (e) { return []; } };
  const write = list => ls.setItem(LS_KEY, JSON.stringify(list));
  return {
    kind: 'local',
    async list(from, to) { return read().filter(e => (!from || e.day >= from) && (!to || e.day <= to)); },
    async all() { return read(); },
    async upsert(events, now) {
      const list = read(), t = new Date(now || Date.now()).toISOString();
      events.forEach(e => {
        const i = list.findIndex(x => x.id === e.id), rec = Object.assign({}, e, { updatedAt: t });
        if (i >= 0) { rec.rev = Math.max(e.rev || 1, (list[i].rev || 1) + 1); rec.submittedAt = null; list[i] = rec; } else { rec.submittedAt = null; list.push(rec); }
      });
      write(list); return events.length;
    },
    async remove(id) { write(read().filter(e => e.id !== id)); },
    async autoSubmit(now) {
      const list = read(), t = new Date(now || Date.now()).toISOString(); let n = 0;
      list.forEach(e => { if (dueForSubmit(e, now || Date.now())) { e.submittedAt = t; n++; } });
      if (n) write(list); return n;
    },
    async busy() { return []; },
  };
}

// 서버 저장: 선생님 본인 행만 쓰고, 센터 관리자는 읽기만 전체를 본다(행 단위 보안은 schema-2.sql).
export function cellServer(sb, uid) {
  const page = 500;
  const list = async (from, to, owner) => {
    let all = [], start = 0;
    for (; ;) {
      let q = sb.from(EVENTS).select('*').order('day').order('start_min').range(start, start + page - 1);
      if (from) q = q.gte('day', from); if (to) q = q.lte('day', to);
      if (owner) q = q.eq('owner_id', owner);
      const r = await q; if (r.error) throw r.error;
      all = all.concat(r.data || []); if (!r.data || r.data.length < page) break; start += page;
    }
    return all.map(fromRow);
  };
  return {
    kind: 'server', uid,
    list: (from, to, owner) => list(from, to, owner || uid),
    all: () => list(null, null, uid),
    // 제출 상태(submitted_at)·수정 횟수(rev)·수정 시각은 서버가 정하므로 보내지 않는다
    async upsert(events) {
      const rows = events.map(e => Object.assign(toRow(e), { owner_id: uid }));
      for (let i = 0; i < rows.length; i += page) { const r = await sb.from(EVENTS).upsert(rows.slice(i, i + page), { onConflict: 'id' }); if (r.error) throw r.error; }
      return rows.length;
    },
    async remove(id) { const r = await sb.from(EVENTS).delete().eq('id', id).eq('owner_id', uid); if (r.error) throw r.error; },
    async autoSubmit() { const r = await sb.rpc('cell_auto_submit'); if (r.error) throw r.error; return r.data || 0; },
    async busy(from, to) { const r = await sb.rpc('cell_busy', { p_from: from, p_to: to }); if (r.error) throw r.error; return r.data || []; },
    // 센터 관리자: 다른 선생님 셀 읽기
    listOf: (owner, from, to) => list(from, to, owner),
  };
}
// 링크 저장: 로그인 없이 선생님 전용 열쇠(링크)로 자기 셀만 읽고 쓴다. 함수는 schema-4.sql. 서버가 열쇠로 본인 행인지 확인한다.
export function cellLink(sb, token) {
  const page = 500;
  const list = async (from, to) => {
    let all = [], start = 0;
    for (; ;) {
      const r = await sb.rpc('ts_cell_list', { p_token: token, p_from: from || null, p_to: to || null }).range(start, start + page - 1);
      if (r.error) throw r.error;
      all = all.concat(r.data || []); if (!r.data || r.data.length < page) break; start += page;
    }
    return all.map(fromRow);
  };
  return {
    kind: 'link',
    list, all: () => list(null, null),
    async upsert(events) {
      const rows = events.map(toRow);
      for (let i = 0; i < rows.length; i += page) { const r = await sb.rpc('ts_cell_upsert', { p_token: token, p_rows: rows.slice(i, i + page) }); if (r.error) throw r.error; }
      return rows.length;
    },
    async remove(id) { const r = await sb.rpc('ts_cell_remove', { p_token: token, p_id: id }); if (r.error) throw r.error; },
    async autoSubmit() { const r = await sb.rpc('ts_cell_auto_submit', { p_token: token }); if (r.error) throw r.error; return r.data || 0; },
    async busy(from, to) { const r = await sb.rpc('ts_cell_busy', { p_token: token, p_from: from, p_to: to }); if (r.error) throw r.error; return r.data || []; },
  };
}
export { keySet };

// 원천(룬PT·WLP) 읽기. 읽기만 한다 — 원본은 절대 바꾸지 않는다.
export async function readRune(sb, uid) {
  let from = 0, all = [];
  for (; ;) {
    const r = await sb.from('app_state').select('key,data').eq('owner_id', uid).or('key.like.tm:%,key.like.tp:%').range(from, from + 499);
    if (r.error) throw r.error; all = all.concat(r.data || []); if (!r.data || r.data.length < 500) break; from += 500;
  }
  return all;
}
export async function readWlp(sb, uid, fromDay, toDay) {
  let from = 0, all = [];
  for (; ;) {
    let q = sb.from('wlp_schedule').select('*').eq('staff_id', uid).order('day').range(from, from + 499);
    if (fromDay) q = q.gte('day', fromDay); if (toDay) q = q.lte('day', toDay);
    const r = await q; if (r.error) throw r.error; all = all.concat(r.data || []); if (!r.data || r.data.length < 500) break; from += 500;
  }
  return all;
}
