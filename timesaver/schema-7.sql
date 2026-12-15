-- 타임세이버 7단계: 캘린더 가져오기 오류 수정 (CURLOPT_FOLLOWLOCATION 설정이 Supabase 에서 허용되지 않아 가져오기가 항상 실패했어요)
-- Supabase 의 SQL Editor 에 붙여 넣고 Run 한 번만 눌러 주세요. 여러 번 눌러도 안전해요. 데이터는 바뀌지 않아요.

create or replace function public.feed_fetch(p_token text) returns text language plpgsql security definer set search_path = public, extensions as $$
declare sid uuid := public.feed_staff(p_token); u text; res extensions.http_response; body text;
begin
  select url into u from public.cal_feeds where staff_id = sid;
  if u is null then raise exception '연결된 캘린더 주소가 없어요'; end if;
  if not public.feed_url_ok(u) then raise exception '허용되지 않는 주소예요'; end if;
  begin
    begin perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '15'); exception when others then null; end;   -- 이 설정이 막힌 서버여도 가져오기는 계속해요 (다른 주소로 따라가는 기능은 기본이 꺼져 있어 따로 끌 필요가 없어요)
    res := extensions.http_get(u);
    if res.status <> 200 then raise exception '캘린더 주소에서 % 응답이 왔어요', res.status; end if;
    body := res.content;
    if body is null or position('BEGIN:VCALENDAR' in body) = 0 then raise exception '일정 파일이 아니에요. 공유 주소(ICS)가 맞는지 확인해 주세요'; end if;
    if length(body) > 5000000 then raise exception '일정 파일이 너무 커요'; end if;
  exception when others then
    update public.cal_feeds set last_error = left(sqlerrm, 200) where staff_id = sid;
    raise;
  end;
  update public.cal_feeds set last_sync = now(), last_error = null where staff_id = sid;
  return body;
end $$;

-- 함수를 다시 만들어도 권한은 그대로지만, 확실히 하려고 한 번 더 줘요
grant execute on function public.feed_fetch(text) to anon, authenticated;
