-- 워라플 수업정산기 · 24단계: 회원 카드의 노트 방식 칸 (mv_mode)
-- 실행: Supabase 의 SQL Editor 에 이 파일을 통째로 붙여 넣고 Run. 몇 번 실행해도 안전해요.
--
-- 왜 필요한가요: wlp_people.note_mode 는 9b 단계부터 "마지막에 쓴 노트(classic/free)" 용으로 이미 있어서,
--   20단계에서 같은 이름으로 만들려던 칸이 건너뛰어졌어요. 그 칸에는 'member' 를 저장할 수 없어요.
--   그래서 회원중심/운동중심 설정은 새 칸 mv_mode 에 따로 저장해요. note_mode 는 그대로 둬요.
-- 바꾸는 사람은 담당 트레이너뿐이에요 (wlp_people_upd 정책: owner_id = 내 계정).
alter table wlp_people add column if not exists mv_mode text not null default 'exercise'
  check (mv_mode in ('exercise', 'member'));
