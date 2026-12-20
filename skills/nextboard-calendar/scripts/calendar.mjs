import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dayPattern = /^\d{4}-\d{2}-\d{2}$/;
const minute = 60_000;

export function range(now = new Date()) {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const tomorrow = new Date(day);
  tomorrow.setDate(day.getDate() + 1);
  return {
    date: [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(n => String(n).padStart(2, '0')).join('-'),
    timezone_str: Intl.DateTimeFormat().resolvedOptions().timeZone,
    time_min: day.toISOString(), time_max: tomorrow.toISOString()
  };
}

function eventLink(value) {
  if (typeof value !== 'string' || !URL.canParse(value)) return null;
  const url = new URL(value);
  if (url.username || url.password) return null;
  if (url.origin === 'https://calendar.google.com' && /^\/(calendar|event)(\/|$)/.test(url.pathname)
    || url.origin === 'https://www.google.com' && url.pathname.startsWith('/calendar/')) return url.href;
  return null;
}

function timestamp(value) {
  if (typeof value !== 'string' || !validDate(value.slice(0, 10))
    || !/^.{10}T\d\d:\d\d(:\d\d(\.\d+)?)?(Z|[+-]\d\d:\d\d)$/.test(value)) return NaN;
  return Date.parse(value);
}

function validDate(value) {
  return dayPattern.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

// The cache is the only contract with the independently installed board.
export function snapshot(input, now = new Date()) {
  const { date, timezone_str, time_min, time_max } = range(now);
  if (input?.date !== date || input.timezone_str !== timezone_str) {
    throw new Error('日付かタイムゾーンが変わりました。range から取得し直してください。');
  }
  if (!Array.isArray(input.events)) throw new Error('events 配列が必要です。');
  const from = Date.parse(time_min);
  const to = Date.parse(time_max);
  const events = [];
  const seen = new Set();
  for (const item of input.events) {
    if (!item || typeof item !== 'object') throw new Error('予定の形式が不正です。');
    if (item.status === 'cancelled' || item.my_response_status === 'declined') continue;
    const a = item.start_date ?? item.start?.date ?? item.start?.dateTime ?? item.start;
    const b = item.end_date ?? item.end?.date ?? item.end?.dateTime ?? item.end;
    const allDay = dayPattern.test(a);
    let start, end;
    if (allDay) {
      if (!validDate(a) || !validDate(b) || a >= b) throw new Error('終日予定の日付が不正です。');
      if (date < a || date >= b) continue;
      start = from;
      end = to;
    } else {
      start = timestamp(a);
      end = timestamp(b);
      if (!(start < end)) throw new Error('開始・終了には時差付きの日時が必要です。');
      if (end <= from || start >= to) continue;
    }
    const id = item.i_cal_uid || item.iCalUID || item.id;
    if (id) {
      const key = JSON.stringify([id, start]);
      if (seen.has(key)) continue;
      seen.add(key);
    }
    const title = String(item.summary || item.display_title || '').trim() || '（タイトルなし）';
    const type = item.event_type ?? item.eventType;
    const busy = item.transparency !== 'transparent' && type !== 'workingLocation'
      && (!allDay || type === 'outOfOffice' || item.transparency === 'opaque');
    events.push({
      title, allDay, start: Math.max(from, start), end: Math.min(to, end),
      url: eventLink(item.display_url) || eventLink(item.url) || eventLink(item.htmlLink),
      color: /^#[\da-f]{6}$/i.test(item.background_color) ? item.background_color : null,
      busy
    });
  }
  events.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start || b.end - a.end);

  // Merge only occupied intervals. The timeline still shows every individual meeting.
  const periods = [];
  let cursor = from;
  for (const event of events) {
    if (!event.busy || event.end <= cursor) continue;
    if (cursor < event.start) periods.push({ busy: false, until: event.start });
    if (periods.at(-1)?.busy) periods.at(-1).until = event.end;
    else periods.push({ busy: true, until: event.end });
    cursor = event.end;
  }
  if (cursor < to) periods.push({ busy: false, until: to });
  return { version: 1, date, timeZone: timezone_str, from, to, updatedAt: now.getTime(), events, periods };
}

function run(command) {
  const dir = process.env.NEXTBOARD_HOME || join(homedir(), '.nextboard');
  const path = join(dir, 'calendar.json');
  if (command === 'range') return range();
  if (command === 'clear') {
    rmSync(path, { force: true });
    return { cleared: true };
  }
  if (command !== 'sync') throw new Error('calendar.mjs range | sync | clear');
  let input;
  try { input = JSON.parse(readFileSync(0, 'utf8')); }
  catch { throw new Error('標準入力に JSON を渡してください。'); }
  const data = snapshot(input);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
  const { busy, until } = data.periods.find(p => p.until > data.updatedAt);
  return {
    date: data.date, count: data.events.length, busy,
    freeMinutes: busy ? 0 : Math.floor((until - data.updatedAt) / minute),
    until: new Date(until).toISOString(), endOfDay: until === data.to
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(run(process.argv[2]))); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
