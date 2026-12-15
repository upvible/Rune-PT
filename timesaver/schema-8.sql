-- 타임세이버 8단계: 회원 카드의 "구글 표기"(다른 이름 표기) 저장 칸
-- Supabase 의 SQL Editor 에 붙여 넣고 Run 한 번만 눌러 주세요. 여러 번 눌러도 안전해요. 기존 데이터는 바뀌지 않아요.
alter table public.wlp_people add column if not exists aliases text[] not null default '{}';
