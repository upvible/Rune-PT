import test from 'node:test';
import assert from 'node:assert/strict';
import { snap, dropTarget, sameSpot, edgeScroll } from '../lib/drag.mjs';
import { catOf, catPatch, applyEdit, newEvent } from '../lib/cell.mjs';

test('30분 단위로 맞춘다', () => { assert.equal(snap(614), 600); assert.equal(snap(616), 630); });
test('끌어 놓으면 길이는 그대로, 하루 안에 머문다', () => {
  const ev = { day: '2026-12-08', startMin: 600, endMin: 660 };
  const t = dropTarget({ ev, day: '2026-12-10', y: 92, grab: 10, h0: 6, hourPx: 46 });   // 6시 + (82px ≈ 107분) → 7:47 → 8:00
  assert.deepEqual(t, { day: '2026-12-10', startMin: 480, endMin: 540 });
  assert.equal(dropTarget({ ev, day: ev.day, y: -500, grab: 0, h0: 6, hourPx: 46 }).startMin, 0);
  assert.equal(dropTarget({ ev, day: ev.day, y: 9999, grab: 0, h0: 6, hourPx: 46 }).endMin, 1440);
  assert.equal(sameSpot(ev, { day: ev.day, startMin: 600 }), true);
});
test('가장자리 자동 스크롤', () => { assert.ok(edgeScroll(100, 100, 500) < 0); assert.ok(edgeScroll(499, 100, 500) > 0); assert.equal(edgeScroll(300, 100, 500), 0); });
test('칩: 새 칩은 기타+note.cat, 취소는 상태, 되돌리면 예정', () => {
  const e = newEvent({ day: '2026-12-08', startMin: 600, kind: 'pt' });
  const m = applyEdit(e, catPatch(e, 'meeting'));
  assert.equal(m.kind, 'other'); assert.equal(catOf(m), 'meeting');
  const c = applyEdit(m, catPatch(m, 'cancel')); assert.equal(catOf(c), 'cancel'); assert.equal(c.kind, 'other');
  const b = applyEdit(c, catPatch(c, 'ot')); assert.equal(catOf(b), 'ot'); assert.equal(b.status, 'planned'); assert.equal(b.note.cat, '');
  assert.equal(catOf(applyEdit(b, catPatch(b, 'pt'))), 'pt');
});
