/* 랜딩과 인터뷰가 함께 쓰는 것. 모든 글은 textContent 로만 넣어요. */
window.TDE = (() => {
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
  const API = local ? '/api/tde' : (window.WLP_CFG && window.WLP_CFG.SB_URL) + '/functions/v1/tde';
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
    del(k) { try { localStorage.removeItem(k); } catch (e) {} }
  };
  async function api(action, data, token) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await fetch(API, {
        method: 'POST', signal: ctl.signal, cache: 'no-store', referrerPolicy: 'no-referrer',
        headers: { 'content-type': 'application/json', ...(token ? { 'x-tde-token': token } : {}) },
        body: JSON.stringify({ action, ...data })
      });
      const out = await res.json().catch(() => ({}));
      if (!res.ok) throw Object.assign(new Error(out.error || 'server'), { code: out.error || 'server' });
      return out;
    } finally { clearTimeout(timer); }
  }
  const ERRORS = { too_many: '잠시 뒤에 다시 눌러 주세요.', too_long: '글이 너무 깁니다. 5,000자까지 저장할 수 있습니다.', full: '더 저장할 수 없습니다.', unknown_question: '이 질문은 더 받지 않습니다. 새로고침해 주세요.' };
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props || {}); n.append(...kids); return n; };
  // lucide 아이콘 (ISC)
  const PATHS = {
    'arrow-left': ['m12 19-7-7 7-7', 'M19 12H5'],
    'arrow-right': ['M5 12h14', 'm12 5 7 7-7 7'],
    link: ['M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71'],
    trash: ['M3 6h18', 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6', 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'],
    pencil: ['M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z']
  };
  function icon(name) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: 'i', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    for (const d of PATHS[name]) { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); s.append(p); }
    return s;
  }
  const button = (label, iconName, props) => { const b = el('button', { type: 'button', ...props }); if (iconName) b.append(icon(iconName)); b.append(el('span', { textContent: label })); return b; };
  const say = e => (e && ERRORS[e.code]) || '';
  return { api, store, el, icon, button, say, TOKEN: 'tde-token' };
})();
