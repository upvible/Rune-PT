-- 워라플 수업정산기 · 19단계: 루틴 입력 · 수업 완료 칸 늘리기 · 회원 화면 "지난 수업 루틴" (작업지시서 v0.2)
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 전제: wlp-schema-9b.sql, wlp-schema-16.sql, wlp-schema-18.sql 이 이미 실행됨.
--
--  1. 도전 결과 칸 추가 (wlp_lessons.goal_result)
--  2. wlp_complete_class 교체 — 도전 결과·특이사항·다음 수업 도전을 같이 받아요 (안 보내면 예전처럼 동작)
--  3. wlp_routine_set — 오늘 수업 화면에서 운동 담기·세트 기록 (운동 칸만 바꾸고 과제·도전·특이사항은 건드리지 않아요)
--  4. wlp_member_view 교체 — 회원 링크 화면에 "지난 수업 루틴"(운동 이름만) 추가

alter table wlp_lessons add column if not exists goal_result text;

-- ============================================================ 2. 서명으로 수업 완료 (칸 늘림)
drop function if exists wlp_complete_class(bigint, uuid, text, text, int, int, jsonb);
create or replace function wlp_complete_class(p_schedule bigint, p_person uuid, p_sig_path text, p_device text, p_strokes int, p_ms int, p_hw jsonb default '[]'::jsonb,
  p_result text default null, p_special text default null, p_next text default null)
returns jsonb language plpgsql security definer set search_path = public, storage as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; pe wlp_people%rowtype; want text; lid bigint; items jsonb;
  v_res text := nullif(left(btrim(coalesce(p_result, '')), 200), ''); v_spe text := nullif(left(btrim(coalesce(p_special, '')), 200), ''); v_nxt text := nullif(left(btrim(coalesce(p_next, '')), 200), '');
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = p_schedule;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  if sch.kind <> 'PT' then raise exception '정식 PT 수업만 서명으로 완료할 수 있어요'; end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;
  if pe.temp then raise exception '임시 이름이에요. 정식 이름으로 저장한 뒤 서명해 주세요'; end if;
  want := to_char(sch.day, 'YYYY/MM') || '/' || sch.id || '.png';
  if p_sig_path is distinct from want then raise exception '서명 파일 경로가 올바르지 않아요'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'signatures' and name = want) then raise exception '서명 파일이 아직 저장되지 않았어요'; end if;
  if exists (select 1 from wlp_class_done where schedule_id = p_schedule) then raise exception '이미 완료된 수업이에요' using errcode = 'P0409'; end if;

  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, link_src, goal_result, special, next_topic)
  values (sch.id, p_person, uid, sch.day, sch.start_min, 'PT', '완료', 'manual', v_res, v_spe, v_nxt)
  on conflict (schedule_id) do update set person_id = excluded.person_id, status = '완료', updated_at = now(),
    goal_result = coalesce(excluded.goal_result, wlp_lessons.goal_result),
    special = coalesce(excluded.special, wlp_lessons.special),
    next_topic = coalesce(excluded.next_topic, wlp_lessons.next_topic)
  returning id into lid;
  update wlp_schedule set status = '완료', updated_at = now(), member_id = coalesce(member_id, pe.member_id) where id = sch.id;
  insert into wlp_class_done(schedule_id, lesson_id, person_id, staff_id, class_day, class_start_min, signature_path, device_id, stroke_count, duration_ms)
  values (sch.id, lid, p_person, uid, sch.day, sch.start_min, want, left(p_device, 40), p_strokes, p_ms);
  perform wlp_recalc_person(p_person);

  if jsonb_typeof(p_hw) = 'array' and jsonb_array_length(p_hw) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('text', left(btrim(x), 60), 'done', false)), '[]'::jsonb) into items
      from (select jsonb_array_elements_text(p_hw) as x limit 5) q where btrim(x) <> '';
    if jsonb_array_length(items) > 0 then insert into wlp_homework(person_id, schedule_id, staff_id, items) values (p_person, sch.id, uid, items); end if;
  end if;
  return jsonb_build_object('lesson_id', lid, 'remain', wlp__remain(p_person));
end $$;
revoke all on function wlp_complete_class(bigint, uuid, text, text, int, int, jsonb, text, text, text) from public, anon;
grant execute on function wlp_complete_class(bigint, uuid, text, text, int, int, jsonb, text, text, text) to authenticated;

-- ============================================================ 3. 루틴(운동 칸)만 저장
-- p_slots: [{id, name, sets:[{t,w,r,done}]}] 최대 6칸. 줄 형식(note)·통계 표도 같이 맞춰요. 상태는 바꾸지 않아요.
create or replace function wlp_routine_set(p_schedule bigint, p_person uuid, p_slots jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; pe wlp_people%rowtype; prev wlp_lessons%rowtype; lid bigint; rws jsonb; mode text; x jsonb; n int := 0;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = p_schedule;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;
  if jsonb_typeof(p_slots) <> 'array' or jsonb_array_length(p_slots) > 6 then raise exception '운동은 6개까지예요'; end if;
  for x in select jsonb_array_elements(p_slots) loop
    if jsonb_typeof(x -> 'sets') = 'array' and jsonb_array_length(x -> 'sets') > 20 then raise exception '한 운동에 세트는 20개까지예요'; end if;
  end loop;
  select * into prev from wlp_lessons where schedule_id = sch.id;
  mode := coalesce(prev.note ->> 'mode', 'classic');
  rws := wlp_slots_to_rows(p_slots) || coalesce((select jsonb_agg(r) from jsonb_array_elements(coalesce(prev.note -> 'rows', '[]'::jsonb)) r where not wlp_row_classic(r)), '[]'::jsonb);
  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, slots, note, link_src)
  values (sch.id, p_person, uid, sch.day, sch.start_min, case when sch.kind in ('OT1','OT2') then 'OT' else 'PT' end, sch.status,
    wlp_rows_to_slots(rws), jsonb_build_object('v', 2, 'mode', mode, 'rows', rws), 'manual')
  on conflict (schedule_id) do update set person_id = excluded.person_id, slots = excluded.slots, note = excluded.note, updated_at = now()
  returning id into lid;
  perform wlp_lesson_explode(lid);
  perform wlp_recalc_person(p_person);
  return jsonb_build_object('lesson_id', lid);
end $$;
revoke all on function wlp_routine_set(bigint, uuid, jsonb) from public, anon;
grant execute on function wlp_routine_set(bigint, uuid, jsonb) to authenticated;

-- ============================================================ 4. 회원 링크 화면 (지난 수업 루틴 추가)
-- routine: 가장 최근 완료 수업의 운동 이름 목록만. 세트·무게·메모·특이사항은 내보내지 않아요.
create or replace function wlp_member_view(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare pid uuid := wlp__tok_person(p_token); pe wlp_people%rowtype; today date := wlp_kst_today(); nx jsonb; up jsonb; hw jsonb; stf text; rt jsonb;
begin
  if pid is null then return null; end if;
  select * into pe from wlp_people where id = pid;
  select to_jsonb(s) ->> 'name' into stf from wlp_staff s where s.user_id = pe.owner_id limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'start_min', start_min) order by day, start_min), '[]'::jsonb) into up
    from (select day, start_min from wlp_schedule where staff_id = pe.owner_id and member_name = pe.name and status = '예정' and day >= today order by day, start_min limit 8) q;
  nx := case when jsonb_array_length(up) > 0 then up -> 0 else null end;
  select jsonb_build_object('id', h.id, 'day', (select day from wlp_schedule where id = h.schedule_id), 'items', h.items) into hw
    from wlp_homework h where h.person_id = pid order by h.created_at desc limit 1;
  select jsonb_build_object('day', l.day, 'items', (select coalesce(jsonb_agg(jsonb_build_object('id', s ->> 'id', 'name', nullif(s ->> 'name', ''))), '[]'::jsonb) from jsonb_array_elements(l.slots) s where jsonb_typeof(s) = 'object'))
    into rt from wlp_lessons l where l.person_id = pid and l.status = '완료' and jsonb_typeof(l.slots) = 'array' and jsonb_array_length(l.slots) > 0
    order by l.day desc, l.start_min desc limit 1;
  return jsonb_build_object('name', pe.name, 'today', today, 'remain', wlp__remain(pid), 'svc', pe.pass_svc,
    'next', nx, 'upcoming', up, 'trainer', stf, 'homework', hw, 'routine', rt);                 -- 이 회원 데이터만. 다른 회원 이름·일정 없음
end $$;
revoke all on function wlp_member_view(text) from public;
grant execute on function wlp_member_view(text) to anon, authenticated;
