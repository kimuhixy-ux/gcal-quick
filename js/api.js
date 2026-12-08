import { getAccessToken, clearToken } from './auth.js';
import { parseDateOnly, toDateStr } from './date-util.js';

const API_BASE = 'https://www.googleapis.com/calendar/v3';

export class AuthError extends Error {}

async function apiRequest(path, options = {}) {
  const token = getAccessToken();
  if (!token) throw new AuthError('ログインが必要です');
  const res = await fetch(API_BASE + path, {
    ...options,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (res.status === 401) {
    clearToken();
    throw new AuthError('ログインの有効期限が切れました');
  }
  if (!res.ok) throw new Error(`Googleカレンダーがエラーを返しました (${res.status})`);
  return res.status === 204 ? null : res.json();
}

function eventPath(event) {
  return `/calendars/${encodeURIComponent(event.calendarId)}/events/${encodeURIComponent(event.id)}`;
}

function toEventModel(raw, calendar) {
  const allDay = Boolean(raw.start.date);
  return {
    id: raw.id,
    calendarId: calendar.id,
    summary: raw.summary || '(タイトルなし)',
    color: calendar.backgroundColor || '#1a73e8',
    // 祝日カレンダーや共有された閲覧専用カレンダーは動かせないので、つまめないようにする
    editable: ['owner', 'writer'].includes(calendar.accessRole),
    allDay,
    start: allDay ? parseDateOnly(raw.start.date) : new Date(raw.start.dateTime),
    end: allDay ? parseDateOnly(raw.end.date) : new Date(raw.end.dateTime),
    timeZone: raw.start.timeZone,
  };
}

// Googleカレンダーの画面で表示をオンにしているカレンダーだけを対象にする
export async function fetchCalendars() {
  const data = await apiRequest('/users/me/calendarList');
  return data.items.filter((c) => c.selected);
}

export async function fetchEvents(calendar, timeMin, timeMax) {
  const params = new URLSearchParams({
    timeMin: timeMin.toISOString(),
    timeMax: timeMax.toISOString(),
    // 繰り返し予定を1回ずつに展開する。こうすると動かしたり消したりするのは「その回だけ」になる
    singleEvents: 'true',
    maxResults: '250',
  });
  const path = `/calendars/${encodeURIComponent(calendar.id)}/events?${params}`;
  const data = await apiRequest(path);
  return data.items
    .filter((e) => e.status !== 'cancelled' && e.start)
    .map((e) => toEventModel(e, calendar));
}

function timePart(date, timeZone) {
  return timeZone ? { dateTime: date.toISOString(), timeZone } : { dateTime: date.toISOString() };
}

export function patchEventTimes(event, start, end) {
  const body = event.allDay
    ? { start: { date: toDateStr(start) }, end: { date: toDateStr(end) } }
    : { start: timePart(start, event.timeZone), end: timePart(end, event.timeZone) };
  return apiRequest(eventPath(event), { method: 'PATCH', body: JSON.stringify(body) });
}

// keepalive を付けると、アプリを閉じる瞬間に送った削除も最後まで届く
export function deleteEvent(event, keepalive = false) {
  return apiRequest(eventPath(event), { method: 'DELETE', keepalive });
}
