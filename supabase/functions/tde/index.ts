import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import { createHandler } from './handler.mjs';
import { supabaseDb } from './db.mjs';

const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; // Supabase 가 넣어 주는 환경 변수
const client = createClient(Deno.env.get('SUPABASE_URL')!, key, { auth: { persistSession: false } });
const origins = (Deno.env.get('TDE_ORIGINS') || 'https://upvible.github.io').split(',');

Deno.serve(createHandler({ db: supabaseDb(client), ipSalt: key, origins }));
