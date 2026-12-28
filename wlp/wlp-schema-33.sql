-- 워라플 · 33단계: 타임세이버 '회원 합치기' 와 7일 안 되돌리기
-- Supabase SQL Editor 에 이 파일을 통째로 붙여 넣고 Run 해요(여러 번 실행해도 안전). 새 표 1개, 함수 4개.
-- 선행: wlp-schema-9, 9b, 14, 16, 18, 20, 23
--  · 수업·운동·서명·과제·진단·에피소드·수업권처럼 회원을 가리키는 칸(person_id)이 있는 표를 모두 찾아 옮겨요.
--  · 합쳐진 카드는 지우지 않고 숨겨요. 잔여 횟수는 화면에서 확인한 숫자로 맞춰요.
--  · 무엇을 옮겼는지 wlp_merge_log 에 적어 두고, 7일 안에는 되돌릴 수 있어요.

create table if not exists wlp_merge_log (
  id bigserial primary key,
  owner_id uuid not null,
  from_id uuid not null,
  to_id uuid not null,
  data jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);
alter table wlp_merge_log enable row level security;       -- 정책 없음 = 아래 함수로만 읽고 써요
revoke all on wlp_merge_log from anon, authenticated;

-- 회원을 가리키는 (표, 칸) 목록
create or replace function wlp__person_cols() returns table(t text, c text) language sql stable security definer set search_path = public as $$
  select q.t, q.c from (
    select col.table_name::text t, col.column_name::text c
      from information_schema.columns col join information_schema.tables tb on tb.table_schema = col.table_schema and tb.table_name = col.table_name
     where col.table_schema = 'public' and tb.table_type = 'BASE TABLE' and col.column_name = 'person_id' and col.udt_name = 'uuid' and col.table_name like 'wlp\_%'
    union
    select cl.relname::text, a.attname::text
      from pg_constraint k join pg_class cl on cl.oid = k.conrelid join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
     where k.contype = 'f' and k.confrelid = 'public.wlp_people'::regclass and cl.relnamespace = 'public'::regnamespace
  ) q where q.t not in ('wlp_people', 'wlp_merge_log')
$$;
revoke all on function wlp__person_cols() from public, anon, authenticated;

-- 합치기 전에 보여 줄 건수
create or replace function wlp_merge_preview(p_from uuid, p_to uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); r record; n bigint; les bigint := 0; sig bigint := 0; hw bigint := 0; etc bigint := 0;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if (select count(*) from wlp_people where id in (p_from, p_to) and owner_id = uid and merged_into is null) <> 2 then raise exception '내 회원 카드 두 장을 골라 주세요'; end if;
  for r in select * from wlp__person_cols() loop
    execute format('select count(*) from public.%I where %I = $1', r.t, r.c) into n using p_from;
    if r.t = 'wlp_lessons' then les := les + n;
    elsif r.t = 'wlp_class_done' then sig := sig + n;
    elsif r.t = 'wlp_homework' then hw := hw + n;
    elsif r.t not in ('wlp_lesson_ex', 'wlp_lesson_set') then etc := etc + n;
    end if;
  end loop;
  return jsonb_build_object('lessons', les, 'sign', sig, 'hw', hw, 'etc', etc);
end $$;
revoke all on function wlp_merge_preview(uuid, uuid) from public, anon;
grant execute on function wlp_merge_preview(uuid, uuid) to authenticated;

-- 합치기. p_left 를 주면 남는 카드의 잔여를 그 숫자로 맞춰요
create or replace function wlp_people_merge_full(p_from uuid, p_to uuid, p_left int default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); f wlp_people%rowtype; t wlp_people%rowtype; r record; pk text; keys jsonb; moved jsonb := '[]'::jsonb;
        ep_base int; eps jsonb; links jsonb; sched jsonb; done_n int; lid bigint; after_row jsonb;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if p_from = p_to then raise exception '서로 다른 회원을 골라 주세요'; end if;
  if p_left is not null and (p_left < 0 or p_left > 999) then raise exception '잔여 횟수를 확인해 주세요'; end if;
  select * into f from wlp_people where id = p_from for update;
  select * into t from wlp_people where id = p_to for update;
  if f.id is null or t.id is null or f.owner_id <> uid or t.owner_id <> uid or f.merged_into is not null or t.merged_into is not null then
    raise exception '내 회원 카드 두 장을 골라 주세요';
  end if;

  -- 남는 카드에 링크가 이미 있으면, 합쳐지는 카드의 링크는 닫아요(되돌리면 다시 열려요)
  links := '[]'::jsonb;
  if exists (select 1 from wlp_member_links where person_id = t.id and revoked_at is null) then
    with u as (update wlp_member_links set revoked_at = now() where person_id = f.id and revoked_at is null returning id)
      select coalesce(jsonb_agg(id), '[]'::jsonb) into links from u;
  end if;

  -- 에피소드 번호가 겹치지 않게 뒤로 붙여요
  select coalesce(max(no), 0) into ep_base from wlp_episodes where person_id = t.id;
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'no', no)), '[]'::jsonb) into eps from wlp_episodes where person_id = f.id;
  update wlp_episodes set no = no + 100000 where person_id = f.id;              -- 옮기는 중에 번호가 겹치지 않게 두 번에 나눠요
  update wlp_episodes set no = no - 100000 + ep_base where person_id = f.id;

  -- 이 회원 이름으로 적힌 일정은 남는 카드 이름으로 (수업에 연결된 칸 + 앞으로의 같은 이름 칸)
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.member_name, 'mid', s.member_id)), '[]'::jsonb) into sched
    from wlp_schedule s
   where s.staff_id = uid and (
         s.id in (select schedule_id from wlp_lessons where person_id = f.id and schedule_id is not null)
      or (s.member_name = f.name and s.day >= (now() at time zone 'Asia/Seoul')::date
          and not exists (select 1 from wlp_people o where o.owner_id = uid and o.merged_into is null and o.id <> f.id and o.name = f.name)));

  for r in select * from wlp__person_cols() loop
    select string_agg(format('%L, x.%I', a.attname, a.attname), ', ') into pk
      from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
     where i.indrelid = format('public.%I', r.t)::regclass and i.indisprimary;
    if pk is null then raise exception '% 표는 옮길 수 없어요', r.t; end if;
    execute format('with u as (update public.%I x set %I = $1 where x.%I = $2 returning jsonb_build_object(%s) k) select jsonb_agg(k) from u', r.t, r.c, r.c, pk)
      into keys using t.id, f.id;
    if keys is not null then moved := moved || jsonb_build_array(jsonb_build_object('t', r.t, 'c', r.c, 'k', keys)); end if;
  end loop;

  update wlp_schedule set member_name = t.name, member_id = coalesce(t.member_id, f.member_id), updated_at = now()
   where id in (select (e ->> 'id')::bigint from jsonb_array_elements(sched) e);

  -- 겹치면 안 되는 값은 합쳐지는 카드에서 먼저 비워요
  update wlp_people set merged_into = t.id, rune_mid = null, member_id = null, updated_at = now() where id = f.id;
  update wlp_people set
      note = case when f.note is not null and f.note is distinct from t.note then coalesce(t.note || ' / ', '') || f.note else t.note end,
      phone = coalesce(t.phone, f.phone), member_id = coalesce(t.member_id, f.member_id), rune_mid = coalesce(t.rune_mid, f.rune_mid),
      ot_case_id = coalesce(t.ot_case_id, f.ot_case_id), temp = f.temp and t.temp, pass_svc = coalesce(t.pass_svc, f.pass_svc), updated_at = now()
   where id = t.id;
  -- 옛 이름을 구글 캘린더 표기로 남겨요 (칸이 있을 때만)
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'wlp_people' and column_name = 'aliases') and f.name <> t.name then
    execute 'update public.wlp_people set aliases = array_append(coalesce(aliases, ''{}''), $1) where id = $2 and not coalesce($1 = any(aliases), false)' using f.name, t.id;
  end if;

  if p_left is not null and t.kind <> 'OT' then
    select count(*) into done_n from wlp_lessons where person_id = t.id and kind = 'PT' and status = '완료';
    update wlp_people set pass_left = p_left, pass_n = done_n, pass_base_day = (now() at time zone 'Asia/Seoul')::date where id = t.id;
  end if;
  perform wlp_recalc_person(t.id);
  perform wlp_recalc_person(f.id);

  select to_jsonb(p) into after_row from wlp_people p where id = t.id;
  insert into wlp_merge_log(owner_id, from_id, to_id, data)
  values (uid, f.id, t.id, jsonb_build_object('from', to_jsonb(f), 'to', to_jsonb(t), 'after', after_row, 'moved', moved, 'links', links, 'eps', eps, 'sched', sched))
  returning id into lid;
  return jsonb_build_object('log', lid, 'remain', wlp__remain(t.id));
end $$;
revoke all on function wlp_people_merge_full(uuid, uuid, int) from public, anon;
grant execute on function wlp_people_merge_full(uuid, uuid, int) to authenticated;

-- 되돌릴 수 있는 합치기 목록 (7일)
create or replace function wlp_merge_recent() returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'from', data -> 'from' ->> 'name', 'to', data -> 'to' ->> 'name', 'at', created_at) order by created_at desc)
    from wlp_merge_log where owner_id = uid and undone_at is null and created_at > now() - interval '7 days'), '[]'::jsonb);
end $$;
revoke all on function wlp_merge_recent() from public, anon;
grant execute on function wlp_merge_recent() to authenticated;

create or replace function wlp_people_unmerge(p_log bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); g wlp_merge_log%rowtype; m jsonb; f jsonb; t jsonb; a jsonb; now_t wlp_people%rowtype;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into g from wlp_merge_log where id = p_log and owner_id = uid for update;
  if not found or g.undone_at is not null then raise exception '되돌릴 합치기가 없어요'; end if;
  if g.created_at <= now() - interval '7 days' then raise exception '7일이 지나 되돌릴 수 없어요'; end if;
  select * into now_t from wlp_people where id = g.to_id for update;
  if now_t.merged_into is not null then raise exception '그 뒤에 또 합쳤어요. 나중 것부터 되돌려 주세요'; end if;
  f := g.data -> 'from'; t := g.data -> 'to'; a := g.data -> 'after';

  for m in select * from jsonb_array_elements(g.data -> 'moved') loop
    execute format('update public.%I x set %I = $1 where x.%I = $2 and exists (select 1 from jsonb_array_elements($3) k where to_jsonb(x) @> k)', m ->> 't', m ->> 'c', m ->> 'c')
      using g.from_id, g.to_id, m -> 'k';
  end loop;
  update wlp_episodes set no = no + 100000 where id in (select (j ->> 'id')::bigint from jsonb_array_elements(g.data -> 'eps') j);
  update wlp_episodes e set no = (j ->> 'no')::int from jsonb_array_elements(g.data -> 'eps') j where e.id = (j ->> 'id')::bigint;
  update wlp_member_links set revoked_at = null where id in (select (j #>> '{}')::uuid from jsonb_array_elements(g.data -> 'links') j);
  update wlp_schedule s set member_name = j ->> 'name', member_id = (jsonb_populate_record(null::wlp_schedule, jsonb_build_object('member_id', j -> 'mid'))).member_id, updated_at = now()
    from jsonb_array_elements(g.data -> 'sched') j where s.id = (j ->> 'id')::bigint;

  -- 남았던 카드를 먼저 되돌려야 겹치는 값(룬PT 연결)을 다시 나눠 가질 수 있어요
  update wlp_people p set note = o.note, phone = o.phone, member_id = o.member_id, rune_mid = o.rune_mid, ot_case_id = o.ot_case_id, temp = o.temp, pass_svc = o.pass_svc
    from jsonb_populate_record(null::wlp_people, t) o where p.id = g.to_id;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'wlp_people' and column_name = 'aliases') then
    execute 'update public.wlp_people p set aliases = o.aliases from jsonb_populate_record(null::public.wlp_people, $1) o where p.id = $2' using t, g.to_id;
  end if;
  -- 잔여는 합친 뒤에 손대지 않았을 때만 예전 값으로
  if now_t.pass_left is not distinct from (a ->> 'pass_left')::int and now_t.pass_n is not distinct from (a ->> 'pass_n')::int then
    update wlp_people set pass_left = (t ->> 'pass_left')::int, pass_n = (t ->> 'pass_n')::int where id = g.to_id;
    update wlp_people set pass_base_day = (t ->> 'pass_base_day')::date where id = g.to_id;
  end if;
  update wlp_people p set merged_into = null, member_id = o.member_id, rune_mid = o.rune_mid, updated_at = now()
    from jsonb_populate_record(null::wlp_people, f) o where p.id = g.from_id;

  update wlp_merge_log set undone_at = now() where id = g.id;
  perform wlp_recalc_person(g.from_id);
  perform wlp_recalc_person(g.to_id);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function wlp_people_unmerge(bigint) from public, anon;
grant execute on function wlp_people_unmerge(bigint) to authenticated;
