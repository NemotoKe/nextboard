import { dimensions, stages, names, nextTask, visibleTasks, scopeOf, issueUrl, exportData } from './model.js';
import { local, read, save } from './storage.js';
import { watchCalendar } from './calendar.js';

const $ = id => document.getElementById(id);
const editor = $('editor');
const form = $('form');
const fields = form.elements;
const icons = {
  todo: '<circle cx="12" cy="12" r="9" stroke-dasharray="4 4"/>',
  ai: '<path d="M10 3q0 8-8 9 8 1 8 9 1-8 8-9-7-1-8-9M19 2v6m-3-3h6"/>',
  review: '<path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  done: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  branch: '<path d="M6 3v12m0-3q12 1 12-4"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="5" r="3"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  add: '<path d="M12 5v14M5 12h14"/>',
  repo: '<path d="M5 19V5q0-2 2-2h12v17H7a2 2 0 0 1 0-4h12M9 7h6"/>',
  issue: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2" fill="currentColor"/>',
  session: '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  data: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14a8 3 0 0 0 16 0V5M4 12a8 3 0 0 0 16 0"/>'
};
const colors = ['#68728c', '#8356cd', '#cb7418', '#15916a'];
const titles = { repo: 'リポジトリ', issue: 'Issue', session: 'セッション' };
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[key]}</svg>`;
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const query = $('query');
const params = new URLSearchParams(location.search);
let scope = Object.fromEntries(dimensions.filter(k => params.has(k)).map(k => [k, params.get(k)]));
let board, editId, dragId, timer, busy = false;
const saved = local ? 'ローカルに保存' : 'このブラウザに保存';

document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
$('manage').innerHTML = icon('data');
$('where').textContent = local
  ? 'この端末のSQLiteに保存します。同じ保存先を使うCodexやClaude Codeから登録したタスクも表示されます。'
  : 'このブラウザ内に保存します。手元のGit版へ移すときはJSONを書き出し、Git版のデータ管理から取り込めます。';
fields.stage.replaceChildren(...stages.map((s, i) => new Option(names[i], s)));

function notify(text, sticky = false) {
  clearTimeout(timer);
  const toast = $('toast');
  toast.textContent = text;
  toast.hidden = false;
  if (!sticky) timer = setTimeout(() => toast.hidden = true, 3000);
}

function errorMessage(message) {
  const target = document.querySelector('dialog[open] .error');
  if (!target) return notify(message, true);
  target.textContent = message;
  target.hidden = false;
}

async function refresh() {
  if (busy || document.querySelector('dialog[open]')) return;
  try {
    const incoming = await read(board?.revision);
    if (busy || document.querySelector('dialog[open]')) return;
    if ($('saved').textContent === '接続エラー') $('toast').hidden = true;
    $('saved').textContent = saved;
    if (!incoming || (board && incoming.revision <= board.revision)) return;
    board = incoming;
    render();
  } catch {
    $('saved').textContent = '接続エラー';
    notify(local ? '保存先に接続できません。サーバーを確認してください。' : '保存データを読み込めません。ブラウザの保存設定を確認してください。', true);
  }
}

async function change(action, after) {
  if (busy || !board) return;
  busy = true;
  try {
    board = await save(action, board.revision);
    document.querySelector('dialog[open]')?.close();
    after?.();
    render();
  } catch (e) {
    errorMessage(e.message);
    // A concurrent CLI registration should not lose the text in an open editor.
    if (editor.open) {
      try {
        const latest = await read(board.revision);
        if (latest && latest.revision > board.revision) {
          const before = byId(editId);
          const after = latest.tasks.find(t => t.id === editId);
          board = latest;
          render();
          if (editId && JSON.stringify(before) !== JSON.stringify(after)) {
            errorMessage('このタスク自体が変更されました。閉じて内容を確認してください。');
            editor.querySelector('[type=submit]').disabled = true;
            $('pin').hidden = true;
            $('remove').hidden = true;
            editId = -1;
          } else {
            errorMessage('ボードを更新しました。入力内容を確認し、もう一度保存してください。');
          }
        }
      } catch { /* Keep the original message and input for retry. */ }
    }
  } finally {
    busy = false;
    if (!document.querySelector('dialog[open]')) refresh();
  }
}

function showName(key, value) {
  if (!value) return titles[key] + '未設定';
  return key === 'issue' ? '#' + value : value;
}

function filterOptions(key) {
  const select = $(key);
  const allRepos = !Object.hasOwn(scope, 'repo');
  const options = new Map();
  const current = scope[key];
  function add(repo, value, count = true) {
    const id = JSON.stringify([repo, value]);
    const label = showName(key, value) + (allRepos && key !== 'repo' && repo != null ? ' · ' + (repo || '未設定') : '');
    options.set(id, { id, label, count: (options.get(id)?.count ?? 0) + Number(count) });
  }
  for (const task of board.tasks) {
    if (key !== 'repo') {
      if (!allRepos && task.repo !== scope.repo) continue;
      const other = key === 'issue' ? 'session' : 'issue';
      if (scope[other] != null && task[other] !== scope[other]) continue;
    }
    add(key === 'repo' || !task[key] ? null : task.repo, task[key]);
  }
  const parent = key === 'repo' || !current ? null : scope.repo ?? null;
  if (current != null) add(parent, current, false);
  const entries = [...options.values()].sort((a, b) => a.label.localeCompare(b.label, 'ja', { numeric: true }));
  select.replaceChildren(new Option('すべての' + titles[key], ''),
    ...entries.map(o => new Option(o.label + '  (' + o.count + ')', o.id)));
  select.value = current == null ? '' : JSON.stringify([parent, current]);
  select.parentElement.classList.toggle('active', current != null);
  select.title = select.selectedOptions[0]?.textContent || '';
}

function setScope(key, value, repo) {
  if (key === 'repo' || (repo != null && repo !== scope.repo)) {
    scope = {};
    if (repo != null) scope.repo = repo;
  }
  if (value == null) delete scope[key];
  else scope[key] = value;
  render();
}

for (const key of dimensions) {
  $(key).onchange = () => {
    const [repo, value] = $(key).value ? JSON.parse($(key).value) : [null, null];
    setScope(key, value, repo);
  };
}

function reset() {
  scope = {};
  query.value = '';
  render();
}
$('reset').onclick = reset;
query.oninput = () => render(false);

function render(filters = true) {
  if (!board) return;
  if (filters) {
    dimensions.forEach(filterOptions);
    const url = new URL(location.href);
    dimensions.forEach(k => scope[k] == null ? url.searchParams.delete(k) : url.searchParams.set(k, scope[k]));
    history.replaceState(null, '', url);
  }
  $('reset').hidden = !Object.keys(scope).length && !query.value;
  const tasks = visibleTasks(board.tasks, scope, query.value);
  const next = nextTask(tasks);
  const done = tasks.filter(t => t.stage === 'done').length;
  const progress = tasks.length ? 100 * done / tasks.length : 0;
  $('progress').innerHTML = `<div class="track"><div style="width:${progress}%"></div></div>${done} / ${tasks.length} 完了`;
  $('clear-demo').hidden = !board.tasks.some(t => t.demo);
  $('footer').textContent = local ? 'ローカルに保存 · カードを選択して編集・移動' : 'このブラウザに保存 · カードを選択して編集・移動';
  renderNext(next, tasks);
  $('board').innerHTML = stages.map((stage, i) => {
    const list = tasks.filter(t => t.stage === stage);
    return `<section data-stage="${stage}" style="--c:${colors[i]}">
      <div class="line">${icon(stage)}${names[i]}<span class="count">${list.length}</span>
        <button class="end" data-add="${stage}" aria-label="${names[i]}に追加">${icon('add')}</button>
      </div>
      ${list.map(t => card(t, t === next)).join('')}
      <button class="add" data-add="${stage}">＋ タスクを追加</button>
    </section>`;
  }).join('');
}

function renderNext(next, tasks) {
  const context = next ? [next.repo, next.issue && '#' + next.issue, next.session].filter(Boolean).join('  /  ') : '';
  const label = `<div class="label">${icon('target')}次にやること${context ? `<span class="scope" title="${esc(context)}">${esc(context)}</span>` : ''}</div>`;
  if (next) {
    $('hero').innerHTML = `${label}<h1>${esc(next.title)}</h1>
      <p>${esc(next.note || '「詳細を編集」から再開メモを残せます。')}</p>
      <div class="row"><button class="primary" data-done="${next.id}">${icon('done')}完了にする</button>
      <button class="light" data-edit="${next.id}">詳細を編集</button></div>`;
    return;
  }
  let title = '最初のタスクを追加', text = '取り組むことと、再開時の最初の一歩を残しましょう。';
  if (tasks.some(t => t.stage === 'ai')) {
    title = 'AIの作業待ちです';
    text = '作業が終わったカードを「確認待ち」に移してください。';
  } else if (tasks.length) {
    title = 'すべて完了しました';
    text = 'この範囲に未完了のタスクはありません。';
  } else if (board.tasks.length) {
    title = '該当するタスクがありません';
    text = '絞り込みを解除するか、この範囲にタスクを追加できます。';
  }
  $('hero').innerHTML = `${label}<h1>${title}</h1><p>${text}</p><button class="primary" data-add="todo">＋ タスクを追加</button>`;
}

function card(t, active) {
  const color = new Map([['フロント', 1], ['テスト', 2], ['環境構築', 2], ['ドキュメント', 3]]).get(t.tag) || 0;
  const filter = key => `<button class="${key}" data-filter="${key}" title="${esc(showName(key, t[key]))} で絞り込む">${esc(showName(key, t[key]))}</button>`;
  return `<article tabindex="0" aria-label="${esc(t.title)} を編集" draggable="true" data-edit="${t.id}" class="${active ? 'focus' : t.stage}">
    <div class="context">${icon('repo')}${filter('repo')}${t.issue ? filter('issue') : ''}${active ? '<span class="next">NEXT</span>' : ''}</div>
    <strong>${esc(t.title)}</strong>
    ${t.session ? `<div class="meta">${icon('session')}${filter('session')}</div>` : ''}
    ${t.branch ? `<div class="meta branch">${icon('branch')}<span title="${esc(t.branch)}">${esc(t.branch)}</span></div>` : ''}
    ${t.tag ? `<span class="chip p${color}">${esc(t.tag)}</span>` : ''}
  </article>`;
}

function hints() {
  const repo = fields.repo.value.trim();
  for (const key of dimensions) {
    const pool = board.tasks.filter(t => key === 'repo' || !repo || t.repo === repo);
    const values = [...new Set(pool.map(t => t[key]).filter(Boolean))];
    $(key + 's').replaceChildren(...values.map(v => new Option('', showName(key, v))));
  }
  let url = '';
  try { url = issueUrl(scopeOf(Object.fromEntries(new FormData(form)))); } catch { /* typing */ }
  $('link').hidden = !url || fields.repo.value.startsWith('demo/');
  $('link').href = url;
}
fields.repo.oninput = hints;
fields.issue.oninput = hints;
fields.stage.onchange = () => $('pin').hidden = !['review', 'todo'].includes(fields.stage.value);

function edit(item, stage = 'todo') {
  if (!board) return;
  editId = item?.id;
  editor.querySelector('[type=submit]').disabled = false;
  $('heading').textContent = item ? 'タスクを編集 · T' + item.id : 'タスクを追加';
  const t = item || { ...scope, stage };
  for (const key of ['title', 'note', 'repo', 'session', 'stage', 'branch', 'tag']) fields[key].value = t[key] || '';
  fields.issue.value = t.issue ? '#' + t.issue : '';
  $('remove').hidden = !item;
  $('pin').textContent = t.pinned ? '固定を解除' : '次にやる';
  fields.stage.onchange();
  hints();
  editor.querySelector('.error').hidden = true;
  editor.showModal();
}

const byId = id => board.tasks.find(t => t.id === Number(id));

function submit(togglePin) {
  if (editId === -1 || !form.reportValidity()) return;
  const task = Object.fromEntries(new FormData(form));
  if (togglePin) task.pinned = !byId(editId)?.pinned;
  change({ type: editId ? 'edit' : 'add', id: editId, task }, () => {
    const savedItem = byId(editId) || board.tasks.at(-1);
    if (!visibleTasks([savedItem], scope, query.value).length) {
      query.value = '';
      scope = savedItem.repo ? { repo: savedItem.repo } : {};
    }
    notify(editId ? 'タスクを更新しました' : 'タスクを追加しました');
  });
}
form.onsubmit = e => { e.preventDefault(); submit(false); };
$('pin').onclick = () => submit(true);
$('remove').onclick = () => {
  if (confirm('このタスクを削除しますか？')) change({ type: 'remove', id: editId });
};
$('clear-demo').onclick = () => {
  if (confirm('全リポジトリのサンプルだけを削除しますか？ 編集したタスクは残ります。')) change({ type: 'clearDemo' }, reset);
};

document.addEventListener('click', event => {
  const target = event.target.closest('button, article');
  if (!target || !board) return;
  const data = target.dataset;
  if ('close' in data) target.closest('dialog').close();
  if (data.filter) {
    const item = byId(target.closest('article').dataset.edit);
    setScope(data.filter, item[data.filter], item.repo);
  }
  if (data.add) edit(null, data.add);
  if (data.edit) edit(byId(data.edit));
  if (data.done) move(Number(data.done), 'done');
});
$('board').onkeydown = e => {
  if (e.target.matches('article') && ['Enter', ' '].includes(e.key)) {
    e.preventDefault();
    e.target.click();
  }
};
document.querySelectorAll('dialog').forEach(dialog => dialog.onclose = refresh);
function move(id, stage) {
  if (!byId(id) || byId(id).stage === stage) return;
  change({ type: 'edit', id, task: { stage, pinned: false } });
}
$('board').ondragstart = e => {
  const card = e.target.closest('article');
  if (!card) return;
  dragId = Number(card.dataset.edit);
  e.dataTransfer.setData('text/plain', String(dragId));
};
$('board').ondragover = e => {
  const col = e.target.closest('section');
  if (col && dragId) {
    e.preventDefault();
    col.classList.add('over');
  }
};
$('board').ondragleave = e => {
  const col = e.target.closest('section');
  if (col && !col.contains(e.relatedTarget)) col.classList.remove('over');
};
function clearDrag() {
  dragId = null;
  document.querySelectorAll('.over').forEach(el => el.classList.remove('over'));
}
$('board').ondrop = e => {
  e.preventDefault();
  const col = e.target.closest('section');
  if (col && dragId) move(dragId, col.dataset.stage);
  clearDrag();
};
document.ondragend = clearDrag;

$('manage').onclick = () => {
  $('settings').querySelector('.error').hidden = true;
  $('settings').showModal();
};
$('export').onclick = () => {
  const data = JSON.stringify(exportData(board), null, 2);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nextboard-export-' + new Date().toISOString().slice(0, 10) + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
};
$('import').onclick = () => $('file').click();
$('file').onchange = async () => {
  const file = $('file').files[0];
  if (!file) return;
  $('file').value = '';
  try {
    if (file.size > 8 * 1024 * 1024) throw new Error('8MB以内のファイルを指定してください。');
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data?.tasks) || data.format !== 'nextboard/2') throw new Error('NextboardのJSONを指定してください。');
    const before = board.tasks.length;
    if (confirm(data.tasks.length + ' 件のタスクを読み込みますか？ 重複は飛ばします。')) {
      change({ type: 'import', data }, () => {
        reset();
        notify((board.tasks.length - before) + ' 件を追加しました');
      });
    }
  } catch (e) { errorMessage(e.message); }
};

window.addEventListener('focus', refresh);
window.addEventListener('storage', refresh);
if (local) setInterval(() => { if (!document.hidden && !dragId) refresh(); }, 3000);
if (local) watchCalendar();
refresh();
