-- 워라플 수업정산기 · 23단계: 임시회원 서명 먼저 받기 (서명 보관 → 정산 때 회원 연결)
-- 한 번 실행해요(여러 번 실행해도 안전). 새 표는 없고, 칸 1개와 함수 2개가 추가돼요.
-- 선행: wlp-schema-16.sql, wlp-schema-19.sql
--
-- 규칙
--  · 임시회원 수업도 서명을 먼저 받아요. 서명 파일과 수업 일시만 "보관(pending)" 상태로 저장해요.
--  · 보관 상태에서는 수업 기록(wlp_lessons)을 만들지 않아요 → 잔여 횟수는 그대로예요. 화면에서 "잠재"로만 세요.
--  · 정산 때 정식 회원 카드를 고르면 그 순간 정식(done) 수업이 되고 잔여가 줄어요. 같은 수업은 한 번만 연결돼요.

alter table wlp_class_done add column if not exists status text not null default 'done';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'wlp_class_done_status_ck') then
    alter table wlp_class_done add constraint wlp_class_done_status_ck check (status in ('done', 'pending'));
  end if;
end $$;
create index if not exists wlp_class_done_pending_ix on wlp_class_done(staff_id, class_day) where status = 'pending';

-- ============================================================ 1. 임시회원 서명 보관
create or replace function wlp_complete_class_pending(p_schedule bigint, p_person uuid, p_sig_path text, p_device text, p_strokes int, p_ms int, p_hw jsonb default '[]'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, storage as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; pe wlp_people%rowtype; want text; items jsonb;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = p_schedule;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  if sch.kind <> 'PT' then raise exception '정식 PT 수업만 서명으로 완료할 수 있어요'; end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;
  if not pe.temp then raise exception '정식 회원은 바로 완료해 주세요'; end if;
  want := to_char(sch.day, 'YYYY/MM') || '/' || sch.id || '.png';
  if p_sig_path is distinct from want then raise exception '서명 파일 경로가 올바르지 않아요'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'signatures' and name = want) then raise exception '서명 파일이 아직 저장되지 않았어요'; end if;
  if exists (select 1 from wlp_class_done where schedule_id = p_schedule) then raise exception '이미 서명을 받은 수업이에요' using errcode = 'P0409'; end if;

  insert into wlp_class_done(schedule_id, person_id, staff_id, class_day, class_start_min, signature_path, device_id, stroke_count, duration_ms, status)
  values (sch.id, p_person, uid, sch.day, sch.start_min, want, left(p_device, 40), p_strokes, p_ms, 'pending');

  if jsonb_typeof(p_hw) = 'array' and jsonb_array_length(p_hw) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object('text', left(btrim(x), 60), 'done', false)), '[]'::jsonb) into items
      from (select jsonb_array_elements_text(p_hw) as x limit 5) q where btrim(x) <> '';
    if jsonb_array_length(items) > 0 then insert into wlp_homework(person_id, schedule_id, staff_id, items) values (p_person, sch.id, uid, items); end if;
  end if;
  return jsonb_build_object('pending', true);
end $$;
revoke all on function wlp_complete_class_pending(bigint, uuid, text, text, int, int, jsonb) from public, anon;
grant execute on function wlp_complete_class_pending(bigint, uuid, text, text, int, int, jsonb) to authenticated;

-- ============================================================ 2. 정산 때 회원 연결
create or replace function wlp_link_signature(p_schedule bigint, p_person uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); cd wlp_class_done%rowtype; pe wlp_people%rowtype; lid bigint;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into cd from wlp_class_done where schedule_id = p_schedule for update;
  if not found or cd.staff_id <> uid then raise exception '내 서명이 아니에요'; end if;
  if cd.status <> 'pending' then raise exception '이미 연결된 서명이에요' using errcode = 'P0409'; end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;
  if pe.temp then raise exception '정식 이름의 회원 카드를 골라 주세요'; end if;

  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, link_src)
  values (cd.schedule_id, p_person, uid, cd.class_day, cd.class_start_min, 'PT', '완료', 'manual')
  on conflict (schedule_id) do update set person_id = excluded.person_id, status = '완료', updated_at = now()
  returning id into lid;
  update wlp_schedule set status = '완료', updated_at = now(), member_id = coalesce(member_id, pe.member_id) where id = cd.schedule_id;
  update wlp_class_done set person_id = p_person, lesson_id = lid, status = 'done' where schedule_id = cd.schedule_id;
  update wlp_homework set person_id = p_person where schedule_id = cd.schedule_id;
  perform wlp_recalc_person(p_person);
  return jsonb_build_object('lesson_id', lid, 'remain', wlp__remain(p_person));
end $$;
revoke all on function wlp_link_signature(bigint, uuid) from public, anon;
grant execute on function wlp_link_signature(bigint, uuid) to authenticated;

-- ============================================================ 3. 선생님도 내 서명 이미지를 볼 수 있게
-- 지금은 센터 계정만 서명 보관함을 읽어요(wlp_sig_sel). 선생님은 "내가 받은 서명" 파일만 읽도록 정책을 하나 더해요.
-- (보관함은 계속 비공개예요. 앱은 120초짜리 임시 주소로만 열어요. 다른 선생님 서명은 못 읽어요.)
drop policy if exists wlp_sig_sel_own on storage.objects;
create policy wlp_sig_sel_own on storage.objects for select to authenticated
  using (bucket_id = 'signatures' and wlp_is_staff()
         and exists (select 1 from wlp_class_done d where d.signature_path = storage.objects.name and d.staff_id = auth.uid()));
