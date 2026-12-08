/* ===== nexttopic.js · 다음 수업 주제 규칙 (순수 함수) =====
 * 화면·저장·네트워크를 건드리지 않아요. node 로도, 브라우저(window.NextTopic)로도 돌아가요.
 * 룬PT(루트)와 WLP(wlp/)가 같은 파일을 써요. 한쪽을 고치면 다른 쪽도 똑같이 고칠 것 (tests/nexttopic.test.js 가 같은지 확인).
 *
 * 기록 모양 (회원 단위로 1개): nt = { text, from(작성 수업 날짜 YYYY-MM-DD), lid(수업 id), at(저장 시각 ms), t(작성 수업 시각) }
 */
(function (root) {
  var MAX = 40;
  var clean = function (s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, MAX); };
  var after = function (day, t, nt) { return day > nt.from || (day === nt.from && (nt.t == null || t == null ? true : t > nt.t)); };
  /* 이 수업 화면에 주제를 보여 줄까: 작성한 수업 자신은 빼고, 그 뒤의 수업만 */
  var visible = function (nt, cur) {
    if (!nt || !nt.text || !cur) return false;
    if (cur.id != null && String(cur.id) === String(nt.lid)) return false;
    return after(cur.day, cur.t, nt);
  };
  /* 저장 규칙. o = { text, from, lid, at, t, noshow }. 돌려주는 값: 새 nt, 또는 null(지움)
   * - 글이 있으면 덮어쓴다. 비우면 이전 주제를 지운다(이미 한 수업이니 다 쓴 주제).
   * - 노쇼·취소로 진행되지 않은 수업이 비운 채 제출되면 이전 주제를 그대로 둔다(다음 수업으로 이월).
   * - 이미 더 나중 수업이 쓴 주제가 있으면(옛 수업을 뒤늦게 고치는 경우) 건드리지 않는다. */
  var apply = function (nt, o) {
    var text = clean(o.text);
    if (nt && String(nt.lid) !== String(o.lid) && !after(o.from, o.t, nt)) return nt;
    if (text) return { text: text, from: o.from, lid: o.lid, at: o.at, t: o.t == null ? null : o.t };
    if (o.noshow) return nt || null;
    return null;
  };
  /* 제출 취소: 이 수업이 쓴 주제만 걷어낸다 */
  var revoke = function (nt, lid) { return nt && String(nt.lid) === String(lid) ? null : nt || null; };
  /* 최근 주제 칩: list = [{day,t,text}] → 최근순, 같은 글은 한 번만, 최대 n개 */
  var recent = function (list, n) {
    var seen = {}, out = [];
    (list || []).filter(function (x) { return x && clean(x.text); })
      .sort(function (a, b) { return a.day === b.day ? (a.t < b.t ? 1 : a.t > b.t ? -1 : 0) : (a.day < b.day ? 1 : -1); })
      .forEach(function (x) { var k = clean(x.text); if (!seen[k] && out.length < (n || 3)) { seen[k] = 1; out.push(k); } });
    return out;
  };
  var label = function (nt) { var d = String(nt.from || '').split('-'); return d.length === 3 ? (+d[1]) + '/' + (+d[2]) + ' 수업에서 정함' : ''; };
  var api = { MAX: MAX, clean: clean, visible: visible, apply: apply, revoke: revoke, recent: recent, label: label };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.NextTopic = api;
})(typeof window !== 'undefined' ? window : globalThis);
