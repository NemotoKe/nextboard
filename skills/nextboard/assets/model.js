// Shared by the web UI and CLI. Issue numbers and sessions are local to a repo.
export const stages = ['todo', 'ai', 'review', 'done'];
export const names = ['未着手', 'AI作業中', '確認待ち', '完了'];
export const dimensions = ['repo', 'issue', 'session'];

function field(value, limit) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new Error('文字列を指定してください。');
  if (value.trim().length > limit) throw new Error(`入力は${limit}文字以内にしてください。`);
  return value.trim();
}

export function scopeOf(input) {
  let repo = field(input.repo, 200);
  let issue = field(input.issue, 500);
  const session = field(input.session, 200);
  const link = issue.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)\/?(?:[?#].*)?$/i);
  if (link) {
    if (repo && repo.toLowerCase() !== link[1].toLowerCase()) {
      throw new Error('リポジトリとIssueのURLが一致しません。');
    }
    repo = repo || link[1];
    issue = link[2];
  }
  if (issue) {
    issue = issue.replace(/^#/, '').replace(/^0+/, '');
    if (!/^[1-9]\d{0,14}$/.test(issue)) throw new Error('Issueは番号、#番号、GitHubのIssue URLで指定してください。');
    if (!repo) throw new Error('Issue番号にはリポジトリが必要です。');
  }
  return { repo, issue, session };
}

export function normalize(input) {
  const title = field(input.title, 200);
  if (!title) throw new Error('タスク名を入力してください。');
  const stage = input.stage ?? 'todo';
  if (!stages.includes(stage)) throw new Error('ステータスが不正です。');
  return {
    ...scopeOf(input), title, stage,
    note: field(input.note, 20000),
    tag: field(input.tag, 60),
    branch: field(input.branch, 500),
    pinned: input.pinned === true && ['review', 'todo'].includes(stage),
    demo: input.demo === true
  };
}

export function matches(item, scope) {
  return dimensions.every(key => scope[key] == null || scope[key] === item[key]);
}

export function visibleTasks(tasks, scope, query = '') {
  const words = query.trim().toLowerCase().split(/\s+/);
  return tasks.filter(item => {
    if (!matches(item, scope)) return false;
    const { title, note, branch, tag, repo, issue, session } = item;
    const text = [title, note, branch, tag, repo, '#' + issue, session].join(' ').toLowerCase();
    return words.every(word => text.includes(word));
  });
}

export function nextTask(items) {
  return items.find(t => t.pinned) ?? items.find(t => t.stage === 'review') ?? items.find(t => t.stage === 'todo');
}

export function issueUrl({ repo, issue }) {
  if (!issue || !/^[\w-]+\/[\w.-]+$/.test(repo) || /^.+\/\.{1,2}$/.test(repo)) return '';
  return 'https://github.com/' + repo + '/issues/' + issue;
}

export function initialBoard(tasks = []) {
  return { revision: 0, nextId: tasks.length + 1, tasks: tasks.map((t, i) => ({ ...normalize(t), id: i + 1 })) };
}

export function apply(board, action) {
  let { tasks, nextId } = board;
  const item = tasks.find(t => t.id === action.id);
  if (['edit', 'remove'].includes(action.type) && !item) throw new Error('タスクが見つかりません。');
  switch (action.type) {
    case 'add':
    case 'edit': {
      const fields = normalize({ ...item, ...action.task, demo: false });
      const updated = { ...fields, id: item?.id ?? nextId++ };
      tasks = tasks.map(t => {
        if (t === item) return updated;
        if (updated.pinned && t.pinned) return { ...t, pinned: false };
        return t;
      });
      if (!item) tasks.push(updated);
      break;
    }
    case 'remove':
      tasks = tasks.filter(t => t !== item);
      break;
    case 'clearDemo':
      tasks = tasks.filter(t => !t.demo);
      break;
    case 'import': {
      if (action.data?.format !== 'nextboard/2' || !Array.isArray(action.data.tasks)) {
        throw new Error('Nextboardの書き出しファイルを指定してください。');
      }
      const existing = new Set(tasks.map(keyFor));
      tasks = [...tasks];
      for (const record of action.data.tasks) {
        const task = normalize({ ...record, demo: false, pinned: false });
        const key = keyFor(task);
        if (existing.has(key)) continue;
        existing.add(key);
        tasks.push({ ...task, id: nextId++ });
      }
      break;
    }
    default: throw new Error('不明な操作です。');
  }
  return { revision: board.revision + 1, tasks, nextId };
}

function keyFor({ id, pinned, demo, ...fields }) {
  return JSON.stringify(fields);
}

export function exportData(board) {
  return { format: 'nextboard/2', tasks: board.tasks.filter(t => !t.demo) };
}
