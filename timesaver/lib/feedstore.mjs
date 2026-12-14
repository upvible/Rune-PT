// 캘린더 주소 연결 서버 호출 (schema-5.sql). token 이 있으면 전용 링크로, 없으면 로그인으로 확인한다.
import { feedEvents, planSync } from './feed.mjs';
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
  const p = planSync(existing, items, from, to, opts), all = p.add.concat(p.update, p.cancel);
  if (all.length) await store.upsert(all);
  return { add: p.add.length, update: p.update.length, cancel: p.cancel.length, warns: warns.length };
}
