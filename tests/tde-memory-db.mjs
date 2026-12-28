// 시험용 가짜 DB. 실제 표의 고유 조건과 함께 삭제를 흉내 냅니다.
export function memoryDb() {
  const t = { interviews: [], answers: [], questions: [], reports: [], rate: new Map() };
  let seq = 0;
  const drop = ids => {
    t.interviews = t.interviews.filter(r => !ids.includes(r.id));
    for (const k of ['answers', 'questions', 'reports']) t[k] = t[k].filter(r => !ids.includes(r.interview_id));
  };
  return {
    tables: t,
    async hit(key, limit) { const n = (t.rate.get(key) || 0) + 1; t.rate.set(key, n); return n <= limit; },
    async purge(before) { drop(t.interviews.filter(r => r.updated_at < before).map(r => r.id)); },
    async createInterview(row) { t.interviews.push({ id: 'i' + ++seq, status: 'answering', finished_at: null, published_at: null, ...row }); },
    async findByHash(hash) { return t.interviews.find(r => r.token_hash === hash) || null; },
    async updateInterview(id, patch) { Object.assign(t.interviews.find(r => r.id === id), patch); },
    async deleteInterview(id) { drop([id]); },
    async listAnswers(id) { return t.answers.filter(r => r.interview_id === id); },
    async listQuestions(id) { return t.questions.filter(r => r.interview_id === id); },
    async upsertAnswer(row) {
      const hit = t.answers.find(r => r.interview_id === row.interview_id && r.question_key === row.question_key);
      if (hit) Object.assign(hit, row); else t.answers.push({ id: ++seq, ...row });
    }
  };
}
