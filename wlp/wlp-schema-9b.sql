-- ============================================================================
-- WLP 패치 9b (v2) : 프리 노트 · 노트 전환 · 이전 수업 하이라이트 · 내 운동 이름
-- 먼저 wlp-schema-9.sql 이 실행돼 있어야 해요. 이 파일은 두 번 실행해도 안전해요.
--
--  1. 칸 추가 (회원·수업·운동·세트)         5. 수업일지 저장 (wlp_lesson_save 교체)
--  2. 내 운동 이름·단위 표 (wlp_note_terms)   6. 이전 수업 하이라이트
--  3. 도우미 함수 (이름 정리·줄 바꾸기)       7. 이름 묶기·연결 함수
--  4. 풀어 쓰기·PR 다시 계산 (교체)           8. 조회·통계 (교체) + 기존 수업 note 채우기
--
-- 바뀌는 기존 함수: wlp_lesson_explode, wlp_recalc_person, wlp_lesson_save, wlp_person_progress,
--                   wlp_stats_lessons, wlp_stats_rows  (반환 형태는 그대로, 값만 더해요)
-- 룬PT 표는 건드리지 않아요. 모든 이름은 wlp_ 로 시작해요.
-- ============================================================================

-- ============================================================ 1. 칸 추가
alter table wlp_people add column if not exists note_mode text;           -- 이 회원 기본 노트 (마지막으로 쓴 것)
alter table wlp_people drop constraint if exists wlp_people_note_mode_chk;
alter table wlp_people add constraint wlp_people_note_mode_chk check (note_mode in ('classic','free'));
alter table wlp_people drop constraint if exists wlp_people_source_check;
alter table wlp_people add constraint wlp_people_source_check check (source in ('schedule','rune','manual','ticket'));

alter table wlp_lessons add column if not exists note jsonb;                              -- {v:2, mode:'classic'|'free', rows:[…]}
alter table wlp_lessons add column if not exists stars jsonb not null default '[]'::jsonb; -- ☆ 찍은 곳 [{row_id,set_no,field}]
alter table wlp_lessons add column if not exists hw_check text;                           -- 지난 과제 확인: '했어요' | '못 했어요'
alter table wlp_lessons drop constraint if exists wlp_lessons_hw_check_chk;
alter table wlp_lessons add constraint wlp_lessons_hw_check_chk check (hw_check in ('했어요','못 했어요'));

alter table wlp_lesson_ex alter column ex_id drop not null;     -- 프리 노트는 목록에 없는 운동도 적어요
alter table wlp_lesson_ex alter column slot_no drop not null;
alter table wlp_lesson_ex add column if not exists row_no int;
alter table wlp_lesson_ex add column if not exists row_id text;        -- note.rows 의 줄 번호 (☆·하이라이트 연결용)
alter table wlp_lesson_ex add column if not exists name_key text;      -- 묶기까지 적용한 비교용 이름
alter table wlp_lesson_ex add column if not exists term_id bigint;     -- wlp_note_terms (묶음의 대표 이름)
alter table wlp_lesson_ex add column if not exists ckey text;          -- 비교 기준: 목록 운동 id, 없으면 'n:'||name_key
alter table wlp_lesson_ex add column if not exists src text;
alter table wlp_lesson_ex drop constraint if exists wlp_lesson_ex_src_chk;
alter table wlp_lesson_ex add constraint wlp_lesson_ex_src_chk check (src in ('classic','free'));
alter table wlp_lesson_ex add column if not exists load_unit text, add column if not exists qty_unit text;
alter table wlp_lesson_ex add column if not exists top_load numeric, add column if not exists top_qty numeric,
  add column if not exists min_qty numeric, add column if not exists total_qty numeric, add column if not exists load_text text;
alter table wlp_lesson_ex add column if not exists starred boolean not null default false;

alter table wlp_lesson_set add column if not exists load_v numeric, add column if not exists load_u text, add column if not exists load_txt text,
  add column if not exists qty_v numeric, add column if not exists qty_u text;     -- w·r 은 kg×회일 때만 채워요

create index if not exists wlp_lesson_ex_person_ckey_ix on wlp_lesson_ex(person_id, ckey, day);
create index if not exists wlp_lesson_ex_person_name_ix on wlp_lesson_ex(person_id, name_key, qty_unit, day);
create index if not exists wlp_lesson_ex_staff_key_ix on wlp_lesson_ex(staff_id, name_key);

-- ============================================================ 2. 내 운동 이름 · 내 단위
create table if not exists wlp_note_terms (
  id bigserial primary key,
  staff_id uuid,                                              -- null = 센터 공용 (이번엔 화면 없음)
  kind text not null check (kind in ('ex','unit')),
  text text not null,                                         -- 처음 적은 글자 그대로
  key text not null,                                          -- 띄어쓰기·대소문자 뺀 비교용
  ex_id text,                                                 -- 목록 운동 연결
  merged_into bigint,                                         -- 같은 운동으로 묶기 (대표 이름의 id, 한 단계만)
  better text not null default 'high' check (better in ('high','low')),
  uses int not null default 0, last_used timestamptz, hidden boolean not null default false,
  unique (staff_id, kind, key)
);
create unique index if not exists wlp_note_terms_shared_uq on wlp_note_terms(kind, key) where staff_id is null;
alter table wlp_note_terms enable row level security;
drop policy if exists wlp_note_terms_sel on wlp_note_terms;
create policy wlp_note_terms_sel on wlp_note_terms for select using (staff_id = auth.uid() or staff_id is null or wlp_is_center());
revoke insert, update, delete on wlp_note_terms from anon, authenticated;     -- 쓰기는 서버 함수로만

-- ============================================================ 3. 도우미 함수
create or replace function wlp_num(t text) returns numeric language plpgsql immutable as $$
begin return nullif(btrim(t), '')::numeric; exception when others then return null; end $$;

create or replace function wlp_name_key(t text) returns text language sql immutable as $$
  select lower(regexp_replace(coalesce(t, ''), '\s+', '', 'g'))
$$;

-- 세트 한 줄 글자: 20kg×10회 / 빨강×15회 / 3왕복
create or replace function wlp_set_brief(s jsonb) returns text language sql stable as $$
  select concat_ws('×',
    case when jsonb_typeof(s -> 'load') = 'object' then coalesce(nullif(s -> 'load' ->> 'txt', ''), nullif(concat(trim_scale(wlp_num(s -> 'load' ->> 'v')), s -> 'load' ->> 'u'), '')) end,
    case when jsonb_typeof(s -> 'qty') = 'object' then nullif(concat(trim_scale(wlp_num(s -> 'qty' ->> 'v')), s -> 'qty' ->> 'u'), '') end)
$$;
create or replace function wlp_row_brief(r jsonb) returns text language sql stable as $$
  select concat_ws(' ', coalesce(nullif(r ->> 'name', ''), r ->> 'ex_id'),
    (select string_agg(wlp_set_brief(s), ' · ' order by o) from (select s, o from jsonb_array_elements(coalesce(r -> 'sets', '[]'::jsonb)) with ordinality q(s, o) limit 6) z))
$$;

-- 이 줄이 클래식 운동 칸에 들어갈 수 있나: 목록 운동 + (kg 또는 lb) 부하 + 회 단위
create or replace function wlp_row_classic(r jsonb) returns boolean language sql immutable as $$
  select r ->> 'type' = 'ex' and coalesce(r ->> 'ex_id', '') <> '' and not exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(r -> 'sets') = 'array' then r -> 'sets' else '[]'::jsonb end) s
    where (jsonb_typeof(s -> 'load') = 'object' and (coalesce(s -> 'load' ->> 'txt', '') <> '' or coalesce(s -> 'load' ->> 'u', 'kg') not in ('kg','lb')))
       or (jsonb_typeof(s -> 'qty') = 'object' and coalesce(s -> 'qty' ->> 'u', '회') <> '회'))
$$;

-- v1 slots(운동 6칸) → note.rows (줄 번호는 r_s1, r_s2 … 로 고정)
create or replace function wlp_slots_to_rows(slots jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(r order by ord), '[]'::jsonb) from (
    select ord, jsonb_build_object('id', 'r_s' || ord, 'type', 'ex', 'name', nullif(x ->> 'name', ''), 'ex_id', x ->> 'id',
      'sets', coalesce((select jsonb_agg(jsonb_build_object('t', coalesce(s ->> 't', 'M'),
          'load', case when wlp_num(s ->> 'w') is not null then jsonb_build_object('v', wlp_num(s ->> 'w'), 'u', 'kg') end,
          'qty', case when wlp_num(s ->> 'r') is not null then jsonb_build_object('v', wlp_num(s ->> 'r'), 'u', '회') end,
          'done', coalesce((s ->> 'done')::boolean, false), 'rpe', s -> 'rpe', 'vas', s -> 'vas', 'ghost', false) order by so)
        from jsonb_array_elements(case when jsonb_typeof(x -> 'sets') = 'array' then x -> 'sets' else '[]'::jsonb end) with ordinality q(s, so)), '[]'::jsonb),
      'feel', x -> 'feel', 'pd', x -> 'pd', 'se', x -> 'se') r
    from jsonb_array_elements(case when jsonb_typeof(slots) = 'array' then slots else '[]'::jsonb end) with ordinality t(x, ord)
    where jsonb_typeof(x) = 'object' and coalesce(x ->> 'id', '') <> ''
  ) z
$$;

-- note.rows → v1 slots (클래식으로 들어가는 줄만, 최대 6칸. lb 는 kg 로 바꿔 둠) — 예전 화면·호환용
create or replace function wlp_rows_to_slots(rws jsonb) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(sl order by ord), '[]'::jsonb) from (
    select ord, jsonb_build_object('id', r ->> 'ex_id', 'name', nullif(r ->> 'name', ''), 'feel', r -> 'feel', 'pd', r -> 'pd', 'se', r -> 'se',
      'sets', coalesce((select jsonb_agg(jsonb_build_object('t', coalesce(s ->> 't', 'M'),
          'w', case when wlp_num(s -> 'load' ->> 'v') is not null then round(case when s -> 'load' ->> 'u' = 'lb' then wlp_num(s -> 'load' ->> 'v') * 0.45359237 else wlp_num(s -> 'load' ->> 'v') end, 2) end,
          'r', wlp_num(s -> 'qty' ->> 'v'), 'done', coalesce((s ->> 'done')::boolean, false), 'rpe', s -> 'rpe', 'vas', s -> 'vas') order by so)
        from jsonb_array_elements(coalesce(r -> 'sets', '[]'::jsonb)) with ordinality q(s, so)), '[]'::jsonb)) sl
    from jsonb_array_elements(case when jsonb_typeof(rws) = 'array' then rws else '[]'::jsonb end) with ordinality t(r, ord)
    where wlp_row_classic(r) order by ord limit 6
  ) z
$$;

-- ============================================================ 4. 풀어 쓰기 · 회차·PR 다시 계산 (교체)
-- note.rows(없으면 slots) → wlp_lesson_ex / wlp_lesson_set. 저장 함수·가져오기·묶기 바꾼 뒤에 같이 써요
create or replace function wlp_lesson_explode(lid bigint) returns void language plpgsql security definer set search_path = public as $$
declare
  les wlp_lessons%rowtype; rws jsonb; r jsonb; s jsonb; i int; j int; exid bigint; pid uuid; uid uuid;
  nm text; ex0 text; ex_eff text; tid bigint; tmerge bigint; root wlp_note_terms%rowtype; nkey text; ck text;
  n_done int; vol numeric; tw numeric; tr int; e numeric; sum_rpe numeric; cnt_rpe int; mvas int;
  lv numeric; lu text; ltx text; qv numeric; qu text; kgb boolean; w numeric; rr int; d boolean; tt text; rpe_v numeric; vas_v int;
  t_load numeric; t_qty numeric; m_qty numeric; s_qty numeric; l_txt text; lcnt jsonb; qcnt jsonb; lmode text; qmode text; star boolean; nsets int;
begin
  select * into les from wlp_lessons where id = lid; if not found then return; end if;
  pid := les.person_id; uid := les.staff_id;
  rws := case when jsonb_typeof(les.note -> 'rows') = 'array' then les.note -> 'rows' else wlp_slots_to_rows(les.slots) end;
  delete from wlp_lesson_ex where lesson_id = lid;     -- 세트는 cascade
  for i in 0 .. jsonb_array_length(rws) - 1 loop
    r := rws -> i;
    continue when jsonb_typeof(r) <> 'object' or coalesce(r ->> 'type', 'ex') <> 'ex';
    nm := nullif(btrim(coalesce(r ->> 'name', '')), ''); ex0 := nullif(r ->> 'ex_id', '');
    continue when nm is null and ex0 is null;

    -- 이름 → 내 운동 이름 표에 올리고, 같은 운동으로 묶여 있으면 대표 이름으로
    tid := null; nkey := null; ex_eff := ex0;
    if nm is not null then
      insert into wlp_note_terms(staff_id, kind, text, key, last_used) values (uid, 'ex', nm, wlp_name_key(nm), now())
      on conflict (staff_id, kind, key) do update set last_used = now()
      returning id, merged_into into tid, tmerge;
      select * into root from wlp_note_terms where id = coalesce(tmerge, tid);
      tid := root.id; nkey := root.key; ex_eff := coalesce(ex0, root.ex_id);
    end if;
    ck := coalesce(ex_eff, 'n:' || nkey);

    star := exists (select 1 from jsonb_array_elements(coalesce(les.stars, '[]'::jsonb)) st where st ->> 'row_id' = r ->> 'id');
    insert into wlp_lesson_ex(lesson_id, person_id, staff_id, day, slot_no, row_no, row_id, ex_id, ex_name, name_key, term_id, ckey, src, feel, pd, se, starred)
    values (lid, pid, uid, les.day, i + 1, i + 1, r ->> 'id', ex_eff, nm, nkey, tid, ck, coalesce(les.note ->> 'mode', 'classic'),
            case when r ->> 'feel' in ('좋아요','무난해요','꺼려져요') then r ->> 'feel' end, wlp_num(r ->> 'pd')::int, wlp_num(r ->> 'se')::int, star)
    returning id into exid;

    n_done := 0; vol := 0; tw := null; tr := null; e := 0; sum_rpe := 0; cnt_rpe := 0; mvas := null;
    t_load := null; t_qty := null; m_qty := null; s_qty := null; l_txt := null; lcnt := '{}'::jsonb; qcnt := '{}'::jsonb;
    nsets := case when jsonb_typeof(r -> 'sets') = 'array' then jsonb_array_length(r -> 'sets') else 0 end;
    for j in 0 .. nsets - 1 loop
      s := r -> 'sets' -> j;
      lv := wlp_num(s -> 'load' ->> 'v'); lu := nullif(btrim(coalesce(s -> 'load' ->> 'u', '')), ''); ltx := nullif(btrim(coalesce(s -> 'load' ->> 'txt', '')), '');
      qv := wlp_num(s -> 'qty' ->> 'v'); qu := nullif(btrim(coalesce(s -> 'qty' ->> 'u', '')), '');
      if lv is not null then lu := coalesce(lu, 'kg'); end if;
      if qv is not null then qu := coalesce(qu, '회'); end if;
      kgb := coalesce(lv, 0) > 0 and lu in ('kg','lb') and qu = '회' and coalesce(qv, 0) >= 1;
      w := case when kgb then round(case when lu = 'lb' then lv * 0.45359237 else lv end, 2) end;
      rr := case when qu = '회' and coalesce(qv, 0) >= 1 then round(qv)::int end;
      d := coalesce(s ->> 'done', 'false') = 'true'; tt := case when s ->> 't' in ('W','M','F') then s ->> 't' else 'M' end;
      rpe_v := wlp_num(s ->> 'rpe'); vas_v := wlp_num(s ->> 'vas')::int;
      insert into wlp_lesson_set(lesson_id, ex_row_id, person_id, staff_id, day, set_no, t, w, r, done, rpe, vas, load_v, load_u, load_txt, qty_v, qty_u)
      values (lid, exid, pid, uid, les.day, j + 1, tt, w, rr, d, rpe_v, vas_v, lv, lu, ltx, qv, qu);
      if lu is not null then lcnt := jsonb_set(lcnt, array[lu], to_jsonb(coalesce((lcnt ->> lu)::int, 0) + 1), true); end if;
      if qu is not null then qcnt := jsonb_set(qcnt, array[qu], to_jsonb(coalesce((qcnt ->> qu)::int, 0) + 1), true); end if;
      if d then
        n_done := n_done + 1;
        if tt <> 'W' then   -- 준비 세트는 볼륨·최고 무게·추정 최대·양에서 뺌
          if kgb then
            vol := vol + w * rr;
            if w > coalesce(tw, -1) or (w = tw and rr > coalesce(tr, 0)) then tw := w; tr := rr; end if;
            e := greatest(e, wlp_e1of(w, rr));
          else
            if qv is not null then
              t_qty := greatest(coalesce(t_qty, qv), qv); m_qty := least(coalesce(m_qty, qv), qv); s_qty := coalesce(s_qty, 0) + qv;
            end if;
            if lv is not null then t_load := greatest(coalesce(t_load, lv), lv); end if;
            l_txt := coalesce(ltx, l_txt);
          end if;
        end if;
        if rpe_v is not null then sum_rpe := sum_rpe + rpe_v; cnt_rpe := cnt_rpe + 1; end if;
      end if;
      if vas_v is not null and (mvas is null or vas_v > mvas) then mvas := vas_v; end if;
    end loop;
    select key into lmode from jsonb_each_text(lcnt) order by value::int desc, key limit 1;
    select key into qmode from jsonb_each_text(qcnt) order by value::int desc, key limit 1;
    update wlp_lesson_ex set sets_done = n_done, volume = vol, top_w = tw, top_r = tr, e1rm = nullif(e, 0),
      avg_rpe = case when cnt_rpe > 0 then round(sum_rpe / cnt_rpe, 2) end, max_vas = mvas, zone = wlp_zone(pd, se, mvas),
      load_unit = lmode, qty_unit = qmode, top_load = t_load, top_qty = t_qty, min_qty = m_qty, total_qty = s_qty, load_text = l_txt
    where id = exid;
  end loop;

  -- 내 단위 표에 올리고, 이름·단위를 몇 번 썼는지 다시 셈 (자동 저장이 잦아도 수가 부풀지 않게 '수업 수'로 셈)
  insert into wlp_note_terms(staff_id, kind, text, key, last_used)
  select uid, 'unit', u, lower(regexp_replace(u, '\s+', '', 'g')), now()
  from (select load_u u from wlp_lesson_set where lesson_id = lid union select qty_u from wlp_lesson_set where lesson_id = lid) q where u is not null
  on conflict (staff_id, kind, key) do update set last_used = now();
  update wlp_note_terms t set uses = (select count(distinct x.lesson_id) from wlp_lesson_ex x where x.staff_id = uid and x.sets_done > 0 and wlp_name_key(x.ex_name) = t.key)
  where t.staff_id = uid and t.kind = 'ex' and t.key in (select wlp_name_key(ex_name) from wlp_lesson_ex where lesson_id = lid and ex_name is not null);
  update wlp_note_terms t set uses = (select count(distinct st.lesson_id) from wlp_lesson_set st where st.staff_id = uid and st.done and (lower(regexp_replace(coalesce(st.load_u, ''), '\s+', '', 'g')) = t.key or lower(regexp_replace(coalesce(st.qty_u, ''), '\s+', '', 'g')) = t.key))
  where t.staff_id = uid and t.kind = 'unit' and t.key in (select lower(regexp_replace(u, '\s+', '', 'g')) from (select load_u u from wlp_lesson_set where lesson_id = lid union select qty_u from wlp_lesson_set where lesson_id = lid) q where u is not null);
end $$;
revoke all on function wlp_lesson_explode(bigint) from public, anon, authenticated;

-- 회차(seq) · PR · 평소 시간대 다시 계산
-- PR: ① 추정 최대 무게 ② 같은 무게에서 횟수 ③ 처음 해 본 무게 (kg×회) / ④ 같은 단위에서 양 신기록 ⑤ 같은 양에서 부하 신기록 (그 밖의 단위)
-- 처음 기록한 운동은 기준선만 만들고 PR 없음. 준비 세트(W)는 뺌. 낮을수록 좋은 운동은 ④ 가 '더 작을 때'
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
      select id, row_number() over (order by day, coalesce(start_min,0), id) n from wlp_lessons where person_id = p_person and kind = k and status = '완료'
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

-- ============================================================ 5. 수업일지 저장 (교체: 반환 형태는 그대로, 키만 더함)
-- p_lesson: {schedule_id, person_id, kind?, status?, memo, hw, goal, special, link_src,
--            note:{mode, rows:[…]} (v2)  또는  slots:[…] (v1 화면),  stars?, hw_check?}
-- v1 화면(slots 만 보냄)이 저장해도 프리 노트로 적은 줄은 지우지 않고 그대로 남겨 둬요.
create or replace function wlp_lesson_save(p_lesson jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); sch wlp_schedule%rowtype; lid bigint; pid uuid; oldp uuid; kd text; stt text; prev wlp_lessons%rowtype;
  rws jsonb; slots jsonb; mode text; note jsonb; stars jsonb; hwc text; r jsonb; out jsonb;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = (p_lesson ->> 'schedule_id')::bigint;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업일지는 쓸 수 없어요'; end if;
  pid := (p_lesson ->> 'person_id')::uuid;
  if not exists (select 1 from wlp_people where id = pid) then raise exception '회원 카드를 찾을 수 없어요'; end if;
  kd := coalesce(p_lesson ->> 'kind', case when sch.kind in ('OT1','OT2') then 'OT' else 'PT' end);
  if kd not in ('OT','PT') then raise exception 'kind 가 올바르지 않아요'; end if;
  stt := coalesce(p_lesson ->> 'status', sch.status);
  if stt not in ('예정','완료','노쇼','취소') then raise exception '상태가 올바르지 않아요'; end if;
  select * into prev from wlp_lessons where schedule_id = sch.id;

  if jsonb_typeof(p_lesson -> 'note' -> 'rows') = 'array' then          -- v2 화면: 줄 전체를 보냄
    rws := p_lesson -> 'note' -> 'rows';
    mode := case when p_lesson -> 'note' ->> 'mode' = 'free' then 'free' else 'classic' end;
  else                                                                    -- v1 화면: 운동 6칸만 보냄 → 클래식 줄로 바꾸고, 클래식에 안 들어가는 기존 줄은 그대로 보존
    slots := coalesce(p_lesson -> 'slots', '[]'::jsonb);
    if jsonb_typeof(slots) <> 'array' or jsonb_array_length(slots) > 6 then raise exception '운동 칸은 6개까지예요'; end if;
    mode := coalesce(prev.note ->> 'mode', 'classic');
    rws := wlp_slots_to_rows(slots) || coalesce((select jsonb_agg(x) from jsonb_array_elements(coalesce(prev.note -> 'rows', '[]'::jsonb)) x where not wlp_row_classic(x)), '[]'::jsonb);
  end if;
  if jsonb_array_length(rws) > 40 then raise exception '줄은 40개까지예요'; end if;
  for r in select jsonb_array_elements(rws) loop
    if jsonb_typeof(r -> 'sets') = 'array' and jsonb_array_length(r -> 'sets') > 20 then raise exception '한 줄에 세트는 20개까지예요'; end if;
  end loop;
  note := jsonb_build_object('v', 2, 'mode', mode, 'rows', rws);
  slots := wlp_rows_to_slots(rws);
  stars := case when p_lesson ? 'stars' and jsonb_typeof(p_lesson -> 'stars') = 'array' then p_lesson -> 'stars' else coalesce(prev.stars, '[]'::jsonb) end;
  hwc := case when p_lesson ? 'hw_check' then nullif(p_lesson ->> 'hw_check', '') else prev.hw_check end;
  if hwc is not null and hwc not in ('했어요','못 했어요') then raise exception '과제 확인 값이 올바르지 않아요'; end if;

  if stt <> sch.status then update wlp_schedule set status = stt, updated_at = now() where id = sch.id; end if;
  oldp := prev.person_id;
  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, memo, hw, goal, special, slots, note, stars, hw_check, link_src)
  values (sch.id, pid, uid, sch.day, sch.start_min, kd, stt, p_lesson ->> 'memo', p_lesson ->> 'hw', p_lesson ->> 'goal', p_lesson ->> 'special', slots, note, stars, hwc, p_lesson ->> 'link_src')
  on conflict (schedule_id) do update set person_id = excluded.person_id, day = excluded.day, start_min = excluded.start_min, kind = excluded.kind,
    status = excluded.status, memo = excluded.memo, hw = excluded.hw, goal = excluded.goal, special = excluded.special, slots = excluded.slots,
    note = excluded.note, stars = excluded.stars, hw_check = excluded.hw_check, link_src = excluded.link_src, updated_at = now()
  returning id into lid;
  update wlp_schedule set member_id = coalesce(member_id, (select member_id from wlp_people where id = pid)) where id = sch.id;
  update wlp_people set note_mode = mode, updated_at = now() where id = pid and note_mode is distinct from mode;

  perform wlp_lesson_explode(lid);
  perform wlp_recalc_person(pid);
  if oldp is not null and oldp <> pid then perform wlp_recalc_person(oldp); end if;
  select jsonb_build_object('id', l.id, 'seq', l.seq, 'kind', l.kind, 'status', l.status,
    'prs', coalesce((select jsonb_agg(jsonb_build_object('slot_no', coalesce(x2.row_no, x2.slot_no), 'row_id', x2.row_id, 'ex_id', x2.ex_id, 'pr', x2.pr)) from wlp_lesson_ex x2 where x2.lesson_id = l.id and jsonb_array_length(x2.pr) > 0), '[]'::jsonb))
    into out from wlp_lessons l where l.id = lid;
  return out;
end $$;

-- ============================================================ 6. 이전 수업 하이라이트
-- p_before(이 시각 이전 수업만) 기준으로 지난 p_n 회(1~3)에서 자동으로 뽑아요. 새로 적을 것은 없고 ☆ 찍은 것만 더해요.
-- 돌려주는 값: {first, n, lessons:[…], warn(⚠ 개수), items:[{k, text, day, lesson_id, ex?}…], stage?}
--   k 순서: warn → star → goal → hw → pr → feel → flow  (화면은 앞에서부터 6줄)
create or replace function wlp_lesson_highlights(p_person uuid, p_before timestamptz, p_n int default 1) returns jsonb language plpgsql stable as $$
declare
  n int := least(greatest(coalesce(p_n, 1), 1), 3);
  ids bigint[]; ids2 bigint[]; items jsonb := '[]'::jsonb; warn int := 0; l record; x record; fx record; rw jsonb; s jsonb;
  txt text; cc int; gap int; vs numeric[]; len int; va numeric; vb numeric; vc numeric; kk int; lastday date; ex jsonb;
begin
  select array_agg(id order by day desc, st desc, id desc) into ids from (
    select id, day, coalesce(start_min, 0) st from wlp_lessons
    where person_id = p_person and status not in ('취소','노쇼')
      and ((day + make_interval(mins => coalesce(start_min, 0))) at time zone 'Asia/Seoul') < p_before
      and (jsonb_array_length(coalesce(note -> 'rows', '[]'::jsonb)) > 0 or coalesce(memo,'') <> '' or coalesce(hw,'') <> '' or coalesce(goal,'') <> '' or coalesce(special,'') <> '')
    order by day desc, coalesce(start_min, 0) desc, id desc limit 4) q;
  if ids is null then
    return jsonb_build_object('first', true, 'n', 0, 'warn', 0, 'items', '[]'::jsonb, 'lessons', '[]'::jsonb,
      'stage', (select c.judged_stage::text from wlp_people p join wlp_ot_cases c on c.id = p.ot_case_id where p.id = p_person));
  end if;
  ids2 := ids[1:n];

  -- ⚠ 2회 연속 통증 (지난 두 수업 모두 통증 4 이상)
  select count(*) into cc from unnest(ids[1:2]) as u(id) where exists (select 1 from wlp_lesson_ex e where e.lesson_id = u.id and e.max_vas >= 4);
  if coalesce(array_length(ids, 1), 0) >= 2 and cc = 2 then
    items := items || jsonb_build_array(jsonb_build_object('k', 'warn', 'text', '2회 연속 통증 4 이상', 'lesson_id', ids[1])); warn := warn + 1;
  end if;
  -- ⚠ 통증 4 이상 운동
  for x in select e.row_id, e.ex_name, e.ex_id, e.max_vas, l2.day, l2.id lid from wlp_lesson_ex e join wlp_lessons l2 on l2.id = e.lesson_id
           where l2.id = any(ids2) and e.max_vas >= 4 order by l2.day desc, coalesce(e.row_no, e.slot_no) loop
    items := items || jsonb_build_array(jsonb_build_object('k', 'warn', 'text', '통증 ' || x.max_vas || ' · ' || coalesce(x.ex_name, '운동'), 'day', x.day, 'lesson_id', x.lid,
      'ex', jsonb_build_object('row_id', x.row_id, 'name', x.ex_name, 'ex_id', x.ex_id))); warn := warn + 1;
  end loop;
  -- ⚠ 특이사항
  for l in select id, day, special from wlp_lessons where id = any(ids2) and coalesce(special, '') <> '' order by day desc, coalesce(start_min, 0) desc, id desc loop
    items := items || jsonb_build_array(jsonb_build_object('k', 'warn', 'text', '특이사항 · ' || l.special, 'day', l.day, 'lesson_id', l.id)); warn := warn + 1;
  end loop;

  -- ☆ 지난번에 찍어 둔 것
  for l in select * from wlp_lessons where id = any(ids2) order by day desc, coalesce(start_min, 0) desc, id desc loop
    for s in select jsonb_array_elements(coalesce(l.stars, '[]'::jsonb)) loop
      rw := null; txt := null; ex := null;
      select r into rw from jsonb_array_elements(coalesce(l.note -> 'rows', '[]'::jsonb)) r where r ->> 'id' = s ->> 'row_id' limit 1;
      if coalesce(s ->> 'field', '') <> '' then
        txt := case s ->> 'field' when 'memo' then '메모 · ' || l.memo when 'hw' then '과제 · ' || l.hw when 'goal' then '다음 목표 · ' || l.goal when 'special' then '특이사항 · ' || l.special end;
      elsif rw is null then continue;
      elsif coalesce(s ->> 'set_no', '') ~ '^\d+$' then
        txt := concat_ws(' ', coalesce(nullif(rw ->> 'name', ''), rw ->> 'text'), (s ->> 'set_no') || '세트', wlp_set_brief(rw -> 'sets' -> ((s ->> 'set_no')::int - 1)));
      elsif rw ->> 'type' = 'text' then txt := rw ->> 'text';
      else txt := wlp_row_brief(rw); end if;
      if txt is null then continue; end if;
      if rw is not null and rw ->> 'type' = 'ex' then ex := jsonb_build_object('row_id', rw ->> 'id', 'name', rw ->> 'name', 'ex_id', rw ->> 'ex_id'); end if;
      items := items || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('k', 'star', 'text', txt, 'day', l.day, 'lesson_id', l.id, 'ex', ex)));
    end loop;
  end loop;

  -- 🎯 다음 목표 · 📝 과제
  for l in select id, day, goal from wlp_lessons where id = any(ids2) and coalesce(goal, '') <> '' order by day desc, coalesce(start_min, 0) desc, id desc loop
    items := items || jsonb_build_array(jsonb_build_object('k', 'goal', 'text', l.goal, 'day', l.day, 'lesson_id', l.id));
  end loop;
  for l in select id, day, hw from wlp_lessons where id = any(ids2) and coalesce(hw, '') <> '' order by day desc, coalesce(start_min, 0) desc, id desc loop
    items := items || jsonb_build_array(jsonb_build_object('k', 'hw', 'text', l.hw, 'day', l.day, 'lesson_id', l.id));
  end loop;

  -- 🏆 PR
  for x in select e.ex_name, e.pr, l2.day, l2.id lid from wlp_lesson_ex e join wlp_lessons l2 on l2.id = e.lesson_id
           where l2.id = any(ids2) and jsonb_array_length(e.pr) > 0 order by l2.day desc, coalesce(e.row_no, e.slot_no) loop
    for s in select jsonb_array_elements(x.pr) loop
      items := items || jsonb_build_array(jsonb_build_object('k', 'pr', 'day', x.day, 'lesson_id', x.lid,
        'text', case when s ->> 'type' in ('qty', 'load') then s ->> 'text' else concat_ws(' ', x.ex_name, s ->> 'text') end));
    end loop;
  end loop;

  -- 느낌: 꺼려져요(오늘 바꿀지 고려) · 좋아요
  select string_agg(distinct coalesce(e.ex_name, e.ex_id), ', ') into txt from wlp_lesson_ex e where e.lesson_id = any(ids2) and e.feel = '꺼려져요';
  if txt is not null then items := items || jsonb_build_array(jsonb_build_object('k', 'feel', 'feel', '꺼려져요', 'text', '꺼려져요 · ' || txt)); end if;
  select string_agg(distinct coalesce(e.ex_name, e.ex_id), ', ') into txt from wlp_lesson_ex e where e.lesson_id = any(ids2) and e.feel = '좋아요';
  if txt is not null then items := items || jsonb_build_array(jsonb_build_object('k', 'feel', 'feel', '좋아요', 'text', '좋아요 · ' || txt)); end if;

  -- 흐름 (최근 3~4회, 같은 운동·같은 단위): 정체 · 상승 · 출석 공백
  for fx in
    select q.ckey, max(q.nm) nm, array_agg(q.v order by q.rn desc) vs, max(q.u) u, bool_or(q.low) low
    from (
      select x2.ckey, max(x2.ex_name) nm, o.rn,
        coalesce(max(x2.top_w), case when bool_or(coalesce(t.better, 'high') = 'low') then min(x2.min_qty) else max(x2.top_qty) end) v,
        case when max(x2.top_w) is not null then 'kg' else max(x2.qty_unit) end u,
        bool_or(coalesce(t.better, 'high') = 'low') low
      from (select id, row_number() over (order by day desc, coalesce(start_min, 0) desc, id desc) rn from wlp_lessons where id = any(ids)) o
      join wlp_lesson_ex x2 on x2.lesson_id = o.id and x2.sets_done > 0
      left join wlp_note_terms t on t.id = x2.term_id
      group by x2.ckey, o.rn) q
    where q.v is not null group by q.ckey having bool_or(q.rn = 1) and count(*) >= 3
  loop
    vs := fx.vs; len := array_length(vs, 1); vc := vs[len]; vb := vs[len - 1]; va := vs[len - 2];
    if abs(vc - vb) < 0.001 and abs(vb - va) < 0.001 then
      kk := 3; if len >= 4 and abs(vs[len - 3] - va) < 0.001 then kk := 4; end if;
      items := items || jsonb_build_array(jsonb_build_object('k', 'flow', 'text', coalesce(fx.nm, '') || ' ' || kk || '회째 ' || trim_scale(vc) || coalesce(fx.u, '') || ' 그대로', 'trend', 'flat'));
    elsif (fx.low and vc < vb and vb < va) or (not fx.low and vc > vb and vb > va) then
      items := items || jsonb_build_array(jsonb_build_object('k', 'flow', 'text', coalesce(fx.nm, '') || ' ' || trim_scale(va) || ' → ' || trim_scale(vb) || ' → ' || trim_scale(vc) || coalesce(fx.u, ''), 'trend', 'up'));
    end if;
  end loop;
  select day into lastday from wlp_lessons where id = ids[1];
  gap := (p_before at time zone 'Asia/Seoul')::date - lastday;
  if gap >= 10 then items := items || jsonb_build_array(jsonb_build_object('k', 'flow', 'text', '출석 공백 ' || gap || '일 (지난 수업 ' || to_char(lastday, 'MM/DD') || ')', 'trend', 'gap')); end if;

  return jsonb_build_object('first', false, 'n', n, 'warn', warn, 'items', items,
    'lessons', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'day', day, 'start_min', start_min, 'seq', seq, 'kind', kind, 'status', status) order by day desc, coalesce(start_min,0) desc, id desc), '[]'::jsonb)
                from wlp_lessons where id = any(ids2)));
end $$;

-- ============================================================ 7. 내 운동 이름 : 묶기 · 연결 · 낮을수록 좋음 · 숨기기
-- 이름을 바꾸면 그 이름을 쓴 수업의 비교용 이름(name_key)과 PR 을 다시 계산해요. 적은 글자(ex_name)와 note 는 그대로예요.
create or replace function wlp_terms_reapply(p_staff uuid, p_keys text[]) returns void language plpgsql security definer set search_path = public as $$
declare lid bigint; pid uuid; pids uuid[] := '{}';
begin
  for lid, pid in select distinct l.id, l.person_id from wlp_lessons l join wlp_lesson_ex x on x.lesson_id = l.id where x.staff_id = p_staff and x.name_key = any(p_keys) loop
    perform wlp_lesson_explode(lid);
    if not (pid = any(pids)) then pids := pids || pid; end if;
  end loop;
  foreach pid in array pids loop perform wlp_recalc_person(pid); end loop;
end $$;
revoke all on function wlp_terms_reapply(uuid, text[]) from public, anon, authenticated;

create or replace function wlp_term_merge(p_from bigint, p_to bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare f wlp_note_terms%rowtype; t wlp_note_terms%rowtype; fr bigint; tr bigint; keys text[];
begin
  select * into f from wlp_note_terms where id = p_from; select * into t from wlp_note_terms where id = p_to;
  if f.id is null or t.id is null or f.kind <> 'ex' or t.kind <> 'ex' then raise exception '묶을 운동 이름을 찾을 수 없어요'; end if;
  if f.staff_id is distinct from auth.uid() or t.staff_id is distinct from auth.uid() then raise exception '내 운동 이름만 묶을 수 있어요'; end if;
  fr := coalesce(f.merged_into, f.id); tr := coalesce(t.merged_into, t.id);
  if fr = tr then raise exception '이미 같은 운동으로 묶여 있어요'; end if;
  select array_agg(key) into keys from wlp_note_terms where id in (fr, tr) or merged_into in (fr, tr);
  update wlp_note_terms set merged_into = tr where id = fr or merged_into = fr;        -- 한 단계만 (묶음 전체가 대표 이름을 가리킴)
  perform wlp_terms_reapply(auth.uid(), keys);
  return jsonb_build_object('ok', true, 'root', tr);
end $$;

create or replace function wlp_term_unmerge(p_term bigint) returns jsonb language plpgsql security definer set search_path = public as $$
declare t wlp_note_terms%rowtype; keys text[];
begin
  select * into t from wlp_note_terms where id = p_term;
  if t.id is null or t.staff_id is distinct from auth.uid() then raise exception '내 운동 이름만 고칠 수 있어요'; end if;
  select array_agg(key) into keys from wlp_note_terms where id in (t.id, coalesce(t.merged_into, t.id)) or merged_into = t.id;
  update wlp_note_terms set merged_into = null where id = t.id;
  perform wlp_terms_reapply(auth.uid(), keys);
  return jsonb_build_object('ok', true);
end $$;

create or replace function wlp_term_link(p_term bigint, p_ex_id text) returns jsonb language plpgsql security definer set search_path = public as $$
declare t wlp_note_terms%rowtype; keys text[];
begin
  select * into t from wlp_note_terms where id = coalesce((select merged_into from wlp_note_terms where id = p_term), p_term);   -- 묶인 이름이면 대표 이름에 연결
  if t.id is null or t.staff_id is distinct from auth.uid() or t.kind <> 'ex' then raise exception '내 운동 이름만 고칠 수 있어요'; end if;
  select array_agg(key) into keys from wlp_note_terms where id = t.id or merged_into = t.id;
  update wlp_note_terms set ex_id = nullif(p_ex_id, '') where id = t.id;
  perform wlp_terms_reapply(auth.uid(), keys);
  return jsonb_build_object('ok', true);
end $$;

create or replace function wlp_term_set(p_term bigint, p_better text default null, p_hidden boolean default null) returns jsonb language plpgsql security definer set search_path = public as $$
declare t wlp_note_terms%rowtype; keys text[];
begin
  select * into t from wlp_note_terms where id = p_term;
  if t.id is null or t.staff_id is distinct from auth.uid() then raise exception '내 이름만 고칠 수 있어요'; end if;
  if p_better is not null and p_better not in ('high','low') then raise exception '높을수록/낮을수록 값이 올바르지 않아요'; end if;
  update wlp_note_terms set better = coalesce(p_better, better), hidden = coalesce(p_hidden, hidden) where id = t.id;
  if p_better is not null and p_better <> t.better then
    select array_agg(key) into keys from wlp_note_terms where id = t.id or merged_into = t.id;
    perform wlp_terms_reapply(auth.uid(), keys);
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ============================================================ 8. 조회 · 통계 (교체: 기존 칸은 그대로, 값만 더함)
-- 회원 카드. ex = kg×회 운동(v1 그대로), units = 왕복·바퀴·초 같은 단위 운동(같은 운동·같은 단위끼리, 낮을수록 좋음 반영)
create or replace function wlp_person_progress(p_person uuid, p_mode text default 'all') returns jsonb language plpgsql stable as $$
declare ids bigint[]; today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select array_agg(id) into ids from (
    select id from wlp_lessons where person_id = p_person and status = '완료'
      and case p_mode when 'days30' then day > today - 30 when 'weeks8' then day > today - 56 else true end
    order by day desc, coalesce(start_min,0) desc, id desc
    limit case p_mode when 'last4' then 4 when 'last8' then 8 else 100000 end) q;
  return jsonb_build_object('mode', p_mode, 'lessons', coalesce(to_jsonb(ids), '[]'::jsonb),
    'ex', coalesce((
      select jsonb_agg(row_to_json(a) order by a.last_day desc) from (
        select coalesce(max(x.ex_id), x.ckey) ex_id, x.ckey, max(x.ex_name) ex_name,
          (array_agg(x.e1rm order by x.day, l.id) filter (where x.e1rm is not null))[1] first_e1rm,
          (array_agg(x.e1rm order by x.day desc, l.id desc) filter (where x.e1rm is not null))[1] last_e1rm,
          max(x.top_w) best_w,
          (array_agg(x.top_r order by x.top_w desc nulls last, x.top_r desc nulls last))[1] best_w_reps,
          sum(x.volume) total_volume, round(avg(x.avg_rpe), 1) avg_rpe, round(avg(x.se), 1) avg_se,
          (array_agg(x.feel order by x.day, l.id) filter (where x.feel is not null))[1] first_feel,
          (array_agg(x.feel order by x.day desc, l.id desc) filter (where x.feel is not null))[1] last_feel,
          count(*) times, max(x.day) last_day,
          jsonb_agg(jsonb_build_object('day', x.day, 'seq', l.seq, 'e1rm', x.e1rm) order by x.day, l.id) filter (where x.e1rm is not null) series
        from wlp_lesson_ex x join wlp_lessons l on l.id = x.lesson_id
        where l.id = any(ids) and x.sets_done > 0 and x.ckey is not null and (x.e1rm is not null or x.top_qty is null) group by x.ckey) a), '[]'::jsonb),
    'units', coalesce((
      with q as (
        select x.ckey, x.ex_name, x.qty_unit, x.load_unit, x.day, l.id lid, l.seq, x.top_load, x.load_text, x.feel, x.avg_rpe, x.se,
               coalesce(t.better, 'high') better, case when coalesce(t.better, 'high') = 'low' then x.min_qty else x.top_qty end rep
        from wlp_lesson_ex x join wlp_lessons l on l.id = x.lesson_id left join wlp_note_terms t on t.id = x.term_id
        where l.id = any(ids) and x.sets_done > 0 and x.ckey is not null and x.e1rm is null and x.top_qty is not null)
      select jsonb_agg(row_to_json(a) order by a.last_day desc) from (
        select ckey, max(ex_name) ex_name, qty_unit, max(load_unit) load_unit, bool_or(better = 'low') low_better, count(*) times, max(day) last_day,
          (array_agg(rep order by day, lid))[1] first_qty, (array_agg(rep order by day desc, lid desc))[1] last_qty,
          case when bool_or(better = 'low') then min(rep) else max(rep) end best_qty,
          (array_agg(top_load order by day, lid))[1] first_load, (array_agg(top_load order by day desc, lid desc))[1] last_load,
          (array_agg(load_text order by day desc, lid desc) filter (where load_text is not null))[1] last_load_text,
          round(avg(avg_rpe), 1) avg_rpe, round(avg(se), 1) avg_se,
          (array_agg(feel order by day, lid) filter (where feel is not null))[1] first_feel, (array_agg(feel order by day desc, lid desc) filter (where feel is not null))[1] last_feel,
          jsonb_agg(jsonb_build_object('day', day, 'seq', seq, 'qty', rep, 'load', top_load, 'load_text', load_text) order by day, lid) series
        from q group by ckey, qty_unit) a), '[]'::jsonb),
    'prs', coalesce((select jsonb_agg(jsonb_build_object('day', x.day, 'ex_id', coalesce(x.ex_id, x.ckey), 'ex_name', x.ex_name, 'pr', x.pr) order by x.day desc)
      from wlp_lesson_ex x where x.person_id = p_person and jsonb_array_length(x.pr) > 0), '[]'::jsonb));
end $$;

-- 기간 통계 (v1 숫자 그대로 + 노트별 수업 수 · ☆ 찍은 수업 비율 · 과제 확인)
create or replace function wlp_stats_lessons(p_from date, p_to date, p_staff uuid default null) returns jsonb language plpgsql stable as $$
declare
  sch jsonb; les jsonb; stage jsonb; extra jsonb;
begin
  select jsonb_build_object('total', count(*) filter (where kind in ('PT','OT1','OT2')), 'done', count(*) filter (where status='완료' and kind in ('PT','OT1','OT2')),
    'noshow', count(*) filter (where status='노쇼' and kind in ('PT','OT1','OT2')), 'cancel', count(*) filter (where status='취소' and kind in ('PT','OT1','OT2')))
  into sch from wlp_schedule where day between p_from and p_to and (p_staff is null or staff_id = p_staff);

  with L as (select * from wlp_lessons where status = '완료' and day between p_from and p_to and (p_staff is null or staff_id = p_staff)),
       X as (select x.* from wlp_lesson_ex x join L on L.id = x.lesson_id where x.sets_done > 0),
       S as (select s.* from wlp_lesson_set s join L on L.id = s.lesson_id where s.done),
       ppl as (select count(distinct person_id) n from L)
  select jsonb_build_object(
    'lessons', (select count(*) from L), 'people', (select n from ppl),
    'per_person', (select round((select count(*) from L)::numeric / nullif(n,0), 1) from ppl),
    'ot_to_pt', (select count(distinct person_id) from L where kind = 'PT' and exists (select 1 from wlp_lessons o where o.person_id = L.person_id and o.kind = 'OT' and o.status = '완료' and o.day < L.day)),
    'pr_count', (select coalesce(sum(jsonb_array_length(pr)),0) from X),
    'pain_sets', (select count(*) from S where vas >= 4), 'sets_done', (select count(*) from S),
    'pain_ratio', (select round(100.0 * count(*) filter (where vas >= 4) / nullif(count(*),0), 1) from S),
    'flow_ratio', (select round(100.0 * count(*) filter (where zone = 'flow') / nullif(count(*) filter (where zone is not null),0), 1) from X),
    'feel', (select jsonb_build_object('좋아요', count(*) filter (where feel='좋아요'), '무난해요', count(*) filter (where feel='무난해요'), '꺼려져요', count(*) filter (where feel='꺼려져요')) from X),
    'by_note', (select jsonb_build_object('classic', count(*) filter (where coalesce(note ->> 'mode', 'classic') = 'classic'), 'free', count(*) filter (where note ->> 'mode' = 'free')) from L),
    'star_ratio', (select round(100.0 * count(*) filter (where jsonb_array_length(coalesce(stars, '[]'::jsonb)) > 0) / nullif(count(*), 0), 1) from L),
    'hw_check', (select jsonb_build_object('done', count(*) filter (where hw_check = '했어요'), 'fail', count(*) filter (where hw_check = '못 했어요')) from L)
  ) into les;

  with L as (select * from wlp_lessons where status = '완료' and day between p_from and p_to and (p_staff is null or staff_id = p_staff)),
       J as (select L.*, coalesce(c.judged_stage::text, '미판정') stg from L join wlp_people p on p.id = L.person_id left join wlp_ot_cases c on c.id = p.ot_case_id)
  select coalesce(jsonb_object_agg(stg, jsonb_build_object('lessons', n, 'people', pp)), '{}'::jsonb) into stage
  from (select stg, count(*) n, count(distinct person_id) pp from J group by stg) z;

  return jsonb_build_object('from', p_from, 'to', p_to, 'schedule', sch) || les || jsonb_build_object('by_stage', stage);
end $$;

-- CSV 내보내기용 (열은 그대로. 줄 순서만 프리 줄도 맞게). 단위 운동 열은 아래 wlp_stats_rows2 에 있어요
create or replace function wlp_stats_rows(p_from date, p_to date, p_staff uuid default null) returns table(
  day date, start_min int, person text, kind text, seq int, status text, ex_name text, feel text, pd int, se int, zone text, sets_done int, volume numeric, top_w numeric, top_r int, e1rm numeric, avg_rpe numeric, max_vas int, pr int)
language sql stable as $$
  select l.day, l.start_min, p.name, l.kind, l.seq, l.status, x.ex_name, x.feel, x.pd, x.se, x.zone, x.sets_done, x.volume, x.top_w, x.top_r, round(x.e1rm,1), x.avg_rpe, x.max_vas, jsonb_array_length(x.pr)
  from wlp_lessons l join wlp_people p on p.id = l.person_id left join wlp_lesson_ex x on x.lesson_id = l.id
  where l.day between p_from and p_to and (p_staff is null or l.staff_id = p_staff) order by l.day, l.start_min, coalesce(x.row_no, x.slot_no)
$$;

-- CSV 내보내기 2: 위 열 전부 + 단위 운동 열(왕복·바퀴·초 …). 기존 wlp_stats_rows 는 그대로 두고 새 함수로 더해요
create or replace function wlp_stats_rows2(p_from date, p_to date, p_staff uuid default null) returns table(
  day date, start_min int, person text, kind text, seq int, status text, ex_name text, feel text, pd int, se int, zone text, sets_done int, volume numeric, top_w numeric, top_r int, e1rm numeric, avg_rpe numeric, max_vas int, pr int,
  qty_unit text, total_qty numeric, top_qty numeric, load_unit text, top_load numeric, load_text text)
language sql stable as $$
  select l.day, l.start_min, p.name, l.kind, l.seq, l.status, x.ex_name, x.feel, x.pd, x.se, x.zone, x.sets_done, x.volume, x.top_w, x.top_r, round(x.e1rm,1), x.avg_rpe, x.max_vas, jsonb_array_length(x.pr),
    case when x.e1rm is null then x.qty_unit end, case when x.e1rm is null then x.total_qty end, case when x.e1rm is null then x.top_qty end,
    case when x.e1rm is null then x.load_unit end, case when x.e1rm is null then x.top_load end, case when x.e1rm is null then x.load_text end
  from wlp_lessons l join wlp_people p on p.id = l.person_id left join wlp_lesson_ex x on x.lesson_id = l.id
  where l.day between p_from and p_to and (p_staff is null or l.staff_id = p_staff) order by l.day, l.start_min, coalesce(x.row_no, x.slot_no)
$$;

grant execute on function wlp_lesson_save(jsonb), wlp_person_progress(uuid, text), wlp_stats_lessons(date, date, uuid), wlp_stats_rows(date, date, uuid), wlp_stats_rows2(date, date, uuid) to authenticated;
grant execute on function wlp_lesson_highlights(uuid, timestamptz, int), wlp_term_merge(bigint, bigint), wlp_term_unmerge(bigint), wlp_term_link(bigint, text), wlp_term_set(bigint, text, boolean) to authenticated;

-- ============================================================ 9. 기존 수업(v1)에 note 채우기 + 새 칸 다시 계산 (여러 번 실행해도 같은 결과)
do $$
declare l record; pids uuid[] := '{}'; pid uuid;
begin
  update wlp_lessons set note = jsonb_build_object('v', 2, 'mode', 'classic', 'rows', wlp_slots_to_rows(slots)) where note is null;
  for l in select ls.id, ls.person_id from wlp_lessons ls
           where exists (select 1 from wlp_lesson_ex x where x.lesson_id = ls.id and x.ckey is null)
              or (jsonb_array_length(coalesce(ls.note -> 'rows', '[]'::jsonb)) > 0 and not exists (select 1 from wlp_lesson_ex x where x.lesson_id = ls.id)) loop
    perform wlp_lesson_explode(l.id);
    if not (l.person_id = any(pids)) then pids := pids || l.person_id; end if;
  end loop;
  foreach pid in array pids loop perform wlp_recalc_person(pid); end loop;
end $$;
