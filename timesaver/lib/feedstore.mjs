// 캘린더 주소 연결 서버 호출 (schema-5.sql). token 이 있으면 전용 링크로, 없으면 로그인으로 확인한다.
import { feedEvents, planSync, feedMeta } from './feed.mjs?v=38';
import { dayOf, addDays } from './cell.mjs';

export function feedApi(sb, token) {
  const t = token || null, call = async (fn, a) => { const r = await sb.rpc(fn, Object.assign({ p_token: t }, a || {})); if (r.error) throw r.error; return r.data; };
  return {
    async get() { const d = await call('feed_get'); return Array.isArray(d) ? d[0] || null : d || null; },
    set: url => call('feed_set', { p_url: url }),
    clear: () => call('feed_clear'),
    fetch: () => call('feed_fetch'),
  };
}

// 가져와서 맞추기: 오늘 기준 30일 전 ~ 180일 뒤. 반환: 추가·변경·취소 건수
export async function runSync(api, store, existing, todayStr, opts) {
  const text = await api.fetch(), from = addDays(todayStr, -30), to = addDays(todayStr, 180);
  const { items, warns } = feedEvents(text, from, to);
  const p = planSync(existing, items, from, to, Object.assign({ today: todayStr }, opts)), all = p.add.concat(p.update, p.cancel);
  let failed = 0, err = '';
  if (all.length) {
    try { await store.upsert(all); }
    catch (e) {   // 한 건이 문제라서 전체가 막히지 않게 하나씩 다시 저장해 본다
      err = String((e && e.message) || e).slice(0, 80);
      for (const ev of all) { try { await store.upsert([ev]); } catch (e2) { failed++; err = String((e2 && e2.message) || e2).slice(0, 80); } }
    }
  }
  if (p.remove && p.remove.length && store.remove) for (const e of p.remove) { try { await store.remove(e.id); } catch (e2) { /* 지우지 못해도 다음에 다시 시도해요 */ } }   // 이어 붙인 뒤 남은 같은 수업 한 줄 지우기
  const ex = new Map(existing.map(e => [e.id, e])), pick = (k, e) => ({ k, day: e.day, startMin: e.startMin, title: e.title });   // 방금 바뀐 일정 (오늘 수업 맨 위 한 줄용)
  const changes = p.add.map(e => pick('new', e)).concat(p.cancel.map(e => pick('cancel', e)), p.update.map(e => { const o = ex.get(e.id); return !o ? null : (o.day !== e.day || o.startMin !== e.startMin) ? Object.assign(pick('move', e), { from: o.day + ' ' + o.startMin }) : o.title !== e.title ? pick('edit', e) : null; }).filter(Boolean));
  return { add: p.add.length, update: p.update.length, cancel: p.cancel.length, removed: (p.remove || []).length, warns: warns.length, failed, err, items, meta: feedMeta(text), total: items.length, changes };
}
