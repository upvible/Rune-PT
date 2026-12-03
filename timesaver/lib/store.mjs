// 타임세이버 저장 계층. 정산 로직과 분리되어 있어 나중에 플래너 연동으로 바꿔 끼울 수 있다.
// 서버에는 분류 규칙·별칭·월별 잔여/조정/메모·일정별 수정만 저장한다. .ics 원본과 CSV는 올리지 않는다.
import { emptyCfg } from './classify.mjs';

export const FORMAT = 'timesaver';
export const VERSION = 1;
export const TABLE = 'timesaver_state';
export const LOCAL_KEY = 'timesaver_v1';

export const emptyDB = () => ({ cfg: Object.assign(emptyCfg(), { nsDefaultDed: true }), rules: {}, alias: {}, months: {} });
export const emptyMonth = () => ({ members: {}, ov: {} });

// DB <-> 행(key, data). 키: cfg, rules, alias, m:YYYY-MM
export function toRows(DB) {
  const rows = [{ key: 'cfg', data: DB.cfg }, { key: 'rules', data: DB.rules }, { key: 'alias', data: DB.alias }];
  for (const [m, d] of Object.entries(DB.months)) rows.push({ key: 'm:' + m, data: d });
  return rows;
}
export function fromRows(rows) {
  const DB = emptyDB();
  for (const { key, data } of rows || []) {
    if (key === 'cfg') DB.cfg = Object.assign(DB.cfg, data);
    else if (key === 'rules') DB.rules = data || {};
    else if (key === 'alias') DB.alias = data || {};
    else if (key.startsWith('m:')) DB.months[key.slice(2)] = Object.assign(emptyMonth(), data);
  }
  return DB;
}
export const isEmptyDB = DB => !Object.keys(DB.rules).length && !Object.keys(DB.alias).length && !Object.keys(DB.months).length && !DB.cfg.members.length;

// 기록 파일(JSON) 내보내기·가져오기
export const exportJSON = DB => JSON.stringify({ format: FORMAT, version: VERSION, savedAt: new Date().toISOString(), data: DB }, null, 1);
export function importJSON(text) {
  let j; try { j = JSON.parse(text); } catch (e) { throw new Error('기록 파일을 읽지 못했어요'); }
  if (!j || j.format !== FORMAT || !j.data) throw new Error('타임세이버 기록 파일이 아니에요');
  if (j.version > VERSION) throw new Error('더 새로운 버전의 기록 파일이에요');
  const d = j.data, DB = emptyDB();
  DB.cfg = Object.assign(DB.cfg, d.cfg || {});
  DB.rules = d.rules && typeof d.rules === 'object' ? d.rules : {};
  DB.alias = d.alias && typeof d.alias === 'object' ? d.alias : {};
  for (const [m, v] of Object.entries(d.months || {})) if (/^\d{4}-\d{2}$/.test(m)) DB.months[m] = Object.assign(emptyMonth(), v);
  return DB;
}

// 브라우저 저장 어댑터
export function localAdapter(ls) {
  return {
    kind: 'local',
    async load() { try { const t = ls.getItem(LOCAL_KEY); return t ? fromRows(JSON.parse(t)) : emptyDB(); } catch (e) { return emptyDB(); } },
    async save(DB) { ls.setItem(LOCAL_KEY, JSON.stringify(toRows(DB))); },
  };
}

// 서버 어댑터: sb 는 supabase-js 클라이언트. 본인 행만 읽고 쓴다(RLS).
export function serverAdapter(sb, uid) {
  return {
    kind: 'server',
    async load() {
      const all = []; let from = 0;
      for (;;) {
        const r = await sb.from(TABLE).select('key,data').eq('owner_id', uid).range(from, from + 499);
        if (r.error) throw r.error;
        all.push(...(r.data || []));
        if (!r.data || r.data.length < 500) break;
        from += 500;
      }
      return { DB: fromRows(all), count: all.length };
    },
    async saveRows(rows) {
      if (!rows.length) return;
      const now = new Date().toISOString();
      const r = await sb.from(TABLE).upsert(rows.map(x => ({ owner_id: uid, key: x.key, data: x.data, updated_at: now })), { onConflict: 'owner_id,key' });
      if (r.error) throw r.error;
    },
    async removeKeys(keys) {
      for (const k of keys) { const r = await sb.from(TABLE).delete().eq('owner_id', uid).eq('key', k); if (r.error) throw r.error; }
    },
  };
}

// 저장 관리자: 바뀐 키만 모아서 서버로 보낸다. 항상 브라우저에도 사본을 둔다.
export function createPersist({ local, server, getDB, onStatus, delay = 600, setTimer = setTimeout, clearTimer = clearTimeout }) {
  const dirty = new Set(); let timer = null, status = server ? 'server' : 'local';
  const set = (s, msg) => { status = s; onStatus && onStatus(s, msg); };
  async function flush() {
    timer = null;
    const DB = getDB();
    try { await local.save(DB); } catch (e) { /* 용량 부족 등은 서버 저장에 맡긴다 */ }
    if (!server) return;
    const keys = [...dirty]; dirty.clear();
    const rows = toRows(DB).filter(r => keys.includes(r.key));
    try { await server.saveRows(rows); set('server'); }
    catch (e) { keys.forEach(k => dirty.add(k)); set('error', e && e.message); }
  }
  return {
    touch(key) { dirty.add(key); if (timer) clearTimer(timer); timer = setTimer(flush, delay); },
    touchAll() { toRows(getDB()).forEach(r => dirty.add(r.key)); if (timer) clearTimer(timer); timer = setTimer(flush, delay); },
    flush, status: () => status, dirtySize: () => dirty.size,
  };
}
