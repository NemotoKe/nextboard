import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { range, snapshot } from '../skills/nextboard-calendar/scripts/calendar.mjs';
import { layout, statusAt } from '../skills/nextboard/assets/calendar.js';
import { exportData } from '../skills/nextboard/assets/model.js';
import { connect } from '../skills/nextboard/scripts/store.js';
import { makeServer } from '../skills/nextboard/scripts/server.js';

process.env.TZ = 'Asia/Tokyo';
const at = time => '2026-06-01T' + time + ':00+09:00';
const now = new Date(at('10:15'));
const day = range(now);
const timed = (a, b, summary = '会議') => ({ start: at(a), end: at(b), summary });
const make = events => snapshot({ ...day, events }, now);

test('local calendar bounds use midnight including DST changes', () => {
  assert.deepEqual(day, {
    date: '2026-06-01', timezone_str: 'Asia/Tokyo',
    time_min: '2026-05-31T15:00:00.000Z', time_max: '2026-06-01T15:00:00.000Z'
  });
  try {
    process.env.TZ = 'America/New_York';
    const hours = d => {
      const { time_min, time_max } = range(new Date(d + 'T12:00:00Z'));
      return (Date.parse(time_max) - Date.parse(time_min)) / 3600000;
    };
    assert.equal(hours('2026-03-08'), 23);
    assert.equal(hours('2026-11-01'), 25);
  } finally { process.env.TZ = 'Asia/Tokyo'; }
});

test('calendar keeps only the requested day, safe display fields and Google links', () => {
  const url = 'https://calendar.google.com/calendar/event?eid=example';
  const event = {
    ...timed('11:00', '12:00', '<img src=x>'), id: 'opaque-id', display_url: url,
    background_color: '#134f9a', description: 'private', attendees: ['someone'], hangout_link: 'private'
  };
  const data = make([
    { status: 'cancelled' }, { my_response_status: 'declined' },
    { start_date: '2026-05-30', end_date: '2026-06-01' },
    { start_date: '2026-06-01', end_date: '2026-06-02', summary: '終日', transparency: 'transparent' },
    { start: '2026-05-31T23:30:00+09:00', end: at('00:00') },
    { start: '2026-05-31T23:00:00+09:00', end: at('00:30'), url: 'javascript:alert(1)' },
    { start: at('23:45'), end: '2026-06-02T00:30:00+09:00', url: 'https://calendar.google.com.evil.test/' },
    { start: '2026-06-02T00:00:00+09:00', end: '2026-06-02T00:30:00+09:00' },
    event, event
  ]);
  const [allDay, first, meeting, last] = data.events;
  assert.equal(data.events.length, 4);
  assert.equal(allDay.allDay, true);
  assert.equal(allDay.busy, false);
  assert.equal(first.start, data.from);
  assert.equal(first.url, null);
  assert.equal(last.end, data.to);
  assert.equal(last.url, null);
  assert.deepEqual(meeting, {
    title: '<img src=x>', start: Date.parse(event.start), end: Date.parse(event.end),
    allDay: false, busy: true, url, color: '#134f9a'
  });
  assert.doesNotMatch(JSON.stringify(data), /private|someone|opaque-id/);
});

test('overlapping and adjoining meetings form one busy interval, with each occurrence visible', () => {
  const data = make([
    { ...timed('11:00', '12:00'), i_cal_uid: 'series' },
    { ...timed('11:00', '12:00'), i_cal_uid: 'series', id: 'copy' },
    { ...timed('12:30', '13:00'), i_cal_uid: 'series' },
    timed('11:30', '12:30'), timed('11:15', '11:20'),
    { ...timed('10:20', '10:30'), transparency: 'transparent' },
    { start: { date: '2026-05-20' }, end: { date: '2026-06-02' }, eventType: 'workingLocation' }
  ]);
  assert.equal(data.events.length, 6);
  assert.deepEqual(data.periods, [
    { busy: false, until: Date.parse(at('11:00')) }, { busy: true, until: Date.parse(at('13:00')) },
    { busy: false, until: data.to }
  ]);
  assert.equal(data.periods[0].until - data.updatedAt, 45 * 60_000);
  const ooo = make([{ start_date: day.date, end_date: '2026-06-04', event_type: 'outOfOffice' }]);
  assert.deepEqual(ooo.periods, [{ busy: true, until: ooo.to }]);
  assert.deepEqual(make([]).periods, [{ busy: false, until: data.to }]);
});

test('timeline counts down, covers continuous meetings and stops at midnight', () => {
  const data = make([timed('11:00', '12:00'), timed('11:40', '12:30')]);
  const time = new Intl.DateTimeFormat('ja-JP', { timeZone: data.timeZone, hour: '2-digit', minute: '2-digit' }).format;
  assert.deepEqual(statusAt(data, now.getTime(), time), { busy: false, text: '次の予定まで 45分' });
  assert.equal(statusAt(data, Date.parse(at('11:00')) - 1, time).text, '次の予定まで 1分未満');
  assert.deepEqual(statusAt(data, Date.parse(at('11:00')), time), { busy: true, text: '12:30 まで予定あり' });
  assert.equal(statusAt(data, Date.parse(at('12:30')), time).busy, false);
  assert.equal(statusAt(data, data.to, time), null);
  assert.equal(statusAt(make([]), now.getTime(), time).text, '今日の予定はありません');
});

test('short and simultaneous events have separate lanes and later intervals use full width', () => {
  const data = make([
    timed('09:00', '09:05'), timed('09:05', '09:10'), timed('09:06', '09:30'),
    timed('10:00', '10:30'), timed('23:59', '24:00')
  ]);
  const cards = layout(data.events, data.from, data.to);
  assert.deepEqual(cards.map(c => c.columns), [3, 3, 3, 1, 1]);
  assert.deepEqual(cards.map(c => c.lane), [0, 1, 2, 0, 0]);
  assert.equal(cards[0].top, 9 * 84);
  assert.equal(cards.at(-1).top + cards.at(-1).height, 24 * 84);
  assert.ok(cards.every(c => c.height >= 26));
});

function installed(t) {
  const root = mkdtempSync(join(tmpdir(), 'nextboard calendar '));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dest = join(root, 'skills', 'nextboard-calendar');
  const home = join(root, 'data');
  cpSync(new URL('../skills/nextboard-calendar/', import.meta.url), dest, { recursive: true });
  const cli = join(dest, 'scripts', 'calendar.mjs');
  const env = { ...process.env, NEXTBOARD_HOME: home };
  const run = (verb, input) => JSON.parse(execFileSync(process.execPath, [cli, verb], {
    env, input: JSON.stringify(input), cwd: root, encoding: 'utf8', stdio: 'pipe'
  }));
  assert.match(readFileSync(join(dest, 'SKILL.md'), 'utf8'), /name: nextboard-calendar/);
  assert.match(readFileSync(join(dest, 'agents/openai.yaml'), 'utf8'), /allow_implicit_invocation: false/);
  return { run, home, file: join(home, 'calendar.json'), cli, env };
}

test('standalone sync is atomic, rejects invalid or stale replacements and needs no board', t => {
  const { run, file, home, cli, env } = installed(t);
  const input = run('range');
  assert.equal(existsSync(home), false);
  const events = [{ summary: 'secret title', start: input.time_min, end: input.time_max, description: 'secret note' }];
  const report = run('sync', { ...input, events });
  assert.equal(report.count, 1);
  assert.equal(report.busy, true);
  assert.equal(report.freeMinutes, 0);
  assert.doesNotMatch(JSON.stringify(report), /secret/);
  assert.equal(existsSync(join(home, 'board.sqlite')), false);
  if (process.platform !== 'win32') assert.equal(statSync(file).mode & 0o777, 0o600);
  const before = readFileSync(file, 'utf8');
  assert.doesNotMatch(before, /secret note/);
  for (const bad of [
    'secret malformed', JSON.stringify(input),
    JSON.stringify({ ...input, date: '2000-01-01', events: [] }),
    JSON.stringify({ ...input, timezone_str: 'Etc/UTC', events: [] }),
    JSON.stringify({ ...input, events: [{ summary: 'secret', start: 'bad' }] })
  ]) {
    const result = spawnSync(process.execPath, [cli, 'sync'], { env, input: bad, encoding: 'utf8' });
    assert.notEqual(result.status, 0);
    assert.doesNotMatch(result.stderr, /secret/);
    assert.equal(readFileSync(file, 'utf8'), before);
  }
  assert.equal(run('sync', { ...input, events: [] }).count, 0);
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).events, []);
  run('clear');
  assert.equal(existsSync(file), false);
});

test('server discovers changes read-only, hides expired events, and never mixes tasks and calendar', async t => {
  const { home, file, run } = installed(t);
  const store = connect(home);
  const board = store.change({ type: 'add', task: { title: 'card' } });
  const server = makeServer(store);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); store.close(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  const url = base + '/api/calendar';
  assert.equal(await (await fetch(url)).json(), null);
  assert.equal((await fetch(url, { method: 'POST', headers: { origin: base } })).status, 405);
  assert.equal((await fetch(url, { headers: { origin: 'https://other.test' } })).status, 403);
  for (const p of ['/calendar.js', '/calendar.css']) assert.equal((await fetch(base + p)).status, 200);
  assert.equal((await fetch(base + '/calendar.json')).status, 404);
  const input = run('range');
  run('sync', { ...input, events: [{ summary: 'meeting', start: input.time_min, end: input.time_max }] });
  const res = await fetch(url);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const data = await res.json();
  assert.equal(data.events[0].title, 'meeting');
  const headers = { 'If-None-Match': res.headers.get('etag') };
  assert.equal((await fetch(url, { headers })).status, 304);
  assert.deepEqual(await (await fetch(base + '/api/board')).json(), board);
  assert.doesNotMatch(JSON.stringify(exportData(store.read())), /meeting/);
  writeFileSync(file, JSON.stringify({ ...data, from: 1, to: 2 }));
  assert.deepEqual(await (await fetch(url, { headers })).json(), { expired: true });
  writeFileSync(file, '{ "broken": "private content"');
  const error = await fetch(url);
  assert.equal(error.status, 400);
  assert.doesNotMatch(await error.text(), /private content/);
  assert.deepEqual(await (await fetch(base + '/api/board')).json(), board);
  run('clear');
  assert.equal(await (await fetch(url, { headers })).json(), null);
  assert.deepEqual(store.read(), board);
});

test('three installed skills share tasks and availability without exposing calendar titles', t => {
  const { run, env, file, home } = installed(t);
  const root = join(home, '..', 'skills');
  for (const name of ['nextboard', 'nextboard-issue']) {
    cpSync(new URL('../skills/' + name + '/', import.meta.url), join(root, name), { recursive: true });
    assert.match(readFileSync(join(root, name, 'agents/openai.yaml'), 'utf8'), /allow_implicit_invocation: false/);
  }
  const cli = join(root, 'nextboard-issue', '..', 'nextboard', 'scripts', 'cli.js');
  const task = (...args) => JSON.parse(execFileSync(process.execPath, [cli, ...args], { env, cwd: root, encoding: 'utf8' }));
  const plan = (...args) => task('plan', '--all', ...args);
  task('add', 'implementation', '--issue', 'https://github.com/team/api/issues/42');
  task('add', 'review', '--issue', 'https://github.com/team/web/issues/42', '--stage', 'review');
  task('add', 'agent', '--stage', 'ai');
  task('add', 'finished', '--stage', 'done');
  const before = task('list', '--all');
  assert.equal(plan().availability, 'unsynced');
  assert.equal(plan().candidates[0].title, 'review');
  assert.equal(plan('--repo', 'team/api', '--issue', '42').candidates[0].title, 'implementation');
  const today = run('range');
  run('sync', { ...today, events: [{ summary: 'private event', start: today.time_min, end: today.time_max }] });
  assert.equal(plan().availability, 'busy');
  assert.deepEqual(plan().candidates, []);
  const data = JSON.parse(readFileSync(file, 'utf8'));
  const until = Date.now() + 45 * 60_000;
  writeFileSync(file, JSON.stringify({ ...data, to: until + 60000, periods: [{ busy: false, until }] }));
  const result = plan();
  assert.ok([44, 45].includes(result.freeMinutes));
  assert.deepEqual(result.candidates.map(t => t.title), ['review', 'implementation']);
  assert.doesNotMatch(JSON.stringify(result), /private event/);
  writeFileSync(file, 'broken');
  assert.equal(plan().availability, 'unavailable');
  assert.deepEqual(task('list', '--all'), before);
});
