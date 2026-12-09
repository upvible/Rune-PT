// 일정 끌어서 옮기기 계산(화면과 분리). 순수 함수라 테스트할 수 있다.
export const SNAP_MIN = 30;       // 옮길 때 맞추는 단위(분). 바꾸려면 여기만.
export const HOLD_MS = 300;       // 길게 누르기 시간
export const snap = (min, step = SNAP_MIN) => Math.round(min / step) * step;

// 끌고 있는 위치 → 놓일 자리. y: 열 위쪽에서 포인터까지(px), grab: 블록 위쪽에서 잡은 곳까지(px).
// 하루를 넘지 않게 자른다. 길이는 그대로.
export function dropTarget({ ev, day, y, grab, h0, hourPx, step = SNAP_MIN }) {
  const len = ev.endMin - ev.startMin;
  let start = snap(h0 * 60 + (y - grab) * 60 / hourPx, step);
  start = Math.max(0, Math.min(1440 - Math.min(len, 1440), start));
  return { day, startMin: start, endMin: Math.min(1440, start + len) };
}
export const sameSpot = (ev, t) => ev.day === t.day && ev.startMin === t.startMin;

// 가장자리에 가까울수록 빨리 스크롤. 안쪽이면 0.
export function edgeScroll(pos, top, bottom, zone = 48, max = 14) {
  if (pos < top + zone) return -Math.ceil(max * (1 - Math.max(0, pos - top) / zone));
  if (pos > bottom - zone) return Math.ceil(max * (1 - Math.max(0, bottom - pos) / zone));
  return 0;
}
