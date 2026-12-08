import { handleRedirect, getAccessToken, startLogin, hasClientId } from './auth.js';
import { AuthError, fetchCalendars, fetchEvents, patchEventTimes, deleteEvent } from './api.js';
import { renderHeads, renderAllDay, renderGrid, eventKey, DAY_COUNT, HOUR_PX } from './render.js';
import { initDrag } from './drag.js';
import { startOfDay, addDays, formatDay, formatTime } from './date-util.js';

// 削除は取り消せるよう、この時間だけ待ってから本当に消す
const UNDO_MS = 5000;

const els = {
  prevBtn: document.getElementById('prev-btn'),
  nextBtn: document.getElementById('next-btn'),
  todayBtn: document.getElementById('today-btn'),
  reloadBtn: document.getElementById('reload-btn'),
  rangeLabel: document.getElementById('range-label'),
  loginView: document.getElementById('login-view'),
  loginBtn: document.getElementById('login-btn'),
  loginNote: document.getElementById('login-note'),
  calView: document.getElementById('cal-view'),
  dayHeads: document.getElementById('day-heads'),
  allDayRow: document.getElementById('allday-row'),
  scroller: document.getElementById('grid-scroll'),
  grid: document.getElementById('grid'),
  trash: document.getElementById('trash-zone'),
  toast: document.getElementById('toast'),
  toastText: document.getElementById('toast-text'),
  toastUndo: document.getElementById('toast-undo'),
};

const state = {
  startDate: startOfDay(new Date()),
  calendars: [],
  events: [],
  pendingDelete: null,
  loadSeq: 0,
};

let toastTimer = 0;
let toastUndoFn = null;

function render() {
  const start = state.startDate;
  els.rangeLabel.textContent = `${start.getFullYear()}年${start.getMonth() + 1}月`;
  renderHeads(els.dayHeads, start);
  renderAllDay(els.allDayRow, start, state.events);
  renderGrid(els.grid, start, state.events);
}

function showToast(text, undoFn = null) {
  clearTimeout(toastTimer);
  els.toastText.textContent = text;
  toastUndoFn = undoFn;
  els.toastUndo.hidden = !undoFn;
  els.toast.hidden = false;
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, UNDO_MS);
}

function showLogin(message = '') {
  els.calView.hidden = true;
  els.loginView.hidden = false;
  els.loginNote.textContent = hasClientId()
    ? message
    : 'js/config.js に CLIENT_ID を設定してください';
}

function handleError(err) {
  if (err instanceof AuthError) showLogin(err.message);
  else showToast(err.message);
}

async function loadEvents() {
  // 日送りを素早く押したとき、古い読み込み結果で上書きしないよう番号で見分ける
  const seq = ++state.loadSeq;
  const timeMin = state.startDate;
  const timeMax = addDays(timeMin, DAY_COUNT);
  try {
    if (!state.calendars.length) state.calendars = await fetchCalendars();
    const lists = await Promise.all(state.calendars.map((c) => fetchEvents(c, timeMin, timeMax)));
    if (seq !== state.loadSeq) return;
    const deletingKey = state.pendingDelete && eventKey(state.pendingDelete.event);
    state.events = lists.flat().filter((e) => eventKey(e) !== deletingKey);
    render();
  } catch (err) {
    handleError(err);
  }
}

function moveLabel(event) {
  return event.allDay ? formatDay(event.start) : `${formatDay(event.start)} ${formatTime(event.start)}`;
}

// 先に画面を動かしてから送信し、失敗したら元へ戻す。待たされる感じをなくすため
async function setTimes(event, start, end) {
  const before = { start: event.start, end: event.end };
  Object.assign(event, { start, end });
  render();
  try {
    await patchEventTimes(event, start, end);
    return true;
  } catch (err) {
    Object.assign(event, before);
    render();
    handleError(err);
    return false;
  }
}

async function moveEvent(event, newStart) {
  const oldStart = event.start;
  const oldEnd = event.end;
  const newEnd = new Date(newStart.getTime() + (oldEnd - oldStart));
  const ok = await setTimes(event, newStart, newEnd);
  if (!ok) return;
  showToast(`${moveLabel(event)} に移動しました`, async () => {
    if (await setTimes(event, oldStart, oldEnd)) showToast('移動を取り消しました');
  });
}

function flushPendingDelete(keepalive = false) {
  if (!state.pendingDelete) return;
  const { event, timer } = state.pendingDelete;
  clearTimeout(timer);
  state.pendingDelete = null;
  deleteEvent(event, keepalive).catch((err) => {
    handleError(err);
    loadEvents();
  });
}

function removeEvent(event) {
  flushPendingDelete();
  state.events = state.events.filter((e) => e !== event);
  render();
  const timer = setTimeout(() => flushPendingDelete(), UNDO_MS);
  state.pendingDelete = { event, timer };
  showToast(`「${event.summary}」を削除しました`, () => {
    clearTimeout(timer);
    state.pendingDelete = null;
    state.events.push(event);
    render();
    showToast('削除を取り消しました');
  });
}

function shiftDays(days) {
  state.startDate = days === 0 ? startOfDay(new Date()) : addDays(state.startDate, days);
  render();
  loadEvents();
}

function bindControls() {
  els.prevBtn.addEventListener('click', () => shiftDays(-DAY_COUNT));
  els.nextBtn.addEventListener('click', () => shiftDays(DAY_COUNT));
  els.todayBtn.addEventListener('click', () => shiftDays(0));
  els.reloadBtn.addEventListener('click', () => loadEvents());
  els.loginBtn.addEventListener('click', () => {
    if (hasClientId()) startLogin();
  });
  els.toastUndo.addEventListener('click', () => {
    const fn = toastUndoFn;
    els.toast.hidden = true;
    toastUndoFn = null;
    if (fn) fn();
  });
  document.addEventListener('visibilitychange', () => {
    // アプリを閉じる・切り替える瞬間に、待たせていた削除を確実に送る
    if (document.visibilityState === 'hidden') flushPendingDelete(true);
    // 他の端末で変えた予定を拾うため、戻ってきたら読み直す
    else if (getAccessToken()) loadEvents();
  });
}

function init() {
  handleRedirect();
  bindControls();
  initDrag({
    grid: els.grid,
    scroller: els.scroller,
    trash: els.trash,
    getStartDate: () => state.startDate,
    getEvent: (key) => state.events.find((e) => eventKey(e) === key),
    onMove: moveEvent,
    onDelete: removeEvent,
  });
  if (!getAccessToken()) {
    showLogin();
    return;
  }
  els.loginView.hidden = true;
  els.calView.hidden = false;
  render();
  els.scroller.scrollTop = Math.max(new Date().getHours() - 1, 0) * HOUR_PX;
  loadEvents();
}

init();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
}
