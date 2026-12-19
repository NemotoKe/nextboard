import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { connect, Conflict } from '../src/store.js';
import { makeServer } from '../src/server.js';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nextboard-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('writes survive restart, stale writes conflict and invalid writes roll back', t => {
  const dir = fixture(t);
  const store = connect(dir);
  store.change({ type: 'add', task: { title: 'one' } }, 0);
  assert.throws(() => store.change({ type: 'remove', id: 1 }, 0), Conflict);
  assert.throws(() => store.change({ type: 'add', task: {} }));
  store.close();
  const reopened = connect(dir);
  assert.equal(reopened.read().tasks[0].title, 'one');
  reopened.close();
});

test('installed skill entry runs inside another repository even with the server closed', t => {
  const dir = fixture(t);
  const cwd = join(dir, 'project with spaces');
  mkdirSync(cwd);
  const env = { ...process.env, CLAUDE_CONFIG_DIR: join(dir, 'claude'), NEXTBOARD_HOME: join(dir, 'data') };
  for (const key of ['GIT_DIR','GIT_WORK_TREE','GIT_INDEX_FILE']) delete env[key];
  const run = (bin, ...args) => execFileSync(bin, args, { cwd, env, encoding: 'utf8' });
  run('git', 'init', '-q', '-b', 'dev');
  run('git', 'remote', 'add', 'origin', 'git@github.com:demo/backend.git');
  run(process.execPath, fileURLToPath(new URL('../src/install-skill.js', import.meta.url)));
  const skill = join(env.CLAUDE_CONFIG_DIR, 'skills', 'nextboard');
  assert.match(readFileSync(join(skill, 'SKILL.md'), 'utf8'), /disable-model-invocation: true/);
  const cli = (...args) => JSON.parse(run(process.execPath, join(skill, 'run.mjs'), ...args));
  const result = cli('add', 'テスト', '--issue', '#42', '--session', 's1', '--note', 'メモ');
  assert.equal(result.repo, 'demo/backend');
  assert.equal(result.branch, 'dev');
  assert.equal(cli('next', '--issue', '42').session, 's1');
  assert.equal(cli('list', '--session', 's1').length, 1);
  assert.equal(cli('edit', '1', '--stage', 'review').stage, 'review');
  assert.equal(cli('done', '1').stage, 'done');
  assert.equal(cli('next'), null);
});

test('local UI, API and CLI use one database and enforce revision checks', async t => {
  const dir = fixture(t);
  const store = connect(dir);
  const server = makeServer(store);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); store.close(); });
  const origin = 'http://127.0.0.1:' + server.address().port;
  const url = origin + '/api/board';
  assert.match(await (await fetch(origin + '/?repo=a')).text(), /content="local"/);
  for (const file of ['app.js', 'model.js', 'sample.js', 'style.css', 'storage.js', 'sunset.svg']) {
    assert.equal((await fetch(origin + '/' + file)).status, 200);
  }
  const post = (revision, sender = origin) => fetch(url, {
    method: 'POST', headers: { origin: sender, 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision, action: { type: 'add', task: { title: 'UI task' } } })
  });
  assert.equal((await post(0, 'https://example.org')).status, 403);
  assert.equal((await post(0)).status, 200);
  execFileSync(process.execPath, [fileURLToPath(new URL('../src/cli.js', import.meta.url)), 'add', 'CLI task'], {
    env: { ...process.env, NEXTBOARD_HOME: dir }
  });
  assert.equal((await post(1)).status, 409);
  assert.deepEqual((await (await fetch(url)).json()).tasks.map(t => t.title), ['UI task', 'CLI task']);
  assert.equal((await fetch(url, { headers: { 'If-None-Match': '"2"' } })).status, 304);
  assert.equal((await fetch(origin + '/.git/config')).status, 404);
});
