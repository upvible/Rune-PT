// 결론 → 추천 → (관리자가 펼치면) 근거 자료. 화면 요청과 따로 뒤에서 돕니다.
// 함수 한 번은 150초까지라 결론과 추천을 서로 다른 호출로 나눠요(kick 이 자기 자신을 다시 부릅니다).
import { sha256, inputHash } from './hash.mjs';

const STALE = 10 * 60 * 1000; // 이 시간 넘게 '분석 중' 이면 멈춘 것으로 보고 다시 맡습니다

export function createJobs({ db, ai, kick, background, now }) {
  const iso = ms => new Date(ms).toISOString();

  async function mark(id, status) {
    const me = await db.findById(id);
    if (me && me.status !== 'published') await db.updateInterview(id, { status });
  }
  async function failed(id, hash, error) {
    await db.saveReport(id, hash, { status: 'failed', error });
    await mark(id, 'failed');
  }
  function later(id, hash, run) {
    background(run().catch(async e => {
      console.error('tde job error', String(e?.code || e?.name || 'unknown'));
      try { await failed(id, hash, 'server'); } catch { /* 10분 뒤 다시 맡을 수 있어요 */ }
    }));
  }

  async function toDeep(id, hash, byOwner) {
    try { await kick({ action: 'job', id, hash, byOwner }); }
    catch { await failed(id, hash, 'kick'); }
  }

  return {
    // 같은 답변(hash)은 두 번 분석하지 않습니다. 실패했거나 다시 하기를 누른 것만 다시 맡아요
    async start(id, { byOwner = false } = {}) {
      const answers = await db.listAnswers(id);
      if (!answers.length) return false;
      const hash = await inputHash(answers);
      const before = await db.getReport(id, hash);
      // 선생님 화면은 실패한 분석을 다시 돌리지 않습니다
      if (before && !byOwner) return false;
      const resume = before?.status === 'failed' && !!before.conclusion && !before.deep;
      if (!(await db.claimReport(id, hash, iso(now() - STALE), iso(now())))) return false;
      await mark(id, 'analyzing');
      later(id, hash, async () => {
        if (!resume) {
          const out = await ai.conclusion(id, answers, byOwner);
          if (out.error) return failed(id, hash, out.error);
          await db.saveReport(id, hash, { conclusion: out.value, deep: null, ledger: null, model: out.model });
        }
        await toDeep(id, hash, byOwner);
      });
      return true;
    },

    async deep(id, hash, byOwner) {
      const report = await db.getReport(id, hash);
      if (report?.status !== 'running' || !report.conclusion) return;
      later(id, hash, async () => {
        const answers = await db.listAnswers(id);
        if ((await inputHash(answers)) !== hash) return failed(id, hash, 'changed');
        const out = await ai.deep(id, answers, report.conclusion, byOwner);
        if (out.error) return failed(id, hash, out.error);
        await db.saveReport(id, hash, { deep: out.value, status: 'ok', error: null });
        for (const q of out.value.ask) {
          await db.addAiQuestion({ interview_id: id, question_key: 'x' + (await sha256(q.question)).slice(0, 12), domain_code: q.code, question: q.question, source: 'ai' });
        }
        await mark(id, 'analyzed');
      });
    },

    // 근거 자료는 한 번만. 5분 안에 다시 펼쳐도 두 번 부르지 않습니다
    async ledger(me, hash) {
      if (!(await db.hit('ledger:' + me.id + ':' + hash.slice(0, 16), 1, 300))) return;
      background((async () => {
        const answers = await db.listAnswers(me.id);
        const out = await ai.ledger(me.id, answers, me.name, iso(now()).slice(0, 10));
        if (!out.error) await db.saveReport(me.id, hash, { ledger: out.value });
      })().catch(e => console.error('tde job error', String(e?.code || e?.name || 'unknown'))));
    }
  };
}
