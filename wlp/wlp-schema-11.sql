-- wlp-schema-11: OT 배정 보완 — 새 회원 표시 · 연락 후 특이사항(센터에 알리기)
-- 여러 번 실행해도 안전해요 (if not exists / create or replace). 먼저 개발용(브랜치) DB에서 돌려 보세요.
-- 선행: 기존 wlp_ot_cases · wlp_leads · wlp_staff · wlp_is_staff() · wlp_is_center() (schema 1~7c)
--
-- 이 파일이 하는 일
--  1. wlp_ot_cases 에 칸 2개 추가: trainer_seen_at(담당 트레이너가 상세를 마지막으로 연 시각), info_updated_at(회원 정보가 바뀐 시각)
--     · 이 SQL이 처음 들어가는 날 이미 배정돼 있던 건은 '확인함'으로 채워서 전부 NEW 로 뜨지 않게 해요 (처음 한 번만)
--  2. 트리거: 담당(trainer_id)이 바뀌면 assigned_at = 지금 · trainer_seen_at = 비움(→ NEW).
--             이름·연락처·희망 시간·성별·나이·개월·메모·의학 메모가 '실제로 달라지면' info_updated_at = 지금
--             (담당 트레이너 본인이 바꾼 것은 제외). 설문(wlp_leads.answers)이 달라져도 같아요.
--  3. 표 wlp_ot_notes (특이사항 기록, 쌓기만 해요) + 읽기 권한(RLS) + 쓰기는 함수로만
--  4. 함수: wlp_ot_note_add / edit / void / read / list · wlp_ot_mark_seen · wlp_ot_flags(건별 NEW·바뀜·안 읽은 특이사항)
--  기존 함수(wlp_cases, wlp_set_progress …)의 반환 모양은 바꾸지 않아요. 화면이 wlp_cases() 결과에 wlp_ot_flags() 를 합쳐서 써요.
--  회원 본인 화면에서 쓰는 조회에는 노트가 없어요 (표 읽기는 센터·배정 트레이너만).

-- ============================================================ 1. 칸 추가
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'wlp_ot_cases' and column_name = 'trainer_seen_at') then
    alter table wlp_ot_cases add column trainer_seen_at timestamptz;
    update wlp_ot_cases set trainer_seen_at = now() where trainer_id is not null;   -- 이미 배정돼 있던 건은 확인한 것으로 (처음 한 번만)
  end if;
end $$;
alter table wlp_ot_cases add column if not exists info_updated_at timestamptz;

-- ============================================================ 2. 트리거
create or replace function wlp_ot_cases_track() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    if new.trainer_id is distinct from old.trainer_id then
      new.trainer_seen_at := null;                                         -- 새 담당에게는 아직 안 본 건
      if new.trainer_id is not null then new.assigned_at := now(); end if;
    end if;
    if (new.name, new.phone, new.pref_time, new.sex, new.age, new.months, new.note, new.med_memo)
         is distinct from (old.name, old.phone, old.pref_time, old.sex, old.age, old.months, old.note, old.med_memo)
       and auth.uid() is distinct from new.trainer_id then                 -- 담당 트레이너 본인이 바꾼 것은 '바뀜'이 아니에요
      new.info_updated_at := now();
    end if;
  end if;
  return new;
end $$;
drop trigger if exists wlp_ot_cases_track_trg on wlp_ot_cases;
create trigger wlp_ot_cases_track_trg before insert or update on wlp_ot_cases for each row execute function wlp_ot_cases_track();

create or replace function wlp_leads_track() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.answers is distinct from old.answers then
    update wlp_ot_cases set info_updated_at = now() where lead_id = new.id and trainer_id is not null and trainer_id is distinct from auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists wlp_leads_track_trg on wlp_leads;
create trigger wlp_leads_track_trg after update on wlp_leads for each row execute function wlp_leads_track();

-- ============================================================ 3. 특이사항 표
create table if not exists wlp_ot_notes (
  id bigserial primary key,
  case_id bigint not null,                       -- wlp_ot_cases.id
  author_id uuid not null,                       -- 쓴 사람 (wlp_staff.user_id)
  author_role text not null check (author_role in ('trainer', 'center')),
  kind text check (kind is null or kind in ('연락 안 됨', '시간 조정 요청', '거절 의사', '연락처 확인 필요', '일정 미룸', '기타')),
  body text not null check (char_length(body) between 1 and 500),
  voided boolean not null default false,         -- 지우지 않고 취소선 처리
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  read_by_center_at timestamptz,                 -- 센터가 읽은 시각 (트레이너가 쓴 글에만)
  read_by_trainer_at timestamptz                 -- 트레이너가 읽은 시각 (센터 답글에만)
);
create index if not exists wlp_ot_notes_case_ix on wlp_ot_notes(case_id, created_at desc);
create index if not exists wlp_ot_notes_unread_center_ix on wlp_ot_notes(case_id) where author_role = 'trainer' and read_by_center_at is null;

alter table wlp_ot_notes enable row level security;
drop policy if exists wlp_ot_notes_sel on wlp_ot_notes;
create policy wlp_ot_notes_sel on wlp_ot_notes for select
  using (wlp_is_center() or exists (select 1 from wlp_ot_cases c where c.id = wlp_ot_notes.case_id and c.trainer_id = auth.uid()));   -- 센터 + 지금 담당 트레이너만 (담당이 바뀌면 새 담당이 이전 기록도 봐요)
revoke all on wlp_ot_notes from anon, authenticated;
grant select on wlp_ot_notes to authenticated;                                 -- 쓰기는 아래 함수로만
revoke all on sequence wlp_ot_notes_id_seq from anon, authenticated;

-- ============================================================ 4. 함수
-- 이 건에서 나는 누구인가: 담당 트레이너면 'trainer', 아니고 센터면 'center', 아니면 null
create or replace function wlp_ot_note_role(p_case bigint) returns text language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return null; end if;
  if exists (select 1 from wlp_ot_cases c where c.id = p_case and c.trainer_id = auth.uid() and c.deleted_at is null) then return 'trainer'; end if;
  if wlp_is_center() then return 'center'; end if;
  return null;
end $$;
revoke all on function wlp_ot_note_role(bigint) from public, anon, authenticated;

create or replace function wlp_ot_note_add(p_case bigint, p_kind text, p_body text) returns jsonb language plpgsql security definer set search_path = public as $$
declare r text := wlp_ot_note_role(p_case); b text := btrim(coalesce(p_body, '')); k text := nullif(btrim(coalesce(p_kind, '')), ''); n wlp_ot_notes%rowtype;
begin
  if r is null then raise exception '이 회원의 특이사항은 담당 트레이너와 센터만 쓸 수 있어요'; end if;
  if char_length(b) < 1 or char_length(b) > 500 then raise exception '내용은 1~500자로 적어 주세요'; end if;
  if k is not null and k not in ('연락 안 됨', '시간 조정 요청', '거절 의사', '연락처 확인 필요', '일정 미룸', '기타') then raise exception '종류가 올바르지 않아요'; end if;
  insert into wlp_ot_notes(case_id, author_id, author_role, kind, body) values (p_case, auth.uid(), r, k, b) returning * into n;
  return jsonb_build_object('id', n.id, 'author_role', n.author_role, 'kind', n.kind, 'body', n.body, 'created_at', n.created_at);
end $$;

-- 내 글 고치기: 트레이너가 쓴 글을, 센터가 읽기 전까지만
create or replace function wlp_ot_note_edit(p_id bigint, p_body text) returns jsonb language plpgsql security definer set search_path = public as $$
declare b text := btrim(coalesce(p_body, '')); n wlp_ot_notes%rowtype;
begin
  select * into n from wlp_ot_notes where id = p_id;
  if n.id is null or n.author_id is distinct from auth.uid() or n.author_role <> 'trainer' then raise exception '내가 쓴 특이사항만 고칠 수 있어요'; end if;
  if n.read_by_center_at is not null then raise exception '센터가 이미 읽어서 고칠 수 없어요. 취소선으로 바꾸고 새로 적어 주세요'; end if;
  if char_length(b) < 1 or char_length(b) > 500 then raise exception '내용은 1~500자로 적어 주세요'; end if;
  update wlp_ot_notes set body = b, edited_at = now() where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- 취소선 처리 (지우지 않아요). 다시 누르면 되돌려요
create or replace function wlp_ot_note_void(p_id bigint, p_void boolean default true) returns jsonb language plpgsql security definer set search_path = public as $$
declare n wlp_ot_notes%rowtype;
begin
  select * into n from wlp_ot_notes where id = p_id;
  if n.id is null or n.author_id is distinct from auth.uid() or n.author_role <> 'trainer' then raise exception '내가 쓴 특이사항만 바꿀 수 있어요'; end if;
  update wlp_ot_notes set voided = coalesce(p_void, true) where id = p_id;
  return jsonb_build_object('ok', true);
end $$;

-- 읽음 표시: 센터는 트레이너가 쓴 글을, 트레이너는 센터 답글을 읽은 것으로
create or replace function wlp_ot_note_read(p_case bigint) returns int language plpgsql security definer set search_path = public as $$
declare r text := wlp_ot_note_role(p_case); c int := 0;
begin
  if r = 'trainer' then
    update wlp_ot_notes set read_by_trainer_at = now() where case_id = p_case and author_role = 'center' and read_by_trainer_at is null;
  elsif r = 'center' then
    update wlp_ot_notes set read_by_center_at = now() where case_id = p_case and author_role = 'trainer' and read_by_center_at is null;
  else raise exception '이 회원의 특이사항을 볼 수 없어요';
  end if;
  get diagnostics c = row_count; return c;
end $$;

create or replace function wlp_ot_notes_list(p_case bigint) returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if wlp_ot_note_role(p_case) is null then raise exception '이 회원의 특이사항을 볼 수 없어요'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'author_role', n.author_role, 'author_name', coalesce(s.name, case n.author_role when 'center' then '센터' else '트레이너' end),
      'kind', n.kind, 'body', n.body, 'voided', n.voided, 'created_at', n.created_at, 'edited_at', n.edited_at,
      'read_by_center_at', n.read_by_center_at, 'read_by_trainer_at', n.read_by_trainer_at, 'mine', n.author_id = auth.uid()) order by n.created_at desc, n.id desc)
    from wlp_ot_notes n left join wlp_staff s on s.user_id = n.author_id where n.case_id = p_case), '[]'::jsonb);
end $$;

-- 상세를 열었어요 (NEW · 바뀜 표시를 지워요). 담당 트레이너 본인만
create or replace function wlp_ot_mark_seen(p_case bigint) returns boolean language plpgsql security definer set search_path = public as $$
begin
  update wlp_ot_cases set trainer_seen_at = now() where id = p_case and trainer_id = auth.uid();
  return found;
end $$;

-- 건별 표시: NEW · 바뀜 · 안 읽은 특이사항 · 마지막 특이사항 (내가 볼 수 있는 건만)
create or replace function wlp_ot_flags() returns table(case_id bigint, is_new boolean, is_changed boolean, unread_notes int, note_count int, last_note jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  return query
  select c.id,
    coalesce(c.trainer_id = auth.uid() and c.trainer_seen_at is null, false),
    coalesce(c.trainer_id = auth.uid() and c.trainer_seen_at is not null and c.info_updated_at is not null and c.info_updated_at > c.trainer_seen_at, false),
    coalesce((select count(*)::int from wlp_ot_notes n where n.case_id = c.id and not n.voided and
       case when c.trainer_id = auth.uid() then n.author_role = 'center' and n.read_by_trainer_at is null
            else n.author_role = 'trainer' and n.read_by_center_at is null end), 0),
    coalesce((select count(*)::int from wlp_ot_notes n where n.case_id = c.id and not n.voided), 0),
    (select jsonb_build_object('kind', n.kind, 'body', n.body, 'author_role', n.author_role, 'created_at', n.created_at)
       from wlp_ot_notes n where n.case_id = c.id and not n.voided order by n.created_at desc, n.id desc limit 1)
  from wlp_ot_cases c
  where c.deleted_at is null and (c.trainer_id = auth.uid() or wlp_is_center());
end $$;

revoke all on function wlp_ot_note_add(bigint, text, text), wlp_ot_note_edit(bigint, text), wlp_ot_note_void(bigint, boolean), wlp_ot_note_read(bigint),
  wlp_ot_notes_list(bigint), wlp_ot_mark_seen(bigint), wlp_ot_flags() from public, anon;
grant execute on function wlp_ot_note_add(bigint, text, text), wlp_ot_note_edit(bigint, text), wlp_ot_note_void(bigint, boolean), wlp_ot_note_read(bigint),
  wlp_ot_notes_list(bigint), wlp_ot_mark_seen(bigint), wlp_ot_flags() to authenticated;
