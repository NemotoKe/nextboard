import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, readFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { connect, Conflict } from '../skills/nextboard/scripts/store.js';
import { makeServer } from '../skills/nextboard/scripts/server.js';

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
  const skill = join(env.CLAUDE_CONFIG_DIR, 'skills', 'nextboard');
  // Only the skill directory is available after gh skill install.
  cpSync(new URL('../skills/nextboard/', import.meta.url), skill, { recursive: true });
  const instructions = readFileSync(join(skill, 'SKILL.md'), 'utf8');
  assert.ok(instructions.includes('scripts/cli.js'));
  assert.ok(instructions.includes('scripts/server.js'));
  assert.doesNotMatch(instructions, /CLAUDE_SKILL_DIR|CLAUDE_SESSION_ID|\$ARGUMENTS|disable-model-invocation|argument-hint/);
  const policy = readFileSync(join(skill, 'agents', 'openai.yaml'), 'utf8');
  assert.match(policy, /allow_implicit_invocation: false/);
  const cli = (...args) => JSON.parse(run(process.execPath, join(skill, 'scripts', 'cli.js'), ...args));
  const result = cli('add', 'テスト', '--issue', '#42', '--session', 's1', '--note', 'メモ');
  assert.equal(result.repo, 'demo/backend');
  assert.equal(result.branch, 'dev');
  assert.equal(cli('next', '--issue', '42').session, 's1');
  assert.equal(cli('list', '--session', 's1').length, 1);
  assert.equal(cli('edit', '1', '--stage', 'review').stage, 'review');
  assert.equal(cli('done', '1').stage, 'done');
  assert.equal(cli('next'), null);
  const same = cli('add', 'URL登録', '--issue', 'https://github.com/demo/backend/issues/46');
  assert.equal(same.branch, 'dev');
  const external = cli('add', '調査', '--issue', 'https://github.com/team/app/issues/42');
  assert.equal(external.branch, '');
  assert.equal(external.repo, 'team/app');
  assert.equal(external.issue, '42');
  assert.equal(cli('list', '--repo', 'demo/backend').length, 2);
  const legacy = fileURLToPath(new URL('../src/cli.js', import.meta.url));
  assert.equal(JSON.parse(run(process.execPath, legacy, 'list', '--all')).length, 3);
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

test('gh installs a standalone skill including the local board', async t => {
  const dir = fixture(t);
  const env = {
    ...process.env, HOME: dir, USERPROFILE: dir, GH_CONFIG_DIR: join(dir, 'gh'),
    GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1', NEXTBOARD_HOME: join(dir, 'data')
  };
  const options = { cwd: dir, env, encoding: 'utf8', stdio: 'pipe' };
  try {
    execFileSync('gh', ['skill', 'install', '--help'], options);
  } catch {
    t.skip('gh skill install is unavailable');
    return;
  }
  const root = fileURLToPath(new URL('../', import.meta.url));
  const dest = join(dir, 'isolated skills');
  execFileSync('gh', ['skill', 'install', root, 'nextboard', '--from-local', '--dir', dest], options);
  execFileSync('gh', ['skill', 'install', root, 'nextboard-calendar', '--from-local', '--dir', dest], options);
  execFileSync('gh', ['skill', 'install', root, 'nextboard-issue', '--from-local', '--dir', dest], options);
  assert.match(readFileSync(join(dest, 'nextboard-issue', 'SKILL.md'), 'utf8'), /nextboard\/scripts\/cli.js/);
  const calendar = join(dest, 'nextboard-calendar', 'scripts', 'calendar.mjs');
  const range = JSON.parse(execFileSync(process.execPath, [calendar, 'range'], options));
  execFileSync(process.execPath, [calendar, 'sync'], {
    ...options, input: JSON.stringify({ ...range, events: [] })
  });
  const installed = join(dest, 'nextboard');
  const cli = join(installed, 'scripts', 'cli.js');
  const result = execFileSync(process.execPath, [cli, 'add', '差分確認', '--issue', 'https://github.com/team/api/issues/42'], options);
  const task = JSON.parse(result);
  assert.equal(task.issue, '42');
  assert.equal(task.repo, 'team/api');

  const { pathToFileURL } = await import('node:url');
  const { makeServer: create } = await import(pathToFileURL(join(installed, 'scripts', 'server.js')).href);
  const store = connect(env.NEXTBOARD_HOME);
  const server = create(store);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.close(); store.close(); });
  const url = 'http://127.0.0.1:' + server.address().port;
  assert.match(await (await fetch(url)).text(), /content="local"/);
  assert.deepEqual((await (await fetch(url + '/api/calendar')).json()).events, []);
  assert.deepEqual((await (await fetch(url + '/api/board')).json()).tasks, [task]);
});
