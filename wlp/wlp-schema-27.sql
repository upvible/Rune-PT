-- 워라플 · 27단계: 회원 링크에 '수업 피드백'(세트 후 대화 · 수정 큐잉) 보여 주기
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 선행: wlp-schema-19.sql, wlp-schema-22.sql (mv 칸). 되돌리기: wlp-schema-19.sql 을 다시 실행하면 예전 화면이 돼요.
-- 내보내는 것: 가장 최근 서명 완료 수업에서 '회원에게 보이기'가 켜진 세트의 무게·횟수·대화·큐잉. 링크 주소를 아는 사람은 볼 수 있어요.

create or replace function wlp_member_view(p_token text) returns jsonb language plpgsql security definer set search_path = public as $$
declare pid uuid := wlp__tok_person(p_token); pe wlp_people%rowtype; today date := wlp_kst_today(); nx jsonb; up jsonb; hw jsonb; stf text; rt jsonb; fb jsonb; ls wlp_lessons%rowtype;
begin
  if pid is null then return null; end if;
  select * into pe from wlp_people where id = pid;
  select to_jsonb(s) ->> 'name' into stf from wlp_staff s where s.user_id = pe.owner_id limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'start_min', start_min) order by day, start_min), '[]'::jsonb) into up
    from (select day, start_min from wlp_schedule where staff_id = pe.owner_id and member_name = pe.name and status = '예정' and day >= today order by day, start_min limit 8) q;
  nx := case when jsonb_array_length(up) > 0 then up -> 0 else null end;
  select jsonb_build_object('id', h.id, 'day', (select day from wlp_schedule where id = h.schedule_id), 'items', h.items) into hw
    from wlp_homework h where h.person_id = pid order by h.created_at desc limit 1;
  select jsonb_build_object('day', l.day, 'items', (select coalesce(jsonb_agg(jsonb_build_object('id', s ->> 'id', 'name', nullif(s ->> 'name', ''))), '[]'::jsonb) from jsonb_array_elements(l.slots) s where jsonb_typeof(s) = 'object'))
    into rt from wlp_lessons l where l.person_id = pid and l.status = '완료' and jsonb_typeof(l.slots) = 'array' and jsonb_array_length(l.slots) > 0
    order by l.day desc, l.start_min desc limit 1;
  -- 가장 최근에 서명으로 완료한 수업의 세트 대화·큐잉 중 '보이기'를 켠 것만
  select l.* into ls from wlp_lessons l where l.person_id = pid and l.status = '완료'
    and exists (select 1 from wlp_class_done d where d.schedule_id = l.schedule_id)
    order by l.day desc, l.start_min desc limit 1;
  if ls.id is not null and jsonb_typeof(ls.mv -> 'coach') = 'object' then
    select jsonb_build_object('day', ls.day, 'items', coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'sets', x.sets) order by x.pos, x.name), '[]'::jsonb)) into fb
    from (
      select c.value ->> 'n' as name,
        coalesce((select min(t.ord) from jsonb_array_elements(case when jsonb_typeof(ls.slots) = 'array' then ls.slots else '[]'::jsonb end) with ordinality t(v, ord) where t.v ->> 'id' = c.key), 99) as pos,
        (select jsonb_agg(jsonb_build_object('no', q.ord, 'w', q.v -> 'w', 'r', q.v -> 'r', 'talk', q.v ->> 'talk', 'cue', q.v ->> 'cue', 'after', q.v ->> 'after') order by q.ord)
           from jsonb_array_elements(case when jsonb_typeof(c.value -> 's') = 'array' then c.value -> 's' else '[]'::jsonb end) with ordinality q(v, ord)
          where jsonb_typeof(q.v) = 'object' and coalesce(q.v ->> 'show', 'true') <> 'false') as sets
      from jsonb_each(ls.mv -> 'coach') c
    ) x where x.sets is not null;
  end if;
  return jsonb_build_object('name', pe.name, 'today', today, 'remain', wlp__remain(pid), 'svc', pe.pass_svc,
    'next', nx, 'upcoming', up, 'trainer', stf, 'homework', hw, 'routine', rt, 'feedback', fb);                 -- 이 회원 데이터만. 다른 회원 이름·일정 없음
end $$;
revoke all on function wlp_member_view(text) from public;
grant execute on function wlp_member_view(text) to anon, authenticated;
