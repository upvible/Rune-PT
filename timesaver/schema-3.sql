-- timesaver-schema-3: WLP 시간표(wlp_schedule) ⇄ 공통 셀(cell_events) 양방향 복사 (여러 번 실행해도 안전해요)
-- 전제: wlp-schema-1 ~ 13 과 timesaver schema-2.sql 이 이미 실행됨.
-- 한쪽에서 일정을 넣거나 고치거나 지우면 DB가 다른 쪽에도 똑같이 해 줘요. WLP 코드와 수업일지·OT 연결은 그대로 동작해요.
-- 복사하는 것: 날짜, 시작 시각, 종류, 회원 이름, 상태. 수업일지와 수업 내용·과제·다음 도전은 서로 복사하지 않아요.
-- 서버 이전(2027년 2월)을 생각해서, 두 표 중 하나가 없으면 아무것도 하지 않고 지나가요. 복사가 실패해도 원래 저장은 막지 않아요.

-- 1) 두 일정을 이어 주는 번호
alter table public.cell_events add column if not exists wlp_id bigint;
create unique index if not exists cell_events_wlp on public.cell_events (wlp_id) where wlp_id is not null;

-- 2) 종류·상태 바꿔 주기
create or replace function public.cell_kind_to_wlp(k text) returns text language sql immutable as $$
  select case k when 'pt' then 'PT' when 'sv' then 'PT' when 'ot' then 'OT1' when 'meal' then '식사' else '기타' end $$;
create or replace function public.wlp_kind_to_cell(k text) returns text language sql immutable as $$
  select case k when 'PT' then 'pt' when 'OT1' then 'ot' when 'OT2' then 'ot' when '식사' then 'meal' else 'other' end $$;
create or replace function public.cell_status_to_wlp(s text) returns text language sql immutable as $$
  select case s when 'done' then '완료' when 'noshow' then '노쇼' when 'cancel' then '취소' else '예정' end $$;
create or replace function public.wlp_status_to_cell(s text) returns text language sql immutable as $$
  select case s when '완료' then 'done' when '노쇼' then 'noshow' when '취소' then 'cancel' else 'planned' end $$;

-- 3) WLP → 공통 셀  (되돌아가는 복사를 막으려고 'wlp.sync' 표시를 잠깐 켜 둬요)
create or replace function public.cell_from_wlp() returns trigger language plpgsql security definer set search_path = public as $$
declare c public.cell_events%rowtype;
begin
  if current_setting('wlp.sync', true) = '1' then return null; end if;
  if to_regclass('public.cell_events') is null then return null; end if;
  perform set_config('wlp.sync', '1', true);
  begin
    if tg_op = 'DELETE' then
      select * into c from public.cell_events where wlp_id = old.id;
      if found then
        if c.note is not null and c.note <> '{}'::jsonb then
          update public.cell_events set wlp_id = null, status = 'cancel' where id = c.id;   -- 수업 내용이 있으면 지우지 않고 취소로 남겨요
        else
          delete from public.cell_events where id = c.id;
        end if;
      end if;
    else
      select * into c from public.cell_events where wlp_id = new.id;
      if found then
        update public.cell_events set
          owner_id = new.staff_id, day = new.day, start_min = new.start_min,
          end_min = least(1440, new.start_min + greatest(1, c.end_min - c.start_min)),
          kind = case when public.cell_kind_to_wlp(c.kind) is distinct from new.kind then public.wlp_kind_to_cell(new.kind) else c.kind end,
          status = public.wlp_status_to_cell(new.status), member_name = new.member_name,
          title = coalesce(nullif(new.member_name, ''), nullif(c.title, ''), new.kind), kind_sure = true
        where id = c.id;
      else
        insert into public.cell_events (owner_id, day, start_min, end_min, kind, status, title, member_name, source, src_key, kind_sure, wlp_id)
        values (new.staff_id, new.day, new.start_min, least(1440, new.start_min + 60), public.wlp_kind_to_cell(new.kind), public.wlp_status_to_cell(new.status),
                coalesce(nullif(new.member_name, ''), new.kind), new.member_name, 'wlp', new.id::text, true, new.id)
        on conflict do nothing;
      end if;
    end if;
  exception when others then
    raise warning 'cell_from_wlp: %', sqlerrm;
  end;
  perform set_config('wlp.sync', '', true);
  return null;
end $$;

drop trigger if exists wlp_schedule_to_cell on public.wlp_schedule;
do $$ begin
  if to_regclass('public.wlp_schedule') is not null then
    create trigger wlp_schedule_to_cell after insert or update or delete on public.wlp_schedule for each row execute function public.cell_from_wlp();
  end if;
end $$;

-- 4) 공통 셀 → WLP.  이번 달 1일 이후 일정만 WLP 시간표에 만들어요 (지난달 이전 룬PT 기록은 WLP로 보내지 않아요).
create or replace function public.wlp_from_cell() returns trigger language plpgsql security definer set search_path = public as $$
declare nid bigint; wk text; wid bigint;
begin
  if current_setting('wlp.sync', true) = '1' then return null; end if;
  if to_regclass('public.wlp_schedule') is null then return null; end if;
  perform set_config('wlp.sync', '1', true);
  begin
    if tg_op = 'DELETE' then
      if old.wlp_id is not null then
        if to_regclass('public.wlp_lessons') is not null and exists (select 1 from public.wlp_lessons where schedule_id = old.wlp_id) then
          update public.wlp_schedule set status = '취소', updated_at = now() where id = old.wlp_id;   -- 수업일지가 있으면 지우지 않고 취소로 남겨요
        else
          delete from public.wlp_schedule where id = old.wlp_id;
        end if;
      end if;
    elsif new.wlp_id is not null then
      update public.wlp_schedule set
        day = new.day, start_min = new.start_min,
        kind = case when public.wlp_kind_to_cell(kind) = new.kind then kind else public.cell_kind_to_wlp(new.kind) end,
        member_name = new.member_name, status = public.cell_status_to_wlp(new.status), updated_at = now()
      where id = new.wlp_id;
    else
      -- WLP에서 가져온 일정이면 새로 만들지 않고 번호만 이어요
      wk := case when new.source = 'wlp' then new.src_key else (select e ->> 'key' from jsonb_array_elements(new.src_keys) e where e ->> 'src' = 'wlp' limit 1) end;
      wid := case when wk ~ '^[0-9]+$' then wk::bigint end;
      if wid is not null and exists (select 1 from public.wlp_schedule where id = wid) then
        if not exists (select 1 from public.cell_events where wlp_id = wid) then update public.cell_events set wlp_id = wid where id = new.id; end if;
      elsif new.day >= date_trunc('month', current_date)::date and new.start_min between 0 and 1439 then
        insert into public.wlp_schedule (staff_id, day, start_min, kind, member_name, status, updated_at)
        values (new.owner_id, new.day, new.start_min, public.cell_kind_to_wlp(new.kind), new.member_name, public.cell_status_to_wlp(new.status), now())
        returning id into nid;
        update public.cell_events set wlp_id = nid where id = new.id;
      end if;
    end if;
  exception when others then
    raise warning 'wlp_from_cell: %', sqlerrm;
  end;
  perform set_config('wlp.sync', '', true);
  return null;
end $$;

drop trigger if exists cell_events_to_wlp on public.cell_events;
create trigger cell_events_to_wlp after insert or update or delete on public.cell_events for each row execute function public.wlp_from_cell();

-- 5) 지금 있는 일정 맞추기 (한 번 실행하면 돼요. 다시 실행해도 중복이 생기지 않아요)
do $$
declare r record; nid bigint;
begin
  if to_regclass('public.wlp_schedule') is null then return; end if;
  perform set_config('wlp.sync', '1', true);

  -- 5-1) 이미 타임세이버로 가져온 WLP 일정에 번호 잇기
  with k as (
    select c.id cid, c.owner_id,
           case when (case when c.source = 'wlp' then c.src_key else (select e ->> 'key' from jsonb_array_elements(c.src_keys) e where e ->> 'src' = 'wlp' limit 1) end) ~ '^[0-9]+$'
                then (case when c.source = 'wlp' then c.src_key else (select e ->> 'key' from jsonb_array_elements(c.src_keys) e where e ->> 'src' = 'wlp' limit 1) end)::bigint end wid
      from public.cell_events c where c.wlp_id is null),
  pick as (
    select distinct on (s.id) k.cid, s.id sid from k join public.wlp_schedule s on s.id = k.wid and s.staff_id = k.owner_id
     where not exists (select 1 from public.cell_events d where d.wlp_id = s.id) order by s.id, k.cid)
  update public.cell_events c set wlp_id = pick.sid from pick where c.id = pick.cid;

  -- 5-2) 룬PT에서만 온 일정이 WLP에도 같은 날·시각·이름으로 있으면 이어요
  with pick as (
    select distinct on (s.id) c.id cid, s.id sid
      from public.cell_events c join public.wlp_schedule s
        on s.staff_id = c.owner_id and s.day = c.day and s.start_min = c.start_min and coalesce(s.member_name, '') = coalesce(c.member_name, '')
     where c.wlp_id is null and not exists (select 1 from public.cell_events d where d.wlp_id = s.id) order by s.id, c.id)
  update public.cell_events c set wlp_id = pick.sid from pick where c.id = pick.cid and c.wlp_id is null;

  -- 5-3) 아직 이어지지 않은 WLP 일정은 공통 셀로 복사
  insert into public.cell_events (owner_id, day, start_min, end_min, kind, status, title, member_name, source, src_key, kind_sure, wlp_id)
  select s.staff_id, s.day, s.start_min, least(1440, s.start_min + 60), public.wlp_kind_to_cell(s.kind), public.wlp_status_to_cell(s.status),
         coalesce(nullif(s.member_name, ''), s.kind), s.member_name, 'wlp', s.id::text, true, s.id
    from public.wlp_schedule s
   where s.start_min between 0 and 1439 and not exists (select 1 from public.cell_events d where d.wlp_id = s.id)
  on conflict do nothing;

  -- 5-4) 이번 달 1일 이후 타임세이버 일정은 WLP 시간표로 복사
  for r in select * from public.cell_events where wlp_id is null and day >= date_trunc('month', current_date)::date and start_min between 0 and 1439 and source <> 'wlp' loop
    begin
      insert into public.wlp_schedule (staff_id, day, start_min, kind, member_name, status, updated_at)
      values (r.owner_id, r.day, r.start_min, public.cell_kind_to_wlp(r.kind), r.member_name, public.cell_status_to_wlp(r.status), now()) returning id into nid;
      update public.cell_events set wlp_id = nid where id = r.id;
    exception when others then
      raise warning '복사하지 못한 일정 %: %', r.id, sqlerrm;
    end;
  end loop;

  perform set_config('wlp.sync', '', true);
end $$;
