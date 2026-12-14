-- 워라플 수업정산기 · 18단계: 노쇼·취소(+보상)와 새 잔여 규칙 (작업지시서 v0.2)
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 전제: wlp-schema-16.sql 이 이미 실행됨.
--
-- 규칙
--   노쇼: 잔여 −1.  취소: 잔여 −1, 선생님이 '보상'을 켜면 서비스권 +1.
--   수업 전날 밤 12시(= 수업 날 00:00 한국시간) 전에 바꾼 노쇼·취소는 차감하지 않고, 보상도 없어요.
--   서비스·OT 수업은 차감하지 않아요.
--   옛 기록(처리 시각이 없는 노쇼·취소)은 전에 하던 대로 차감해요. 옛 '차감 안 함/보너스' 예외도 그대로 지켜요.

alter table wlp_lessons add column if not exists status_set_at timestamptz;          -- 노쇼·취소로 바꾼 시각
alter table wlp_lessons add column if not exists cancel_comp boolean not null default false;   -- 취소 보상(서비스권 +1)

-- 전날 밤 12시 전에 바꿨는지
create or replace function wlp__free(p_day date, p_set timestamptz) returns boolean language sql immutable as $$
  select p_set is not null and p_set < ((p_day::timestamp) at time zone 'Asia/Seoul')
$$;

-- 잔여 계산 (wlp-schema-16 의 것을 교체. 돌려주는 모양은 같고 svc_bonus 가 늘었어요)
create or replace function wlp__remain(p uuid) returns jsonb language plpgsql stable security definer set search_path = public as $$
declare pe wlp_people%rowtype; done_n int; nc int; bn int; sb int; used int; tot int;
begin
  select * into pe from wlp_people where id = p;
  if not found or pe.kind = 'OT' or pe.pass_left is null then return jsonb_build_object('left', null); end if;
  select count(*) into done_n from wlp_lessons where person_id = p and kind = 'PT' and status = '완료';
  done_n := greatest(done_n - coalesce(pe.pass_n, 0), 0);
  select count(*) filter (where a.mode is null and not wlp__free(l.day, l.status_set_at)),
         count(*) filter (where a.mode = 'bonus'),
         count(*) filter (where l.status = '취소' and l.cancel_comp and a.mode is null and not wlp__free(l.day, l.status_set_at))
    into nc, bn, sb
    from wlp_lessons l left join wlp_lesson_adj a on a.schedule_id = l.schedule_id
   where l.person_id = p and l.kind = 'PT' and l.status in ('노쇼','취소') and l.day > coalesce(pe.pass_base_day, '9999-12-31'::date);
  used := done_n + nc; tot := pe.pass_left + bn;
  return jsonb_build_object('left', greatest(tot - used, 0), 'total', tot, 'used', least(used, tot), 'svc_bonus', sb);
end $$;
revoke all on function wlp__remain(uuid) from public, anon, authenticated;

-- 노쇼·취소로 바꾸기 / 예정으로 되돌리기
--  p_status: '노쇼' | '취소' | '예정'(되돌리기).  p_comp: 취소 보상(서비스권 +1)
create or replace function wlp_lesson_mark(p_schedule bigint, p_person uuid, p_status text, p_comp boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sch wlp_schedule%rowtype; pe wlp_people%rowtype; setat timestamptz; comp boolean;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if p_status not in ('노쇼','취소','예정') then raise exception '상태가 올바르지 않아요'; end if;
  select * into sch from wlp_schedule where id = p_schedule;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업이에요'; end if;
  if exists (select 1 from wlp_class_done where schedule_id = p_schedule) then raise exception '서명으로 완료된 수업은 바꿀 수 없어요'; end if;
  setat := case when p_status = '예정' then null else now() end;
  comp  := (p_status = '취소' and coalesce(p_comp, false));
  update wlp_schedule set status = p_status, updated_at = now() where id = sch.id;
  if sch.kind <> 'PT' then return jsonb_build_object('remain', null); end if;   -- OT·서비스는 차감하지 않아서 일정 상태만 바꿔요
  if p_person is null then return jsonb_build_object('remain', null); end if;
  select * into pe from wlp_people where id = p_person;
  if not found or pe.owner_id <> uid or pe.merged_into is not null then raise exception '내 회원 카드가 아니에요'; end if;
  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, status_set_at, cancel_comp, link_src)
  values (sch.id, p_person, uid, sch.day, sch.start_min, 'PT', p_status, setat, comp, 'manual')
  on conflict (schedule_id) do update set person_id = excluded.person_id, status = excluded.status,
        status_set_at = excluded.status_set_at, cancel_comp = excluded.cancel_comp, updated_at = now();
  perform wlp_recalc_person(p_person);
  return jsonb_build_object('remain', wlp__remain(p_person));
end $$;
revoke all on function wlp_lesson_mark(bigint, uuid, text, boolean) from public, anon;
grant execute on function wlp_lesson_mark(bigint, uuid, text, boolean) to authenticated;
