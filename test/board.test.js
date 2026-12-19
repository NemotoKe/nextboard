import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apply, initialBoard, nextTask, scopeOf, visibleTasks, exportData, issueUrl } from '../skills/nextboard/assets/model.js';
import { fromLegacy } from '../skills/nextboard/assets/sample.js';
import { repositoryName } from '../skills/nextboard/scripts/git.js';

const board = initialBoard([
  { repo: 'x/api', issue: '42', session: 'design', title: 'Design' },
  { repo: 'x/api', issue: '#42', session: 'review', title: 'Test', stage: 'review' },
  { repo: 'x/web', issue: '42', session: 'review', title: 'Web', stage: 'review', pinned: true },
  { repo: 'x/api', issue: '76', session: 'review', title: 'Other', stage: 'ai' }
]);

test('same number across repos, one issue across sessions, one session across issues', () => {
  const ids = scope => visibleTasks(board.tasks, scope).map(t => t.id);
  assert.deepEqual(ids({ repo: 'x/api', issue: '42' }), [1, 2]);
  assert.deepEqual(ids({ repo: 'x/api', session: 'review' }), [2, 4]);
  assert.deepEqual(ids({ repo: 'x/api', session: 'review', issue: '42' }), [2]);
  assert.deepEqual(ids({ repo: 'x/web', issue: '42' }), [3]);
  assert.equal(visibleTasks(board.tasks, { repo: 'x/api' }, 'test #42').length, 1);
});

test('next action and pin respect filters, done clears pin, AI work is skipped', () => {
  assert.equal(nextTask(board.tasks).id, 3);
  assert.equal(nextTask(visibleTasks(board.tasks, { repo: 'x/api' })).id, 2);
  const pinned = apply(board, { type: 'edit', id: 1, task: { pinned: true } });
  assert.equal(nextTask(pinned.tasks).id, 1);
  const done = apply(pinned, { type: 'edit', id: 1, task: { stage: 'done' } });
  assert.equal(nextTask(done.tasks).id, 2);
  assert.equal(nextTask(visibleTasks(done.tasks, { issue: '76' })), undefined);
  assert.equal(done.tasks.some(t => t.pinned), false);
  assert.equal(nextTask(board.tasks).id, 3);
});

test('GitHub URLs, issue formats and validation', () => {
  const task = scopeOf({ issue: 'https://github.com/a/b/issues/09#comment' });
  assert.deepEqual(task, { repo: 'a/b', issue: '9', session: '' });
  assert.equal(issueUrl(task), 'https://github.com/a/b/issues/9');
  assert.throws(() => scopeOf({ issue: '#3' }));
  assert.throws(() => scopeOf({ issue: 'https://github.com/a/b/issues/2', repo: 'c/d' }));
  assert.throws(() => scopeOf({ repo: 'a/b', issue: '2.5' }));
  assert.throws(() => apply(board, { type: 'add', task: { title: '  ' } }));
  assert.throws(() => apply(board, { type: 'edit', id: 312, task: { title: 'gone' } }));
});

test('v1 migration retains manual cards; samples are not exported', () => {
  const legacy = fromLegacy(JSON.stringify([
    { id: 0, demo: true, s: 3, t: 'Demo' },
    { id: 51, t: '既存', g: '分類', b: 'dev', n: 'メモ', s: 2, pin: true }
  ]));
  assert.equal(legacy.tasks[0].stage, 'done');
  assert.equal(legacy.tasks[1].note, 'メモ');
  assert.equal(legacy.tasks[1].pinned, true);
  assert.equal(legacy.tasks[1].repo, '');
  assert.equal(exportData(legacy).tasks.length, 1);
  assert.equal(apply(legacy, { type: 'clearDemo' }).tasks.length, 1);
  assert.equal(fromLegacy('[]').tasks.length, 0);
});

test('import is additive, skips duplicates and rejects malformed input', () => {
  const more = apply(board, { type: 'add', task: { title: 'new' } });
  const data = exportData(more);
  const imported = apply(board, { type: 'import', data });
  assert.equal(imported.tasks.length, 5);
  assert.equal(apply(imported, { type: 'import', data }).tasks.length, 5);
  assert.equal(imported.tasks.at(-1).id, 5);
  assert.throws(() => apply(board, { type: 'import', data: { ...data, tasks: [{}] } }));
});

test('Git identity does not expose a URL, embedded credentials or local path', () => {
  for (const origin of ['git@github.com:org/svc.git', 'https://example@github.com/org/svc', 'ssh://git@github.com/org/svc.git']) {
    assert.equal(repositoryName(origin, '/user/temp'), 'org/svc');
  }
  assert.equal(repositoryName('file:///work/myproject', '/user/project'), 'project');
});
