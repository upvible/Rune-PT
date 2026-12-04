/* 프리 노트 테스트. 실행: node wlp/freenote.test.js  (Node 없으면 freenote.js 뒤에 이어 붙여 jsc 로 실행) */
(function () {
  const F = typeof WLP_FREE !== 'undefined' ? WLP_FREE : require('./freenote.js');
  const log = typeof print === 'function' ? print : console.log;
  let fail = 0; const ok = (name, cond, extra) => { if (!cond) fail++; log((cond ? '통과 ' : '실패 ') + name + (cond ? '' : ' → ' + extra)) };
  const J = x => JSON.stringify(x);
  const P = (t, terms) => F.parseLine(t, terms);
  const brief = p => p && p.type === 'ex' ? p.name + '|' + p.sets.length + '|' + p.sets.map(s => F.setText(s)).join(',') : (p ? 'TEXT:' + p.text + (p.unread ? '(못읽음)' : '') : 'null');

  /* ===== 작업서 3.7.2 표의 11줄 ===== */
  ok('1 스쿼트 20kg 10회 3세트', brief(P('스쿼트 20kg 10회 3세트')) === '스쿼트|3|20kg×10회,20kg×10회,20kg×10회', brief(P('스쿼트 20kg 10회 3세트')));
  ok('2 스쿼트 20 10 3 (숫자 3개 = 부하·양·세트)', brief(P('스쿼트 20 10 3')) === '스쿼트|3|20kg×10회,20kg×10회,20kg×10회', brief(P('스쿼트 20 10 3')));
  ok('3 벤치 40x8, 45x6, 50x4 (세트마다 다르게)', brief(P('벤치 40x8, 45x6, 50x4')) === '벤치|3|40kg×8회,45kg×6회,50kg×4회', brief(P('벤치 40x8, 45x6, 50x4')));
  ok('4 셔틀런 3왕복', brief(P('셔틀런 3왕복')) === '셔틀런|1|3왕복', brief(P('셔틀런 3왕복')));
  ok('5 트랙 걷기 3바퀴 (이름에 띄어쓰기)', brief(P('트랙 걷기 3바퀴')) === '트랙 걷기|1|3바퀴', brief(P('트랙 걷기 3바퀴')));
  ok('6 플랭크 40초 3세트', brief(P('플랭크 40초 3세트')) === '플랭크|3|40초,40초,40초', brief(P('플랭크 40초 3세트')));
  ok('7 밴드 로우 빨강 15회 2세트 (글자 부하)', brief(P('밴드 로우 빨강 15회 2세트')) === '밴드 로우|2|빨강×15회,빨강×15회', brief(P('밴드 로우 빨강 15회 2세트')));
  ok('8 계단 5층 x2 (끝의 x2 = 세트)', brief(P('계단 5층 x2')) === '계단|2|5층,5층', brief(P('계단 5층 x2')));
  ok('9 러닝머신 6km/h 10분', brief(P('러닝머신 6km/h 10분')) === '러닝머신|1|6km/h×10분', brief(P('러닝머신 6km/h 10분')));
  ok('10 케틀벨 스윙 16kg 20회 3라운드 (라운드 = 세트)', brief(P('케틀벨 스윙 16kg 20회 3라운드')) === '케틀벨 스윙|3|16kg×20회,16kg×20회,16kg×20회', brief(P('케틀벨 스윙 16kg 20회 3라운드')));
  ok('11 워밍업 자전거 (숫자 없음 = 글 줄)', brief(P('워밍업 자전거')) === 'TEXT:워밍업 자전거', brief(P('워밍업 자전거')));

  /* ===== 미리보기 글 ===== */
  ok('미리보기: 스쿼트 | 20kg × 10회 | 3세트', P('스쿼트 20kg 10회 3세트').preview === '스쿼트 | 20kg × 10회 | 3세트', P('스쿼트 20kg 10회 3세트').preview);
  ok('미리보기: 세트가 서로 다르면 쉼표로', P('벤치 40x8, 45x6').preview === '벤치 | 40kg × 8회, 45kg × 6회', P('벤치 40x8, 45x6').preview);

  /* ===== 그 밖의 읽기 규칙 ===== */
  ok('숫자 2개 = 부하kg·양회', brief(P('스쿼트 20 10')) === '스쿼트|1|20kg×10회', brief(P('스쿼트 20 10')));
  ok('숫자 1개 = 양(회)', brief(P('푸시업 15')) === '푸시업|1|15회', brief(P('푸시업 15')));
  ok('벤치 40x8 한 줄 = 40kg×8회', brief(P('벤치 40x8')) === '벤치|1|40kg×8회', brief(P('벤치 40x8')));
  ok('대문자 KG·공백: 스쿼트 20 KG 10 회', brief(P('스쿼트 20 KG 10 회')) === '스쿼트|1|20kg×10회', brief(P('스쿼트 20 KG 10 회')));
  ok('lb 는 그대로 lb', brief(P('벤치 135lb 5회 3세트')) === '벤치|3|135lb×5회,135lb×5회,135lb×5회', brief(P('벤치 135lb 5회 3세트')));
  ok('20kg x 10 = 20kg × 10회', brief(P('스쿼트 20kg x 10')) === '스쿼트|1|20kg×10회', brief(P('스쿼트 20kg x 10')));
  ok('20kg 10회 x3 = 3세트', brief(P('스쿼트 20kg 10회 x3')) === '스쿼트|3|20kg×10회,20kg×10회,20kg×10회', brief(P('스쿼트 20kg 10회 x3')));
  ok('세트만 적으면 빈 세트 3개', brief(P('스쿼트 3세트')) === '스쿼트|3|,,', brief(P('스쿼트 3세트')));
  ok('# 로 시작하면 숫자가 있어도 글 줄', brief(P('# 서킷 A 3라운드')) === 'TEXT:서킷 A 3라운드', brief(P('# 서킷 A 3라운드')));
  ok('- 로 시작해도 글 줄', brief(P('- 무릎 시큰 2번')) === 'TEXT:무릎 시큰 2번', brief(P('- 무릎 시큰 2번')));
  ok('이름이 없으면 못 읽음 → 글 줄 + 표시', brief(P('3왕복')) === 'TEXT:3왕복(못읽음)', brief(P('3왕복')));
  ok('빈 입력은 null', P('   ') === null, J(P('   ')));
  ok('세트는 20개까지', P('스쿼트 20kg 10회 50세트').sets.length === 20 && P('스쿼트 20kg 10회 50세트').over === true, P('스쿼트 20kg 10회 50세트').sets.length);

  /* 사전에 없는 단위 : 숫자 바로 뒤 글자 */
  const pan = P('탁구 3판');
  ok('새 단위 3판 → 양으로 받고 새 단위로 알려 줌', brief(pan) === '탁구|1|3판' && J(pan.newUnits) === '[{"text":"판","role":"qty"}]', brief(pan) + J(pan.newUnits));
  const cs = P('코스 달리기 2코스 5km');
  ok('새 단위 + 알려진 양(km) → 새 단위는 부하', J(cs.sets[0].load) === '{"v":2,"u":"코스"}' && J(cs.sets[0].qty) === '{"v":5,"u":"km"}', J(cs.sets[0]));
  const known = P('탁구 3판', { units: [{ text: '판', role: 'qty' }] });
  ok('내가 전에 쓴 단위는 새 단위로 안 알림', known.newUnits.length === 0 && brief(known) === '탁구|1|3판', J(known.newUnits));

  /* 줄 만들기 */
  const row = F.toRow(P('스쿼트 20kg 10회 2세트'), 'r_t');
  ok('줄: 운동 줄 모양 (원문 보관, ex_id 없음)', row.type === 'ex' && row.id === 'r_t' && row.raw === '스쿼트 20kg 10회 2세트' && row.ex_id === null && row.sets.length === 2 && row.sets[0].done === true && row.sets[0].ghost === false, J(row));
  ok('줄: 글 줄 모양', J(F.toRow(P('워밍업 자전거'), 'r_x')) === '{"id":"r_x","type":"text","text":"워밍업 자전거"}', J(F.toRow(P('워밍업 자전거'), 'r_x')));
  const te = F.textToEx({ id: 'r_u', type: 'text', text: '3왕복' });
  ok('못 읽은 글 줄 → 운동으로 바꾸기', te.type === 'ex' && te.name === '3왕복' && te.sets.length === 0, J(te));
  ok('같은 줄을 두 번 읽으면 줄 번호만 다름', F.toRow(P('플랭크 40초'), null).id !== F.toRow(P('플랭크 40초'), null).id, '');

  /* ===== v1 slots ↔ 줄 ===== */
  const v1 = [{ id: 'sq01', name: '스쿼트', feel: '좋아요', pd: 6, se: 6, sets: [{ t: 'M', w: 60, r: 8, done: true, rpe: 8 }, { t: 'W', w: 40, r: 10, done: false }] }, null,
    { id: 'bp01', sets: [{ t: 'M', w: 40, r: 10, done: true, vas: 5 }] }];
  const rows1 = F.slotsToRows(v1);
  ok('slots → 줄: 빈 칸 건너뛰고 줄 번호는 칸 위치(r_s1, r_s3)', rows1.length === 2 && rows1[0].id === 'r_s1' && rows1[1].id === 'r_s3', J(rows1.map(r => r.id)));
  ok('slots → 줄: kg·회, 느낌·pd·se·rpe·vas 그대로', J(rows1[0].sets[0].load) === '{"v":60,"u":"kg"}' && J(rows1[0].sets[0].qty) === '{"v":8,"u":"회"}' && rows1[0].feel === '좋아요' && rows1[0].pd === 6 && rows1[0].sets[0].rpe === 8 && rows1[1].sets[0].vas === 5 && rows1[0].sets[1].t === 'W', J(rows1[0]));
  ok('줄 → slots 는 처음 slots 와 같은 값 (왕복 변환)', J(F.rowsToSlots(rows1).map(s => [s.id, s.sets.map(x => [x.t, x.w, x.r, x.done])])) === J(v1.filter(Boolean).map(s => [s.id, s.sets.map(x => [x.t || 'M', x.w, x.r, !!x.done])])), J(F.rowsToSlots(rows1)));
  ok('v1(slots 만 있는) 수업에서 줄 꺼내기', F.rowsOf({ slots: v1 }).length === 2 && F.modeOf({ slots: v1 }) === 'classic', '');
  ok('note 가 있으면 note.rows 를 우선', F.rowsOf({ note: { mode: 'free', rows: [{ id: 'a', type: 'text', text: 'x' }] }, slots: v1 }).length === 1 && F.modeOf({ note: { mode: 'free', rows: [] } }) === 'free', '');

  /* ===== 클래식 칸에 들어갈 수 있나 ===== */
  const R = (o) => Object.assign({ id: F.newId(), type: 'ex', name: 'n', ex_id: 'sq01', sets: [{ t: 'M', load: { v: 20, u: 'kg' }, qty: { v: 10, u: '회' }, done: true }] }, o || {});
  ok('클래식 가능: 목록 운동 + kg×회', F.isClassic(R()) === true, '');
  ok('클래식 가능: lb', F.isClassic(R({ sets: [{ load: { v: 45, u: 'lb' }, qty: { v: 5, u: '회' } }] })) === true, '');
  ok('클래식 가능: 맨몸(부하 없음)', F.isClassic(R({ sets: [{ load: null, qty: { v: 15, u: '회' } }] })) === true, '');
  ok('클래식 불가: ex_id 없음', F.isClassic(R({ ex_id: null })) === false, '');
  ok('클래식 불가: 왕복', F.isClassic(R({ sets: [{ load: null, qty: { v: 3, u: '왕복' } }] })) === false, '');
  ok('클래식 불가: 글자 부하', F.isClassic(R({ sets: [{ load: { txt: '빨강' }, qty: { v: 15, u: '회' } }] })) === false, '');
  ok('클래식 불가: km/h 부하', F.isClassic(R({ sets: [{ load: { v: 6, u: 'km/h' }, qty: { v: 10, u: '분' } }] })) === false, '');
  ok('클래식 불가: 글 줄', F.isClassic({ id: 'a', type: 'text', text: 'x' }) === false, '');

  /* ===== 노트 전환 (작업서 10장 표) ===== */
  // ① 클래식에서 스쿼트·벤치 기록 → 프리: 운동 줄 2개, kg×회 그대로
  const cl = F.mkNote('classic', F.slotsToRows([{ id: 'sq01', name: '스쿼트', sets: [{ t: 'M', w: 60, r: 8, done: true }] }, { id: 'bp01', name: '벤치', sets: [{ t: 'M', w: 40, r: 10, done: true }] }]));
  const fr = F.switchMode(cl, 'free');
  ok('전환① 클래식 → 프리: 운동 줄 2개, kg×회 그대로', fr.mode === 'free' && fr.rows.length === 2 && F.setText(fr.rows[0].sets[0]) === '60kg×8회' && F.setText(fr.rows[1].sets[0]) === '40kg×10회', J(fr));
  // ② 프리에서 스쿼트(목록 연결)·셔틀런·글 줄 → 클래식: 스쿼트는 운동 칸, 나머지는 자유 기록
  const rows2 = [F.toRow(P('워밍업 자전거'), 'a'), Object.assign(F.toRow(P('스쿼트 60kg 8회'), 'b'), { ex_id: 'sq01' }), F.toRow(P('셔틀런 3왕복'), 'c')];
  const v2 = F.classicView(rows2);
  ok('전환② 프리 → 클래식: 스쿼트만 칸, 셔틀런·글 줄은 자유 기록', v2.slots[0].id === 'b' && v2.slots.slice(1).every(x => x === null) && v2.free.map(r => r.id).join() === 'a,c' && v2.count === 1, J(v2.free.map(r => r.id)));
  ok('전환② 안내용 줄 수 = 2', F.overflowCount(rows2) === 2, F.overflowCount(rows2));
  // ③ 10번 왕복해도 하나도 안 사라짐
  let note = F.mkNote('free', rows2), before = J(note.rows);
  for (let i = 0; i < 10; i++) { const m = i % 2 ? 'free' : 'classic'; note = F.switchMode(note, m); F.classicView(note.rows) }
  ok('전환③ 클래식 ↔ 프리 10번 왕복: 줄 수·값·순서 그대로', J(note.rows) === before && note.rows.length === 3, '');
  // ④ 목록 연결 줄 8개 → 클래식: 6칸 + 2줄은 자유 기록
  const eight = Array.from({ length: 8 }, (_, i) => R({ id: 'e' + i, name: 'x' + i }));
  const v8 = F.classicView(eight);
  ok('전환④ 줄 8개(전부 kg×회·목록 연결): 6칸 + 자유 기록 2줄', v8.slots.every(Boolean) && v8.free.map(r => r.id).join() === 'e6,e7' && v8.count === 6, J(v8.free.map(r => r.id)));
  // ⑤ v1 수업은 클래식·프리 둘 다 정상
  const v1l = { slots: v1 }, rr = F.rowsOf(v1l);
  ok('전환⑤ v1 수업: 클래식 칸 2 + 자유 0, 프리로도 같은 줄', F.classicView(rr).count === 2 && F.classicView(rr).free.length === 0 && F.switchMode(F.mkNote(F.modeOf(v1l), rr), 'free').rows.length === 2, '');
  // 줄 순서 하나: 클래식 칸 수정해도 프리 순서 그대로
  const mixed = [R({ id: 'm1' }), F.toRow(P('셔틀런 3왕복'), 'm2'), R({ id: 'm3' })];
  const edited = F.setClassicSlot(mixed, 1, R({ id: 'm3b' }));
  ok('클래식 칸 바꾸기: 프리 순서(운동·셔틀런·운동) 유지', edited.map(r => r.id).join() === 'm1,m2,m3b', edited.map(r => r.id).join());
  ok('클래식 칸 비우기: 그 줄만 빠지고 나머지 그대로', F.setClassicSlot(mixed, 0, null).map(r => r.id).join() === 'm2,m3', '');
  ok('클래식 빈 칸에 운동 넣기: 맨 아래에 추가', F.setClassicSlot(mixed, 4, R({ id: 'm4' })).map(r => r.id).join() === 'm1,m2,m3,m4', '');
  ok('줄 → slots: 클래식 줄만, 최대 6칸, lb 는 kg 로', (() => { const s = F.rowsToSlots([R({ sets: [{ load: { v: 100, u: 'lb' }, qty: { v: 5, u: '회' }, done: true }] }), F.toRow(P('셔틀런 3왕복'), 'q')]); return s.length === 1 && Math.abs(s[0].sets[0].w - 45.36) < 0.01 && s[0].sets[0].r === 5 })(), '');

  /* ===== 비슷한 이름 추천 ===== */
  ok('비슷한 이름: 스쿼 → 스쿼트', J(F.similarNames('스쿼', ['스쿼트', '벤치'])) === '["스쿼트"]', J(F.similarNames('스쿼', ['스쿼트', '벤치'])));
  ok('비슷한 이름: 띄어쓰기·대소문자는 같은 것으로', F.similarNames('Squat ', ['squat'])[0] === 'squat', '');
  ok('비슷한 이름: 많이 다르면 없음', F.similarNames('플랭크', ['스쿼트']).length === 0, '');
  ok('이름 키는 서버와 같게 (공백 제거·소문자)', F.normName(' 백 Squat ') === '백squat', F.normName(' 백 Squat '));

  log(fail ? fail + '개 실패' : '전부 통과');
})();
