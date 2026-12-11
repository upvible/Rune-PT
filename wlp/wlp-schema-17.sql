-- WLP 17: 오늘 수업 탭 · "오늘 도전" 저장 (트레이너 화면 v0.2, 1단계)
-- 한 번 실행해요(여러 번 실행해도 안전). 새 표는 없고 함수 1개만 추가돼요.
-- 선행: wlp-schema-9.sql, 9b, 15

-- 오늘 도전 = 수업일지의 goal 칸. 이 수업의 goal 만 바꾸고 운동·세트·과제는 건드리지 않아요.
-- 수업일지가 아직 없으면 예정 수업으로 하나 만들어요.
create or replace function wlp_lesson_goal_set(p_schedule bigint, p_person uuid, p_goal text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; g text := nullif(btrim(coalesce(p_goal, '')), '');
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if g is not null and length(g) > 300 then raise exception '300자까지 쓸 수 있어요'; end if;
  select * into sch from wlp_schedule where id = p_schedule;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  if not exists (select 1 from wlp_people where id = p_person and owner_id = uid) then raise exception '내 담당 회원 카드가 아니에요'; end if;
  update wlp_lessons set goal = g, updated_at = now() where schedule_id = sch.id and person_id = p_person;
  if not found then
    if exists (select 1 from wlp_lessons where schedule_id = sch.id) then raise exception '이 수업은 다른 회원 카드에 연결돼 있어요'; end if;
    insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, goal, link_src)
    values (sch.id, p_person, uid, sch.day, sch.start_min, case when sch.kind in ('OT1','OT2') then 'OT' else 'PT' end, sch.status, g, 'manual');
  end if;
end $$;
revoke all on function wlp_lesson_goal_set(bigint, uuid, text) from public;
grant execute on function wlp_lesson_goal_set(bigint, uuid, text) to authenticated;
