-- wlp-schema-11: 회원 카드에 수업권 총 횟수 (남은 횟수 = 총 횟수 - 완료한 PT 수업 수)
-- 선행: wlp-schema-9. 여러 번 실행해도 안전해요.
alter table wlp_people add column if not exists pass_total int check (pass_total is null or pass_total >= 0);
