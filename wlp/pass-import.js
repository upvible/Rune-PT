/* WLP 수업 현황 가져오기 (일회성): 엑셀(회원·진행일·마지막 회차·월말 정규·월말 서비스)을 붙여넣어 회원 카드를 갱신해요.
   정규 → 잔여수업(pass_left, 이후 완료분만큼 줄어요) · 서비스 → pass_svc(회색 괄호로만 표시) · 회차 → seq_base(서버 wlp-schema-14.sql 필요)
   붙여넣은 글은 이 기기 화면에서만 쓰고 저장소로 보내지 않아요. 빈 칸은 건드리지 않아요. 필요: people.js · lesson.js (lsPersonSave) · 서버 wlp-schema-14.sql */
const PS = () => S.pass || (S.pass = { open: false, text: '', pre: null, msg: '', busy: false, pick: {} });
const PS_LAST = '2026-11-30';
const psNorm = n => String(n || '').replace(/\s+/g, '').replace(/님$/, '');
const psNum = v => { const m = String(v == null ? '' : v).trim().match(/^\d+/); return m ? +m[0] : null };
const PS_I = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-4px;margin-right:6px" aria-hidden="true"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/></svg>';

function psParse(text) {
  const rows = [];
  String(text || '').split(/\r?\n/).forEach(line => {
    const c = line.split('\t'), nm = (c[0] || '').trim();
    if (!nm || nm === '회원' || nm === '합계') return;
    rows.push({ name: nm, no: psNum(c[2]), reg: psNum(c[3]), svc: psNum(c[4]) });
  });
  return rows;
}
/* 11/30 까지 완료한 PT 수업 수 (사람별) */
async function psDoneUntil() {
  const o = {};
  if (DEMO || !sb) return o;
  const r = await sb.from('wlp_lessons').select('person_id').eq('kind', 'PT').eq('status', '완료').lte('day', PS_LAST).limit(20000);
  if (r.error) throw r.error;
  (r.data || []).forEach(l => { o[l.person_id] = (o[l.person_id] || 0) + 1 });
  return o;
}
function psPlan(rows, done, pick) {
  const people = LS().people.filter(p => !p.merged_into), res = { ok: [], none: [], multi: [], skip: [] };
  rows.forEach(r => {
    if (r.no == null && r.reg == null && r.svc == null) { res.skip.push(r); return }
    let hit = people.filter(p => psNorm(p.name) === psNorm(r.name));
    if (!hit.length) { res.none.push(r); return }
    if (hit.length > 1) {   // 같은 이름이 둘 이상이면 선생님이 고른 카드만 써요
      const chosen = hit.find(p => p.id === (pick || {})[psNorm(r.name)]);
      if (!chosen) { res.multi.push(Object.assign({}, r, { cands: hit })); return }
      hit = [chosen];
    }
    const p = hit[0], c = done[p.id] || 0, warns = [], o = { r, p, left: null, n: null, svc: null, base: null, warns };
    if (r.reg != null) {
      o.left = r.reg; o.n = c;
      if (p.pass_left != null && ppLeft(p, PP().stats[p.id]) !== r.reg) warns.push('잔여 기존 ' + ppLeft(p, PP().stats[p.id]) + ' → ' + r.reg);
    }
    if (r.svc != null) { o.svc = r.svc; if (p.pass_svc != null && p.pass_svc !== r.svc) warns.push('서비스 기존 ' + p.pass_svc + ' → ' + r.svc) }
    if (r.no != null) {
      if (r.no - c < 0) warns.push('11월까지 완료 ' + c + '건이 엑셀 회차 ' + r.no + '보다 많아 회차 건너뜀');
      else { o.base = r.no - c; if ((p.seq_base || 0) !== o.base && p.seq_base) warns.push('시작 번호 기존 ' + p.seq_base + ' → ' + o.base); if (c === 0) warns.push('11월까지 완료 수업 0건 · 12월 첫 수업이 ' + (r.no + 1) + '회') }
    }
    if (p.kind === 'OT') warns.push('OT 회원');
    res.ok.push(o);
  });
  return res;
}
function psSchemaOk() { return DEMO || !sb || LS().people.some(p => 'seq_base' in p && 'pass_svc' in p) }
function psRow(o) {
  const b = []; if (o.r.no != null) b.push('회차 ' + o.r.no); if (o.left != null) b.push('정규 ' + o.left); if (o.svc != null) b.push('서비스 ' + o.svc);
  return `<div style="padding:8px 0;border-top:1px solid var(--ln,#e5e0d6)"><b>${lsEsc(o.p.name)}</b> <span class="sub">${b.join(' · ')}</span>${o.warns.length ? `<div class="sub" style="color:#B45309">${o.warns.map(lsEsc).join(' / ')}</div>` : ''}</div>`;
}
function psUndoData() { try { const v = localStorage.getItem('wlp-pass-undo'); return v ? JSON.parse(v) : null } catch (e) { return null } }
function vPassCard() {
  return `<div class="card" style="margin-top:8px"><button class="btn ghost" style="min-height:48px;width:100%" data-a="psOpen">${PS_I}수업 현황 가져오기</button></div>`;
}
function vPassPanel() {
  const ps = PS(), p = ps.pre;
  let h = `<button class="link" style="align-self:flex-start;min-height:48px;font-size:15px" data-a="psClose">◀ 회원 목록</button>
  <div class="card"><textarea id="pstext" rows="6" placeholder="엑셀에서 복사해 붙여넣기" spellcheck="false" style="width:100%;box-sizing:border-box;font-size:13px">${lsEsc(ps.text)}</textarea>
  <div class="row" style="gap:8px;margin-top:8px"><button class="btn" style="min-height:48px" data-a="psPre"${ps.busy ? ' disabled' : ''}>미리보기</button>${p && p.ok.length && psSchemaOk() ? `<button class="btn" style="min-height:48px" data-a="psApply"${ps.busy ? ' disabled' : ''}>${p.ok.length}명 적용</button>` : ''}${psUndoData() ? '<button class="btn ghost" style="min-height:48px" data-a="psUndo">되돌리기</button>' : ''}</div>`;
  if (!psSchemaOk()) h += '<p class="sub" style="color:#B91C1C;margin-top:8px">서버에 wlp-schema-14.sql을 먼저 넣어 주세요</p>';
  if (ps.msg) h += `<p style="margin:8px 0 0;font-weight:700;color:#1F6F5C">${lsEsc(ps.msg)}</p>`;
  if (p) h += `<p style="margin:10px 0 2px;font-weight:700">갱신 ${p.ok.length} · 이름 없음 ${p.none.length} · 이름 중복 ${p.multi.length} · 빈 줄 ${p.skip.length}</p>${p.ok.map(psRow).join('')}` +
    (p.none.length ? `<div class="row" style="justify-content:space-between;margin:10px 0 2px"><p class="sub" style="margin:0">앱에 없는 이름</p><button class="btn sm" style="min-height:44px" data-a="psMake" data-v="*"${ps.busy ? ' disabled' : ''}>모두 카드 만들기</button></div>${p.none.map(r => `<div style="display:flex;align-items:center;justify-content:space-between;padding:4px 0"><b>${lsEsc(r.name)}</b><button class="btn sm" style="min-height:44px" data-a="psMake" data-v="${lsEsc(r.name)}"${ps.busy ? ' disabled' : ''}>카드 만들기</button></div>`).join('')}` : '') +
    (p.multi.length ? `<p class="sub" style="margin:10px 0 2px">같은 이름이 둘 이상</p>${p.multi.map(r => `<div style="padding:6px 0;border-top:1px solid var(--ln,#e5e0d6)"><b style="font-size:16px">${lsEsc(r.name)}</b>${(r.cands || []).map(psCand).join('')}</div>`).join('')}` : '');
  return `<div class="wrap">${h}</div></div>`;
}
function psRead() { const t = document.getElementById('pstext'); if (t) PS().text = t.value }
async function psBuild() { const ps = PS(); ps.pre = psPlan(psParse(ps.text), await psDoneUntil(), ps.pick || {}) }
/* 앱에 없는 이름 → 정식 이름 PT 회원 카드를 새로 만들어요 (엑셀의 이름은 정식 이름이라 임시가 아니에요) */
async function psMake(name) {
  const row = { name: String(name).trim(), kind: 'PT', temp: false, owner_id: lsMe(), source: 'manual' }, o = LS();
  if (DEMO || !sb) { row.id = 'dp' + Date.now() + Math.random().toString(36).slice(2, 5); row.usual_slots = {}; row.usual_dows = {}; o.people.push(row); return row }
  const r = await sb.from('wlp_people').insert(row).select('*').single(); if (r.error) throw r.error;
  o.people.push(r.data); return r.data;
}
function psCand(p) {
  const s = PP().stats[p.id] || { n: 0, last: null };
  return `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0"><span style="min-width:0"><b>${lsEsc(p.name)}</b>${p.temp ? ' <span class="tag" style="background:#F3F4F6;color:#6B6155">임시</span>' : ''}<br><span class="sub">수업 ${p.kind === 'OT' ? (s.ot || 0) + '/4' : s.n + '회'}${ppLeftTag(p, s)}${s.last ? ' · 마지막 ' + ppMD(s.last) : ''}${p.phone ? ' · ' + lsEsc(p.phone) : ''}</span></span><button class="btn sm" style="min-height:44px;flex:none" data-a="psPick" data-v="${lsEsc(psNorm(p.name))}|${lsEsc(p.id)}">이 카드에 적용</button></div>`;
}

const PASS_A = {
  psOpen: () => { const ps = PS(); ps.open = true; ps.pre = null; ps.msg = ''; ps.pick = {}; render() },
  psClose: () => { PS().open = false; ppLoadStats().then(render); render() },
  psPre: async () => {
    const ps = PS(); psRead(); ps.msg = ''; ps.busy = true; render();
    try { await psBuild() } catch (e) { ps.msg = '미리보기를 만들지 못했어요' }
    ps.busy = false; render();
  },
  psMake: async (b, v) => {
    const ps = PS(); psRead(); if (!ps.pre) return; ps.busy = true; render();
    try {
      const names = v === '*' ? ps.pre.none.map(r => r.name) : [v];
      for (const n of names) await psMake(n);
      await psBuild(); ps.msg = names.length + '명 카드를 만들었어요';
    } catch (e) { ps.msg = '카드를 만들지 못했어요' + (e && e.message ? ' · ' + String(e.message).slice(0, 40) : '') }
    ps.busy = false; render();
  },
  psPick: async (b, v) => {
    const ps = PS(), [nm, id] = String(v).split('|'); psRead(); (ps.pick = ps.pick || {})[nm] = id;
    ps.busy = true; render(); try { await psBuild() } catch (e) { ps.msg = '미리보기를 만들지 못했어요' } ps.busy = false; render();
  },
  psApply: async () => {
    const ps = PS(); psRead(); if (!psSchemaOk()) return;
    ps.busy = true; render();
    try {
      await psBuild();
      const undo = []; let n = 0;
      for (const o of ps.pre.ok) {
        const p = o.p; undo.push({ id: p.id, left: p.pass_left == null ? null : p.pass_left, n: p.pass_n == null ? null : p.pass_n, svc: p.pass_svc == null ? null : p.pass_svc, base: p.seq_base || 0 });
        if (DEMO || !sb) { if (o.left != null) { p.pass_left = o.left; p.pass_n = o.n } if (o.svc != null) p.pass_svc = o.svc; if (o.base != null) p.seq_base = o.base }
        else {
          const r = await sb.rpc('wlp_set_pass_import', { p_person: p.id, p_pass_left: o.left, p_pass_n: o.n, p_pass_svc: o.svc, p_seq_base: o.base });
          if (r.error) throw r.error;
          if (o.left != null) { p.pass_left = o.left; p.pass_n = o.n } if (o.svc != null) p.pass_svc = o.svc; if (o.base != null) p.seq_base = o.base;
        }
        n++;
      }
      try { localStorage.setItem('wlp-pass-undo', JSON.stringify(undo)) } catch (e) { /* noop */ }
      ps.pre = null; ps.msg = n + '명 적용했어요';
    } catch (e) { ps.msg = '적용하지 못했어요 · 서버에 wlp-schema-14.sql이 들어갔는지 확인해 주세요' }
    ps.busy = false; render();
  },
  psUndo: async () => {
    const ps = PS(), u = psUndoData(); if (!u) return;
    ps.busy = true; render();
    try {
      for (const x of u) {
        const p = LS().people.find(q => q.id === x.id); if (!p) continue;
        await lsPersonSave(p, { pass_left: x.left, pass_n: x.n, pass_svc: x.svc });
        if (!(DEMO || !sb)) { const r = await sb.rpc('wlp_set_pass_import', { p_person: p.id, p_pass_left: null, p_pass_n: null, p_pass_svc: null, p_seq_base: x.base }); if (r.error) throw r.error }
        p.seq_base = x.base;
      }
      try { localStorage.removeItem('wlp-pass-undo') } catch (e) { /* noop */ }
      ps.pre = null; ps.msg = '되돌렸어요';
    } catch (e) { ps.msg = '되돌리지 못했어요' }
    ps.busy = false; render();
  }
};
Object.assign(PP_A, PASS_A);
