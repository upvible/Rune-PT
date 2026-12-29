// 시험용 가짜 DB. 실제 표의 고유 조건과 함께 삭제를 흉내 냅니다.
export function memoryDb() {
  const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  const t = { interviews: [], answers: [], questions: [], reports: [], calls: [], rate: new Map() };
  let seq = 0;
  const drop = ids => {
    t.interviews = t.interviews.filter(r => !ids.includes(r.id));
    for (const k of ['answers', 'questions', 'reports']) t[k] = t[k].filter(r => !ids.includes(r.interview_id));
  };
  return {
    tables: t,
    async hit(key, limit) { const n = (t.rate.get(key) || 0) + 1; t.rate.set(key, n); return n <= limit; },
    async purge(before) { drop(t.interviews.filter(r => r.updated_at < before).map(r => r.id)); },
    async createInterview(row) { t.interviews.push({ id: uuid(++seq), status: 'answering', finished_at: null, published_at: null, ...row }); },
    async findByHash(hash) { return t.interviews.find(r => r.token_hash === hash) || null; },
    async updateInterview(id, patch) { Object.assign(t.interviews.find(r => r.id === id), patch); },
    async deleteInterview(id) { drop([id]); },
    async listAnswers(id) { return t.answers.filter(r => r.interview_id === id); },
    async listQuestions(id) { return t.questions.filter(r => r.interview_id === id); },
    async findById(id) { return t.interviews.find(r => r.id === id) || null; },
    async listInterviews() { return t.interviews.map(r => ({ ...r, tde_answers: t.answers.filter(a => a.interview_id === r.id) })); },
    async listReports(id) { return t.reports.filter(r => r.interview_id === id).reverse(); },
    async insertQuestion(row) { t.questions.push({ id: ++seq, ...row }); },
    async getReport(id, hash) { return t.reports.find(r => r.interview_id === id && r.input_hash === hash) || null; },
    async claimReport(id, hash, staleBefore, at) {
      const r = t.reports.find(x => x.interview_id === id && x.input_hash === hash);
      if (!r) { t.reports.push({ interview_id: id, input_hash: hash, status: 'running', conclusion: null, deep: null, ledger: null, created_at: at }); return true; }
      if (!(r.status === 'failed' || r.status === 'redo' || (r.status === 'running' && r.created_at < staleBefore))) return false;
      Object.assign(r, { status: 'running', error: null, created_at: at });
      return true;
    },
    async saveReport(id, hash, patch) { const r = t.reports.find(x => x.interview_id === id && x.input_hash === hash); if (r) Object.assign(r, patch); },
    async addAiQuestion(row) { if (!t.questions.some(q => q.interview_id === row.interview_id && q.question_key === row.question_key)) t.questions.push({ id: ++seq, ...row }); },
    async insertCall(row) { t.calls.push({ created_at: new Date().toISOString(), ...row }); },
    async countCalls(id) { return t.calls.filter(r => r.interview_id === id).length; },
    async listCalls(since) { return t.calls.filter(r => r.created_at >= since); },
    async markRedo(id) { for (const r of t.reports) if (r.interview_id === id) r.status = 'redo'; },
    async upsertAnswer(row) {
      const hit = t.answers.find(r => r.interview_id === row.interview_id && r.question_key === row.question_key);
      if (hit) Object.assign(hit, row); else t.answers.push({ id: ++seq, ...row });
    }
  };
}
