-- ============================================================================
-- wlp-schema-16: 서명으로 수업 완료 확정 · 회원 개인 링크 · 과제 · 잔여 횟수 새 규칙
-- 선행: wlp-schema-9, 12, 14 (wlp_people · wlp_lessons · wlp_schedule · wlp_is_staff · wlp_is_center). 여러 번 실행해도 안전해요.
--
-- 규칙(2026-12-11 합의, AGENTS.md 참고)
--   · 서명 완료 = 1회 차감. 노쇼·취소도 차감이 원칙.
--   · 선생님이 수업마다 바꿀 수 있어요: waive(차감 안 함) · bonus(차감 안 함 + 잔여 +1). 서비스·OT 는 차감 안 함.
--   · 잔여 = pass_left − (pass_n 이후 완료 PT) − (pass_base_day 이후 차감되는 노쇼·취소) + (보너스 수)
--   · 기존 정산표(timesaver) 와는 취소 규칙이 달라요. 그쪽은 건드리지 않았어요.
-- 보안: 새 표는 모두 RLS 켜짐 + 익명(anon) 정책 없음. 회원 화면은 아래 함수(토큰)로만 읽어요.
-- ============================================================================
create extension if not exists pgcrypto with schema extensions;

-- ============================================================ 0. 기존 표에 칸 추가
alter table wlp_people add column if not exists pass_base_day date;                 -- 잔여를 넣은 날(KST). 이날 뒤의 노쇼·취소부터 차감
alter table wlp_people add column if not exists ended boolean not null default false; -- 종료 회원: 링크 자동 무효
alter table wlp_people add column if not exists consent_signed_at timestamptz;      -- 개인정보 동의 서명 시각
alter table wlp_people add column if not exists consent_signature_path text;

create or replace function wlp_kst_today() returns date language sql stable as $$ select (now() at time zone 'Asia/Seoul')::date $$;

update wlp_people set pass_base_day = wlp_kst_today() where pass_left is not null and pass_base_day is null;

create or replace function wlp_pass_base_tg() returns trigger language plpgsql as $$
begin
  if new.pass_left is distinct from old.pass_left or new.pass_n is distinct from old.pass_n then new.pass_base_day := wlp_kst_today(); end if;
  return new;
end $$;
drop trigger if exists wlp_pass_base_tg on wlp_people;
create trigger wlp_pass_base_tg before update on wlp_people for each row execute function wlp_pass_base_tg();

-- ============================================================ 1. 새 표
create table if not exists wlp_class_done (        -- 서명으로 확정된 수업 (정산 기록)
  id uuid primary key default gen_random_uuid(),
  schedule_id bigint not null unique,              -- 같은 수업 이중 완료 방지 (구글 일정은 wlp_schedule 로 들어와요)
  calendar_event_id text unique,                   -- 있으면 같이 기록
  lesson_id bigint,
  person_id uuid not null,
  staff_id uuid not null,
  kind text not null default 'PT' check (kind in ('PT')),
  counts_toward_package boolean not null default true,
  class_day date not null,
  class_start_min int,
  completed_at timestamptz not null default now(),
  signature_path text not null,                    -- 비공개 버킷 signatures 안의 경로: YYYY/MM/{schedule_id}.png
  signature_purged_at timestamptz,                 -- 보관기간(24개월) 뒤 파일을 지운 시각
  device_id text,
  stroke_count int,
  duration_ms int
);
create index if not exists wlp_class_done_person_ix on wlp_class_done(person_id, class_day);

create table if not exists wlp_lesson_adj (        -- 노쇼·취소 수업의 차감 예외
  schedule_id bigint primary key,
  person_id uuid not null,
  staff_id uuid not null,
  mode text not null check (mode in ('waive','bonus')),
  created_at timestamptz not null default now()
);

create table if not exists wlp_member_links (      -- 회원 개인 링크 (원본 토큰은 저장하지 않아요)
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null,
  token_hash text not null unique,                 -- sha256(token) 16진수
  created_by uuid,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_used_at timestamptz
);
create unique index if not exists wlp_member_links_active on wlp_member_links(person_id) where revoked_at is null;

create table if not exists wlp_homework (
  id uuid primary key default gen_random_uuid(),
  person_id uuid not null,
  schedule_id bigint,
  staff_id uuid not null,
  items jsonb not null,                            -- [{"text":"...","done":false}]
  created_at timestamptz not null default now()
);
create index if not exists wlp_homework_person_ix on wlp_homework(person_id, created_at desc);

create table if not exists wlp_member_hits (       -- 요청 속도 제한용 (분 단위 카운터)
  k text not null,
  win timestamptz not null,
  n int not null default 0,
  primary key (k, win)
);

-- ============================================================ 2. 권한: 표는 함수로만 (센터·본인 읽기만 허용)
alter table wlp_class_done enable row level security;
alter table wlp_lesson_adj enable row level security;
alter table wlp_member_links enable row level security;
alter table wlp_homework enable row level security;
alter table wlp_member_hits enable row level security;
revoke all on wlp_class_done, wlp_lesson_adj, wlp_member_links, wlp_homework, wlp_member_hits from anon, authenticated;
grant select on wlp_class_done, wlp_homework, wlp_lesson_adj to authenticated;
drop policy if exists wlp_class_done_sel on wlp_class_done;
create policy wlp_class_done_sel on wlp_class_done for select to authenticated using (staff_id = auth.uid() or wlp_is_center());
drop policy if exists wlp_homework_sel on wlp_homework;
create policy wlp_homework_sel on wlp_homework for select to authenticated using (staff_id = auth.uid() or wlp_is_center());
drop policy if exists wlp_lesson_adj_sel on wlp_lesson_adj;
create policy wlp_lesson_adj_sel on wlp_lesson_adj for select to authenticated using (staff_id = auth.uid() or wlp_is_center());
-- wlp_member_links · wlp_member_hits : 정책 없음 = 함수로만 접근

-- ============================================================ 3. 서명 보관함 (비공개)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signatures', 'signatures', false, 51200, array['image/png'])
on conflict (id) do update set public = false, file_size_limit = 51200, allowed_mime_types = array['image/png'];
drop policy if exists wlp_sig_ins on storage.objects;
create policy wlp_sig_ins on storage.objects for insert to authenticated with check (bucket_id = 'signatures' and wlp_is_staff());
drop policy if exists wlp_sig_sel on storage.objects;
create policy wlp_sig_sel on storage.objects for select to authenticated using (bucket_id = 'signatures' and wlp_is_center());
drop policy if exists wlp_sig_del on storage.objects;
create policy wlp_sig_del on storage.objects for delete to authenticated using (bucket_id = 'signatures' and wlp_is_center());
-- 수정(update) 정책은 없어요: 한 번 저장한 서명은 덮어쓸 수 없어요. 익명 정책도 없어요.

-- ============================================================ 4. 잔여 횟수 (새 규칙)
create or replace function wlp__remain(p uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare pe wlp_people%rowtype; done_n int; nc int; bn int; used int; tot int;
begin
  select * into pe from wlp_people where id = p;
  if not found or pe.kind = 'OT' or pe.pass_left is null then return jsonb_build_object('left', null); end if;
  select count(*) into done_n from wlp_lessons where person_id = p and kind = 'PT' and status = '완료';
  done_n := greatest(done_n - coalesce(pe.pass_n, 0), 0);
  select count(*) filter (where a.mode is null), count(*) filter (where a.mode = 'bonus') into nc, bn
    from wlp_lessons l left join wlp_lesson_adj a on a.schedule_id = l.schedule_id
   where l.person_id = p and l.kind = 'PT' and l.status in ('노쇼','취소') and l.day > coalesce(pe.pass_base_day, '9999-12-31'::date);
  used := done_n + nc; tot := pe.pass_left + bn;
  return jsonb_build_object('left', greatest(tot - used, 0), 'total', tot, 'used', least(used, tot));
end $$;
revoke all on function wlp__remain(uuid) from public, anon, authenticated;

create or replace function wlp_person_remain(p_person uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not (wlp_owns_person(p_person) or wlp_is_center()) then raise exception '내 회원이 아니에요'; end if;
  return wlp__remain(p_person);
end $$;
revoke all on function wlp_person_remain(uuid) from public, anon;
grant execute on function wlp_person_remain(uuid) to authenticated;

-- 노쇼·취소 수업의 차감 예외 (mode: none=기본으로 되돌림 · waive · bonus)
create or replace function wlp_lesson_adj_set(p_schedule bigint, p_mode text) returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); l wlp_lessons%rowtype;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if p_mode not in ('none','waive','bonus') then raise exception '방식이 올바르지 않아요'; end if;
  select * into l from wlp_lessons where schedule_id = p_schedule;
  if not found or l.staff_id <> uid then raise exception '내 수업이 아니에요'; end if;
  if l.status not in ('노쇼','취소') then raise exception '노쇼·취소 수업만 바꿀 수 있어요'; end if;
  if p_mode = 'none' then delete from wlp_lesson_adj where schedule_id = p_schedule;
  else insert into wlp_lesson_adj(schedule_id, person_id, staff_id, mode) values (p_schedule, l.person_id, uid, p_mode)
       on conflict (schedule_id) do update set mode = excluded.mode; end if;
  return wlp__remain(l.person_id);
end $$;
revoke all on function wlp_lesson_adj_set(bigint, text) from public, anon;
grant execute on function wlp_lesson_adj_set(bigint, text) to authenticated;

-- ============================================================ 5. 서명으로 수업 완료
-- 서명 파일이 보관함에 이미 올라가 있을 때만 기록해요. 같은 수업은 두 번 못 해요(에러 코드 P0409).
create or replace function wlp_complete_class(p_schedule bigint, p_person uuid, p_sig_path text, p_device text, p_strokes int, p_ms int, p_hw jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, storage as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; pe wlp_people%rowtype; want text; lid bigint; items jsonb; t text;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = p_schedule;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  if sch.kind <> 'PT' then raise exception '정식 PT 수업만 서명으로 완료할 수 있어요'; end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;
  if pe.temp then raise exception '임시 이름이에요. 정식 이름으로 저장한 뒤 서명해 주세요'; end if;
  want := to_char(sch.day, 'YYYY/MM') || '/' || sch.id || '.png';
  if p_sig_path is distinct from want then raise exception '서명 파일 경로가 올바르지 않아요'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'signatures' and name = want) then raise exception '서명 파일이 아직 저장되지 않았어요'; end if;
  if exists (select 1 from wlp_class_done where schedule_id = p_schedule) then raise exception '이미 완료된 수업이에요' using errcode = 'P0409'; end if;

  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, link_src)
  values (sch.id, p_person, uid, sch.day, sch.start_min, 'PT', '완료', 'manual')
  on conflict (schedule_id) do update set person_id = excluded.person_id, status = '완료', updated_at = now()
  returning id into lid;
  update wlp_schedule set status = '완료', updated_at = now(), member_id = coalesce(member_id, pe.member_id) where id = sch.id;
  insert into wlp_class_done(schedule_id, lesson_id, person_id, staff_id, class_day, class_start_min, signature_path, device_id, stroke_count, duration_ms)
  values (sch.id, lid, p_person, uid, sch.day, sch.start_min, want, left(p_device, 40), p_strokes, p_ms);
  perform wlp_recalc_person(p_person);

  if jsonb_typeof(p_hw) = 'array' and jsonb_array_length(p_hw) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('text', left(btrim(x), 60), 'done', false)), '[]'::jsonb) into items
      from (select jsonb_array_elements_text(p_hw) as x limit 5) q where btrim(x) <> '';
    if jsonb_array_length(items) > 0 then insert into wlp_homework(person_id, schedule_id, staff_id, items) values (p_person, sch.id, uid, items); end if;
  end if;
  return jsonb_build_object('lesson_id', lid, 'remain', wlp__remain(p_person));
end $$;
revoke all on function wlp_complete_class(bigint, uuid, text, text, int, int, jsonb) from public, anon;
grant execute on function wlp_complete_class(bigint, uuid, text, text, int, int, jsonb) to authenticated;

-- ============================================================ 6. 개인정보 동의 서명
create or replace function wlp_consent_save(p_person uuid) returns void language plpgsql security definer set search_path = public, storage as $$
declare uid uuid := auth.uid(); want text := 'consent/' || p_person || '.png';
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not wlp_owns_person(p_person) then raise exception '내 회원이 아니에요'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'signatures' and name = want) then raise exception '동의 서명 파일이 아직 저장되지 않았어요'; end if;
  update wlp_people set consent_signed_at = now(), consent_signature_path = want, updated_at = now() where id = p_person;
end $$;
revoke all on function wlp_consent_save(uuid) from public, anon;
grant execute on function wlp_consent_save(uuid) to authenticated;

-- ============================================================ 7. 회원 링크 발급·폐기
create or replace function wlp_member_link_issue(p_person uuid) returns text language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); tk text;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not (wlp_owns_person(p_person) or wlp_is_center()) then raise exception '내 회원이 아니에요'; end if;
  if exists (select 1 from wlp_people where id = p_person and (ended or merged_into is not null)) then raise exception '종료되었거나 합쳐진 회원이에요'; end if;
  update wlp_member_links set revoked_at = now() where person_id = p_person and revoked_at is null;
  tk := rtrim(translate(encode(gen_random_bytes(16), 'base64'), '+/', '-_'), '=');          -- 128비트, base64url
  insert into wlp_member_links(person_id, token_hash, created_by) values (p_person, encode(digest(tk, 'sha256'), 'hex'), uid);
  return tk;                                                                                  -- 원본은 여기서 한 번만 돌려줘요
end $$;
revoke all on function wlp_member_link_issue(uuid) from public, anon;
grant execute on function wlp_member_link_issue(uuid) to authenticated;

create or replace function wlp_member_link_revoke(p_person uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not (wlp_owns_person(p_person) or wlp_is_center()) then raise exception '내 회원이 아니에요'; end if;
  update wlp_member_links set revoked_at = now() where person_id = p_person and revoked_at is null;
end $$;
revoke all on function wlp_member_link_revoke(uuid) from public, anon;
grant execute on function wlp_member_link_revoke(uuid) to authenticated;

create or replace function wlp_member_link_state(p_person uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare r record;
begin
  if auth.uid() is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not (wlp_owns_person(p_person) or wlp_is_center()) then raise exception '내 회원이 아니에요'; end if;
  select created_at, last_used_at into r from wlp_member_links where person_id = p_person and revoked_at is null;
  return case when found then jsonb_build_object('active', true, 'created_at', r.created_at, 'last_used_at', r.last_used_at) else jsonb_build_object('active', false) end;
end $$;
revoke all on function wlp_member_link_state(uuid) from public, anon;
grant execute on function wlp_member_link_state(uuid) to authenticated;

-- 회원 종료: 링크도 같이 끊어요
create or replace function wlp_member_ended_set(p_person uuid, p_ended boolean) returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if not wlp_owns_person(p_person) then raise exception '내 회원이 아니에요'; end if;
  update wlp_people set ended = p_ended, updated_at = now() where id = p_person;
  if p_ended then update wlp_member_links set revoked_at = now() where person_id = p_person and revoked_at is null; end if;
end $$;
revoke all on function wlp_member_ended_set(uuid, boolean) from public, anon;
grant execute on function wlp_member_ended_set(uuid, boolean) to authenticated;

-- ============================================================ 8. 회원 화면 (토큰) — 익명으로 열리는 곳은 이 두 함수뿐
-- 속도 제한: 틀린 토큰은 IP 당 분당 20번, 맞는 토큰은 토큰 당 분당 120번. 넘으면 틀린 토큰과 똑같이 null.
-- 틀림·폐기·종료·제한은 모두 null 하나로 답해요(구분 불가). 화면은 이를 같은 "404" 안내로 보여 줘요.
create or replace function wlp__hit(p_k text, p_lim int) returns boolean language plpgsql security definer set search_path = public as $$
declare w timestamptz := date_trunc('minute', now()); c int;
begin
  insert into wlp_member_hits(k, win, n) values (p_k, w, 1) on conflict (k, win) do update set n = wlp_member_hits.n + 1 returning n into c;
  if random() < 0.01 then delete from wlp_member_hits where win < now() - interval '1 day'; end if;
  return c <= p_lim;
end $$;
revoke all on function wlp__hit(text, int) from public, anon, authenticated;

create or replace function wlp__tok_person(p_token text) returns uuid language plpgsql security definer set search_path = public, extensions as $$
declare ip text; h text; pid uuid; hdr text;
begin
  begin hdr := current_setting('request.headers', true); exception when others then hdr := null; end;
  begin ip := split_part(coalesce(nullif(hdr, '')::json ->> 'x-forwarded-for', ''), ',', 1); exception when others then ip := ''; end;
  if exists (select 1 from wlp_member_hits where k = 'f:' || ip and win = date_trunc('minute', now()) and n >= 20) then return null; end if;
  if p_token is null or length(p_token) < 20 or length(p_token) > 64 or p_token !~ '^[A-Za-z0-9_-]+$' then perform wlp__hit('f:' || ip, 20); return null; end if;
  h := encode(digest(p_token, 'sha256'), 'hex');                                              -- 해시로 찾으므로 원본 비교 타이밍이 새지 않아요
  select l.person_id into pid from wlp_member_links l join wlp_people p on p.id = l.person_id
   where l.token_hash = h and l.revoked_at is null and not p.ended and p.merged_into is null;
  if pid is null then perform wlp__hit('f:' || ip, 20); return null; end if;
  if not wlp__hit('t:' || left(h, 16), 120) then return null; end if;
  update wlp_member_links set last_used_at = now() where token_hash = h;
  return pid;
end $$;
revoke all on function wlp__tok_person(text) from public, anon, authenticated;

create or replace function wlp_member_view(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare pid uuid := wlp__tok_person(p_token); pe wlp_people%rowtype; today date := wlp_kst_today(); nx jsonb; up jsonb; hw jsonb; stf text;
begin
  if pid is null then return null; end if;
  select * into pe from wlp_people where id = pid;
  select to_jsonb(s) ->> 'name' into stf from wlp_staff s where s.user_id = pe.owner_id limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'start_min', start_min) order by day, start_min), '[]'::jsonb) into up
    from (select day, start_min from wlp_schedule where staff_id = pe.owner_id and member_name = pe.name and status = '예정' and day >= today order by day, start_min limit 8) q;
  nx := case when jsonb_array_length(up) > 0 then up -> 0 else null end;
  select jsonb_build_object('id', h.id, 'day', (select day from wlp_schedule where id = h.schedule_id), 'items', h.items) into hw
    from wlp_homework h where h.person_id = pid order by h.created_at desc limit 1;
  return jsonb_build_object('name', pe.name, 'today', today, 'remain', wlp__remain(pid), 'svc', pe.pass_svc,
    'next', nx, 'upcoming', up, 'trainer', stf, 'homework', hw);                              -- 이 회원 데이터만. 다른 회원 이름·일정 없음
end $$;
revoke all on function wlp_member_view(text) from public;
grant execute on function wlp_member_view(text) to anon, authenticated;

create or replace function wlp_member_hw_check(p_token text, p_hw uuid, p_idx int, p_done boolean) returns boolean language plpgsql security definer set search_path = public as $$
declare pid uuid := wlp__tok_person(p_token); n int;
begin
  if pid is null then return false; end if;
  update wlp_homework set items = jsonb_set(items, array[p_idx::text, 'done'], to_jsonb(coalesce(p_done, false)))
   where id = p_hw and person_id = pid and p_idx >= 0 and p_idx < jsonb_array_length(items);
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke all on function wlp_member_hw_check(text, uuid, int, boolean) from public;
grant execute on function wlp_member_hw_check(text, uuid, int, boolean) to anon, authenticated;

-- ============================================================ 9. 서명 보관기간(정산 후 24개월) — 지울 목록 · 지움 표시 (센터 전용, 실제 파일 삭제는 scripts/wlp-export.mjs --purge)
create or replace function wlp_sig_purge_list() returns table(id uuid, signature_path text) language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not wlp_is_center() then raise exception '센터 관리자만 쓸 수 있어요'; end if;
  return query select c.id, c.signature_path from wlp_class_done c where c.signature_purged_at is null and c.class_day < (wlp_kst_today() - interval '24 months')::date;
end $$;
revoke all on function wlp_sig_purge_list() from public, anon;
grant execute on function wlp_sig_purge_list() to authenticated;

create or replace function wlp_sig_purged(p_ids uuid[]) returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null or not wlp_is_center() then raise exception '센터 관리자만 쓸 수 있어요'; end if;
  update wlp_class_done set signature_purged_at = now() where id = any(p_ids) and signature_purged_at is null;
  get diagnostics n = row_count; return n;
end $$;
revoke all on function wlp_sig_purged(uuid[]) from public, anon;
grant execute on function wlp_sig_purged(uuid[]) to authenticated;
