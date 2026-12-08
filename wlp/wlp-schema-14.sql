-- ============================================================================
-- wlp-schema-14: 회원 카드의 서비스 잔여 · 회차 시작 번호
-- 선행: wlp-schema-9, 9b, 12. 여러 번 실행해도 안전해요. 기존 데이터는 지우지 않아요.
--
--  1. 칸 추가: pass_svc(서비스 잔여, 화면에 회색 괄호로만 보여요) · seq_base(PT 회차 시작 번호, 기본 0)
--  2. 회차 계산(wlp_recalc_person) 교체: PT 회차 = 완료 순서 + seq_base. 바뀌는 곳은 번호 매기는 한 줄뿐이고 나머지는 9b 와 같아요
--  3. wlp_set_pass_import: 회원 카드의 잔여·서비스·시작 번호를 한 번에 저장하고 회차를 다시 계산 (본인 회원만)
-- seq_base 가 0(비어 있음)이면 지금과 똑같이 1회부터 세요.
-- ============================================================================

-- 1. 칸 추가
alter table wlp_people add column if not exists pass_svc int check (pass_svc is null or pass_svc >= 0);
alter table wlp_people add column if not exists seq_base int not null default 0 check (seq_base >= 0);

-- 2. 회차 계산 교체 (9b 의 함수에서 번호 매기는 한 줄만 달라요)
create or replace function wlp_recalc_person(p_person uuid) returns void language plpgsql security definer set search_path = public as $$
declare
  k text; best_e jsonb := '{}'::jsonb; best_r jsonb := '{}'::jsonb; best_q jsonb := '{}'::jsonb; best_l jsonb := '{}'::jsonb;
  new_e jsonb; new_r jsonb; new_q jsonb; new_l jsonb;
  rx record; st record; prs jsonb; e numeric; has_prior boolean; key text; seen_w boolean; sets_seen jsonb;
  bt text; qk text; lk text; bq numeric; bl numeric; is_better boolean; nm text;
begin
  update wlp_lessons set seq = null where person_id = p_person and status <> '완료' and seq is not null;
  for k in select unnest(array['OT','PT']) loop
    update wlp_lessons l set seq = t.n from (
      select id, row_number() over (order by day, coalesce(start_min,0), id) + (case when k = 'PT' then (select coalesce(seq_base,0) from wlp_people where id = p_person) else 0 end) n from wlp_lessons where person_id = p_person and kind = k and status = '완료'
    ) t where l.id = t.id and l.seq is distinct from t.n;
  end loop;

  for rx in
    select x.id, x.ckey, x.term_id, x.ex_name from wlp_lesson_ex x join wlp_lessons l on l.id = x.lesson_id
    where x.person_id = p_person and l.status not in ('취소','노쇼') and x.ckey is not null
    order by x.day, coalesce(l.start_min,0), l.id, coalesce(x.row_no, x.slot_no)
  loop
    prs := '[]'::jsonb; has_prior := best_e ? rx.ckey; new_e := best_e; new_r := best_r; new_q := best_q; new_l := best_l; sets_seen := '{}'::jsonb;
    select coalesce(t.better, 'high') into bt from wlp_note_terms t where t.id = rx.term_id; bt := coalesce(bt, 'high');
    nm := coalesce(rx.ex_name, '');

    -- kg × 회 세트 (v1 규칙 그대로, 비교 기준만 ckey)
    for st in select * from wlp_lesson_set where ex_row_id = rx.id and done and coalesce(t,'M') <> 'W' and coalesce(w,0) > 0 and coalesce(r,0) >= 1 order by set_no loop
      e := wlp_e1of(st.w, st.r); key := rx.ckey || '|' || st.w::text;
      if has_prior then
        if e > (best_e ->> rx.ckey)::numeric + 0.001 and not (sets_seen ? 'e') then
          prs := prs || jsonb_build_array(jsonb_build_object('type','e1rm','set_no',st.set_no,'w',st.w,'r',st.r,'text','추정 최대 무게 신기록 '||round(e)||'kg'));
          sets_seen := sets_seen || '{"e":1}';
        end if;
        seen_w := best_r ? key;
        if not seen_w then
          if not (sets_seen ? ('n'||st.w::text)) then
            prs := prs || jsonb_build_array(jsonb_build_object('type','new_w','set_no',st.set_no,'w',st.w,'r',st.r,'text','처음 해 본 무게 '||trim_scale(st.w)||'kg'));
            sets_seen := sets_seen || jsonb_build_object('n'||st.w::text, 1);
          end if;
        elsif st.r > (best_r ->> key)::int and not (sets_seen ? ('r'||st.w::text)) then
          prs := prs || jsonb_build_array(jsonb_build_object('type','reps','set_no',st.set_no,'w',st.w,'r',st.r,'text',trim_scale(st.w)||'kg 에서 '||st.r||'회 신기록'));
          sets_seen := sets_seen || jsonb_build_object('r'||st.w::text, 1);
        end if;
      end if;
      if e > coalesce((new_e ->> rx.ckey)::numeric, 0) then new_e := jsonb_set(new_e, array[rx.ckey], to_jsonb(e), true); end if;
      if st.r > coalesce((new_r ->> key)::int, 0) then new_r := jsonb_set(new_r, array[key], to_jsonb(st.r), true); end if;
    end loop;

    -- 그 밖의 단위 세트 (왕복·바퀴·초·글자 부하 …) : 같은 운동·같은 단위끼리만 비교
    for st in select * from wlp_lesson_set where ex_row_id = rx.id and done and coalesce(t,'M') <> 'W' and w is null and coalesce(qty_v,0) > 0 order by set_no loop
      qk := rx.ckey || '|' || coalesce(st.qty_u, '');
      lk := qk || '|' || trim_scale(st.qty_v)::text || '|' || coalesce(st.load_u, '');
      if best_q ? qk then
        bq := (best_q ->> qk)::numeric;
        is_better := case when bt = 'low' then st.qty_v < bq - 0.0001 else st.qty_v > bq + 0.0001 end;
        if is_better and not (sets_seen ? ('q'||qk)) then
          prs := prs || jsonb_build_array(jsonb_build_object('type','qty','set_no',st.set_no,'text',btrim(nm||' '||trim_scale(st.qty_v)||coalesce(st.qty_u,'')||case when bt = 'low' then ' 최고 기록' else ' 신기록' end)));
          sets_seen := sets_seen || jsonb_build_object('q'||qk, 1);
        end if;
      end if;
      if st.load_v is not null and best_l ? lk then
        bl := (best_l ->> lk)::numeric;
        if st.load_v > bl + 0.0001 and not (sets_seen ? ('l'||lk)) then
          prs := prs || jsonb_build_array(jsonb_build_object('type','load','set_no',st.set_no,'text',btrim(nm||' '||trim_scale(st.qty_v)||coalesce(st.qty_u,'')||'에서 부하 '||trim_scale(st.load_v)||coalesce(st.load_u,'')||' 신기록')));
          sets_seen := sets_seen || jsonb_build_object('l'||lk, 1);
        end if;
      end if;
      if not (new_q ? qk) or (case when bt = 'low' then st.qty_v < (new_q ->> qk)::numeric else st.qty_v > (new_q ->> qk)::numeric end) then
        new_q := jsonb_set(new_q, array[qk], to_jsonb(st.qty_v), true);
      end if;
      if st.load_v is not null and (not (new_l ? lk) or st.load_v > (new_l ->> lk)::numeric) then
        new_l := jsonb_set(new_l, array[lk], to_jsonb(st.load_v), true);
      end if;
    end loop;

    best_e := new_e; best_r := new_r; best_q := new_q; best_l := new_l;
    update wlp_lesson_ex set pr = prs where id = rx.id and pr is distinct from prs;
  end loop;

  update wlp_people p set
    usual_slots = coalesce((select jsonb_object_agg(h, n) from (select to_char(start_min/60,'FM00') h, count(*) n from wlp_lessons
                    where person_id = p_person and status = '완료' and start_min is not null and day >= (now() at time zone 'Asia/Seoul')::date - 56 group by 1) a), '{}'::jsonb),
    usual_dows = coalesce((select jsonb_object_agg(d, n) from (select extract(dow from day)::int::text d, count(*) n from wlp_lessons
                    where person_id = p_person and status = '완료' and day >= (now() at time zone 'Asia/Seoul')::date - 56 group by 1) b), '{}'::jsonb)
  where p.id = p_person;
end $$;
revoke all on function wlp_recalc_person(uuid) from public, anon, authenticated;

-- 3. 일괄 저장 (엑셀 가져오기용). p_pass_left/p_pass_svc/p_pass_n 이 null 이면 그 칸은 건드리지 않아요. p_seq_base 가 null 이면 회차는 그대로예요.
create or replace function wlp_set_pass_import(p_person uuid, p_pass_left int, p_pass_n int, p_pass_svc int, p_seq_base int) returns void language plpgsql security definer set search_path = public as $$
begin
  if not wlp_owns_person(p_person) then raise exception '내 회원 카드만 바꿀 수 있어요'; end if;
  if p_pass_left is not null then update wlp_people set pass_left = p_pass_left, pass_n = coalesce(p_pass_n, pass_n), updated_at = now() where id = p_person; end if;
  if p_pass_svc is not null then update wlp_people set pass_svc = p_pass_svc, updated_at = now() where id = p_person; end if;
  if p_seq_base is not null then
    update wlp_people set seq_base = greatest(p_seq_base, 0), updated_at = now() where id = p_person;
    perform wlp_recalc_person(p_person);
  end if;
end $$;
revoke all on function wlp_set_pass_import(uuid, int, int, int, int) from public, anon;
grant execute on function wlp_set_pass_import(uuid, int, int, int, int) to authenticated;
