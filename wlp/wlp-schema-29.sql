-- 워라플 · 29단계: 타임세이버 오늘 수업 카드의 별점 · 과제/영상 발송 체크 · OT 친밀도 · 다음 일정 약속
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
-- 선행: wlp-schema-9.sql (wlp_is_staff, wlp_schedule).
-- 되돌리기: drop table wlp_class_extra;  (이 표에 적은 값만 사라져요)
-- 회원 화면에는 내보내지 않아요. 적은 선생님 본인만 읽고 쓸 수 있어요.

create table if not exists wlp_class_extra (
  schedule_id bigint primary key references wlp_schedule(id) on delete cascade,
  staff_id uuid not null default auth.uid(),
  rating int check (rating between 1 and 5),
  hw_sent boolean not null default false,
  video_sent boolean not null default false,
  rapport int check (rapport between 1 and 3),       -- OT 친밀도: 1 낮음 · 2 보통 · 3 높음
  next_day date,                                     -- OT 다음 일정 약속
  next_start int check (next_start between 0 and 1439),
  updated_at timestamptz not null default now()
);
alter table wlp_class_extra enable row level security;
drop policy if exists wlp_class_extra_own on wlp_class_extra;
create policy wlp_class_extra_own on wlp_class_extra for all
  using (staff_id = auth.uid() and wlp_is_staff())
  with check (staff_id = auth.uid() and wlp_is_staff());
revoke all on wlp_class_extra from anon;
grant select, insert, update, delete on wlp_class_extra to authenticated;
