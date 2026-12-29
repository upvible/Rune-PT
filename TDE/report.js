/* 결론과 추천. 관리자 화면과 선생님의 결과 화면이 함께 씁니다. 글은 textContent 로만 넣어요. */
window.TDEReport = (() => {
  const { el } = TDE;
  const h2 = t => el('h2', { textContent: t });
  const p = (t, cls) => el('p', { textContent: t, className: cls || '' });
  const card = (...kids) => el('div', { className: 'card item' }, ...kids);

  const won = n => (n / 10000).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '만';
  // 매출은 AI 가 아니라 여기서 계산합니다
  const scenarios = price => [['보수적', 0, 1], ['중간', 2, 3], ['낙관적', 4, 6]].map(([n, a, b]) => `${n} ${a}~${b}명: ${a ? won(a * price.low) + '~' : '0~'}${won(b * price.high)} 원`);

  function report(r) {
    const c = r.conclusion, d = r.deep, out = [];
    const items = (rows, t, b, how) => (rows || []).map(x => el('div', { className: 'item' }, el('b', { textContent: x[t] }), x[b] ? p(x[b]) : '', how && x[how] ? p(x[how], 'quote') : ''));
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
    return out;
  }
  return { report, h2, p, card };
})();
