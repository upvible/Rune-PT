// Supabase 표를 handler 가 쓰는 모양으로 감쌉니다. 오류 메시지에는 값이 섞일 수 있어 코드만 넘깁니다.
export function supabaseDb(client) {
  const run = async q => {
    const { data, error } = await q;
    if (error) throw Object.assign(new Error('db'), { code: error.code || 'db' });
    return data;
  };
  const t = name => client.from(name);
  return {
    hit: (key, limit, seconds) => run(client.rpc('tde_hit', { p_key: key, p_limit: limit, p_window: seconds })),
    purge: before => run(t('tde_interviews').delete().lt('updated_at', before)),
    createInterview: row => run(t('tde_interviews').insert(row)),
    findByHash: hash => run(t('tde_interviews').select('*').eq('token_hash', hash).maybeSingle()),
    updateInterview: (id, patch) => run(t('tde_interviews').update(patch).eq('id', id)),
    deleteInterview: id => run(t('tde_interviews').delete().eq('id', id)),
    listAnswers: id => run(t('tde_answers').select('*').eq('interview_id', id).order('id')),
    listQuestions: id => run(t('tde_questions').select('*').eq('interview_id', id).order('id')),
    upsertAnswer: row => run(t('tde_answers').upsert(row, { onConflict: 'interview_id,question_key' }))
  };
}
