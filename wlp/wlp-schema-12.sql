-- wlp-schema-12: 회원 카드의 잔여수업
-- 선행: wlp-schema-9. 여러 번 실행해도 안전해요. (wlp-schema-11 은 쓰지 않아요)
alter table wlp_people add column if not exists pass_left int check (pass_left is null or pass_left >= 0);  -- 선생님이 넣은 잔여 횟수
alter table wlp_people add column if not exists pass_n int;                                                  -- 그때까지 완료한 PT 수업 수 (이후 완료분만큼 잔여가 줄어요)
