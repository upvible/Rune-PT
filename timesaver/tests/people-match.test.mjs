import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, candidates } from '../lib/people-match.mjs';
import { guessKind, planSync } from '../lib/feed.mjs';

const P = [{ id: '1', name: '김정순', pass_left: 5 }, { id: '2', name: '박정순', pass_left: 0 }, { id: '3', name: '장명진', pass_left: 3 }, { id: '4', name: '강명진', pass_left: 8 },
  { id: '5', name: '공은희', pass_left: 0 }, { id: '6', name: '이은숙', pass_left: 2, ended: true }, { id: '7', name: '임시', pass_left: 9, temp: true }];

test('정순님: 수업권 있는 김정순 한 명으로 자동 연결 (수업권 없는 박정순은 제외)', () => {
  const d = decide('정순님', P); assert.equal(d.state, 'auto'); assert.equal(d.person.name, '김정순');
});
test('명진님: 수업권 있는 회원이 둘이면 고르게 한다', () => {
  const d = decide('명진님', P); assert.equal(d.state, 'pick'); assert.deepEqual(d.picks.map(p => p.name).sort(), ['강명진', '장명진']);
});
test('성까지 쓰면 바로 하나로: 강명진님 오버헤드', () => {
  const d = decide('강명진님 오버헤드', P); assert.equal(d.state, 'auto'); assert.equal(d.person.name, '강명진');
});
test('수업권 없는 회원·없는 사람은 OT 회원인지 묻는다', () => {
  assert.equal(decide('은희님', P).state, 'ot');
  assert.equal(decide('항진님', P).state, 'ot');
  assert.equal(decide('항진님', P).picks.length, 0);
});
test('끝난 회원은 후보에서 빼고, 임시 이름 회원도 목록에 있으면 후보에 넣는다', () => {
  assert.equal(candidates('은숙', P).length, 0);
  assert.equal(candidates('임시', P).length, 1);
});
test('조항진님처럼 임시 이름이어도 목록에 있고 남은 횟수가 있으면 자동 연결', () => {
  const d = decide('항진님', [{ id: 'x', name: '조항진', temp: true, pass_left: 22, left: 22 }]); assert.equal(d.state, 'auto'); assert.equal(d.person.name, '조항진');
});
test('이름이 없는 제목은 묻지 않는다', () => { assert.equal(decide('주간대청소', P).state, 'none'); });

test('가져올 때 분류: 식사·청소는 수업 아님, OT·서비스 표시, 이름은 PT 후보', () => {
  assert.deepEqual(guessKind('밥600'), { kind: 'meal', sure: true });
  assert.deepEqual(guessKind('주간대청소'), { kind: 'other', sure: true });
  assert.deepEqual(guessKind('OT 김민수'), { kind: 'ot', sure: false });
  assert.deepEqual(guessKind('서비스 박OO'), { kind: 'sv', sure: false });
  assert.deepEqual(guessKind('정순님'), { kind: 'pt', sure: false });
});
test('수업 아님으로 정한 제목은 다음부터 수업 아님', () => {
  assert.equal(guessKind('한의 시간 프로틴').kind, 'pt');
  assert.deepEqual(guessKind('한의 시간 프로틴', ['한의 시간 프로틴']), { kind: 'other', sure: true });
});
test('가져오기 계획: 새 일정은 분류되고, 예전에 PT 로 들어온 밥은 고쳐진다', () => {
  const items = [{ key: 'k1@1', title: '밥600', day: '2026-12-15', startMin: 720, endMin: 780 }, { key: 'k2@1', title: '정순님', day: '2026-12-15', startMin: 420, endMin: 480 }];
  const p1 = planSync([], items, '2026-12-01', '2026-12-31');
  assert.equal(p1.add.find(e => e.title === '밥600').kind, 'meal');
  assert.equal(p1.add.find(e => e.title === '정순님').kindSure, false);
  assert.equal(p1.add.find(e => e.title === '정순님').member, '정순');   // 확인 전에도 이름이 보이게
  const old = Object.assign({}, p1.add[0], { kind: 'pt', kindSure: false });
  const p2 = planSync([old], items.slice(0, 1), '2026-12-01', '2026-12-31');
  assert.equal(p2.update[0].kind, 'meal');
});

test('수업권: 입력한 숫자가 남아 있어도 계산된 남은 횟수(left)가 0이면 없는 것으로 본다', () => {
  const Q = [{ id: 'a', name: '김정순', pass_left: 5, left: 0 }, { id: 'b', name: '박정순', pass_left: 5, left: 3 }];
  const d = decide('정순님', Q); assert.equal(d.state, 'auto'); assert.equal(d.person.name, '박정순');
});

test('가져오기 계획: 같은 번호가 둘이어도 하나만 넣는다 (저장 때 중복 오류 방지)', () => {
  const it = { key: 'k@1', title: '정순님', day: '2026-12-15', startMin: 420, endMin: 480 };
  const p = planSync([], [it, Object.assign({}, it)], '2026-12-01', '2026-12-31');
  assert.equal(p.add.length, 1);
});
test('가져오기가 취소로 바꾼 일정이 구글에 다시 나타나면 되살리고, 사람이 취소한 건 그대로 둔다', () => {
  const it = { key: 'k@1', title: '정순님', day: '2026-12-15', startMin: 420, endMin: 480 };
  const base = planSync([], [it], '2026-12-01', '2026-12-31').add[0];
  const gone = planSync([base], [], '2026-12-01', '2026-12-31');
  assert.equal(gone.cancel.length, 1); assert.equal(gone.cancel[0].status, 'cancel');
  const back = planSync(gone.cancel, [it], '2026-12-01', '2026-12-31');
  assert.equal(back.update.length, 1); assert.equal(back.update[0].status, 'planned'); assert.equal(back.update[0].note._gc, undefined);
  const byHuman = Object.assign({}, base, { status: 'cancel' });   // _gc 없음 = 선생님이 직접 취소
  assert.equal(planSync([byHuman], [it], '2026-12-01', '2026-12-31').update.length, 0);
});

test('받은 ICS 에서 캘린더 이름과 최근 수정 시각을 읽는다', async () => {
  const { feedMeta } = await import('../lib/feed.mjs');
  const m = feedMeta('BEGIN:VCALENDAR\r\nX-WR-CALNAME:룬PT 수업\r\nBEGIN:VEVENT\r\nDTSTAMP:20261214T010000Z\r\nLAST-MODIFIED:20261214T023000Z\r\nEND:VEVENT\r\nEND:VCALENDAR');
  assert.equal(m.name, '룬PT 수업'); assert.equal(m.newest, '12/14 11:30');
});

// ---- 포스트잇처럼 쓰는 구글 일정: 비슷한 이름 · 구글 표기 · 메모
import { similarOf } from '../lib/people-match.mjs';
import { gmemoOf, feedEvents } from '../lib/feed.mjs';
const PP = (id, name, left, extra) => Object.assign({ id, name, pass_left: left }, extra);

test('한 글자만 다른 이름(문회숙/문희숙)은 비슷한 이름으로 제안해요', () => {
  const ps = [PP('1', '문희숙', 5), PP('2', '김순화', 3)];
  assert.equal(similarOf('문회숙', ps).map(p => p.id).join(), '1');
  assert.equal(similarOf('문희숙', ps).length, 0);   // 같은 이름은 비슷한 이름이 아니라 정확히 같은 이름
  assert.equal(similarOf('이희숙', ps).length, 0);   // 성이 다르면 제외
});
test('비슷한 이름은 자동 연결하지 않고 고르게 해요', () => {
  const d = decide('문회숙님', [PP('1', '문희숙', 5)]);
  assert.equal(d.state, 'pick'); assert.equal(d.sim, true); assert.equal(d.picks[0].id, '1');
});
test('구글 표기(별칭)가 있으면 정확히 같은 이름으로 자동 연결해요', () => {
  const d = decide('문회숙님', [PP('1', '문희숙', 5, { aliases: ['문회숙'] })]);
  assert.equal(d.state, 'auto'); assert.equal(d.person.id, '1');
});
test('제목의 이름 뒤 글과 구글 설명이 메모가 돼요', () => {
  assert.equal(gmemoOf('문회숙님 PT 무릎 조심', ''), '무릎 조심');
  assert.equal(gmemoOf('문회숙님', '하체 위주\n스쿼트'), '하체 위주 스쿼트');
  assert.equal(gmemoOf('밥600', ''), '');
});
test('메모가 바뀌면 손대지 않은 일정이 따라가요', () => {
  const day = '2026-12-16', it = (gm) => ({ key: 'k@1', title: '문회숙님', day, startMin: 660, endMin: 720, cancelled: false, gm });
  const first = planSync([], [it('무릎')], '2026-12-01', '2027-01-01', {});
  assert.equal(first.add[0].note.gm, '무릎');
  const ev = Object.assign({}, first.add[0], { id: 'e1' });
  const next = planSync([ev], [it('허리')], '2026-12-01', '2027-01-01', {});
  assert.equal(next.update.length, 1); assert.equal(next.update[0].note.gm, '허리');
});
