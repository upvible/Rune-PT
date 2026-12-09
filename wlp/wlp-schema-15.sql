-- wlp-schema-15: 다음 수업 주제 (수업 완료 때 적어 두면 같은 회원의 다음 수업 맨 위에 떠요)
-- 선행: wlp-schema-9 (wlp_people · wlp_lessons · wlp_is_staff). 여러 번 실행해도 안전해요.
-- 규칙(덮어쓰기·비우면 지움·노쇼 이월·40자)은 앱의 nexttopic.js 가 계산해서 보내고, 서버는 저장과 권한만 맡아요.

-- ============================================================ 1. 열
-- 회원 카드: 지금 유효한 주제 1개 {text, from(작성 수업 날짜), lid(스케줄 칸 id), at(저장 시각 ms), t(작성 수업 시작 분)}
alter table wlp_people  add column if not exists next_topic jsonb;
-- 수업일지: 이 수업이 정한 주제(이력). null = 아직 안 정함, '' = 정하지 않음으로 제출
alter table wlp_lessons add column if not exists next_topic text;
alter table wlp_lessons add column if not exists next_topic_later boolean not null default false;   -- "나중에 입력"을 눌렀어요

-- ============================================================ 2. 서버 함수
-- p_schedule 이 null 이면 회원 카드의 주제만 바꿔요(받은 주제 고치기 · 완료 취소로 걷어내기).
-- p_schedule 이 있으면 그 수업일지의 주제 이력도 같이 저장해요(내 수업만).
create or replace function wlp_next_topic_set(p_person uuid, p_schedule bigint, p_text text, p_later boolean, p_nt jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; t text := left(btrim(coalesce(p_text, '')), 40);
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not exists (select 1 from wlp_people where id = p_person) then raise exception '회원 카드를 찾을 수 없어요'; end if;
  if not exists (select 1 from wlp_people where id = p_person and owner_id = uid)
     and not exists (select 1 from wlp_lessons where person_id = p_person and staff_id = uid) then raise exception '내가 맡은 회원이 아니에요'; end if;
  if p_nt is not null and (jsonb_typeof(p_nt) <> 'object' or char_length(coalesce(p_nt ->> 'text', '')) > 40) then raise exception '주제 형식이 맞지 않아요'; end if;
  if p_schedule is not null then
    select * into sch from wlp_schedule where id = p_schedule;
    if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
    if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
    update wlp_lessons set next_topic = case when p_text is null then null else t end, next_topic_later = coalesce(p_later, false), updated_at = now()
     where schedule_id = p_schedule and person_id = p_person;
  end if;
  update wlp_people set next_topic = p_nt, updated_at = now() where id = p_person;
end $$;
revoke all on function wlp_next_topic_set(uuid, bigint, text, boolean, jsonb) from public;
grant execute on function wlp_next_topic_set(uuid, bigint, text, boolean, jsonb) to authenticated;
