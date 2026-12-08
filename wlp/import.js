/* 룬PT → WLP 기록 옮기기 (일회성, 2월 서버 이전 전에)
   로그인한 트레이너 본인의 룬PT 데이터(app_state)를 '읽기만' 해서 WLP 로 복사해요. 룬PT 원본은 절대 바꾸지 않아요.
   여러 번 눌러도 중복되지 않아요(날짜|항목 번호로 구분). 회원 리스트 맨 아래 [룬PT 기록 가져오기]에서 시작해요.
   필요: calc.js(WLP_CALC.runeParse) · match.js · ex.js · people.js · lesson.js · 서버 wlp-schema-9.sql 7장 */

const IMP = () => S.imp || (S.imp = { open: false, step: 'idle', pre: null, res: null, err: '' });

function impDemoRows() {
  const d = n => schAdd(schToday(), -n), mk = (day, items) => ({ key: 'tp:' + day, data: { v: items, ts: 1 } });
  return [{ key: 'tm:r1', data: { v: { id: 'r1', name: '이수진', temp: 0 }, ts: 1 } }, { key: 'tm:r2', data: { v: { id: 'r2', name: '민지', temp: 1 }, ts: 1 } }, { key: 'tm:r3', data: { v: { id: 'r3', name: '김하늘', temp: 0 }, ts: 1 } },
    mk(d(5), [{ id: 'a1', time: '06:00', name: '김하늘', mid: 'r3', done: true, memo: '무릎 괜찮음', slots: [{ id: 'chest0', lk: 'g', pd: 6, se: 6, sets: [{ t: 'M', w: 40, r: 10, done: true }] }, null, null, null, null, null] }, { id: 'a2', time: '19:00', name: '이수진', mid: 'r1', done: true, slots: [null, null, null, null, null, null] }]),
    mk(d(3), [{ id: 'b1', time: '07:00', name: '민지', mid: 'r2', done: true, memo: '처음', slots: Array(6).fill(null) }, { id: 'b2', time: '20:00', name: '박OO', mid: null }, { id: 'b3', time: '', name: '시간 없음' }])];
}
async function impReadRows() {
  if (DEMO || !sb) return impDemoRows();
  const uid = S.uid || (S.me && S.me.uid); let from = 0, all = [];
  for (; ;) { const r = await sb.from('app_state').select('key,data').eq('owner_id', uid).or('key.like.tm:%,key.like.tp:%').range(from, from + 499); if (r.error) throw r.error; all = all.concat(r.data || []); if (!r.data || r.data.length < 500) break; from += 500 }
  return all;
}
async function impDoneSet() {
  if (DEMO || !sb) return new Set(S.demoImported || []);
  const r = await sb.rpc('wlp_import_rune_done'); if (r.error) throw r.error; return new Set(r.data || []);
}
async function impBuild() {
  await lsLoadPeople();
  const rows = await impReadRows(), pr = WLP_CALC.runeParse(rows, id => (WLP_EX[id] || {}).name), done = await impDoneSet(), people = LS().people;
  const have = new Set(people.filter(p => p.rune_mid).map(p => p.rune_mid));
  const memNew = pr.members.filter(m => !have.has(m.id)).length;
  const itNew = pr.items.filter(i => !done.has(i.plan_id));
  return { done, pr, memTotal: pr.members.length, memNew, memOld: pr.members.length - memNew, itTotal: pr.items.length, itNew: itNew.length, itOld: pr.items.length - itNew.length, lessonNew: itNew.filter(i => i.has_lesson).length };
}
async function impPreview() {
  const o = IMP(); o.step = 'loading'; o.err = ''; render();
  try {
    o.pre = await impBuild();
    o.step = 'preview';
  } catch (e) { o.step = 'idle'; o.err = String((e && e.message) || e).slice(0, 120) }
  render();
}
async function impRun() {
  const o = IMP(), pre = o.pre; if (!pre || o.step === 'running') return; o.step = 'running'; o.err = ''; if (!o.silent) render();
  const res = { mem_new: 0, mem_old: 0, schedule_new: 0, schedule_old: 0, lesson_new: 0, lesson_old: 0, skipped: 0, unlinked: 0 };
  try {
    const people = LS().people, uid = S.uid || lsMe(), byRune = {}; people.forEach(p => { if (p.rune_mid) byRune[p.rune_mid] = p });
    // 1) 회원 카드: 이미 옮긴 건 그대로, 스케줄에서 만든 같은 이름 임시 카드가 있으면 그 카드에 룬PT 번호만 붙이고, 없으면 새로 만들어요
    for (const m of pre.pr.members) {
      if (byRune[m.id]) { res.mem_old++; continue }
      const same = people.find(p => !p.rune_mid && !p.merged_into && p.name === m.name);
      if (same) { await lsPersonSave(same, { rune_mid: m.id, temp: same.temp && m.temp }); byRune[m.id] = same; res.mem_new++; continue }
      const row = { name: m.name, kind: 'PT', temp: m.temp, note: m.note || null, owner_id: uid, source: 'rune', rune_mid: m.id };
      if (DEMO || !sb) { row.id = 'dr' + m.id; row.usual_slots = {}; row.usual_dows = {}; people.push(row); byRune[m.id] = row }
      else { const r = await sb.from('wlp_people').insert(row).select('*').single(); if (r.error) throw r.error; people.push(r.data); byRune[m.id] = r.data }
      res.mem_new++;
    }
    // 2) 수업 칸 → 회원 연결 (룬PT 회원 번호가 있으면 그 카드, 없으면 연결 규칙)
    const done = await impDoneSet(), tempByName = {}, out = [];
    for (const it of pre.pr.items) {
      if (done.has(it.plan_id)) { res.schedule_old++; if (it.has_lesson) res.lesson_old++; continue }
      let p = it.mid && byRune[it.mid];
      if (!p) {
        const d = WLP_MATCH.decide({ name: it.name, startMin: it.start_min, dow: new Date(it.day + 'T00:00:00Z').getUTCDay() }, people);
        if (d.action === 'auto' || d.action === 'ask') p = d.person;
        else if (d.action === 'pick') p = d.cands[0].person;
        else if (d.makeTemp) {
          if (!tempByName[d.name]) {
            const row = { name: d.name, kind: 'PT', temp: true, owner_id: uid, source: 'rune' };
            if (DEMO || !sb) { row.id = 'dt' + d.name; row.usual_slots = {}; row.usual_dows = {}; people.push(row); tempByName[d.name] = row }
            else { const r = await sb.from('wlp_people').insert(row).select('*').single(); if (r.error) throw r.error; people.push(r.data); tempByName[d.name] = r.data }
          }
          p = tempByName[d.name];
        }
      }
      if (!p) { res.unlinked++; continue }
      out.push({ plan_id: it.plan_id, day: it.day, start_min: it.start_min, kind: WLP_MATCH.parseName(it.name).ot ? 'OT1' : 'PT', name: it.name, status: it.status, person_id: p.id,
        memo: it.memo, hw: it.hw, goal: it.goal, special: it.special, slots: it.slots, has_lesson: it.has_lesson });
    }
    // 3) 서버에 나눠서 보내기 (한 번에 40건)
    for (let i = 0; i < out.length; i += 40) {
      const part = out.slice(i, i + 40);
      if (DEMO || !sb) { S.demoImported = (S.demoImported || []).concat(part.map(x => x.plan_id)); res.schedule_new += part.length; res.lesson_new += part.filter(x => x.has_lesson).length; continue }
      const r = await sb.rpc('wlp_import_rune_batch', { p_items: part }); if (r.error) throw r.error;
      const d = r.data || {}; res.schedule_new += d.schedule_new || 0; res.schedule_old += d.schedule_old || 0; res.lesson_new += d.lesson_new || 0; res.lesson_old += d.lesson_old || 0; res.skipped += d.skipped || 0;
    }
    o.res = res; o.step = 'done';
    if (S.pp) { S.pp.loaded = false; S.pp.lessons = null; S.pp.lessonsFor = null; S.pp.progs = {} }   // 회원 카드가 옮긴 기록까지 바로 보이게 다시 불러와요
  } catch (e) { o.step = 'preview'; o.err = String((e && e.message) || e).slice(0, 140) }
  if (!o.silent) render();
}

/* 자동 가져오기: WLP 를 열 때, 룬PT 에서 '제출 완료'한 수업만 조용히 가져와요 (3분에 한 번까지)
   작성중인 수업은 제출한 뒤에 가져와요. 이미 가져온 건 다시 건드리지 않아요. 룬PT 원본은 읽기만 해요. */
const impAutoKey = () => 'wlp-autoimp-' + (S.uid || (S.me && S.me.uid) || '');
function impAutoOn() { try { return localStorage.getItem(impAutoKey()) !== 'off' } catch (e) { return true } }
async function impAuto() {
  if (DEMO || !sb || S.impAutoBusy || !impAutoOn()) return;
  const o = IMP(), now = Date.now();
  if (o.open || o.step === 'running' || o.step === 'loading' || (S.impAutoAt && now - S.impAutoAt < 180000)) return;
  S.impAutoAt = now; S.impAutoBusy = true;
  try {
    const pre = await impBuild();
    pre.pr = Object.assign({}, pre.pr, { items: pre.pr.items.filter(i => i.status === '완료') });
    pre.itNew = pre.pr.items.filter(i => !pre.done.has(i.plan_id)).length;
    if (pre.itNew + pre.memNew === 0) return;
    o.pre = pre; o.silent = true; await impRun();
    if (o.step === 'done' && o.res && (o.res.schedule_new || o.res.mem_new)) {
      toast('룬PT 기록 ' + (o.res.schedule_new || 0) + '건을 가져왔어요');
      if (typeof schOn === 'function' && schOn()) schLoad(false);
      else render();
    }
  } catch (e) { /* 조용히 넘어가요. 수동 가져오기에서 다시 시도할 수 있어요 */ }
  finally { S.impAutoBusy = false; o.silent = false; if (!o.open) { o.step = 'idle'; o.pre = null } }
}

function vImportCard() {
  return `<div class="card" style="margin-top:8px"><p class="h">룬PT 기록 가져오기</p><p class="sub">룬PT에 쓴 회원·스케줄·수업 기록을 WLP로 복사해요. 룬PT 원본은 그대로 남고, 여러 번 눌러도 중복되지 않아요.</p><button class="btn ghost" style="min-height:52px;font-size:15px" data-a="impOpen">가져오기 시작</button>
    <div class="row" style="justify-content:space-between;align-items:center;margin-top:6px"><b style="font-size:15px">자동 가져오기</b><button role="switch" aria-checked="${impAutoOn()}" aria-label="자동 가져오기" data-a="impAutoToggle" style="width:52px;height:30px;border-radius:15px;border:0;padding:3px;background:${impAutoOn() ? 'var(--ac)' : '#D6CFC3'};display:flex;justify-content:${impAutoOn() ? 'flex-end' : 'flex-start'}"><span style="width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25)"></span></button></div></div>`;
}
function vImportPanel() {
  const o = IMP(), pre = o.pre, r = o.res;
  const back = `<button class="link" style="align-self:flex-start;min-height:48px;font-size:15px" data-a="impClose">◀ 회원 목록</button>`;
  const err = o.err ? `<div class="card" style="background:#FEE2E2;border-color:#F5C2C2"><p class="sub" style="color:#B91C1C">${lsEsc(o.err)}</p><p class="sub">서버에 wlp-schema-9.sql 을 실행했는지 확인해 주세요.</p></div>` : '';
  if (o.step === 'loading' || o.step === 'running') return back + `<div class="card"><p class="h">${o.step === 'loading' ? '룬PT 기록을 읽는 중…' : '가져오는 중… 화면을 닫지 말아 주세요'}</p></div>`;
  if (o.step === 'done' && r) return back + `<div class="card warm"><p class="h">가져오기를 마쳤어요</p>
    <div class="pill"><b>회원</b>새로 ${r.mem_new}명 · 이미 있음 ${r.mem_old}명</div><div class="pill"><b>스케줄 칸</b>새로 ${r.schedule_new}건 · 이미 있음 ${r.schedule_old}건</div>
    <div class="pill"><b>수업일지</b>새로 ${r.lesson_new}건 · 이미 있음 ${r.lesson_old}건</div><div class="pill"><b>건너뜀</b>${r.skipped + r.unlinked}건${r.unlinked ? ` (회원 연결 못 함 ${r.unlinked})` : ''}</div>
    <p class="sub">회원 카드의 수업 기록·수행능력 변화·PR에 바로 반영돼요. ${DEMO ? '(시험 모드: 화면에만 반영했어요)' : ''}</p></div>${err}`;
  if (o.step === 'preview' && pre) return back + `<div class="card warm"><p class="h">가져오기 전 미리보기</p>
    <div class="pill"><b>회원</b>${pre.memTotal}명 (새로 ${pre.memNew} · 이미 있음 ${pre.memOld})</div>
    <div class="pill"><b>수업 칸</b>${pre.itTotal}건 (새로 ${pre.itNew} · 이미 있음 ${pre.itOld}) · 그중 새로 만들 수업일지 ${pre.lessonNew}건</div>
    <div class="pill"><b>기간</b>${pre.pr.from ? pre.pr.from + ' ~ ' + pre.pr.to : '-'}</div>
    ${pre.pr.skipTime + pre.pr.skipBlank ? `<p class="sub">시간이 없거나 06시 이전·23시 반 이후이거나 이름이 빈 칸 ${pre.pr.skipTime + pre.pr.skipBlank}건은 건너뛰어요.</p>` : ''}
    <button class="btn" style="min-height:56px;font-size:17px" data-a="impRun" ${pre.itNew + pre.memNew === 0 ? 'disabled' : ''}>${pre.itNew + pre.memNew === 0 ? '새로 가져올 게 없어요' : '가져오기'}</button><p class="sub" style="font-size:11px">룬PT 원본은 읽기만 해요. 바꾸거나 지우지 않아요.</p></div>${err}`;
  return back + `<div class="card"><p class="h">룬PT 기록 가져오기</p><p class="sub">먼저 몇 건이 옮겨질지 보여 드려요. 확인한 뒤에 [가져오기]를 누르면 돼요.</p><button class="btn" style="min-height:52px;font-size:16px" data-a="impPreview">미리보기</button></div>${err}`;
}
const IMP_A = {
  impOpen: () => { const o = IMP(); o.open = true; o.step = 'idle'; o.pre = null; o.res = null; o.err = ''; render(); window.scrollTo(0, 0) },
  impAutoToggle: () => { try { localStorage.setItem(impAutoKey(), impAutoOn() ? 'off' : 'on') } catch (e) { } render() },
  impClose: () => { IMP().open = false; render() },
  impPreview: () => impPreview(),
  impRun: () => impRun()
};
