-- timesaver-schema-6: 전용 링크에 선생님 이름 붙이기 (타임세이버 제목 옆에 "범운T"처럼 보여 주려고) — 여러 번 실행해도 안전해요
-- 전제: timesaver schema-4 가 이미 실행됨. 이름은 WLP 링크 카드에서 저장돼요.
alter table public.ts_links add column if not exists label text;

-- 열쇠 → 이름 (로그인 없이. 열쇠가 없거나 꺼졌으면 빈 값)
create or replace function public.ts_link_who(p_token text) returns text language sql stable security definer set search_path = public as $$
  select label from public.ts_links where token = p_token and revoked_at is null $$;

-- 이름 저장 (WLP 로그인 필요. 본인 것만, 센터 관리자는 다른 선생님 것도)
create or replace function public.ts_link_label_set(p_staff uuid, p_label text) returns void language plpgsql security definer set search_path = public as $$
declare sid uuid := coalesce(p_staff, auth.uid());
begin
  if auth.uid() is null or not public.wlp_is_staff() then raise exception '선생님 계정으로 로그인해 주세요'; end if;
  if sid <> auth.uid() and not public.wlp_is_center() then raise exception '센터 관리자만 다른 선생님 이름을 저장할 수 있어요'; end if;
  update public.ts_links set label = left(nullif(trim(p_label), ''), 20) where staff_id = sid and revoked_at is null;
end $$;

revoke all on function public.ts_link_who(text) from public;
grant execute on function public.ts_link_who(text) to anon, authenticated;
revoke all on function public.ts_link_label_set(uuid, text) from public, anon;
grant execute on function public.ts_link_label_set(uuid, text) to authenticated;
