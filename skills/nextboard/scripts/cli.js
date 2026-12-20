#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { connect } from './store.js';
import { context } from './git.js';
import { currentSession } from './session.js';
import { nextTask, scopeOf, visibleTasks } from '../assets/model.js';

const help = `nextboard add "タスク名" [--issue 42] [--session 名前] [--note "再開メモ"]
nextboard list | next | plan [--repo owner/name] [--issue 42] [--session 名前 | --current-session] [--all]
nextboard edit ID [--title 名前] [--stage todo|ai|review|done] [--pin]
nextboard done ID
追加時はリポジトリ、ブランチ、取得できるセッションIDを補完します。
IssueのURLも指定できます。--tag で分類、--pin で次の作業に指定します。
list / next / plan は現在のリポジトリが対象です。--all は全リポジトリを対象にします。`;

// Share only the current time window with the agent. Event details stay on the board.
function plan(store, tasks) {
  const candidates = tasks.filter(t => !t.demo && ['todo', 'review'].includes(t.stage));
  const rank = t => t.pinned ? 0 : t.stage === 'review' ? 1 : 2;
  candidates.sort((a, b) => rank(a) - rank(b));
  let calendar;
  try { calendar = store.readCalendar(); }
  catch { return { availability: 'unavailable', candidates: candidates.slice(0, 1) }; }
  const now = Date.now();
  const period = calendar?.periods?.find(p => p.until > now);
  if (!period) return { availability: 'unsynced', candidates: candidates.slice(0, 1) };
  const freeMinutes = period.busy ? 0 : Math.floor((period.until - now) / 60_000);
  return {
    availability: period.busy ? 'busy' : 'free', freeMinutes,
    until: new Date(period.until).toISOString(), timeZone: calendar.timeZone,
    endOfDay: period.until === calendar.to, syncedAt: new Date(calendar.updatedAt).toISOString(),
    candidates: freeMinutes ? candidates : []
  };
}

function run() {
  const options = Object.fromEntries(
    ['repo', 'issue', 'session', 'tag', 'branch', 'note', 'title', 'stage'].map(k => [k, { type: 'string' }])
  );
  for (const key of ['pin', 'all', 'help', 'current-session']) options[key] = { type: 'boolean' };
  const { positionals, values } = parseArgs({ options, allowPositionals: true });
  const [cmd, arg] = positionals;
  if (!cmd || values.help || cmd === 'help') return console.log(help);
  if (!['add', 'edit', 'done', 'next', 'list', 'plan'].includes(cmd) || positionals.length > 2) throw new Error(help);
  const { pin, all, help: _, 'current-session': currentOnly, ...fields } = values;
  const query = ['list', 'next', 'plan'].includes(cmd);
  if (currentOnly) {
    if (!query || fields.session != null) {
      throw new Error('--current-session は list / next / plan で --session と併用せずに指定してください。');
    }
    fields.session = currentSession();
    if (!fields.session) throw new Error('現在のセッションを特定できません。--session で指定してください。');
  }
  if (cmd === 'add') fields.session ??= currentSession();
  if (pin) fields.pinned = true;
  const git = context();
  if ((cmd === 'add' || query) && !all && fields.repo == null) {
    if (!fields.issue?.startsWith('https://') && git.repo) fields.repo = git.repo;
  }
  if (all && !query) throw new Error('--all はlist / next / planで使用できます。');
  const store = connect();
  try {
    let output;
    if (query) {
      const scope = scopeOf(fields);
      for (const key of Object.keys(scope)) if (!scope[key] && fields[key] == null) delete scope[key];
      const tasks = visibleTasks(store.read().tasks, scope, arg);
      if (cmd === 'plan') output = plan(store, tasks);
      else output = cmd === 'next' ? nextTask(tasks) ?? null : tasks;
    } else if (cmd === 'add') {
      if (!arg) throw new Error('タスク名を指定してください。');
      const { repo } = scopeOf(fields);
      if (fields.branch == null && repo.toLowerCase() === git.repo.toLowerCase()) {
        fields.repo = git.repo;
        fields.branch = git.branch;
      }
      output = store.change({ type: 'add', task: { ...fields, title: arg } }).tasks.at(-1);
    } else {
      const id = Number(arg);
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error('タスクIDを指定してください。');
      const task = cmd === 'done' ? { stage: 'done' } : fields;
      output = store.change({ type: 'edit', id, task }).tasks.find(t => t.id === id);
    }
    console.log(JSON.stringify(output, null, 2));
  } finally {
    store.close();
  }
}
try { run(); } catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
