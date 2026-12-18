-- (주의: 1번 note_mode 칸은 이미 있던 칸과 이름이 겹쳐 건너뛰어졌어요. 노트 방식은 24단계의 mv_mode 칸을 써요.)
-- 워라플 수업정산기 · 20단계: 회원별 노트 방식 (운동중심 / 회원중심) · 에피소드 표 · 수업 기록의 에피소드 연결
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 전제: wlp-schema-9.sql (wlp_people · wlp_lessons · wlp_owns_person · wlp_is_staff · wlp_is_center) 이 이미 실행됨.
--
--  1. wlp_people.note_mode — 'exercise'(기본값, 지금 방식) | 'member'(회원중심 무브먼트 노트). 바꾸는 사람은 담당 트레이너뿐이에요
--     (wlp_people_upd 정책이 owner_id = 내 계정일 때만 수정을 허락해요. 새 정책은 필요 없어요).
--  2. wlp_episodes — 회원별 에피소드 (번호 · 이름 · 확정 여부 · 숨김). 지우지 않고 hidden 으로 숨겨요.
--  3. wlp_lessons.episode_id · mv — 수업이 속한 에피소드, 무브먼트 노트 내용(JSON)
-- 기존 회원·기존 수업에는 아무 영향이 없어요 (기본값 exercise, 새 칸은 비어 있어요).
-- 에피소드 만들기·5개 한도·노트 저장은 다음 PR(무브먼트 노트 화면)에서 앱이 이 표에 직접 써요.

-- ============================================================ 1. 회원 카드: 노트 방식
alter table wlp_people add column if not exists note_mode text not null default 'exercise'
  check (note_mode in ('exercise', 'member'));

-- ============================================================ 2. 에피소드
create table if not exists wlp_episodes (
  id bigserial primary key,
  person_id uuid not null references wlp_people(id) on delete cascade,
  no int not null check (no >= 1),                 -- 회원별 회차 번호 (ep13 → 13)
  name text not null default '' check (char_length(name) <= 40),
  confirmed boolean not null default false,        -- 제출할 때 확정. 확정 뒤에도 이름은 고칠 수 있어요
  hidden boolean not null default false,           -- 최근 5개를 넘으면 가장 오래된 것을 숨겨요 (기록은 그대로)
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (person_id, no)
);
create index if not exists wlp_episodes_person_ix on wlp_episodes(person_id, no desc);

alter table wlp_episodes enable row level security;
drop policy if exists wlp_episodes_sel on wlp_episodes;
create policy wlp_episodes_sel on wlp_episodes for select using (wlp_owns_person(person_id) or wlp_is_center());
drop policy if exists wlp_episodes_ins on wlp_episodes;
create policy wlp_episodes_ins on wlp_episodes for insert with check (wlp_is_staff() and wlp_owns_person(person_id));
drop policy if exists wlp_episodes_upd on wlp_episodes;
create policy wlp_episodes_upd on wlp_episodes for update using (wlp_owns_person(person_id)) with check (wlp_is_staff() and wlp_owns_person(person_id));
-- 지우기 정책은 만들지 않아요 (숨기기만)

-- ============================================================ 3. 수업 기록
alter table wlp_lessons add column if not exists episode_id bigint references wlp_episodes(id) on delete set null;
alter table wlp_lessons add column if not exists mv jsonb;   -- 오늘 상태 · 목표 결정 · 1/2/3안 · 과제 · 회원 반응 (앱이 만든 JSON 그대로)
create index if not exists wlp_lessons_episode_ix on wlp_lessons(episode_id) where episode_id is not null;
