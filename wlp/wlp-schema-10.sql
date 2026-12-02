-- wlp-schema-10.sql : 피티 마법사 진단 기록 (진단 1회 = 기록 1건, 덮어쓰지 않고 계속 추가)
-- 두 번 실행해도 안전해요(create if not exists / create or replace).
-- 전제: wlp-schema-9 가 이미 실행됨 (wlp_people, wlp_owns_person(), wlp_is_staff(), wlp_is_center()).
-- 전부 wlp_ 접두사, auth.users 에 FK 를 걸지 않아요 (2027년 2월 서버 이전 대비).
-- 화면 카드와 리포트 문구는 저장하지 않아요. answers 에서 다시 만들어요.

-- ============================================================ 1. 테이블
create table if not exists wlp_diagnoses (
  id bigint generated always as identity primary key,
  person_id uuid not null references wlp_people(id),   -- 진단 대상 회원 (wlp_people.id)
  member_id uuid,                                      -- 앱 가입 회원 (있으면)
  trainer_id uuid not null,                            -- 진단한 트레이너 (wlp_staff.user_id)
  kind text not null check (kind in ('OT','PT')),
  round int not null default 0 check (round >= 0),     -- OT=0, PT=1,2,3...
  taken_at timestamptz not null default now(),
  answers jsonb not null,                              -- 회원이 고른 답 원본 (문항 키 그대로)
  summary jsonb not null default '{}'::jsonb,          -- 단계, 대화 상태, 점수, 주요 플래그 (목록은 이것만 읽어요)
  rules_version text not null,                         -- 계산 규칙 버전
  created_at timestamptz not null default now()
);
create index if not exists wlp_dx_trainer_ix on wlp_diagnoses(trainer_id, taken_at desc);
create index if not exists wlp_dx_person_ix on wlp_diagnoses(person_id, taken_at desc);

-- ============================================================ 2. 권한
-- 테이블은 직접 읽고 쓰지 않아요 (정책을 만들지 않으므로 전부 막힘). 아래 서버 함수로만 접근해요.
-- 읽기: 내가 진단했거나 내 담당 회원이면 열람, 센터는 전부. 쓰기: 내 담당 회원만.
alter table wlp_diagnoses enable row level security;

create or replace function wlp_dx_can(p_trainer uuid, p_person uuid) returns boolean language sql stable security definer set search_path = public as $$
  select wlp_is_center() or p_trainer = auth.uid() or wlp_owns_person(p_person)
$$;

-- ============================================================ 3. 서버 함수
-- 3-1. 저장 (추가만 해요). round 를 안 주면 OT=0, PT=이 회원의 마지막 PT 회차+1
create or replace function wlp_dx_save(p_person uuid, p_kind text, p_answers jsonb, p_summary jsonb, p_rules_version text, p_round int default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare v_round int; v_member uuid; v_id bigint;
begin
  if not wlp_is_staff() then raise exception '직원 계정만 저장할 수 있어요'; end if;
  if not wlp_owns_person(p_person) then raise exception '내 담당 회원만 진단할 수 있어요'; end if;
  if p_kind not in ('OT','PT') then raise exception 'kind 는 OT 또는 PT 만 가능해요'; end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception 'answers 는 JSON 객체여야 해요'; end if;
  if pg_column_size(p_answers) > 200000 then raise exception '답변이 너무 커요'; end if;
  if coalesce(p_rules_version, '') = '' then raise exception 'rules_version 이 필요해요'; end if;
  if p_kind = 'OT' then v_round := 0;
  else v_round := coalesce(p_round, (select coalesce(max(round), 0) + 1 from wlp_diagnoses where person_id = p_person and kind = 'PT'));
  end if;
  select member_id into v_member from wlp_people where id = p_person;
  insert into wlp_diagnoses(person_id, member_id, trainer_id, kind, round, answers, summary, rules_version)
    values (p_person, v_member, auth.uid(), p_kind, v_round, p_answers, coalesce(p_summary, '{}'::jsonb), p_rules_version)
    returning id into v_id;
  return v_id;
end $$;

-- 3-2. 목록 (summary 만. answers 는 읽지 않아요). 내가 진단한 기록, 센터는 전부
create or replace function wlp_dx_list(p_kind text default null, p_limit int default 200)
returns table(id bigint, person_id uuid, name text, kind text, round int, taken_at timestamptz, summary jsonb, rules_version text, trainer_id uuid)
language sql stable security definer set search_path = public as $$
  select d.id, d.person_id, p.name, d.kind, d.round, d.taken_at, d.summary, d.rules_version, d.trainer_id
  from wlp_diagnoses d join wlp_people p on p.id = d.person_id
  where (d.trainer_id = auth.uid() or wlp_is_center() or p.owner_id = auth.uid())
    and (p_kind is null or d.kind = p_kind)
  order by d.taken_at desc
  limit least(greatest(coalesce(p_limit, 200), 1), 500)
$$;

-- 3-3. 한 회원의 지난 진단 이력 (summary 만, 오래된 순)
create or replace function wlp_dx_history(p_person uuid)
returns table(id bigint, kind text, round int, taken_at timestamptz, summary jsonb, rules_version text)
language sql stable security definer set search_path = public as $$
  select d.id, d.kind, d.round, d.taken_at, d.summary, d.rules_version
  from wlp_diagnoses d
  where d.person_id = p_person and wlp_dx_can(d.trainer_id, d.person_id)
  order by d.taken_at asc
$$;

-- 3-4. 1건 열람 (answers 포함. 열람 화면에서만 불러요)
create or replace function wlp_dx_get(p_id bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r record;
begin
  select d.*, p.name into r from wlp_diagnoses d join wlp_people p on p.id = d.person_id where d.id = p_id;
  if not found or not wlp_dx_can(r.trainer_id, r.person_id) then raise exception '볼 수 없는 기록이에요'; end if;
  return jsonb_build_object('id', r.id, 'person_id', r.person_id, 'name', r.name, 'kind', r.kind, 'round', r.round,
    'taken_at', r.taken_at, 'answers', r.answers, 'summary', r.summary, 'rules_version', r.rules_version, 'trainer_id', r.trainer_id);
end $$;

-- 3-5. 탈퇴·삭제 요청: 회원 기준으로 기록을 함께 지워요 (담당 트레이너 또는 센터)
create or replace function wlp_dx_delete_person(p_person uuid) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not (wlp_is_center() or wlp_owns_person(p_person)) then raise exception '삭제 권한이 없어요'; end if;
  delete from wlp_diagnoses where person_id = p_person;
  get diagnostics n = row_count;
  return n;
end $$;

-- 로그인한 사용자만 부를 수 있게 (함수 안에서 직원·담당 여부를 다시 확인해요)
revoke all on function wlp_dx_save(uuid, text, jsonb, jsonb, text, int), wlp_dx_list(text, int), wlp_dx_history(uuid), wlp_dx_get(bigint), wlp_dx_delete_person(uuid), wlp_dx_can(uuid, uuid) from public, anon;
grant execute on function wlp_dx_save(uuid, text, jsonb, jsonb, text, int), wlp_dx_list(text, int), wlp_dx_history(uuid), wlp_dx_get(bigint), wlp_dx_delete_person(uuid) to authenticated;
