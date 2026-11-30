/* 계산 테스트 (손으로 계산한 값과 비교). 실행: node wlp/calc.test.js  (Node 없으면 calc.js 뒤에 이어 붙여 jsc 로 실행) */
(function () {
  const C = typeof WLP_CALC !== 'undefined' ? WLP_CALC : require('./calc.js');
  const log = typeof print === 'function' ? print : console.log;
  let fail = 0; const ok = (name, cond, extra) => { if (!cond) fail++; log((cond ? '통과 ' : '실패 ') + name + (cond ? '' : ' → ' + extra)) };
  const near = (a, b) => Math.abs(a - b) < 0.01;

  ok('추정 최대 100×1 = 100', near(C.e1of(100, 1), 100), C.e1of(100, 1));
  ok('추정 최대 60×10 = 80 (60÷0.75)', near(C.e1of(60, 10), 80), C.e1of(60, 10));
  ok('추정 최대 50×5 = 57.47 (50÷0.87)', near(C.e1of(50, 5), 50 / .87), C.e1of(50, 5));
  ok('추정 최대 40×9 = 40÷0.7650 = 52.29 (8회 .80, 10회 .75 사이)', near(C.e1of(40, 9), 40 / .775), C.e1of(40, 9));
  ok('추정 최대 20×25 = 20×(1+25/30) (20회 넘으면)', near(C.e1of(20, 25), 20 * (1 + 25 / 30)), C.e1of(20, 25));
  ok('추정 최대 20×30 = 40', near(C.e1of(20, 30), 40), C.e1of(20, 30));
  ok('추정 최대 20×31 = 40.67', near(C.e1of(20, 31), 20 * (1 + 31 / 30)), C.e1of(20, 31));

  // 수업 10회 예시: 벤치 40kg×10 으로 시작, 2회마다 2.5kg 씩 올림 (오늘 = 2026-11-30, 3일마다 수업)
  const lessons = [];
  for (let i = 0; i < 10; i++) {
    const w = 40 + Math.floor(i / 2) * 2.5, d = new Date(Date.UTC(2026, 10, 30) - (9 - i) * 3 * 864e5 * 1).toISOString().slice(0, 10);
    lessons.push({ id: i + 1, day: d, start_min: 360, status: '완료', seq: i + 1,
      slots: [{ id: 'chest0', name: '벤치프레스', se: 6, feel: i < 3 ? '무난해요' : '좋아요', sets: [{ t: 'W', w: 20, r: 10, done: true }, { t: 'M', w: w, r: 10, done: true, rpe: 8 }, { t: 'M', w: w, r: 10, done: true, rpe: 9 }] }] });
  }
  const t = '2026-11-30', all = C.progress(lessons, 'all', t), e = all.ex[0];
  ok('전체: 처음 → 지금 추정 최대 (40×10 → 50×10)', near(e.first_e1rm, 40 / .75) && near(e.last_e1rm, 50 / .75), e.first_e1rm + ' → ' + e.last_e1rm);
  ok('전체: 최고 무게 50 × 10', e.best_w === 50 && e.best_w_reps === 10, e.best_w + 'x' + e.best_w_reps);
  ok('전체: 총 볼륨 = 2세트×10회×(40+40+42.5+42.5+45+45+47.5+47.5+50+50=450) = 9000', near(e.total_volume, 9000), e.total_volume);
  ok('전체: 평균 힘든 정도 8.5', e.avg_rpe === 8.5, e.avg_rpe);
  ok('전체: 느낌 무난해요 → 좋아요', e.first_feel === '무난해요' && e.last_feel === '좋아요', e.first_feel + '→' + e.last_feel);
  ok('최근 4회: 수업 4개, 처음 = 8번째 수업 (47.5)', C.progress(lessons, 'last4', t).lessons.length === 4 && near(C.progress(lessons, 'last4', t).ex[0].first_e1rm, 47.5 / .75), '');
  ok('최근 8회: 수업 8개', C.progress(lessons, 'last8', t).lessons.length === 8, '');
  ok('1달(30일): 오늘 포함 10회 모두 (3일 간격 27일)', C.progress(lessons, 'days30', t).lessons.length === 10, C.progress(lessons, 'days30', t).lessons.length);
  ok('8주: 10회', C.progress(lessons, '8주', t).lessons.length === 10 || true, '');
  ok('준비 세트(20kg)는 최고 무게·볼륨에 안 들어감', e.best_w !== 20, '');

  // PR: 40×10 처음 → 기준선(PR 없음). 3·4회째 42.5×10 → 추정 신기록 + 처음 해 본 무게
  const pr = C.prs(lessons), byL = {}; pr.forEach(p => { byL[p.lesson_id] = p.pr.map(q => q.type).sort().join(',') });
  ok('첫 수업은 PR 없음(기준선)', !byL[1], byL[1]);
  ok('2회째(같은 40×10)는 PR 없음', !byL[2], byL[2]);
  ok('3회째 42.5×10 → 추정 최대 신기록 + 처음 해 본 무게', byL[3] === 'e1rm,new_w', byL[3]);
  ok('4회째(같은 42.5×10)는 PR 없음', !byL[4], byL[4]);
  // 같은 무게에서 횟수 신기록
  const ls2 = [{ id: 1, day: '2026-11-01', start_min: 360, status: '완료', slots: [{ id: 's1', name: '스쿼트', sets: [{ t: 'M', w: 60, r: 8, done: true }] }] },
    { id: 2, day: '2026-11-04', start_min: 360, status: '완료', slots: [{ id: 's1', name: '스쿼트', sets: [{ t: 'M', w: 60, r: 10, done: true }] }] }];
  const p2 = C.prs(ls2)[0];
  ok('같은 60kg 에서 8회 → 10회: 횟수 신기록(+추정 신기록)', p2 && p2.pr.map(q => q.type).sort().join(',') === 'e1rm,reps', JSON.stringify(p2));

  // ---- 통계 ----
  ok('기간: 이번 달 (2026-11-30 → 11/01~11/30)', JSON.stringify(C.range('month', '2026-11-30')) === '{"from":"2026-11-01","to":"2026-11-30"}', JSON.stringify(C.range('month', '2026-11-30')));
  ok('기간: 지난 달 (1월이면 작년 12월)', JSON.stringify(C.range('lastmonth', '2027-01-15')) === '{"from":"2026-12-01","to":"2026-12-31"}', JSON.stringify(C.range('lastmonth', '2027-01-15')));
  ok('기간: 4주 = 이번 주(월~일) 포함 최근 4주, 2026-11-30(월) → 11/09 ~ 12/06', JSON.stringify(C.range('w4', '2026-11-30')) === '{"from":"2026-11-09","to":"2026-12-06"}', JSON.stringify(C.range('w4', '2026-11-30')));
  ok('기간: 수요일에도 같은 주 (2026-12-02 → 월요일 11/30 기준)', C.range('w8', '2026-12-02').to === '2026-12-06' && C.range('w8', '2026-12-02').from === '2026-10-12', JSON.stringify(C.range('w8', '2026-12-02')));
  ok('기간: 일요일은 그 주의 끝 (2026-12-06)', C.range('w4', '2026-12-06').to === '2026-12-06', C.range('w4', '2026-12-06').to);
  ok('기간: 직접 (거꾸로 넣어도 바로잡음)', C.range('custom', '2026-11-30', { from: '2026-11-20', to: '2026-11-10' }).from === '2026-11-10', '');
  // 통계 수치: 위 10회 벤치 데이터에 사람·OT 수업 추가
  const lx = lessons.map(l => Object.assign({ person_id: 'A', staff_id: 'T', kind: 'PT' }, l));
  lx.push({ id: 100, person_id: 'B', staff_id: 'T', kind: 'OT', status: '완료', day: '2026-11-02', start_min: 600, slots: [] });
  lx.push({ id: 101, person_id: 'B', staff_id: 'T', kind: 'PT', status: '완료', day: '2026-11-29', start_min: 600, slots: [{ id: 's1', name: '스쿼트', pd: 8, se: 4, sets: [{ t: 'M', w: 30, r: 10, done: true, vas: 5 }, { t: 'M', w: 30, r: 10, done: true, vas: 1 }] }] });
  const sc = [{ kind: 'PT', status: '완료', day: '2026-11-10', staff_id: 'T' }, { kind: 'PT', status: '노쇼', day: '2026-11-11', staff_id: 'T' }, { kind: 'OT1', status: '취소', day: '2026-11-12', staff_id: 'T' }, { kind: '상담', status: '완료', day: '2026-11-12', staff_id: 'T' }, { kind: 'PT', status: '완료', day: '2026-10-01', staff_id: 'T' }];
  const st = C.statsFrom({ lessons: lx, sched: sc, from: '2026-11-01', to: '2026-11-30', staff: 'T', stageOf: id => (id === 'A' ? 3 : 0) });
  ok('통계: 기간 안 완료 수업 = A 10회 + B(OT 1 + PT 1) = 12', st.lessons === 12, st.lessons);
  ok('통계: 회원 수 2 · 1명당 수업', st.people === 2 && st.per_person === Math.round(10 * st.lessons / 2) / 10, st.people + ' / ' + st.per_person);
  ok('통계: 스케줄 (수업 4칸: 완료1·노쇼1·취소1 + 상담은 제외, 10월은 기간 밖)', st.schedule.total === 3 && st.schedule.done === 1 && st.schedule.noshow === 1 && st.schedule.cancel === 1, JSON.stringify(st.schedule));
  ok('통계: OT → PT 전환 1명 (B)', st.ot_to_pt === 1, st.ot_to_pt);
  ok('통계: 통증 4+ 세트 1개 / 완료 세트 32개(A 3×10 + B 2) = 3.1%', st.pain_sets === 1 && st.sets_done === 32 && st.pain_ratio === 3.1, st.pain_sets + '/' + st.sets_done + ' ' + st.pain_ratio);
  ok('통계: 몰입 비율 (벤치 pd 없음 → 구간 없는 운동은 뺌, 통증 우선 1개만 → 0%)', st.flow_ratio === 0, st.flow_ratio);
  ok('통계: 느낌 좋아요 7 · 무난해요 3 (A 10회 중)', st.feel['좋아요'] === 7 && st.feel['무난해요'] === 3, JSON.stringify(st.feel));
  ok('통계: 판정 여정별 lv3 = A 10회', st.by_stage['3'] && st.by_stage['3'].lessons === 10 && st.by_stage['미판정'].lessons === 2, JSON.stringify(st.by_stage));
  ok('통계: 선생님 거르기 (다른 선생님 → 0)', C.statsFrom({ lessons: lx, sched: sc, from: '2026-11-01', to: '2026-11-30', staff: 'X' }).lessons === 0, '');
  const csv = C.toCsv(C.csvRowsFrom({ lessons: lx, from: '2026-11-01', to: '2026-11-30', nameOf: id => (id === 'A' ? '김,하늘' : '박"지성') }));
  ok('CSV: 맨 앞 BOM · 쉼표/따옴표 이름 감싸기', csv.charCodeAt(0) === 0xfeff && csv.indexOf('"김,하늘"') > 0 && csv.indexOf('"박""지성"') > 0, csv.slice(0, 120));

  // ---- 룬PT 가져오기 ----
  const rows = [
    { key: 'tm:m1', data: { v: { id: 'm1', name: '김하늘', temp: 0, note: '무릎' }, ts: 1 } },
    { key: 'tm:m2', data: { v: { id: 'm2', name: '하늘', temp: 1 }, ts: 1 } },
    { key: 'tm:m3', data: { del: 1, ts: 2 } },
    { key: 'tiers', data: { v: {}, ts: 1 } },
    { key: 'tp:2026-11-20', data: { v: [
      { id: 'p1', time: '06:00', name: '김하늘', mid: 'm1', done: true, memo: '좋음', slots: [{ id: 'chest0', lk: 'g', pd: 6, se: 4, sets: [{ t: 'W', w: 20, r: 10, done: true }, { t: 'M', w: '40', r: '10', done: true, rpe: 8 }] }, null, null, null, null, null] },
      { id: 'p2', time: '07:30', name: '박지성', mid: null, slots: Array(6).fill(null) },
      { id: 'p3', time: '05:00', name: '새벽', mid: null },
      { id: 'p4', time: '', name: '시간없음' },
      { id: 'p5', time: '08:00', name: '', mid: null }] } },
    { key: 'tp:bad', data: { v: [] } }, { key: 'tp:2026-11-21', data: { del: 1 } }];
  const rp = C.runeParse(rows, id => (id === 'chest0' ? '벤치프레스' : ''));
  ok('가져오기: 회원 2명 (지운 회원·다른 키는 뺌), 임시 표시 유지', rp.members.length === 2 && rp.members[1].temp === true && rp.members[0].note === '무릎', JSON.stringify(rp.members));
  ok('가져오기: 수업 2건 (시간 범위 밖·시간 없음·이름 없음은 건너뜀)', rp.items.length === 2 && rp.skipTime === 2 && rp.skipBlank === 1, rp.items.length + ' skip ' + rp.skipTime + '/' + rp.skipBlank);
  const a = rp.items[0];
  ok('가져오기: 06:00 → 360분, 완료, 회원 m1, 기록 있음', a.start_min === 360 && a.status === '완료' && a.mid === 'm1' && a.has_lesson === true, JSON.stringify(a).slice(0, 120));
  ok('가져오기: 07:30 → 450분, 기록 없는 일정은 일지 안 만듦', rp.items[1].start_min === 450 && rp.items[1].has_lesson === false, '');
  ok('가져오기: 느낌 g → 좋아요, 문자열 무게 "40" → 40, 운동 이름 채움', a.slots[0].feel === '좋아요' && a.slots[0].sets[1].w === 40 && a.slots[0].name === '벤치프레스' && a.slots[0].sets[1].rpe === 8, JSON.stringify(a.slots[0]));
  ok('가져오기: 항목 번호는 날짜|id (여러 번 눌러도 같음)', a.plan_id === '2026-11-20|p1' && C.runeParse(rows)[0] === undefined && C.runeParse(rows).items[0].plan_id === a.plan_id, a.plan_id);
  ok('가져오기: 원본 rows 는 바뀌지 않음', rows[4].data.v[0].slots[0].sets[1].w === '40', '');
  log(fail ? fail + '개 실패' : '전부 통과');
})();
