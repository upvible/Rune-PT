-- timesaver-schema-4: 선생님별 타임세이버 전용 링크 (로그인 없이 열리는 주소) — 여러 번 실행해도 안전해요
-- 전제: wlp-schema-1 ~ 13, timesaver schema-2·3 이 이미 실행됨.
-- 한 줄 요약: WLP 선생님 계정 하나마다 추측할 수 없는 열쇠(링크) 하나를 발급해요. 타임세이버는 그 열쇠로만 그 선생님의 셀(cell_events)을 읽고 써요.
-- 열쇠를 아는 사람은 그 선생님의 일정을 볼 수 있어요. 새는 것 같으면 "다시 만들기"로 옛 열쇠를 바로 끊을 수 있어요(선생님당 열쇠는 항상 1개).
-- 표는 바깥에서 직접 못 읽고, 아래 함수로만 열려요. 일정은 선생님 WLP 계정 번호로 저장되어 schema-3 의 WLP 복사가 그대로 맞아요.

-- 1) 열쇠 표
create table if not exists public.ts_links (
  token      text primary key,
  staff_id   uuid not null,                       -- WLP 선생님 계정 번호
  created_by uuid,
  created_at timestamptz not null default now(),
  revoked_at timestamptz
);
create unique index if not exists ts_links_active on public.ts_links (staff_id) where revoked_at is null;
alter table public.ts_links enable row level security;
revoke all on public.ts_links from anon, authenticated;          -- 정책 없음 = 함수로만 접근

-- 2) 열쇠 → 선생님 (바깥에 열지 않는 내부 함수)
create or replace function public.ts_resolve(p_token text) returns uuid language sql stable security definer set search_path = public as $$
  select staff_id from public.ts_links where token = p_token and revoked_at is null $$;
revoke all on function public.ts_resolve(text) from public, anon, authenticated;

-- 3) 발급·확인·끄기 (WLP 로그인 필요. 본인 것만, 센터 관리자는 다른 선생님 것도)
create or replace function public.ts_link_issue(p_staff uuid default null) returns text language plpgsql security definer set search_path = public as $$
declare sid uuid := coalesce(p_staff, auth.uid()); tk text;
begin
  if auth.uid() is null or not public.wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if sid <> auth.uid() and not public.wlp_is_center() then raise exception '센터 관리자만 다른 선생님의 링크를 만들 수 있어요'; end if;
  update public.ts_links set revoked_at = now() where staff_id = sid and revoked_at is null;
  tk := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  insert into public.ts_links (token, staff_id, created_by) values (tk, sid, auth.uid());
  return tk;
end $$;
create or replace function public.ts_link_get(p_staff uuid default null) returns text language plpgsql security definer set search_path = public as $$
declare sid uuid := coalesce(p_staff, auth.uid());
begin
  if auth.uid() is null or not public.wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if sid <> auth.uid() and not public.wlp_is_center() then raise exception '센터 관리자만 다른 선생님의 링크를 볼 수 있어요'; end if;
  return (select token from public.ts_links where staff_id = sid and revoked_at is null);
end $$;
create or replace function public.ts_link_revoke(p_staff uuid default null) returns void language plpgsql security definer set search_path = public as $$
declare sid uuid := coalesce(p_staff, auth.uid());
begin
  if auth.uid() is null or not public.wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if sid <> auth.uid() and not public.wlp_is_center() then raise exception '센터 관리자만 다른 선생님의 링크를 끌 수 있어요'; end if;
  update public.ts_links set revoked_at = now() where staff_id = sid and revoked_at is null;
end $$;

-- 4) 열쇠로 셀 읽고 쓰기 (로그인 없이. 열쇠가 없거나 꺼졌으면 거절)
create or replace function public.ts_cell_list(p_token text, p_from date default null, p_to date default null) returns setof public.cell_events
language plpgsql stable security definer set search_path = public as $$
declare sid uuid := public.ts_resolve(p_token);
begin
  if sid is null then raise exception '링크가 올바르지 않거나 꺼졌어요'; end if;
  return query select e.* from public.cell_events e
    where e.owner_id = sid and (p_from is null or e.day >= p_from) and (p_to is null or e.day <= p_to) order by e.day, e.start_min, e.id;
end $$;

create or replace function public.ts_cell_upsert(p_token text, p_rows jsonb) returns int language plpgsql security definer set search_path = public as $$
declare sid uuid := public.ts_resolve(p_token); n int := 0; r jsonb;
begin
  if sid is null then raise exception '링크가 올바르지 않거나 꺼졌어요'; end if;
  if jsonb_typeof(p_rows) <> 'array' then raise exception '일정 목록 형식이 올바르지 않아요'; end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.cell_events (id, owner_id, day, start_min, end_min, kind, status, title, member_name, note, source, src_key, src_keys, kind_sure)
    values ((r ->> 'id')::uuid, sid, (r ->> 'day')::date, (r ->> 'start_min')::int, (r ->> 'end_min')::int, coalesce(r ->> 'kind', 'pt'), coalesce(r ->> 'status', 'planned'),
            coalesce(r ->> 'title', ''), nullif(r ->> 'member_name', ''), coalesce(r -> 'note', '{}'::jsonb), coalesce(r ->> 'source', 'manual'), nullif(r ->> 'src_key', ''),
            coalesce(r -> 'src_keys', '[]'::jsonb), coalesce((r ->> 'kind_sure')::boolean, false))
    on conflict (id) do update set day = excluded.day, start_min = excluded.start_min, end_min = excluded.end_min, kind = excluded.kind, status = excluded.status,
      title = excluded.title, member_name = excluded.member_name, note = excluded.note, source = excluded.source, src_key = excluded.src_key, src_keys = excluded.src_keys, kind_sure = excluded.kind_sure
    where public.cell_events.owner_id = sid;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.ts_cell_remove(p_token text, p_id uuid) returns void language plpgsql security definer set search_path = public as $$
declare sid uuid := public.ts_resolve(p_token);
begin
  if sid is null then raise exception '링크가 올바르지 않거나 꺼졌어요'; end if;
  delete from public.cell_events where id = p_id and owner_id = sid;
end $$;

create or replace function public.ts_cell_auto_submit(p_token text) returns int language plpgsql security definer set search_path = public as $$
declare sid uuid := public.ts_resolve(p_token); n int;
begin
  if sid is null then raise exception '링크가 올바르지 않거나 꺼졌어요'; end if;
  update public.cell_events set submitted_at = now() where owner_id = sid and submitted_at is null and updated_at < now() - interval '3 hours';
  get diagnostics n = row_count; return n;
end $$;

-- 다른 선생님의 일일 스케줄: 시간 블록만 (cell_busy 와 같은 규칙, 열쇠로 확인)
create or replace function public.ts_cell_busy(p_token text, p_from date, p_to date) returns table (owner_id uuid, day date, start_min int, end_min int, kind text)
language plpgsql stable security definer set search_path = public as $$
begin
  if public.ts_resolve(p_token) is null then raise exception '링크가 올바르지 않거나 꺼졌어요'; end if;
  return query select e.owner_id, e.day, e.start_min, e.end_min, e.kind from public.cell_events e where e.day between p_from and p_to and e.status <> 'cancel' order by e.day, e.start_min;
end $$;

-- 5) 센터 관리자: 예전에 다른 계정(예: 룬PT 로그인)으로 저장된 일정을 선생님 WLP 계정으로 옮기기 (필요할 때 한 번)
create or replace function public.ts_move_owner(p_from uuid, p_to uuid) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or not public.wlp_is_center() then raise exception '센터 관리자만 쓸 수 있어요'; end if;
  update public.cell_events set owner_id = p_to where owner_id = p_from;
  get diagnostics n = row_count;
  update public.cell_members set owner_id = p_to where owner_id = p_from;
  return n;
end $$;

-- 6) 권한: 열쇠 함수는 로그인 없이(anon) 부를 수 있고, 발급·옮기기는 로그인한 선생님만
do $$ declare f text; begin
  foreach f in array array['ts_cell_list(text,date,date)', 'ts_cell_upsert(text,jsonb)', 'ts_cell_remove(text,uuid)', 'ts_cell_auto_submit(text)', 'ts_cell_busy(text,date,date)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
  foreach f in array array['ts_link_issue(uuid)', 'ts_link_get(uuid)', 'ts_link_revoke(uuid)', 'ts_move_owner(uuid,uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
