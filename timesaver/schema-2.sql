-- timesaver-schema-2: 룬PT · WLP · 타임세이버가 함께 쓰는 공통 셀 (여러 번 실행해도 안전해요)
-- 전제: wlp-schema-1 ~ 12 가 이미 실행됨 (wlp_is_staff(), wlp_is_center() 를 씁니다).
-- 기존 룬PT·WLP 테이블은 읽기만 하고 건드리지 않아요. 선생님마다 자기 셀(owner_id)을 갖고, 센터 관리자는 전체를 봐요.
-- 다른 선생님에게는 일일 스케줄의 "시간 블록"만 보여 줘요(cell_busy). 회원 이름·수업 내용은 안 보여요.

-- 1) 회원 (선생님마다 따로)
create table if not exists public.cell_members (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name        text not null,
  merged_into uuid references public.cell_members(id) on delete set null,
  rune_mid    text,
  wlp_person_id uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (owner_id, name)
);

-- 2) 일정 + 수업 내용 (한 줄 = 수업 하나. 날짜·시간이 바뀌어도 같은 줄이라 수업 내용은 그대로예요)
create table if not exists public.cell_events (
  id           uuid primary key default gen_random_uuid(),
  owner_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  day          date not null,
  start_min    int  not null check (start_min between 0 and 1439),
  end_min      int  not null check (end_min between 1 and 1440),
  kind         text not null default 'pt'      check (kind in ('pt','ot','sv','meal','family','other')),
  status       text not null default 'planned' check (status in ('planned','done','noshow','cancel')),
  title        text not null default '',
  member_id    uuid references public.cell_members(id) on delete set null,
  member_name  text,
  note         jsonb not null default '{}'::jsonb,   -- 수업 내용·과제·다음 도전 등
  source       text not null default 'manual' check (source in ('manual','rune','wlp','ics','google')),
  src_key      text,                                 -- 원천의 고유 번호 (다시 가져와도 중복되지 않게)
  src_keys     jsonb not null default '[]'::jsonb,   -- 합쳐진 다른 원천의 번호들 [{src,key}]
  kind_sure    boolean not null default false,       -- 종류를 사람이 정했거나 원천이 알려 준 경우
  submitted_at timestamptz,                          -- 마지막 입력 3시간 뒤 자동 제출
  rev          int  not null default 1,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  check (end_min > start_min)
);
create unique index if not exists cell_events_src on public.cell_events (owner_id, source, src_key) where src_key is not null;
create index if not exists cell_events_day on public.cell_events (owner_id, day);
create index if not exists cell_events_day_all on public.cell_events (day);

-- 3) 고치면 수정 횟수가 늘고 "제출 대기"로 돌아가요. 제출 처리 자체는 수정으로 보지 않아요.
create or replace function public.cell_touch() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.submitted_at is distinct from old.submitted_at then
      new.updated_at := old.updated_at; new.rev := old.rev;
    else
      new.updated_at := now(); new.rev := old.rev + 1; new.submitted_at := null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists cell_events_touch on public.cell_events;
create trigger cell_events_touch before update on public.cell_events for each row execute function public.cell_touch();

-- 4) 행 단위 보안: 본인 것만 쓰고, 읽기는 본인 + 센터 관리자
alter table public.cell_members enable row level security;
alter table public.cell_events  enable row level security;
do $$ declare t text; p text; begin
  foreach t in array array['cell_members','cell_events'] loop
    foreach p in array array['sel','ins','upd','del'] loop
      execute format('drop policy if exists %I on public.%I', t || '_' || p, t);
    end loop;
    execute format('create policy %I on public.%I for select to authenticated using (owner_id = auth.uid() or public.wlp_is_center())', t || '_sel', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (owner_id = auth.uid())', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid())', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (owner_id = auth.uid())', t || '_del', t);
  end loop;
end $$;
revoke all on public.cell_members, public.cell_events from anon;
grant select, insert, update, delete on public.cell_members, public.cell_events to authenticated;

-- 5) 입력 3시간 뒤 자동 제출 (앱을 열 때 불러요)
create or replace function public.cell_auto_submit() returns int language plpgsql security invoker as $$
declare n int;
begin
  update public.cell_events set submitted_at = now()
   where owner_id = auth.uid() and submitted_at is null and updated_at < now() - interval '3 hours';
  get diagnostics n = row_count; return n;
end $$;
revoke all on function public.cell_auto_submit() from public, anon;
grant execute on function public.cell_auto_submit() to authenticated;

-- 6) 다른 선생님이 볼 수 있는 일일 스케줄: 시간 블록만 (회원·내용 없음, 취소 제외)
create or replace function public.cell_busy(p_from date, p_to date)
returns table (owner_id uuid, day date, start_min int, end_min int, kind text)
language plpgsql security definer set search_path = public as $$
begin
  if not public.wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  return query select e.owner_id, e.day, e.start_min, e.end_min, e.kind
    from public.cell_events e where e.day between p_from and p_to and e.status <> 'cancel' order by e.day, e.start_min;
end $$;
revoke all on function public.cell_busy(date, date) from public, anon;
grant execute on function public.cell_busy(date, date) to authenticated;
