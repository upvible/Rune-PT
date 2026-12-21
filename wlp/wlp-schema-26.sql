-- 워라플 수업정산기 · 26단계: 회원 카드에 "지난달 소진 횟수" 칸 (재등록 예상 시점 계산용)
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
--   pace_n     : 그 달에 소진한 수업 횟수 (정산표·엑셀에서 옮겨 적은 값)
--   pace_month : 그 값이 어느 달 것인지 ('2026-11' 처럼). 지난달 값일 때만 계산에 써요.
--   앱이 기록한 지난달 완료 수업 수와 비교해 더 큰 쪽을 써요. 새 칸만 더하는 작업이라 기존 데이터는 그대로예요.
alter table wlp_people add column if not exists pace_n int check (pace_n is null or pace_n >= 0);
alter table wlp_people add column if not exists pace_month text check (pace_month is null or pace_month ~ '^[0-9]{4}-[0-9]{2}$');
