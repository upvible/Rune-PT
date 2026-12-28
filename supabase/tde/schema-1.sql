-- 트레이너 인터뷰(TDE) · 1단계: 새 표 6개와 함수 1개. 기존 표는 건드리지 않아요.
-- Supabase SQL Editor 에 이 파일을 통째로 붙여 넣고 Run 해요(여러 번 실행해도 안전).
-- 모든 표는 RLS 를 켜고 정책을 만들지 않아요. 읽고 쓰기는 서버(Edge Function tde)만 해요.

create table if not exists tde_interviews (
  id uuid primary key default gen_random_uuid(),
  token_hash text not null unique,
  name text not null,
  consent_at timestamptz not null default now(),
  consent_version text not null,
  status text not null default 'answering' check (status in ('answering','done','analyzing','analyzed','failed','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz,
  published_at timestamptz
);

create table if not exists tde_answers (
  id bigint generated always as identity primary key,
  interview_id uuid not null references tde_interviews(id) on delete cascade,
  question_key text not null,
  domain_code text not null check (domain_code ~ '^0[1-8]$'),
  question text not null,
  answer text not null check (char_length(answer) <= 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (interview_id, question_key)
);

create table if not exists tde_questions (
  id bigint generated always as identity primary key,
  interview_id uuid not null references tde_interviews(id) on delete cascade,
  question_key text not null,
  domain_code text not null check (domain_code ~ '^0[1-8]$'),
  question text not null,
  source text not null check (source in ('ai','owner')),
  created_at timestamptz not null default now(),
  unique (interview_id, question_key)
);

create table if not exists tde_reports (
  id bigint generated always as identity primary key,
  interview_id uuid not null references tde_interviews(id) on delete cascade,
  input_hash text not null,
  conclusion jsonb,
  deep jsonb,
  ledger jsonb,
  status text not null,
  error text,
  model text,
  created_at timestamptz not null default now(),
  unique (interview_id, input_hash)
);

-- 답변 내용은 남기지 않아요
create table if not exists tde_ai_calls (
  id bigint generated always as identity primary key,
  interview_id uuid references tde_interviews(id) on delete set null,
  purpose text not null,
  model text not null,
  input_tokens int,
  output_tokens int,
  stop_reason text,
  created_at timestamptz not null default now()
);

-- 횟수 제한. IP 원문이 아니라 해시만, 하루 지나면 지워요
create table if not exists tde_rate (
  key text not null,
  bucket timestamptz not null,
  n int not null default 0,
  primary key (key, bucket)
);

alter table tde_interviews enable row level security;
alter table tde_answers enable row level security;
alter table tde_questions enable row level security;
alter table tde_reports enable row level security;
alter table tde_ai_calls enable row level security;
alter table tde_rate enable row level security;
revoke all on tde_interviews, tde_answers, tde_questions, tde_reports, tde_ai_calls, tde_rate from anon, authenticated;
grant all on tde_interviews, tde_answers, tde_questions, tde_reports, tde_ai_calls, tde_rate to service_role;

create or replace function tde_hit(p_key text, p_limit int, p_window int) returns boolean
language plpgsql security definer set search_path = public as $$
declare b timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window) * p_window); c int;
begin
  delete from tde_rate where bucket < now() - interval '1 day';
  insert into tde_rate(key, bucket, n) values (p_key, b, 1)
  on conflict (key, bucket) do update set n = tde_rate.n + 1
  returning n into c;
  return c <= p_limit;
end $$;
revoke all on function tde_hit(text, int, int) from public, anon, authenticated;
grant execute on function tde_hit(text, int, int) to service_role;
