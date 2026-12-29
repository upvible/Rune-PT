import { createClient } from 'npm:@supabase/supabase-js@2.45.4';
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0';
import { createHandler } from './handler.mjs';
import { supabaseDb } from './db.mjs';
import { createAi, CAPS, MODEL } from './ai.mjs';
import { sha256 } from './hash.mjs';
// 지시문은 공개 저장소에 없어요. 올리기 전에 deploy.sh 가 주인 컴퓨터에서 복사합니다
import * as brain from './private/brain.mjs';

const url = Deno.env.get('SUPABASE_URL')!;
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; // Supabase 가 넣어 주는 환경 변수
const client = createClient(url, key, { auth: { persistSession: false } });
const db = supabaseDb(client);
const origins = (Deno.env.get('TDE_ORIGINS') || 'https://upvible.github.io').split(',');

// 관리자 계정의 사용자 번호. Supabase 비밀값 TDE_OWNER_ID 에 둡니다
const ownerId = Deno.env.get('TDE_OWNER_ID') || '';
const verifyUser = async (jwt: string) => (await client.auth.getUser(jwt)).data.user?.id ?? null;

// Claude API 키가 없으면 정해진 질문만 묻고, 분석은 /tde-analyze 로 합니다
const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
const caps = { day: Number(Deno.env.get('TDE_DAILY_CAP') || CAPS.day), person: Number(Deno.env.get('TDE_PERSON_CAP') || CAPS.person) };
const ai = apiKey ? createAi({ client: new Anthropic({ apiKey }), brain, db, caps, model: Deno.env.get('TDE_MODEL') || MODEL }) : null;
const auto = Deno.env.get('TDE_AUTO') !== 'off'; // off 면 되묻기만 하고 자동 분석은 안 해요

const jobKey = await sha256(key + '|tde-job');
const kick = async (body: unknown) => {
  const res = await fetch(`${url}/functions/v1/tde`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tde-job': jobKey }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('kick');
};
// @ts-ignore Supabase 가 주는 기능: 응답을 보낸 뒤에도 일을 마저 합니다
const background = (p: Promise<unknown>) => EdgeRuntime.waitUntil(p);

Deno.serve(createHandler({ db, ipSalt: key, origins, ownerId, verifyUser, ai, auto, jobKey, kick, background }));
