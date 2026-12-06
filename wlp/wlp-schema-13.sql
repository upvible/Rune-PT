-- wlp-schema-13: 리오티 마법사 (kind 'RE', 파트 A → 파트 B 이어받기)
-- 선행: wlp-schema-10 (wlp_diagnoses). 여러 번 실행해도 안전해요.
-- (wlp-schema-12 는 회원 카드의 잔여수업용이라 번호를 13 으로 했어요.)
-- 리오티 한 번 = wlp_diagnoses 기록 1건. 파트 A 로 만들고(status 'A'), 파트 B 를 붙여 끝내요(status 'done').

-- ============================================================ 1. 테이블
alter table wlp_diagnoses drop constraint if exists wlp_diagnoses_kind_check;
alter table wlp_diagnoses add constraint wlp_diagnoses_kind_check check (kind in ('OT','PT','RE'));
alter table wlp_diagnoses add column if not exists status text not null default 'done';
alter table wlp_diagnoses drop constraint if exists wlp_diagnoses_status_check;
alter table wlp_diagnoses add constraint wlp_diagnoses_status_check check (status in ('A','done'));  -- 'A' = 파트 A만 끝남(실기 대기)
alter table wlp_diagnoses add column if not exists b_trainer_id uuid;      -- 실기(파트 B)를 한 트레이너
alter table wlp_diagnoses add column if not exists b_taken_at timestamptz;
create index if not exists wlp_dx_re_wait_ix on wlp_diagnoses(taken_at desc) where kind = 'RE' and status = 'A';

-- ============================================================ 2. 서버 함수
-- 2-1. 파트 A 저장: kind 'RE', status 'A', round = 이 회원의 마지막 RE 회차 + 1. 빈 답({})도 허용(파트 A 없이 시작)
create or replace function wlp_re_save_a(p_person uuid, p_answers jsonb, p_summary jsonb, p_rules_version text)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_round int; v_member uuid; v_id bigint;
begin
  if not wlp_is_staff() then raise exception '직원 계정만 저장할 수 있어요'; end if;
  if not wlp_owns_person(p_person) then raise exception '내 담당 회원만 진단할 수 있어요'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception 'answers 는 JSON 객체여야 해요'; end if;
  if pg_column_size(p_answers) > 200000 then raise exception '답변이 너무 커요'; end if;
  if coalesce(p_rules_version, '') = '' then raise exception 'rules_version 이 필요해요'; end if;
  select coalesce(max(round), 0) + 1 into v_round from wlp_diagnoses where person_id = p_person and kind = 'RE';
  select member_id into v_member from wlp_people where id = p_person;
  insert into wlp_diagnoses(person_id, member_id, trainer_id, kind, round, answers, summary, rules_version, status)
    values (p_person, v_member, auth.uid(), 'RE', v_round, p_answers, coalesce(p_summary, '{}'::jsonb), p_rules_version, 'A')
    returning id into v_id;
  return v_id;
end $$;

-- 2-2. 이름으로 대기 중인 파트 A 찾기 (직원만, 담당이 아니어도 가능). answers 는 돌려주지 않아요.
create or replace function wlp_re_find(p_name text, p_days int default 7)
returns table(id bigint, person_id uuid, name text, phone_tail text, trainer_name text, taken_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not wlp_is_staff() then raise exception '직원 계정만 찾을 수 있어요'; end if;
  if coalesce(btrim(p_name), '') = '' then return; end if;
  return query
    select d.id, d.person_id, p.name,
           right(regexp_replace(coalesce(p.phone, ''), '\D', '', 'g'), 4),
           (select to_jsonb(s)->>'name' from wlp_staff s where s.user_id = d.trainer_id limit 1),
           d.taken_at
    from wlp_diagnoses d join wlp_people p on p.id = d.person_id
    where d.kind = 'RE' and d.status = 'A'
      and d.taken_at > now() - least(greatest(coalesce(p_days, 7), 1), 30) * interval '1 day'
      and p.name ilike '%' || replace(replace(btrim(p_name), '%', ''), '_', '') || '%'
    order by d.taken_at desc
    limit 20;
end $$;

-- 2-3. 파트 B 붙이고 끝내기. status 'A' 이거나, 실기 없이 닫힌('done' 이면서 pick 이 비어 있던) 기록만.
create or replace function wlp_re_finish(p_id bigint, p_answers_b jsonb, p_summary jsonb, p_rules_version text)
returns bigint language plpgsql security definer set search_path = public as $$
declare r record; v_has_b boolean;
begin
  if not wlp_is_staff() then raise exception '직원 계정만 저장할 수 있어요'; end if;
  if p_answers_b is null or jsonb_typeof(p_answers_b) <> 'object' then raise exception '실기 답은 JSON 객체여야 해요'; end if;
  if pg_column_size(p_answers_b) > 100000 then raise exception '답변이 너무 커요'; end if;
  if coalesce(p_rules_version, '') = '' then raise exception 'rules_version 이 필요해요'; end if;
  select * into r from wlp_diagnoses where id = p_id and kind = 'RE' for update;
  if not found then raise exception '리오티 기록을 찾을 수 없어요'; end if;
  if r.status = 'done' and coalesce(jsonb_array_length(case when jsonb_typeof(r.answers->'pick') = 'array' then r.answers->'pick' end), 0) > 0 then
    raise exception '실기까지 끝난 기록이에요'; end if;
  v_has_b := jsonb_typeof(p_answers_b->'pick') = 'array' and jsonb_array_length(p_answers_b->'pick') > 0;
  update wlp_diagnoses set
    answers = answers || (p_answers_b - 'later'),            -- 나중에 나온 이야기(later)는 덮어쓰지 않아요
    summary = coalesce(p_summary, '{}'::jsonb), rules_version = p_rules_version, status = 'done',
    b_trainer_id = case when v_has_b then auth.uid() else b_trainer_id end,
    b_taken_at = case when v_has_b then now() else b_taken_at end
  where id = p_id;
  return p_id;
end $$;

-- 2-4. 나중에 나온 이야기: answers.later 배열에 {t, at, by} 를 덧붙여요 (지우거나 고치지 않고 추가만). 300자 제한
create or replace function wlp_re_add_note(p_id bigint, p_text text)
returns bigint language plpgsql security definer set search_path = public as $$
declare t text := btrim(coalesce(p_text, '')); v_by text;
begin
  if not wlp_is_staff() then raise exception '직원 계정만 적을 수 있어요'; end if;
  if t = '' then raise exception '내용이 비어 있어요'; end if;
  if char_length(t) > 300 then raise exception '300자까지 적을 수 있어요'; end if;
  select to_jsonb(s)->>'name' into v_by from wlp_staff s where s.user_id = auth.uid() limit 1;
  update wlp_diagnoses set answers = jsonb_set(answers, '{later}',
      coalesce(case when jsonb_typeof(answers->'later') = 'array' then answers->'later' end, '[]'::jsonb)
      || jsonb_build_array(jsonb_build_object('t', t, 'at', to_char(now() at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), 'by', coalesce(v_by, ''))))
    where id = p_id and kind = 'RE';
  if not found then raise exception '리오티 기록을 찾을 수 없어요'; end if;
  return p_id;
end $$;

-- 2-5. 목록·열람에 status 추가 (반환 형태가 바뀌어서 먼저 지우고 다시 만들어요)
drop function if exists wlp_dx_list(text, int);
create or replace function wlp_dx_list(p_kind text default null, p_limit int default 200)
returns table(id bigint, person_id uuid, name text, kind text, round int, taken_at timestamptz, summary jsonb, rules_version text, trainer_id uuid, status text)
language sql stable security definer set search_path = public as $$
  select d.id, d.person_id, p.name, d.kind, d.round, d.taken_at, d.summary, d.rules_version, d.trainer_id, d.status
  from wlp_diagnoses d join wlp_people p on p.id = d.person_id
  where (d.trainer_id = auth.uid() or wlp_is_center() or p.owner_id = auth.uid())
    and (p_kind is null or d.kind = p_kind)
  order by d.taken_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500)
$$;

-- 열람: 기존 권한 그대로. 단 실기를 다른 트레이너가 이어받을 수 있게, 직원은 '실기 대기'(status 'A') 리오티 기록을 읽을 수 있어요.
create or replace function wlp_dx_get(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  select d.*, p.name into r from wlp_diagnoses d join wlp_people p on p.id = d.person_id where d.id = p_id;
  if not found or not (wlp_dx_can(r.trainer_id, r.person_id) or (r.kind = 'RE' and r.status = 'A' and wlp_is_staff())) then
    raise exception '볼 수 없는 기록이에요'; end if;
  return jsonb_build_object('id', r.id, 'person_id', r.person_id, 'name', r.name, 'kind', r.kind, 'round', r.round,
    'taken_at', r.taken_at, 'answers', r.answers, 'summary', r.summary, 'rules_version', r.rules_version, 'trainer_id', r.trainer_id,
    'status', r.status, 'b_trainer_id', r.b_trainer_id, 'b_taken_at', r.b_taken_at);
end $$;

-- ============================================================ 3. 권한
-- 로그인한 사용자만 부를 수 있게 (함수 안에서 직원 여부를 다시 확인해요)
revoke all on function wlp_re_save_a(uuid, jsonb, jsonb, text), wlp_re_find(text, int), wlp_re_finish(bigint, jsonb, jsonb, text), wlp_re_add_note(bigint, text), wlp_dx_list(text, int), wlp_dx_get(bigint) from public, anon;
grant execute on function wlp_re_save_a(uuid, jsonb, jsonb, text), wlp_re_find(text, int), wlp_re_finish(bigint, jsonb, jsonb, text), wlp_re_add_note(bigint, text), wlp_dx_list(text, int), wlp_dx_get(bigint) to authenticated;
