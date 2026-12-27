-- 워라플 · 31단계: 잘못 연결된 수업을 임시 회원으로 옮기기 (타임세이버 '이름 바꾸기')
-- Supabase SQL Editor 에서 한 번 실행해요(여러 번 실행해도 안전). 새 표는 없고 함수 1개가 추가돼요.
-- 선행: wlp-schema-16.sql, 20, 23
--  · 서명을 받기 전(예정) 수업만 옮겨요. 예전 수업 기록과 잔여 횟수는 그대로예요.
--  · 이 수업의 운동 기록·메모·과제가 함께 옮겨 가고, 일정 이름도 바뀌어요.
create or replace function wlp_lesson_move(p_schedule bigint, p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; les wlp_lessons%rowtype; old wlp_people%rowtype;
        nm text := btrim(coalesce(p_name, '')); pid uuid; lid bigint; k text;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if nm = '' or length(nm) > 40 then raise exception '이름을 1~40자로 써 주세요'; end if;
  select * into sch from wlp_schedule where id = p_schedule for update;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  if sch.status <> '예정' or exists (select 1 from wlp_class_done where schedule_id = sch.id) then
    raise exception '서명했거나 처리가 끝난 수업은 옮길 수 없어요';
  end if;
  if exists (select 1 from wlp_people where owner_id = uid and name = nm and not temp and merged_into is null) then
    raise exception '같은 이름의 정식 회원이 있어요. 구분할 글자를 붙여 주세요';
  end if;
  k := case when sch.kind in ('OT1','OT2') then 'OT' else 'PT' end;

  select * into les from wlp_lessons where schedule_id = sch.id;
  if les.person_id is not null then select * into old from wlp_people where id = les.person_id; end if;

  select id into pid from wlp_people where owner_id = uid and name = nm and temp and merged_into is null order by created_at limit 1;
  if pid is null then
    if old.id is not null and old.temp and old.owner_id = uid
       and not exists (select 1 from wlp_lessons where person_id = old.id and schedule_id is distinct from sch.id) then
      update wlp_people set name = nm, updated_at = now() where id = old.id;   -- 이 수업만 있는 임시 카드는 이름만 고쳐요
      pid := old.id;
    else
      insert into wlp_people(name, kind, temp, owner_id, source) values (nm, k, true, uid, 'manual') returning id into pid;
    end if;
  end if;

  if les.id is null then
    insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, link_src)
    values (sch.id, pid, uid, sch.day, sch.start_min, k, sch.status, 'manual');
  elsif les.person_id <> pid then
    lid := les.id;
    update wlp_lessons set person_id = pid, seq = null, episode_id = null, mv = mv - 'ep', link_src = 'manual', updated_at = now() where id = lid;
    update wlp_lesson_ex set person_id = pid where lesson_id = lid;
    update wlp_lesson_set set person_id = pid where lesson_id = lid;
    update wlp_homework set person_id = pid where schedule_id = sch.id;
    perform wlp_recalc_person(les.person_id);
  end if;
  update wlp_schedule set member_name = nm, member_id = null, updated_at = now() where id = sch.id;
  perform wlp_recalc_person(pid);
  return jsonb_build_object('person_id', pid);
end $$;
revoke all on function wlp_lesson_move(bigint, text) from public, anon;
grant execute on function wlp_lesson_move(bigint, text) to authenticated;
