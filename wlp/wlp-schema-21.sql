-- 워라플 수업정산기 · 21단계: 무브먼트 노트 저장 함수 (에피소드 만들기 · 수업 기록에 노트 내용 붙이기)
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 전제: wlp-schema-9.sql, wlp-schema-20.sql 이 이미 실행됨.
--
--  1. wlp_episode_create — 회원의 다음 번호로 에피소드를 만들고, 보이는 에피소드가 5개를 넘으면 가장 오래된 것을 숨겨요 (지우지 않아요).
--  2. wlp_lesson_mv_set — 내 수업일지에 에피소드 연결과 무브먼트 노트 내용(JSON)을 저장해요. 운동·세트 저장은 건드리지 않아요
--     (wlp_lesson_save 가 만든 수업일지가 있어야 해요. 없으면 false 를 돌려줘요).
-- 쓰기 권한: 담당 트레이너(wlp_people.owner_id) 또는 그 수업을 한 선생님. 회원 본인에게는 열지 않아요.

create or replace function wlp_episode_create(p_person uuid, p_name text) returns wlp_episodes
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); n int; r wlp_episodes%rowtype;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not exists (select 1 from wlp_people where id = p_person and owner_id = uid) then raise exception '내가 맡은 회원이 아니에요'; end if;
  perform 1 from wlp_people where id = p_person for update;        -- 같은 회원에게 동시에 만들 때 번호가 겹치지 않게
  select coalesce(max(no), 0) + 1 into n from wlp_episodes where person_id = p_person;
  insert into wlp_episodes (person_id, no, name, confirmed) values (p_person, n, left(btrim(coalesce(p_name, '')), 40), false) returning * into r;
  update wlp_episodes set hidden = true, updated_at = now()
   where person_id = p_person and hidden = false
     and id not in (select id from wlp_episodes where person_id = p_person and hidden = false order by no desc limit 5);
  select * into r from wlp_episodes where id = r.id;
  return r;
end $$;

create or replace function wlp_lesson_mv_set(p_schedule bigint, p_episode bigint, p_mv jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); les wlp_lessons%rowtype;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into les from wlp_lessons where schedule_id = p_schedule;
  if not found then return false; end if;
  if les.staff_id <> uid and not wlp_owns_person(les.person_id) then raise exception '내 수업이 아니에요'; end if;
  if p_mv is not null and jsonb_typeof(p_mv) <> 'object' then raise exception '노트 형식이 맞지 않아요'; end if;
  if p_episode is not null and not exists (select 1 from wlp_episodes where id = p_episode and person_id = les.person_id) then raise exception '이 회원의 에피소드가 아니에요'; end if;
  update wlp_lessons set mv = p_mv, episode_id = p_episode, updated_at = now() where id = les.id;
  return true;
end $$;

revoke all on function wlp_episode_create(uuid, text) from public;
revoke all on function wlp_lesson_mv_set(bigint, bigint, jsonb) from public;
grant execute on function wlp_episode_create(uuid, text) to authenticated;
grant execute on function wlp_lesson_mv_set(bigint, bigint, jsonb) to authenticated;
