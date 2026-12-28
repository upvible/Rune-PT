import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { createHandler } from './handler.mjs';
import { supabaseDb } from './db.mjs';

const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; // Supabase 가 넣어 주는 환경 변수
const client = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });
const origins = (Deno.env.get('TDE_ORIGINS') || 'https://upvible.github.io').split(',');

// 관리자 계정의 사용자 번호. Supabase 비밀값 TDE_OWNER_ID 에 둡니다
const ownerId = Deno.env.get('TDE_OWNER_ID') || '';
const verifyUser = async (jwt: string) => (await client.auth.getUser(jwt)).data.user?.id ?? null;

Deno.serve(createHandler({ db: supabaseDb(client), ipSalt: key, origins, ownerId, verifyUser }));
