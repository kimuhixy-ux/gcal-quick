import { addDays, isSameDay, minutesOfDay, formatTime, formatDay } from './date-util.js';

// CSS の --hour-px と揃える
export const HOUR_PX = 48;
export const DAY_COUNT = 3;
// 短すぎる予定は指でつまめないため、最低この長さ分の高さで描く
const MIN_EVENT_MINUTES = 20;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function eventKey(event) {
  return `${event.calendarId}|${event.id}`;
}

// 明るい色のカレンダーに白文字だと読めないため、背景の明るさで文字色を切り替える
function textColorFor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const brightness = (((n >> 16) & 255) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000;
  return brightness > 150 ? '#202124' : '#ffffff';
}

function buildEventNode(event, dayIndex) {
  const node = el('div', event.allDay ? 'event all-day' : 'event');
  node.dataset.key = eventKey(event);
  node.dataset.dayIndex = String(dayIndex);
  node.style.background = event.color;
  node.style.color = textColorFor(event.color);
  if (!event.editable) node.classList.add('read-only');
  node.append(el('span', 'event-title', event.summary));
  node.append(el('span', 'event-time', event.allDay ? '' : formatTime(event.start)));
  return node;
}

export function renderHeads(container, startDate) {
  container.replaceChildren(el('div', 'gutter'));
  const today = new Date();
  for (let i = 0; i < DAY_COUNT; i++) {
    const day = addDays(startDate, i);
    const head = el('div', 'day-head', formatDay(day));
    if (isSameDay(day, today)) head.classList.add('is-today');
    container.append(head);
  }
}

export function renderAllDay(row, startDate, events) {
  row.replaceChildren(el('div', 'gutter', '終日'));
  for (let i = 0; i < DAY_COUNT; i++) {
    const day = addDays(startDate, i);
    const next = addDays(day, 1);
    const cell = el('div', 'allday-cell');
    events
      .filter((e) => e.allDay && e.start < next && e.end > day)
      .forEach((e) => cell.append(buildEventNode(e, i)));
    row.append(cell);
  }
}

function buildGutter() {
  const gutter = el('div', 'hour-gutter');
  for (let h = 1; h < 24; h++) {
    const label = el('span', 'hour-label', `${h}時`);
    label.style.top = `${h * HOUR_PX}px`;
    gutter.append(label);
  }
  return gutter;
}

// 時間が重なる予定を横に並べる。重なりの塊ごとに列数を決め、空いた列に詰める
function layoutLanes(dayEvents) {
  const sorted = [...dayEvents].sort((a, b) => a.start - b.start);
  const placed = [];
  let cluster = [];
  let laneEnds = [];
  let clusterEnd = 0;
  const flush = () => {
    cluster.forEach((p) => { p.lanes = laneEnds.length; });
    placed.push(...cluster);
    cluster = [];
    laneEnds = [];
  };
  for (const event of sorted) {
    if (cluster.length && event.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= event.start);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = event.end;
    clusterEnd = Math.max(clusterEnd, event.end);
    cluster.push({ event, lane, lanes: 1 });
  }
  flush();
  return placed;
}

function buildTimedEvent(event, dayIndex, lane, lanes) {
  const node = buildEventNode(event, dayIndex);
  const startMin = minutesOfDay(event.start);
  // 日をまたぐ予定はその日の終わりまでで切って描く
  const endMin = isSameDay(event.start, event.end) ? minutesOfDay(event.end) : 24 * 60;
  const height = (Math.max(endMin - startMin, MIN_EVENT_MINUTES) / 60) * HOUR_PX;
  node.style.top = `${(startMin / 60) * HOUR_PX}px`;
  node.style.height = `${height}px`;
  node.style.left = `${(lane / lanes) * 100}%`;
  node.style.width = `${100 / lanes}%`;
  return node;
}

export function renderGrid(grid, startDate, events) {
  grid.replaceChildren(buildGutter());
  for (let i = 0; i < DAY_COUNT; i++) {
    const day = addDays(startDate, i);
    const col = el('div', 'day-col');
    const dayEvents = events.filter((e) => !e.allDay && isSameDay(e.start, day));
    layoutLanes(dayEvents).forEach(({ event, lane, lanes }) => {
      col.append(buildTimedEvent(event, i, lane, lanes));
    });
    grid.append(col);
  }
}
