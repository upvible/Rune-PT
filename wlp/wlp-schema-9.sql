-- wlp-schema-9.sql : 트레이너 수업일지 (회원 리스트 · 수업 · 운동 · 세트 · PR · 통계)
-- 두 번 실행해도 안전해요(create if not exists / create or replace / drop policy if exists).
-- 전제: wlp-schema-1 ~ 7c 가 이미 실행됨 (wlp_staff, wlp_schedule, wlp_ot_cases, wlp_is_staff(), wlp_is_center()).
-- 8번은 다른 패치 노트와 겹치지 않게 건너뛰었어요.
-- 2027년 2월 서버 이전: 전부 wlp_ 접두사, 다른 스키마(auth 제외)를 참조하지 않아요. auth.users 에 FK 도 안 걸어요.
-- 룬PT 가져오기 함수(wlp_import_rune_lessons)는 이 파일 맨 아래 '일회성' 구간에 있어요 (이전 전에 쓰고 지우면 돼요).

-- ============================================================ 1. 테이블
create table if not exists wlp_people (            -- 트레이너가 관리하는 회원 리스트(앱 가입과 무관)
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,
  kind text not null default 'PT' check (kind in ('OT','PT')),
  owner_id uuid,                                   -- 담당 트레이너 (wlp_staff.user_id)
  member_id uuid,                                  -- 앱 회원 연결 (있으면)
  ot_case_id bigint,                               -- OT 접수 건 연결 (있으면)
  temp boolean not null default false,
  note text,
  usual_slots jsonb not null default '{}'::jsonb,  -- 캐시: {"06":12,"18":1} 시간대별 수업 수 (최근 8주, 연결 추천용)
  usual_dows jsonb not null default '{}'::jsonb,   -- 캐시: {"2":5} 요일별 수업 수 (0=일)
  merged_into uuid,                                -- 합쳐진 카드는 지우지 않고 가리킴
  source text check (source in ('schedule','rune','manual')),
  rune_mid text,                                   -- 룬PT member id (가져오기 중복 방지)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists wlp_people_rune_uq on wlp_people(owner_id, rune_mid) where rune_mid is not null;
create index if not exists wlp_people_owner_ix on wlp_people(owner_id) where merged_into is null;
create index if not exists wlp_people_name_ix on wlp_people(name);

create table if not exists wlp_lessons (           -- 수업일지 1개 = 스케줄 칸 1개
  id bigserial primary key,
  schedule_id bigint unique,                       -- wlp_schedule.id
  person_id uuid not null,
  staff_id uuid not null,                          -- 수업한 선생님
  day date not null,
  start_min int,
  kind text not null default 'PT' check (kind in ('OT','PT')),   -- 회차 계산 단위
  seq int,                                         -- OT 1~4 / PT 1~n (사람·kind 별, 완료된 수업만)
  status text not null default '예정' check (status in ('예정','완료','노쇼','취소')),
  memo text, hw text, goal text, special text,
  slots jsonb not null default '[]'::jsonb,        -- 화면용 원본: 운동 6칸 [{id,sets:[{t,w,r,done,rpe,vas}],pd,se,feel}|null]
  rune_plan_id text,                               -- 룬PT plan item id (가져오기 중복 방지)
  link_src text,                                   -- 회원 연결 방식: 'auto'(자동) | 'manual'(사람이 고름)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists wlp_lessons_rune_uq on wlp_lessons(rune_plan_id) where rune_plan_id is not null;
create index if not exists wlp_lessons_person_ix on wlp_lessons(person_id, day);
create index if not exists wlp_lessons_staff_ix on wlp_lessons(staff_id, day);

create table if not exists wlp_lesson_ex (         -- 운동 1개 (통계용, 저장할 때 slots 에서 다시 만듦)
  id bigserial primary key,
  lesson_id bigint not null references wlp_lessons(id) on delete cascade,
  person_id uuid not null, staff_id uuid not null, day date not null,
  slot_no int not null, ex_id text not null, ex_name text,
  feel text check (feel in ('좋아요','무난해요','꺼려져요')),
  pd int, se int, zone text,                       -- zone: pain/anx/flow/ctl/low/mid
  sets_done int not null default 0, volume numeric not null default 0,
  top_w numeric, top_r int, e1rm numeric,
  avg_rpe numeric, max_vas int,
  pr jsonb not null default '[]'::jsonb            -- [{type:'e1rm'|'reps'|'new_w', set_no, w, r, text}]
);
create index if not exists wlp_lesson_ex_person_ex_ix on wlp_lesson_ex(person_id, ex_id, day);
create index if not exists wlp_lesson_ex_lesson_ix on wlp_lesson_ex(lesson_id);
create index if not exists wlp_lesson_ex_staff_ix on wlp_lesson_ex(staff_id, day);

create table if not exists wlp_lesson_set (        -- 세트 1개 (세트별 힘든 정도·통증 분석용)
  id bigserial primary key,
  lesson_id bigint not null references wlp_lessons(id) on delete cascade,
  ex_row_id bigint not null references wlp_lesson_ex(id) on delete cascade,
  person_id uuid not null, staff_id uuid not null, day date not null,
  set_no int not null, t text, w numeric, r int, done boolean not null default false, rpe numeric, vas int
);
create index if not exists wlp_lesson_set_ex_ix on wlp_lesson_set(ex_row_id);
create index if not exists wlp_lesson_set_lesson_ix on wlp_lesson_set(lesson_id);

alter table wlp_lessons add column if not exists link_src text;   -- 이미 만든 뒤에 다시 실행해도 안전

-- ============================================================ 2. 계산 도우미
-- 룬PT RM 표(rmPct) 그대로: 1RM 대비 비율을 반복 수로 보간
create or replace function wlp_rm_pct(r numeric) returns numeric language plpgsql immutable as $$
declare xs numeric[] := array[1,3,5,7,8,10,12,15,20,25,30]; ps numeric[] := array[1.0,.93,.87,.82,.80,.75,.70,.66,.60,.55,.50]; i int;
begin
  if r <= 1 then return 1; end if;
  for i in 2..array_length(xs,1) loop
    if r <= xs[i] then return ps[i-1] + (ps[i]-ps[i-1]) * (r - xs[i-1]) / (xs[i]-xs[i-1]); end if;
  end loop;
  return ps[array_length(ps,1)];
end $$;

-- 추정 최대 무게 (룬PT e1of 와 같은 식: 20회 이하는 RM 표, 그 위는 w*(1+r/30))
create or replace function wlp_e1of(w numeric, r numeric) returns numeric language sql immutable as $$
  select case when coalesce(w,0) <= 0 or coalesce(r,0) < 1 then 0
              when r = 1 then w
              when r <= 20 then w / wlp_rm_pct(r)
              else w * (1 + r/30) end
$$;

-- 몰입 구간 (룬PT pdState 와 같은 순서): 통증 4+ → pain, 그다음 pd·se
create or replace function wlp_zone(pd int, se int, vas int) returns text language sql immutable as $$
  select case when vas is not null and vas >= 4 then 'pain'
              when pd is null or se is null then null
              when pd >= 6 and se <= 4 then 'anx'
              when pd >= 6 and se >= 6 then 'flow'
              when pd <= 4 and se >= 6 then 'ctl'
              when pd <= 4 and se <= 4 then 'low'
              else 'mid' end
$$;

-- RLS 안에서 서로 부르면 무한 반복되므로, 확인 함수는 security definer 로 둬요
create or replace function wlp_owns_person(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wlp_people where id = p and owner_id = auth.uid())
$$;
create or replace function wlp_taught_person(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from wlp_lessons where person_id = p and staff_id = auth.uid())
$$;

-- ============================================================ 3. 권한 (RLS)
-- 트레이너: 내 수업 + 내 담당 회원. 센터: 전부 읽기(수정 불가). 수업·운동·세트 쓰기는 서버 함수로만.
alter table wlp_people enable row level security;
alter table wlp_lessons enable row level security;
alter table wlp_lesson_ex enable row level security;
alter table wlp_lesson_set enable row level security;

drop policy if exists wlp_people_sel on wlp_people;
create policy wlp_people_sel on wlp_people for select using (
  owner_id = auth.uid() or wlp_is_center() or wlp_taught_person(id)
  -- 나중에 회원 본인 읽기를 열 때: or member_id = auth.uid()
);
drop policy if exists wlp_people_ins on wlp_people;
create policy wlp_people_ins on wlp_people for insert with check (wlp_is_staff() and owner_id = auth.uid());
drop policy if exists wlp_people_upd on wlp_people;
create policy wlp_people_upd on wlp_people for update using (owner_id = auth.uid()) with check (wlp_is_staff());
-- 지우기 정책은 만들지 않아요 (합치기는 merged_into 로)

drop policy if exists wlp_lessons_sel on wlp_lessons;
create policy wlp_lessons_sel on wlp_lessons for select using (
  staff_id = auth.uid() or wlp_is_center() or wlp_owns_person(person_id)
  -- 나중에 회원 본인 읽기: or exists(select 1 from wlp_people p where p.id = person_id and p.member_id = auth.uid())
);
drop policy if exists wlp_lesson_ex_sel on wlp_lesson_ex;
create policy wlp_lesson_ex_sel on wlp_lesson_ex for select using (staff_id = auth.uid() or wlp_is_center() or wlp_owns_person(person_id));
drop policy if exists wlp_lesson_set_sel on wlp_lesson_set;
create policy wlp_lesson_set_sel on wlp_lesson_set for select using (staff_id = auth.uid() or wlp_is_center() or wlp_owns_person(person_id));

revoke insert, update, delete on wlp_lessons, wlp_lesson_ex, wlp_lesson_set from anon, authenticated;

-- ============================================================ 4. 회차(seq)·PR 다시 계산
create or replace function wlp_recalc_person(p_person uuid) returns void language plpgsql security definer set search_path = public as $$
declare
  k text; best_e jsonb := '{}'::jsonb; best_r jsonb := '{}'::jsonb;
  rx record; st record; prs jsonb; e numeric; has_prior boolean; key text; seen_w boolean;
  new_e jsonb; new_r jsonb; best_this numeric; pr_e boolean; sets_seen jsonb;
begin
  -- 회차: 완료된 수업만, 날짜·시간 순서로 사람·kind 별 번호. 나머지는 비움
  update wlp_lessons set seq = null where person_id = p_person and status <> '완료' and seq is not null;
  for k in select unnest(array['OT','PT']) loop
    update wlp_lessons l set seq = t.n from (
      select id, row_number() over (order by day, coalesce(start_min,0), id) n from wlp_lessons where person_id = p_person and kind = k and status = '완료'
    ) t where l.id = t.id and l.seq is distinct from t.n;
  end loop;

  -- PR: 같은 사람·같은 운동의 그날 이전 기록과 비교. 처음 기록한 운동은 기준선만 만들고 PR 없음. 준비 세트(W)는 뺌
  for rx in
    select x.id, x.ex_id from wlp_lesson_ex x join wlp_lessons l on l.id = x.lesson_id
    where x.person_id = p_person and l.status not in ('취소','노쇼')
    order by x.day, coalesce(l.start_min,0), l.id, x.slot_no
  loop
    prs := '[]'::jsonb; has_prior := best_e ? rx.ex_id; new_e := best_e; new_r := best_r; sets_seen := '{}'::jsonb;
    for st in select * from wlp_lesson_set where ex_row_id = rx.id and done and coalesce(t,'M') <> 'W' and coalesce(w,0) > 0 and coalesce(r,0) >= 1 order by set_no loop
      e := wlp_e1of(st.w, st.r); key := rx.ex_id || '|' || st.w::text;
      if has_prior then
        if e > (best_e ->> rx.ex_id)::numeric + 0.001 and not (sets_seen ? 'e') then
          prs := prs || jsonb_build_array(jsonb_build_object('type','e1rm','set_no',st.set_no,'w',st.w,'r',st.r,'text','추정 최대 무게 신기록 '||round(e)||'kg'));
          sets_seen := sets_seen || '{"e":1}';
        end if;
        seen_w := best_r ? key;
        if not seen_w then
          if not (sets_seen ? ('n'||st.w::text)) then   -- 같은 무게 세트가 여러 개여도 한 번만
            prs := prs || jsonb_build_array(jsonb_build_object('type','new_w','set_no',st.set_no,'w',st.w,'r',st.r,'text','처음 해 본 무게 '||st.w||'kg'));
            sets_seen := sets_seen || jsonb_build_object('n'||st.w::text, 1);
          end if;
        elsif st.r > (best_r ->> key)::int and not (sets_seen ? ('r'||st.w::text)) then
          prs := prs || jsonb_build_array(jsonb_build_object('type','reps','set_no',st.set_no,'w',st.w,'r',st.r,'text',st.w||'kg 에서 '||st.r||'회 신기록'));
          sets_seen := sets_seen || jsonb_build_object('r'||st.w::text, 1);
        end if;
      end if;
      if e > coalesce((new_e ->> rx.ex_id)::numeric, 0) then new_e := jsonb_set(new_e, array[rx.ex_id], to_jsonb(e), true); end if;
      if st.r > coalesce((new_r ->> key)::int, 0) then new_r := jsonb_set(new_r, array[key], to_jsonb(st.r), true); end if;
    end loop;
    best_e := new_e; best_r := new_r;
    update wlp_lesson_ex set pr = prs where id = rx.id and pr is distinct from prs;
  end loop;

  -- 평소 시간대 캐시 (최근 8주 완료 수업)
  update wlp_people p set
    usual_slots = coalesce((select jsonb_object_agg(h, n) from (select to_char(start_min/60,'FM00') h, count(*) n from wlp_lessons
                    where person_id = p_person and status = '완료' and start_min is not null and day >= (now() at time zone 'Asia/Seoul')::date - 56 group by 1) a), '{}'::jsonb),
    usual_dows = coalesce((select jsonb_object_agg(d, n) from (select extract(dow from day)::int::text d, count(*) n from wlp_lessons
                    where person_id = p_person and status = '완료' and day >= (now() at time zone 'Asia/Seoul')::date - 56 group by 1) b), '{}'::jsonb)
  where p.id = p_person;
end $$;
revoke all on function wlp_recalc_person(uuid) from public, anon, authenticated;

-- slots(화면용 묶음) → wlp_lesson_ex / wlp_lesson_set (통계용) 다시 만들기. 저장 함수와 룬PT 가져오기가 같이 써요
create or replace function wlp_lesson_explode(lid bigint) returns void language plpgsql security definer set search_path = public as $$
declare
  les wlp_lessons%rowtype; slots jsonb; x jsonb; sx jsonb; i int; j int; exid bigint; n_done int; vol numeric; tw numeric; tr int; e numeric;
  sum_rpe numeric; cnt_rpe int; mvas int; w numeric; r int; d boolean; tt text; pid uuid; uid uuid; sch_day date;
begin
  select * into les from wlp_lessons where id = lid; if not found then return; end if;
  slots := coalesce(les.slots, '[]'::jsonb); pid := les.person_id; uid := les.staff_id;
  delete from wlp_lesson_ex where lesson_id = lid;     -- 세트는 cascade
  for i in 0 .. jsonb_array_length(slots) - 1 loop
    x := slots -> i;
    continue when x is null or jsonb_typeof(x) <> 'object' or coalesce(x ->> 'id','') = '';
    n_done := 0; vol := 0; tw := null; tr := null; e := 0; sum_rpe := 0; cnt_rpe := 0; mvas := null;
    insert into wlp_lesson_ex(lesson_id, person_id, staff_id, day, slot_no, ex_id, ex_name, feel, pd, se)
    values (lid, pid, uid, les.day, i + 1, x ->> 'id', x ->> 'name', nullif(x ->> 'feel',''), nullif(x ->> 'pd','')::int, nullif(x ->> 'se','')::int)
    returning id into exid;
    for j in 0 .. coalesce(jsonb_array_length(x -> 'sets'), 0) - 1 loop
      sx := x -> 'sets' -> j;
      w := nullif(sx ->> 'w','')::numeric; r := nullif(sx ->> 'r','')::int; d := coalesce((sx ->> 'done')::boolean, false); tt := coalesce(sx ->> 't','M');
      insert into wlp_lesson_set(lesson_id, ex_row_id, person_id, staff_id, day, set_no, t, w, r, done, rpe, vas)
      values (lid, exid, pid, uid, les.day, j + 1, tt, w, r, d, nullif(sx ->> 'rpe','')::numeric, nullif(sx ->> 'vas','')::int);
      if d then
        n_done := n_done + 1;
        if tt <> 'W' then   -- 준비 세트는 볼륨·최고 무게·추정 최대에서 뺌
          vol := vol + coalesce(w,0) * coalesce(r,0);
          if coalesce(w,0) > coalesce(tw,-1) or (w = tw and coalesce(r,0) > coalesce(tr,0)) then tw := w; tr := r; end if;
          e := greatest(e, wlp_e1of(w, r));
        end if;
        if nullif(sx ->> 'rpe','') is not null then sum_rpe := sum_rpe + (sx ->> 'rpe')::numeric; cnt_rpe := cnt_rpe + 1; end if;
      end if;
      if nullif(sx ->> 'vas','') is not null and (mvas is null or (sx ->> 'vas')::int > mvas) then mvas := (sx ->> 'vas')::int; end if;
    end loop;
    update wlp_lesson_ex set sets_done = n_done, volume = vol, top_w = tw, top_r = tr, e1rm = nullif(e,0),
      avg_rpe = case when cnt_rpe > 0 then round(sum_rpe / cnt_rpe, 2) end, max_vas = mvas, zone = wlp_zone(pd, se, mvas)
    where id = exid;
  end loop;

end $$;
revoke all on function wlp_lesson_explode(bigint) from public, anon, authenticated;

-- ============================================================ 5. 수업일지 저장 (화면 → 서버 한 곳)
-- p_lesson: {schedule_id, person_id, kind?('OT'|'PT'), status?, memo, hw, goal, special, slots:[...]}
-- 화면은 slots 만 고쳐서 보내고, 통계 테이블은 서버가 slots 를 풀어 다시 만들어요. 트랜잭션 하나.
create or replace function wlp_lesson_save(p_lesson jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); sch wlp_schedule%rowtype; lid bigint; pid uuid; oldp uuid; kd text; stt text;
  slots jsonb := coalesce(p_lesson -> 'slots', '[]'::jsonb); x jsonb; sx jsonb; i int; j int;
  exid bigint; n_done int; vol numeric; tw numeric; tr int; e numeric; sum_rpe numeric; cnt_rpe int; mvas int; w numeric; r int; d boolean; tt text;
  out jsonb;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  select * into sch from wlp_schedule where id = (p_lesson ->> 'schedule_id')::bigint;
  if not found then raise exception '스케줄 칸을 찾을 수 없어요'; end if;
  if sch.staff_id <> uid then raise exception '다른 선생님의 수업일지는 쓸 수 없어요'; end if;
  pid := (p_lesson ->> 'person_id')::uuid;
  if not exists (select 1 from wlp_people where id = pid) then raise exception '회원 카드를 찾을 수 없어요'; end if;
  if jsonb_typeof(slots) <> 'array' or jsonb_array_length(slots) > 6 then raise exception '운동 칸은 6개까지예요'; end if;
  kd := coalesce(p_lesson ->> 'kind', case when sch.kind in ('OT1','OT2') then 'OT' else 'PT' end);
  if kd not in ('OT','PT') then raise exception 'kind 가 올바르지 않아요'; end if;
  stt := coalesce(p_lesson ->> 'status', sch.status);
  if stt not in ('예정','완료','노쇼','취소') then raise exception '상태가 올바르지 않아요'; end if;
  if stt <> sch.status then update wlp_schedule set status = stt, updated_at = now() where id = sch.id; end if;

  select person_id into oldp from wlp_lessons where schedule_id = sch.id;
  insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, memo, hw, goal, special, slots, link_src)
  values (sch.id, pid, uid, sch.day, sch.start_min, kd, stt, p_lesson ->> 'memo', p_lesson ->> 'hw', p_lesson ->> 'goal', p_lesson ->> 'special', slots, p_lesson ->> 'link_src')
  on conflict (schedule_id) do update set person_id = excluded.person_id, day = excluded.day, start_min = excluded.start_min, kind = excluded.kind,
    status = excluded.status, memo = excluded.memo, hw = excluded.hw, goal = excluded.goal, special = excluded.special, slots = excluded.slots, link_src = excluded.link_src, updated_at = now()
  returning id into lid;
  update wlp_schedule set member_id = coalesce(member_id, (select member_id from wlp_people where id = pid)) where id = sch.id;

  perform wlp_lesson_explode(lid);   -- slots → 운동·세트 통계 행
  perform wlp_recalc_person(pid);
  if oldp is not null and oldp <> pid then perform wlp_recalc_person(oldp); end if;   -- 다른 사람으로 다시 연결했으면 이전 회원 회차도 다시 계산
  select jsonb_build_object('id', l.id, 'seq', l.seq, 'kind', l.kind, 'status', l.status,
    'prs', coalesce((select jsonb_agg(jsonb_build_object('slot_no', x2.slot_no, 'ex_id', x2.ex_id, 'pr', x2.pr)) from wlp_lesson_ex x2 where x2.lesson_id = l.id and jsonb_array_length(x2.pr) > 0), '[]'::jsonb))
    into out from wlp_lessons l where l.id = lid;
  return out;
end $$;

-- 스케줄 상태가 다른 곳(센터·OT 화면)에서 바뀌어도 수업일지와 회차가 따라가게
create or replace function wlp_sched_status_sync() returns trigger language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if new.status is distinct from old.status or new.day is distinct from old.day or new.start_min is distinct from old.start_min then
    update wlp_lessons set status = new.status, day = new.day, start_min = new.start_min, updated_at = now() where schedule_id = new.id returning person_id into pid;
    if pid is not null then
      update wlp_lesson_ex set day = new.day where lesson_id in (select id from wlp_lessons where schedule_id = new.id);
      update wlp_lesson_set set day = new.day where lesson_id in (select id from wlp_lessons where schedule_id = new.id);
      perform wlp_recalc_person(pid);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists wlp_sched_status_sync_tg on wlp_schedule;
create trigger wlp_sched_status_sync_tg after update on wlp_schedule for each row execute function wlp_sched_status_sync();

-- 수업 한 칸을 다른 회원 카드로 옮기기 ('다른 사람이에요'). 내 수업이거나 내 담당 회원 것만
create or replace function wlp_lesson_relink(p_lesson bigint, p_person uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare l wlp_lessons%rowtype; oldp uuid;
begin
  select * into l from wlp_lessons where id = p_lesson;
  if l.id is null then raise exception '수업일지를 찾을 수 없어요'; end if;
  if not (l.staff_id = auth.uid() or wlp_owns_person(l.person_id)) then raise exception '내 수업만 옮길 수 있어요'; end if;
  if not exists (select 1 from wlp_people where id = p_person and (owner_id = auth.uid() or wlp_is_center())) then raise exception '옮길 회원 카드를 찾을 수 없어요'; end if;
  oldp := l.person_id;
  update wlp_lessons set person_id = p_person, link_src = 'manual', updated_at = now() where id = p_lesson;
  update wlp_lesson_ex set person_id = p_person where lesson_id = p_lesson;
  update wlp_lesson_set set person_id = p_person where lesson_id = p_lesson;
  perform wlp_recalc_person(oldp); perform wlp_recalc_person(p_person);
  return jsonb_build_object('ok', true);
end $$;

-- 같은 사람 합치기 (룬PT memMerge: 기록은 옮기고 카드는 지우지 않고 가리킴)
create or replace function wlp_person_merge(p_from uuid, p_to uuid) returns jsonb language plpgsql security definer set search_path = public as $$
declare f wlp_people%rowtype; t wlp_people%rowtype; n int;
begin
  select * into f from wlp_people where id = p_from; select * into t from wlp_people where id = p_to;
  if f.id is null or t.id is null or f.id = t.id then raise exception '합칠 회원을 찾을 수 없어요'; end if;
  if not (wlp_is_center() or (f.owner_id = auth.uid() and t.owner_id = auth.uid())) then raise exception '내 회원만 합칠 수 있어요'; end if;
  update wlp_lessons set person_id = t.id where person_id = f.id; get diagnostics n = row_count;
  update wlp_lesson_ex set person_id = t.id where person_id = f.id;
  update wlp_lesson_set set person_id = t.id where person_id = f.id;
  update wlp_schedule set member_name = t.name where id in (select schedule_id from wlp_lessons where person_id = t.id) and member_name = f.name;
  update wlp_people set merged_into = t.id, updated_at = now() where id = f.id;
  update wlp_people set note = case when f.note is not null and f.note is distinct from note then coalesce(note || ' / ', '') || f.note else note end,
    phone = coalesce(phone, f.phone), member_id = coalesce(member_id, f.member_id), ot_case_id = coalesce(ot_case_id, f.ot_case_id),
    temp = case when f.temp and t.temp then true else false end, updated_at = now() where id = t.id;
  perform wlp_recalc_person(t.id);
  return jsonb_build_object('moved', n);
end $$;

-- ============================================================ 6. 조회 · 통계 (보는 사람의 권한 그대로: security invoker)
-- 회원 카드: 기간별 수행능력 변화. p_mode = last4 | last8 | days30 | weeks8 | all
create or replace function wlp_person_progress(p_person uuid, p_mode text default 'all') returns jsonb language plpgsql stable as $$
declare ids bigint[]; today date := (now() at time zone 'Asia/Seoul')::date;
begin
  select array_agg(id) into ids from (
    select id from wlp_lessons where person_id = p_person and status = '완료'
      and case p_mode when 'days30' then day > today - 30 when 'weeks8' then day > today - 56 else true end
    order by day desc, coalesce(start_min,0) desc, id desc
    limit case p_mode when 'last4' then 4 when 'last8' then 8 else 100000 end) q;
  return jsonb_build_object('mode', p_mode, 'lessons', coalesce(to_jsonb(ids), '[]'::jsonb), 'ex', coalesce((
    select jsonb_agg(row_to_json(a) order by a.last_day desc) from (
      select x.ex_id, max(x.ex_name) ex_name,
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
      where l.id = any(ids) and x.sets_done > 0 group by x.ex_id) a), '[]'::jsonb),
    'prs', coalesce((select jsonb_agg(jsonb_build_object('day', x.day, 'ex_id', x.ex_id, 'ex_name', x.ex_name, 'pr', x.pr) order by x.day desc)
      from wlp_lesson_ex x where x.person_id = p_person and jsonb_array_length(x.pr) > 0), '[]'::jsonb));
end $$;

-- 기간 통계. 주는 월~일, 한국 시간 기준(날짜 칸이 이미 한국 날짜예요). p_staff 를 비우면 내가 볼 수 있는 전부
create or replace function wlp_stats_lessons(p_from date, p_to date, p_staff uuid default null) returns jsonb language plpgsql stable as $$
declare
  sch jsonb; les jsonb; stage jsonb;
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
    'feel', (select jsonb_build_object('좋아요', count(*) filter (where feel='좋아요'), '무난해요', count(*) filter (where feel='무난해요'), '꺼려져요', count(*) filter (where feel='꺼려져요')) from X)
  ) into les;

  -- 판정 여정별 (OT 접수 건 연결이 있는 회원만)
  with L as (select * from wlp_lessons where status = '완료' and day between p_from and p_to and (p_staff is null or staff_id = p_staff)),
       J as (select L.*, coalesce(c.judged_stage::text, '미판정') stg from L join wlp_people p on p.id = L.person_id left join wlp_ot_cases c on c.id = p.ot_case_id)
  select coalesce(jsonb_object_agg(stg, jsonb_build_object('lessons', n, 'people', pp)), '{}'::jsonb) into stage
  from (select stg, count(*) n, count(distinct person_id) pp from J group by stg) z;

  return jsonb_build_object('from', p_from, 'to', p_to, 'schedule', sch) || les || jsonb_build_object('by_stage', stage);
end $$;

-- CSV 내보내기용: 수업 한 줄씩 (보는 사람 권한 그대로)
create or replace function wlp_stats_rows(p_from date, p_to date, p_staff uuid default null) returns table(
  day date, start_min int, person text, kind text, seq int, status text, ex_name text, feel text, pd int, se int, zone text, sets_done int, volume numeric, top_w numeric, top_r int, e1rm numeric, avg_rpe numeric, max_vas int, pr int)
language sql stable as $$
  select l.day, l.start_min, p.name, l.kind, l.seq, l.status, x.ex_name, x.feel, x.pd, x.se, x.zone, x.sets_done, x.volume, x.top_w, x.top_r, round(x.e1rm,1), x.avg_rpe, x.max_vas, jsonb_array_length(x.pr)
  from wlp_lessons l join wlp_people p on p.id = l.person_id left join wlp_lesson_ex x on x.lesson_id = l.id
  where l.day between p_from and p_to and (p_staff is null or l.staff_id = p_staff) order by l.day, l.start_min, x.slot_no
$$;

grant execute on function wlp_lesson_save(jsonb), wlp_lesson_relink(bigint, uuid), wlp_person_merge(uuid, uuid), wlp_person_progress(uuid, text), wlp_stats_lessons(date, date, uuid), wlp_stats_rows(date, date, uuid) to authenticated;

-- ============================================================ 7. 일회성: 룬PT → WLP 옮기기 (2월 서버 이전 전에 쓰고, 이전 때는 이 구간을 빼고 옮겨요)
-- 룬PT 쪽은 읽기만 해요(app_state 는 화면이 로그인한 본인 것만 읽어서 보내 줘요). 여기서는 WLP 테이블에만 써요.
-- 같은 항목을 여러 번 보내도 중복이 생기지 않아요(rune_plan_id).
alter table wlp_schedule add column if not exists rune_plan_id text;
create unique index if not exists wlp_schedule_rune_uq on wlp_schedule(staff_id, rune_plan_id) where rune_plan_id is not null;

-- p_items: [{plan_id, day, start_min, kind('PT'|'OT1'), name, status, person_id, memo, hw, goal, special, slots, has_lesson}]
create or replace function wlp_import_rune_batch(p_items jsonb) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); it jsonb; sid bigint; lid bigint; pid uuid; pids uuid[] := '{}'; kd text;
  n_s_new int := 0; n_s_old int := 0; n_l_new int := 0; n_l_old int := 0; n_skip int := 0; ins int;
begin
  if uid is null or not wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if jsonb_typeof(p_items) <> 'array' then raise exception '목록 형식이 올바르지 않아요'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    pid := nullif(it ->> 'person_id', '')::uuid;
    if pid is null or not exists (select 1 from wlp_people where id = pid and owner_id = uid) then n_skip := n_skip + 1; continue; end if;
    if (it ->> 'start_min')::int not between 360 and 1410 then n_skip := n_skip + 1; continue; end if;
    -- 스케줄 칸
    select id into sid from wlp_schedule where staff_id = uid and rune_plan_id = it ->> 'plan_id';
    if sid is not null then n_s_old := n_s_old + 1;
    else
      insert into wlp_schedule(staff_id, day, start_min, kind, member_name, status, memo, rune_plan_id)
      values (uid, (it ->> 'day')::date, (it ->> 'start_min')::int, coalesce(it ->> 'kind','PT'), it ->> 'name', coalesce(it ->> 'status','예정'), nullif(it ->> 'memo',''), it ->> 'plan_id')
      on conflict do nothing returning id into sid;
      get diagnostics ins = row_count;
      if ins = 0 then   -- 같은 시간에 이미 칸이 있으면 같은 회원 이름일 때만 거기에 붙임
        select id into sid from wlp_schedule where staff_id = uid and day = (it ->> 'day')::date and start_min = (it ->> 'start_min')::int and member_name is not distinct from (it ->> 'name') and rune_plan_id is null limit 1;
        if sid is null then n_skip := n_skip + 1; continue; end if;
        update wlp_schedule set rune_plan_id = it ->> 'plan_id' where id = sid;
        n_s_old := n_s_old + 1;
      else n_s_new := n_s_new + 1; end if;
    end if;
    -- 수업일지
    if coalesce((it ->> 'has_lesson')::boolean, false) then
      if exists (select 1 from wlp_lessons where schedule_id = sid or rune_plan_id = it ->> 'plan_id') then n_l_old := n_l_old + 1;
      else
        kd := case when coalesce(it ->> 'kind','PT') in ('OT1','OT2') then 'OT' else 'PT' end;
        insert into wlp_lessons(schedule_id, person_id, staff_id, day, start_min, kind, status, memo, hw, goal, special, slots, rune_plan_id, link_src)
        values (sid, pid, uid, (it ->> 'day')::date, (it ->> 'start_min')::int, kd, coalesce(it ->> 'status','예정'), it ->> 'memo', it ->> 'hw', it ->> 'goal', it ->> 'special',
                coalesce(it -> 'slots','[]'::jsonb), it ->> 'plan_id', 'auto')
        returning id into lid;
        perform wlp_lesson_explode(lid);
        n_l_new := n_l_new + 1;
      end if;
    end if;
    if not (pid = any(pids)) then pids := pids || pid; end if;
  end loop;
  foreach pid in array pids loop perform wlp_recalc_person(pid); end loop;   -- 회차·PR·평소 시간대는 사람별로 한 번만 다시 계산
  return jsonb_build_object('schedule_new', n_s_new, 'schedule_old', n_s_old, 'lesson_new', n_l_new, 'lesson_old', n_l_old, 'skipped', n_skip);
end $$;
grant execute on function wlp_import_rune_batch(jsonb) to authenticated;

-- 이미 옮긴 항목 번호 (미리보기에서 '이미 있음'을 세기 위해)
create or replace function wlp_import_rune_done() returns setof text language sql stable security definer set search_path = public as $$
  select rune_plan_id from wlp_schedule where staff_id = auth.uid() and rune_plan_id is not null
$$;
grant execute on function wlp_import_rune_done() to authenticated;
