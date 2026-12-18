-- 워라플 수업정산기 · 25단계: 룬PT 관리자 화면에서 서명받기 (룬PT 수업 항목 ↔ 스케줄 칸 · 회원 카드 연결)
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 선행: wlp-schema-9.sql, wlp-schema-16.sql, wlp-schema-23.sql (24단계와는 무관)
--
-- 룬PT 관리자 화면의 수업 항목(plan_id)으로 스케줄 칸을 찾고, 없으면 만들어요(같은 항목은 한 번만).
-- 회원 카드는 룬PT 회원 id(rune_mid) → 같은 이름의 정식 카드 → 같은 이름의 임시 카드 순서로 찾고, 없으면 임시 카드를 만들어요.
create or replace function wlp_schedule_for_plan(p_plan text, p_day date, p_start int, p_name text, p_mid text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); sid bigint; pe wlp_people%rowtype; nm text := btrim(coalesce(p_name, ''));
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if coalesce(btrim(p_plan), '') = '' or p_day is null or p_start is null then raise exception '수업 정보가 부족해요'; end if;
  if p_start not between 360 and 1410 then raise exception '수업 시각이 범위를 벗어났어요'; end if;
  if nm = '' then raise exception '회원 이름이 비어 있어요'; end if;

  -- 스케줄 칸
  select id into sid from wlp_schedule where staff_id = uid and rune_plan_id = p_plan;
  if sid is null then
    insert into wlp_schedule(staff_id, day, start_min, kind, member_name, status, rune_plan_id)
    values (uid, p_day, p_start, 'PT', nm, '예정', p_plan) on conflict do nothing returning id into sid;
    if sid is null then   -- 같은 시간에 이미 칸이 있으면 같은 이름일 때만 거기에 붙여요
      select id into sid from wlp_schedule where staff_id = uid and day = p_day and start_min = p_start and member_name is not distinct from nm and rune_plan_id is null limit 1;
      if sid is null then raise exception '같은 시간에 다른 이름의 일정이 있어요'; end if;
      update wlp_schedule set rune_plan_id = p_plan where id = sid;
    end if;
  end if;

  -- 회원 카드
  if coalesce(p_mid, '') <> '' then select * into pe from wlp_people where owner_id = uid and rune_mid = p_mid and merged_into is null limit 1; end if;
  if pe.id is null then select * into pe from wlp_people where owner_id = uid and name = nm and merged_into is null order by temp, created_at limit 1; end if;
  if pe.id is null then
    insert into wlp_people(name, kind, owner_id, temp, source, rune_mid) values (nm, 'PT', uid, true, 'rune', nullif(p_mid, '')) returning * into pe;
  end if;
  return jsonb_build_object('schedule_id', sid, 'person_id', pe.id, 'temp', pe.temp);
end $$;
revoke all on function wlp_schedule_for_plan(text, date, int, text, text) from public, anon;
grant execute on function wlp_schedule_for_plan(text, date, int, text, text) to authenticated;

-- ============================================================ 선생님도 내 서명 이미지를 볼 수 있게 (정산 탭 "서명 리스트"의 "서명 보기")
-- 지금은 센터 계정만 서명 보관함을 읽어요(wlp_sig_sel). 선생님은 "내가 받은 서명" 파일만 읽도록 정책을 하나 더해요.
-- (보관함은 계속 비공개예요. 앱은 120초짜리 임시 주소로만 열어요. 다른 선생님 서명은 못 읽어요.)
drop policy if exists wlp_sig_sel_own on storage.objects;
create policy wlp_sig_sel_own on storage.objects for select to authenticated
  using (bucket_id = 'signatures' and wlp_is_staff()
         and exists (select 1 from wlp_class_done d where d.signature_path = storage.objects.name and d.staff_id = auth.uid()));
