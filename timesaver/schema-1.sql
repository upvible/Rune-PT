-- timesaver-schema-1: 타임세이버 전용 저장 테이블 (여러 번 실행해도 안전해요)
-- 기존 룬PT·워라플 테이블은 건드리지 않아요. 선생님 본인의 행만 읽고 쓸 수 있어요.
-- 저장하는 것: 분류 규칙, 별칭, 월별 잔여·조정·메모, 일정별 수정. (.ics 원본·CSV는 올리지 않아요)

create table if not exists public.timesaver_state (
  owner_id   uuid not null default auth.uid() references auth.users(id) on delete cascade,
  key        text not null,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  primary key (owner_id, key)
);

alter table public.timesaver_state enable row level security;

drop policy if exists timesaver_state_select on public.timesaver_state;
drop policy if exists timesaver_state_insert on public.timesaver_state;
drop policy if exists timesaver_state_update on public.timesaver_state;
drop policy if exists timesaver_state_delete on public.timesaver_state;

create policy timesaver_state_select on public.timesaver_state for select to authenticated using (owner_id = auth.uid());
create policy timesaver_state_insert on public.timesaver_state for insert to authenticated with check (owner_id = auth.uid());
create policy timesaver_state_update on public.timesaver_state for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy timesaver_state_delete on public.timesaver_state for delete to authenticated using (owner_id = auth.uid());

revoke all on public.timesaver_state from anon;
grant select, insert, update, delete on public.timesaver_state to authenticated;
