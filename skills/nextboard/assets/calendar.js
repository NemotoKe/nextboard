const $ = id => document.getElementById(id);
const minute = 60_000;
const hour = 60 * minute;
const hourHeight = 84;
const minHeight = 26;
const pixels = ms => ms / hour * hourHeight;

// Assign lanes within each group of overlapping cards, including very short events.
export function layout(events, from, to) {
  let lanes = [], group = [];
  const result = [];
  function finish() {
    for (const card of group) result.push({ ...card, columns: lanes.length });
    lanes = [];
    group = [];
  }
  for (const event of events) {
    const bottom = Math.min(pixels(to - from), Math.max(pixels(event.end - from), pixels(event.start - from) + minHeight));
    const top = Math.min(pixels(event.start - from), bottom - minHeight);
    if (lanes.every(end => end <= top)) finish();
    let lane = lanes.findIndex(end => end <= top);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = bottom;
    group.push({ event, top, height: bottom - top, lane });
  }
  finish();
  return result;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
}

function eventCard(event, when) {
  const card = element('a', 'cal-card');
  const link = event.url;
  card.href = /^https:\/\/(?:calendar\.google\.com\/|www\.google\.com\/calendar\/)/.test(link) ? link : $('cal-day').href;
  card.target = '_blank';
  card.rel = 'noopener noreferrer';
  card.title = when + '　' + event.title;
  card.setAttribute('aria-label', card.title + ' をGoogle カレンダーで開く');
  if (/^#[\da-f]{6}$/i.test(event.color)) card.style.setProperty('--cal-color', event.color);
  if (!event.busy) card.classList.add('cal-free');
  card.append(element('strong', 'cal-title', event.title), element('span', 'cal-time', when));
  return card;
}

function draw(data, time) {
  const { from, to, events, timeZone, updatedAt } = data;
  const day = $('cal-day');
  day.textContent = new Intl.DateTimeFormat('ja-JP', { timeZone, month: 'numeric', day: 'numeric', weekday: 'short' }).format(from) + ' ↗';
  day.href = 'https://calendar.google.com/calendar/r/day/' + data.date.split('-').map(Number).join('/');
  $('cal-sync').textContent = time(updatedAt) + ' 更新 · ' + timeZone;
  const allDay = $('cal-all-day');
  allDay.replaceChildren(...events.filter(event => event.allDay).map(event => eventCard(event, '終日')));
  const timed = events.filter(event => !event.allDay);
  $('cal-scroll').hidden = $('cal-jump').hidden = !timed.length;
  const grid = $('cal-timeline');
  grid.replaceChildren();
  if (!timed.length) return;
  grid.style.height = pixels(to - from) + 'px';
  for (let instant = from; instant < to; instant += hour) {
    const line = element('div', 'cal-hour', time(instant));
    line.style.top = pixels(instant - from) + 'px';
    grid.append(line);
  }
  let columns = 1;
  for (const { event, lane, columns: count, top, height } of layout(timed, from, to)) {
    columns = Math.max(columns, count);
    const when = time(event.start) + '–' + (event.end === to ? '24:00' : time(event.end));
    const card = eventCard(event, when);
    if (height < 46) card.classList.add('cal-short');
    card.style.top = top + 'px';
    card.style.height = (height - 2) + 'px';
    card.style.left = 100 * lane / count + '%';
    card.style.width = 'calc(' + 100 / count + '% - 3px)';
    grid.append(card);
  }
  grid.style.minWidth = columns * 94 + 'px';
  const now = element('div', 'cal-now');
  now.id = 'cal-now';
  now.append(element('span', 'cal-clock'));
  grid.append(now);
}

export function statusAt(data, now, time) {
  const period = data.periods.find(p => p.until > now);
  if (now < data.from || !period) return null;
  const left = Math.floor((period.until - now) / minute);
  let text;
  if (period.busy) text = period.until === data.to ? '今日は予定あり' : time(period.until) + ' まで予定あり';
  else if (period.until === data.to) text = data.events.length ? 'この後は空いています' : '今日の予定はありません';
  else text = '次の予定まで ' + (left ? left + '分' : '1分未満');
  return { busy: period.busy, text };
}

function showTime(data, time) {
  const now = Date.now();
  const status = statusAt(data, now, time);
  if (!status) return;
  $('cal-status').classList.toggle('occupied', status.busy);
  $('cal-status').textContent = status.text;
  const mark = $('cal-now');
  if (mark) {
    mark.style.top = pixels(now - data.from) + 'px';
    mark.firstChild.textContent = time(now);
  }
}

function jumpToNow() {
  const now = $('cal-now');
  const scroller = $('cal-scroll');
  if (now) scroller.scrollTop = now.offsetTop - scroller.clientHeight * 0.25;
}

export function watchCalendar() {
  const panel = $('calendar');
  const notice = $('calendar-notice');
  const toggle = $('cal-toggle');
  toggle.onclick = () => {
    const closed = !$('cal-details').hidden;
    $('cal-details').hidden = closed;
    toggle.setAttribute('aria-expanded', String(!closed));
    toggle.setAttribute('aria-label', closed ? '予定を展開する' : '予定を折りたたむ');
    if (!closed) jumpToNow();
  };
  $('cal-jump').onclick = jumpToNow;
  let loading = false, data, time, tag;
  async function update() {
    if (loading || document.hidden) return;
    loading = true;
    try {
      const res = await fetch('/api/calendar', { headers: tag ? { 'If-None-Match': tag } : {} });
      if (res.status !== 304) {
        if (!res.ok) throw new Error();
        const incoming = await res.json();
        notice.hidden = !incoming?.expired;
        if (!notice.hidden) notice.textContent = '今日の予定は未取得です。nextboard-calendar で更新できます。';
        tag = res.headers.get('ETag');
        if (!incoming || incoming.expired) {
          if (data) {
            $('cal-timeline').replaceChildren();
            $('cal-all-day').replaceChildren();
          }
          data = null;
          panel.hidden = true;
          return;
        }
        time = new Intl.DateTimeFormat('ja-JP', {
          timeZone: incoming.timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).format;
        data = incoming;
        panel.hidden = false;
        draw(data, time);
        showTime(data, time);
        jumpToNow();
      } else if (data) showTime(data, time);
    } catch {
      tag = null;
      panel.hidden = true;
      notice.textContent = '予定を読み込めません。nextboard-calendar で再取得してください。';
      notice.hidden = false;
    } finally { loading = false; }
  }
  window.addEventListener('focus', update);
  document.addEventListener('visibilitychange', update);
  setInterval(update, 3000);
  update();
}
