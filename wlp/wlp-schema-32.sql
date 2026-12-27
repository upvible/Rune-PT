-- 워라플 · 32단계: 수업 한 건을 다른 회원에게 옮기기 (타임세이버 '회원 바꾸기')
-- Supabase SQL Editor 에서 한 번 실행해요(여러 번 실행해도 안전). 새 표는 없고 함수 1개가 추가돼요.
-- 선행: wlp-schema-16.sql, 18, 20, 23, 31
--  · 그 수업의 운동 기록·메모·과제·서명만 옮겨요. 두 회원의 다른 수업 기록은 그대로예요.
--  · 서명한 수업도 옮길 수 있어요. 차감 1회가 새 회원에게 같이 가요(정식 회원에게만).
create or replace function wlp_lesson_reassign(p_schedule bigint, p_person uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; les wlp_lessons%rowtype; pe wlp_people%rowtype;
        cd wlp_class_done%rowtype; signed boolean; old_pid uuid; k text;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = p_schedule for update;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;

  select * into les from wlp_lessons where schedule_id = sch.id;
  select * into cd from wlp_class_done where schedule_id = sch.id for update;
  signed := cd.schedule_id is not null;
  old_pid := coalesce(les.person_id, cd.person_id);
  if old_pid = pe.id then raise exception '이미 그 회원의 수업이에요'; end if;
  if pe.temp and (signed or sch.status = '완료') then raise exception '서명·완료한 수업은 정식 회원에게만 옮길 수 있어요'; end if;
  k := case when sch.kind in ('OT1','OT2') then 'OT' else 'PT' end;

  if les.id is null then
    insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, link_src)
    values (sch.id, pe.id, uid, sch.day, sch.start_min, k, sch.status, 'manual') returning * into les;
  else
    update wlp_lessons set person_id = pe.id, seq = null, episode_id = null, mv = mv - 'ep', link_src = 'manual', updated_at = now() where id = les.id;
    update wlp_lesson_ex set person_id = pe.id where lesson_id = les.id;
    update wlp_lesson_set set person_id = pe.id where lesson_id = les.id;
  end if;
  update wlp_homework set person_id = pe.id where schedule_id = sch.id;
  update wlp_lesson_adj set person_id = pe.id where schedule_id = sch.id;
  update wlp_schedule set member_name = pe.name, member_id = pe.member_id, updated_at = now() where id = sch.id;

  if signed then
    if cd.status = 'pending' and not pe.temp then   -- 임시 이름으로 받아 둔 서명은 정식 회원에게 가면서 완료돼요
      update wlp_lessons set status = '완료', updated_at = now() where id = les.id;
      update wlp_schedule set status = '완료' where id = sch.id;
      update wlp_class_done set person_id = pe.id, lesson_id = les.id, status = 'done' where schedule_id = sch.id;
    else
      update wlp_class_done set person_id = pe.id where schedule_id = sch.id;
    end if;
  end if;

  if old_pid is not null then perform wlp_recalc_person(old_pid); end if;
  perform wlp_recalc_person(pe.id);
  return jsonb_build_object('from', case when old_pid is null then null else wlp__remain(old_pid) end, 'to', wlp__remain(pe.id));
end $$;
revoke all on function wlp_lesson_reassign(bigint, uuid) from public, anon;
grant execute on function wlp_lesson_reassign(bigint, uuid) to authenticated;
