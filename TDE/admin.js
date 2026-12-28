/* 관리자 화면. 답변·이름·AI 결과는 모두 textContent 로만 넣습니다. */
(() => {
  const { el, button } = TDE;
  const m = document.getElementById('m');
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const cfg = window.WLP_CFG || {};
  // WLP 와 같은 로그인 저장 칸을 써서, 이미 로그인했으면 그대로 들어옵니다
  const sb = !local && window.supabase ? window.supabase.createClient(cfg.SB_URL, cfg.SB_KEY, { auth: { storageKey: 'wlp-auth' } }) : null;
  const STATUS = { answering: '답하는 중', done: '끝냄', analyzing: '분석 중', analyzed: '분석됨', failed: '분석 실패', published: '공개됨' };
  const AREAS = { '01': '전문가 정체성', '02': 'PT 가치관', '03': '코칭 철학과 행동', '04': '고객 관점', '05': 'OT의 목적과 방식', '06': 'PT 서비스와 사업 구조', '07': '개인 브랜딩과 차별성', '08': '미래 방향과 실행' };

  const jwt = async () => (local ? 'dev-owner' : (await sb.auth.getSession()).data.session?.access_token);
  async function api(action, data) {
    const res = await fetch(local ? '/api/tde' : cfg.SB_URL + '/functions/v1/tde', {
      method: 'POST', cache: 'no-store', referrerPolicy: 'no-referrer',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (await jwt()) },
      body: JSON.stringify({ action, ...data })
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(out.error || 'server'), { code: out.error || 'server' });
    return out;
  }

  const show = (...kids) => { m.replaceChildren(...kids); scrollTo(0, 0); };
  const h1 = t => el('h1', { textContent: t });
  const h2 = t => el('h2', { textContent: t });
  const p = (t, cls) => el('p', { textContent: t, className: cls || '' });
  const when = v => (v ? new Date(v).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-');
  const card = (...kids) => el('div', { className: 'card item' }, ...kids);
  const fold = (title, ...kids) => el('details', {}, el('summary', { textContent: title }), ...kids);

  function login() {
    const b = button('Google로 로그인');
    b.onclick = () => sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
    show(h1('TDE 관리자'), el('div', { className: 'row' }, b));
  }
  async function fail(e) {
    if (e.code === 'not_owner') {
      if (!(await jwt())) return login();
      const out = button('다른 계정으로 로그인', null, { className: 'line' });
      out.onclick = async () => { await sb.auth.signOut({ scope: 'local' }); login(); };
      return show(h1('이 계정은 관리자가 아닙니다'), el('div', { className: 'row' }, out));
    }
    const again = button('다시 불러오기'); again.onclick = route;
    show(h1('불러오지 못했습니다'), el('div', { className: 'row' }, again));
  }

  async function list() {
    const { people } = await api('admin_list');
    show(h1('TDE 관리자'), ...(people.length ? people.map(x => el('a', { className: 'card item link', href: '#' + x.id },
      el('b', { textContent: x.name }), el('span', { className: 'tag', textContent: STATUS[x.status] || x.status }),
      el('div', { className: 'soft', textContent: `답변 ${x.count}개 · ${when(x.last)}` }))) : [p('아직 답변이 없습니다')]));
  }

  const won = n => (n / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '만';
  // 매출은 AI 가 아니라 여기서 계산합니다
  const scenarios = price => [['보수적', 0, 1], ['중간', 2, 3], ['낙관적', 4, 6]].map(([n, a, b]) => `${n} ${a}~${b}명: ${a ? won(a * price.low) + '~' : '0~'}${won(b * price.high)} 원`);

  function report(r) {
    const c = r.conclusion, d = r.deep, out = [];
    const items = (rows, t, b, how) => (rows || []).map(x => el('div', { className: 'item' }, el('b', { textContent: x[t] }), x[b] ? p(x[b]) : '', how && x[how] ? p(x[how], 'quote') : ''));
    if (r.stale) out.push(p('분석한 뒤에 답변이 바뀌었습니다', 'err'));
    out.push(card(el('div', { className: 'tag', textContent: '한 줄 결론' }), el('p', { className: 'big', textContent: c.headline })));
    out.push(h2('잘된 수업과 안 된 수업을 가른 것'));
    for (const [key, title] of [['worked', '잘된 수업'], ['failed', '안 된 수업'], ['unclear', '결과를 아직 모르는 수업']]) {
      const rows = (c.cases || []).filter(x => x.result === key);
      if (rows.length) out.push(card(el('b', { textContent: title }), ...rows.map(x => el('div', { className: 'item' }, el('b', { textContent: x.who }), p(x.did), x.quote ? p('“' + x.quote + '”', 'soft') : ''))));
    }
    out.push(p(c.difference));
    out.push(h2('분명한 장점'), ...items(c.strengths, 'title', 'why'), h2('분명한 한계'), ...items(c.limits, 'title', 'why'));
    out.push(h2('진짜 하려는 일'), p(c.mission.line, 'big'), p(c.mission.why));
    if (c.contradiction.says && c.contradiction.does) out.push(h2('가장 큰 모순'), el('b', { textContent: '바라는 것' }), p(c.contradiction.says), el('b', { textContent: '실제로 하는 것' }), p(c.contradiction.does), p(c.contradiction.cost));
    out.push(h2('가장 아픈 비판'), p(c.critique.title, 'big'), ...c.critique.body.map(s => p(s)), c.critique.unless ? p('이 비판이 틀린 경우: ' + c.critique.unless, 'soft') : '');
    if (d) {
      out.push(h2('유리한 회원'), ...items(d.good_fit, 'who', 'why', 'how'));
      if (d.bad_fit.length) out.push(h2('불리한 회원'), ...items(d.bad_fit, 'who', 'why', 'how'));
      out.push(h2('브랜딩과 콘텐츠'), p(d.branding.line, 'big'), p(d.branding.why), d.branding.avoid ? p('피하는 편이 나은 방향: ' + d.branding.avoid) : '', p(d.content.line),
        ...d.content.pillars.map(y => el('div', { className: 'item' }, el('b', { textContent: y.title }), el('ul', {}, ...y.topics.map(s => el('li', { textContent: s }))))));
      if (d.price) out.push(h2('12주 콘텐츠 실험'), el('ul', {}, ...scenarios(d.price).map(s => el('li', { textContent: s }))), p('등록 인원은 예측이 아니라 평가 기준으로 잡은 목표이고, 매출은 순이익이 아닙니다.', 'soft'));
      out.push(h2('이번 주부터 할 일'), ...items(d.next, 'title', 'how'), h2('앞으로의 단계'), ...items(d.roadmap, 'title', 'how'), h2('꼭 해 주고 싶은 말'), ...d.letter.map(s => p(s)));
      if (d.ask.length) out.push(h2('답을 들으면 결론이 달라질 수 있는 질문'), ...d.ask.map(x => p(x.question)));
    }
    const l = r.ledger;
    if (l) {
      const names = { actual_self: '현재의 나', desired_self: '원하는 나', believed_self: '믿는 나', market_self: '시장의 나' };
      out.push(fold('4중 자아 원장', ...Object.entries(names).map(([k, n]) => {
        const e = l.four_self_ledger[k];
        return card(el('b', { textContent: n }), el('span', { className: 'tag', textContent: e.evidence_label }), p(e.summary), ...e.evidence_quotes.map(q => p('“' + q + '”', 'soft')));
      })));
      out.push(fold('영역별 기록', ...l.domains.map(x => card(el('b', { textContent: x.code + ' ' + x.name }), el('span', { className: 'tag', textContent: x.evidence_label }), p(x.summary)))));
      const PAIRS = { believed_vs_actual: '믿는 나 vs 현재의 나', actual_vs_market: '현재의 나 vs 시장의 나', desired_vs_actual: '원하는 나 vs 현재의 나', believed_vs_market: '믿는 나 vs 시장의 나' };
      const SEVERITY = { aligned: '정합', minor_drift: '경미한 편차', tension: '긴장', contradiction: '상충/갈등', unknown: '미확인' };
      out.push(fold('간극', ...l.gaps.map(g => card(el('b', { textContent: PAIRS[g.pair] || g.pair }), el('span', { className: 'tag', textContent: SEVERITY[g.severity] || '미확인' }), p(g.summary), p(g.evidence_label, 'soft')))));
      const f = l.friction_audit, flags = [['내부 모순', f.has_contradiction], ['돈 vs 원칙 충돌', f.has_money_vs_principle], ['미검증 실패·예외', f.has_unexamined_failure]];
      out.push(fold('마찰 기록', ...flags.map(([n, on]) => p(n + ': ' + (on ? '감지됨' : '미감지'))), el('ul', {}, ...f.unresolved_probes.map(s => el('li', { textContent: s })))));
      out.push(fold('고를 수 있는 방향', ...l.self_chosen_options.map(o => card(el('b', { textContent: o.title }), p(o.detail)))));
      out.push(fold('마무리 질문', ...(l.closing_questions || []).map(s => p(s))));
    }
    return out;
  }

  // 두 번 눌러야 실행되는 버튼
  function armed(label, icon, run, err) {
    const b = button(label, icon, { className: 'line' });
    let ready = false;
    b.onclick = async () => {
      if (!ready) { ready = true; b.querySelector('span').textContent = '한 번 더 누르면 ' + label; return; }
      b.disabled = true; err.textContent = '';
      try { await run(); } catch (e) { b.disabled = false; err.textContent = '처리하지 못했습니다. 다시 눌러 주세요.'; }
    };
    return b;
  }

  async function detail(id) {
    const x = await api('admin_get', { id });
    const err = el('p', { className: 'err' }); err.setAttribute('role', 'alert');
    const note = el('p', { className: 'soft' }); note.setAttribute('role', 'status');
    const linkBox = el('div');
    const area = el('select', { id: 'area' }, ...Object.entries(AREAS).map(([k, v]) => el('option', { value: k, textContent: k + ' ' + v })));
    const text = el('textarea', { id: 'newq', maxLength: 400, className: 'short' });
    const add = button('질문 더하기');
    add.onclick = async () => {
      if (!text.value.trim()) return text.focus();
      add.disabled = true;
      try { await api('admin_add_question', { id, code: area.value, question: text.value.trim() }); await detail(id); }
      catch (e) { add.disabled = false; err.textContent = '더하지 못했습니다.'; }
    };
    const again = button('분석 다시 하기', null, { className: 'line' });
    again.hidden = !x.report;
    again.onclick = async () => {
      again.disabled = true;
      try { await api('admin_reanalyze', { id }); note.textContent = 'Claude Code 에서 /tde-analyze 를 실행하면 다시 분석합니다.'; }
      catch (e) { again.disabled = false; err.textContent = '처리하지 못했습니다.'; }
    };
    const relink = armed('새 개인 링크 만들기', 'link', async () => {
      const { token } = await api('admin_new_link', { id });
      const url = new URL('i', location.href).href.split('#')[0] + '#' + token;
      const box = el('input', { type: 'text', readOnly: true, value: url });
      const copy = button('복사', 'link');
      copy.onclick = async () => { try { await navigator.clipboard.writeText(url); copy.querySelector('span').textContent = '복사했습니다'; } catch (e) { box.select(); } };
      linkBox.replaceChildren(box, el('div', { className: 'row' }, copy));
    }, err);
    const del = armed('삭제', 'trash', async () => { await api('admin_delete', { id }); location.hash = ''; }, err);
    const answered = new Set(x.answers.map(a => a.k));
    const pending = x.questions.filter(q => !answered.has(q.k));
    const back = el('a', { href: '#', className: 'back', textContent: '목록' }); back.prepend(TDE.icon('arrow-left'));
    show(back, h1(x.name), el('div', { className: 'tag', textContent: STATUS[x.status] || x.status }),
      ...(x.report ? report(x.report) : []),
      h2('답변'), ...(x.answers.length ? [...x.answers].sort((a, b) => a.code.localeCompare(b.code) || a.k.localeCompare(b.k)).map(a => card(el('div', { className: 'soft', textContent: a.q }), el('p', { className: 'answer', textContent: a.a }))) : [p('아직 답변이 없습니다')]),
      h2('추가 질문'), ...pending.map(q => card(p(q.q), el('div', { className: 'soft', textContent: '답 기다리는 중' }))),
      el('label', { htmlFor: 'area', textContent: '영역' }), area, el('label', { htmlFor: 'newq', textContent: '질문' }), text,
      el('div', { className: 'row' }, add),
      el('div', { className: 'row' }, again, relink, del), note, err, linkBox);
  }

  async function route() {
    const id = location.hash.slice(1);
    try { await (/^[0-9a-f-]{36}$/i.test(id) ? detail(id) : list()); }
    catch (e) { await fail(e); }
  }

  (async () => {
    if (sb) {
      const { data } = await sb.auth.getSession();
      // 로그인하고 돌아오면 주소 뒤에 붙은 값을 지웁니다
      if (location.hash.includes('access_token') || location.search) history.replaceState(null, '', location.pathname);
      if (!data.session) return login();
    }
    addEventListener('hashchange', route);
    route();
  })();
})();
