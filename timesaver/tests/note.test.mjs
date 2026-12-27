import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const N = createRequire(import.meta.url)('../note.js');

test('에피소드 번호: 지난 번호 + 1, 없으면 지난 수업 수 + 1', () => {
  assert.equal(N.epNo([{ mv: {} }, { mv: { ep: { no: 7 } } }]), 8);
  assert.equal(N.epNo([{ mv: null }, { mv: {} }]), 3);
  assert.equal(N.epNo([]), 1);
});
test('지난 기록과 과제·예고 도전', () => {
  const past = [{ mv: { coach: { _task: { n: '', log: [{ t: 'hw', text: '벽 밀기' }] } }, next: { name: '벤치 42.5kg', goal: '' } } }];
  assert.deepEqual(N.lastHw(past), ['벽 밀기']);
  assert.deepEqual(N.lastPlan(past).map(x => x.text), ['벤치 42.5kg']);
  const many = [1, 2, 3, 4].map(n => ({ day: '2026-12-0' + n, mv: { next: { name: '도전' + n } } }));
  assert.deepEqual(N.lastPlan(many).map(x => x.text), ['도전1', '도전2', '도전3']);
  assert.deepEqual(N.rows(past[0].mv).map(r => r.t), ['hw', 'res']);
});
test('오늘 낸 과제: 종목 카드 것도 함께', () => {
  assert.deepEqual(N.hwOf({ _task: { n: '', log: [{ t: 'hw', text: '걷기' }] }, b: { n: '벤치프레스', log: [{ t: 'cue', text: 'x' }, { t: 'hw', text: '빈 바 10회' }] } }), ['걷기', '벤치프레스 · 빈 바 10회']);
});
test('멘트', () => {
  assert.match(N.opening({ face: '피곤', gait: '무거움' }), /표정이 피곤, 걸음걸이가 무거움/);
  assert.equal(N.closing(['걷기']), '다음 시간까지 걷기 해 오세요. 오시면 확인할게요.');
  assert.match(N.closing([]), /과제를 정해/);
});
