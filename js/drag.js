import { HOUR_PX } from './render.js';
import { addDays, atMinutes, formatDay, formatTime } from './date-util.js';

// 短く触れただけでつまむとスクロールのつもりの操作まで拾ってしまうため、iOSと同じく少し長押しで持ち上げる
const LONG_PRESS_MS = 350;
const MOVE_TOLERANCE_PX = 8;
const SNAP_MINUTES = 15;
const EDGE_SCROLL_PX = 40;
const EDGE_SCROLL_STEP = 12;

let opts = null;
let pending = null;
let drag = null;

export function initDrag(options) {
  opts = options;
  document.addEventListener('pointerdown', onPointerDown);
  document.addEventListener('pointermove', onPointerMove);
  document.addEventListener('pointerup', onPointerUp);
  document.addEventListener('pointercancel', cancelAll);
  // iOS はスクロールが始まると指の動きを渡してくれなくなるため、つまんでいる間はスクロールを止める
  document.addEventListener('touchmove', (e) => {
    if (drag) e.preventDefault();
  }, { passive: false });
  document.addEventListener('contextmenu', (e) => {
    if (e.target.closest('.event')) e.preventDefault();
  });
}

function onPointerDown(e) {
  const node = e.target.closest('.event');
  if (!node || node.classList.contains('read-only')) return;
  const isMouse = e.pointerType === 'mouse';
  pending = { node, x: e.clientX, y: e.clientY, isMouse, timer: 0 };
  // PCのマウスは長押し不要で、動かし始めたらすぐつまむ
  if (!isMouse) pending.timer = setTimeout(() => beginDrag(pending.x, pending.y), LONG_PRESS_MS);
}

function onPointerMove(e) {
  if (drag) {
    updateDrag(e.clientX, e.clientY);
    return;
  }
  if (!pending) return;
  const moved = Math.hypot(e.clientX - pending.x, e.clientY - pending.y);
  if (moved <= MOVE_TOLERANCE_PX) return;
  if (pending.isMouse) beginDrag(e.clientX, e.clientY);
  else cancelPending();
}

function onPointerUp() {
  if (!drag) {
    cancelPending();
    return;
  }
  const { event, target } = drag;
  endDrag();
  if (!target) return;
  if (target.trash) opts.onDelete(event);
  else if (target.start.getTime() !== event.start.getTime()) opts.onMove(event, target.start);
}

function cancelPending() {
  if (pending) clearTimeout(pending.timer);
  pending = null;
}

function cancelAll() {
  cancelPending();
  if (drag) endDrag();
}

function beginDrag(x, y) {
  if (!pending) return;
  const { node } = pending;
  cancelPending();
  const event = opts.getEvent(node.dataset.key);
  if (!event) return;
  const rect = node.getBoundingClientRect();
  // 元の要素は再描画で消えることがあるため、指に付いてくる複製を body 直下に置く
  const ghost = node.cloneNode(true);
  ghost.classList.add('ghost');
  Object.assign(ghost.style, {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  });
  document.body.append(ghost);
  node.classList.add('is-dragging');
  drag = { event, node, ghost, offsetX: x - rect.left, offsetY: y - rect.top, target: null };
  opts.trash.hidden = false;
  updateDrag(x, y);
}

function updateDrag(x, y) {
  drag.ghost.style.left = `${x - drag.offsetX}px`;
  drag.ghost.style.top = `${y - drag.offsetY}px`;
  const overTrash = isInside(opts.trash.getBoundingClientRect(), x, y);
  opts.trash.classList.toggle('is-over', overTrash);
  drag.target = overTrash ? { trash: true } : computeTarget(x, y - drag.offsetY);
  drag.ghost.querySelector('.event-time').textContent = drag.target?.label ?? '';
  autoScroll(y);
}

function endDrag() {
  drag.ghost.remove();
  drag.node.classList.remove('is-dragging');
  opts.trash.hidden = true;
  opts.trash.classList.remove('is-over');
  drag = null;
}

function isInside(rect, x, y) {
  return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

// 指の位置から「何日目の何時何分」に落とすかを決める。topY は予定の上端の位置
function computeTarget(x, topY) {
  const cols = [...opts.grid.querySelectorAll('.day-col')];
  const index = cols.findIndex((col) => {
    const r = col.getBoundingClientRect();
    return x >= r.left && x < r.right;
  });
  if (index === -1) return null;
  if (drag.event.allDay) {
    // 何日も続く終日予定は、つまんだ日から何日ずらしたかで動かす
    const start = addDays(drag.event.start, index - Number(drag.node.dataset.dayIndex));
    return { start, label: formatDay(start) };
  }
  const colTop = cols[index].getBoundingClientRect().top;
  const rawMinutes = ((topY - colTop) / HOUR_PX) * 60;
  const snapped = Math.round(rawMinutes / SNAP_MINUTES) * SNAP_MINUTES;
  const minutes = Math.min(Math.max(snapped, 0), 24 * 60 - SNAP_MINUTES);
  const start = atMinutes(addDays(opts.getStartDate(), index), minutes);
  return { start, label: `${formatDay(start)} ${formatTime(start)}` };
}

// 画面の上下端まで運んだら時刻欄を送る。下端はゴミ箱の上で判定する
function autoScroll(y) {
  const rect = opts.scroller.getBoundingClientRect();
  const bottom = Math.min(rect.bottom, opts.trash.getBoundingClientRect().top);
  if (y < rect.top + EDGE_SCROLL_PX) opts.scroller.scrollTop -= EDGE_SCROLL_STEP;
  else if (y > bottom - EDGE_SCROLL_PX && y < bottom) opts.scroller.scrollTop += EDGE_SCROLL_STEP;
}
