-- 워라플 수업정산기 · 22단계: 타임세이버에서 무브먼트 노트 저장 (수업일지가 아직 없어도 만들어서 저장)
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 전제: wlp-schema-9.sql, wlp-schema-20.sql, wlp-schema-21.sql 이 이미 실행됨.
--
--  wlp_lesson_mv_put — 스케줄 칸 1개의 수업일지에 에피소드 연결과 무브먼트 노트 내용(JSON)을 저장해요.
--  수업일지가 없으면 '예정' 상태로 새로 만들어요 (완료·서명은 wlp_complete_class 가 따로 맡아요. 이미 있는 운동·세트·상태는 건드리지 않아요).
--  쓰기 권한: 그 스케줄 칸의 선생님 본인 + 내 담당 회원 카드일 때만.

create or replace function wlp_lesson_mv_put(p_schedule bigint, p_person uuid, p_episode bigint, p_mv jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; pe wlp_people%rowtype;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = p_schedule;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;
  if p_mv is not null and jsonb_typeof(p_mv) <> 'object' then raise exception '노트 형식이 맞지 않아요'; end if;
  if p_episode is not null and not exists (select 1 from wlp_episodes where id = p_episode and person_id = p_person) then raise exception '이 회원의 에피소드가 아니에요'; end if;
  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, link_src, mv, episode_id)
  values (sch.id, p_person, uid, sch.day, sch.start_min, case when sch.kind in ('OT1', 'OT2') then 'OT' else 'PT' end, '예정', 'manual', p_mv, p_episode)
  on conflict (schedule_id) do update set mv = excluded.mv, episode_id = excluded.episode_id, updated_at = now();
  return true;
end $$;
revoke all on function wlp_lesson_mv_put(bigint, uuid, bigint, jsonb) from public, anon;
grant execute on function wlp_lesson_mv_put(bigint, uuid, bigint, jsonb) to authenticated;
