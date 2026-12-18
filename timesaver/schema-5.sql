-- timesaver-schema-5: 내 캘린더 주소(ICS) 연결 — 여러 번 실행해도 안전해요
-- 전제: wlp-schema-1 ~ 13, timesaver schema-2·3·4 가 이미 실행됨.
-- 선생님이 구글·애플·삼성 캘린더의 "공유 주소"를 한 번 붙여 넣으면, 서버가 그 주소에서 일정 파일을 대신 가져다 줘요(브라우저는 다른 사이트 파일을 직접 못 읽어요).
-- 읽기만 해요. 원본 캘린더는 바뀌지 않아요. 가져올 수 있는 곳은 아래 허용 목록의 사이트뿐이에요(서버가 엉뚱한 주소를 열지 못하게 막아요).
-- 주소 자체가 비밀번호 역할을 해요. 표는 바깥에서 직접 못 읽고, 아래 함수로만 열려요.

-- 1) 서버가 다른 사이트에서 파일을 가져오는 기능 (Supabase 기본 제공 확장)
create extension if not exists http with schema extensions;

-- 2) 연결 표
create table if not exists public.cal_feeds (
  staff_id   uuid primary key,
  url        text not null,
  last_sync  timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
alter table public.cal_feeds enable row level security;
revoke all on public.cal_feeds from anon, authenticated;

-- 3) 누구의 연결인지: 링크 열쇠가 있으면 열쇠로, 없으면 WLP 로그인으로
create or replace function public.feed_staff(p_token text) returns uuid language plpgsql stable security definer set search_path = public as $$
declare sid uuid;
begin
  if p_token is not null and p_token <> '' then
    sid := public.ts_resolve(p_token);
    if sid is null then raise exception '링크가 올바르지 않거나 꺼졌어요'; end if;
    return sid;
  end if;
  if auth.uid() is null or not public.wlp_is_staff() then raise exception '선생님 계정으로 로그인하거나 전용 링크로 열어 주세요'; end if;
  return auth.uid();
end $$;
revoke all on function public.feed_staff(text) from public, anon, authenticated;

-- 4) 주소 허용 목록 검사
create or replace function public.feed_url_ok(u text) returns boolean language sql immutable as $$
  select u ~* '^https://(calendar\.google\.com|www\.google\.com|p[0-9]+-caldav\.icloud\.com|[a-z0-9-]+\.icloud\.com|outlook\.live\.com|outlook\.office365\.com|calendar\.live\.com)/[^[:space:]]*$' and length(u) < 1000 $$;

-- 5) 저장·확인·끄기
create or replace function public.feed_set(p_token text, p_url text) returns void language plpgsql security definer set search_path = public as $$
declare sid uuid := public.feed_staff(p_token); u text := regexp_replace(trim(coalesce(p_url, '')), '^webcal://', 'https://', 'i');
begin
  if not public.feed_url_ok(u) then raise exception '구글·애플·아웃룩 캘린더 공유 주소만 연결할 수 있어요'; end if;
  insert into public.cal_feeds (staff_id, url) values (sid, u)
  on conflict (staff_id) do update set url = excluded.url, last_sync = null, last_error = null;
end $$;

create or replace function public.feed_get(p_token text) returns table (host text, last_sync timestamptz, last_error text) language plpgsql security definer set search_path = public as $$
declare sid uuid := public.feed_staff(p_token);
begin
  return query select substring(f.url from '^https://([^/]+)'), f.last_sync, f.last_error from public.cal_feeds f where f.staff_id = sid;
end $$;

create or replace function public.feed_clear(p_token text) returns void language plpgsql security definer set search_path = public as $$
declare sid uuid := public.feed_staff(p_token);
begin delete from public.cal_feeds where staff_id = sid; end $$;

-- 6) 서버가 주소에서 일정 파일(ICS 글)을 가져와 돌려줘요. 정리·저장은 앱이 해요.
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

-- 7) 권한: 열쇠로(anon)도, 로그인으로(authenticated)도 부를 수 있어요
do $$ declare f text; begin
  foreach f in array array['feed_set(text,text)', 'feed_get(text)', 'feed_clear(text)', 'feed_fetch(text)'] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;
