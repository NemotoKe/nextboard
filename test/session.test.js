import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { currentSession } from '../skills/nextboard/scripts/session.js';

test('detect native session IDs, handle missing or conflicting IDs, and allow portable labels', () => {
  assert.equal(currentSession({ CODEX_THREAD_ID: 'thread', CODEX_SESSION_ID: 'process' }), 'thread');
  assert.equal(currentSession({ CODEX_SESSION_ID: 'fallback' }), 'fallback');
  assert.equal(currentSession({ CLAUDE_CODE_SESSION_ID: 'claude' }), 'claude');
  assert.equal(currentSession({ CLAUDE_SESSION_ID: 'old' }), 'old');
  assert.equal(currentSession({}), '');
  const nested = { CLAUDE_CODE_SESSION_ID: 'a', CODEX_THREAD_ID: 'b' };
  assert.equal(currentSession(nested), '');
  assert.equal(currentSession({ ...nested, NEXTBOARD_SESSION: ' project ' }), 'project');
});

function clients(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nextboard shared '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, 'workspace');
  mkdirSync(cwd);
  const env = { ...process.env, NEXTBOARD_HOME: join(dir, 'data') };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'NEXTBOARD_SESSION', 'CODEX_THREAD_ID',
    'CODEX_SESSION_ID', 'CLAUDE_SESSION_ID', 'CLAUDE_CODE_SESSION_ID']) delete env[key];
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd, env });
  execFileSync('git', ['remote', 'add', 'origin', 'git@github.com:dev/app.git'], { cwd, env });
  return (agentDir, sessionEnv = {}) => {
    const skill = join(dir, agentDir, 'skills', 'nextboard');
    cpSync(new URL('../skills/nextboard/', import.meta.url), skill, { recursive: true });
    return (...args) => JSON.parse(execFileSync(process.execPath, [join(skill, 'scripts/cli.js'), ...args], {
      env: { ...env, ...sessionEnv }, cwd, encoding: 'utf8', stdio: 'pipe'
    }));
  };
}

test('Codex and Claude Code share issues and edits but can filter their own sessions', t => {
  const install = clients(t);
  const codex = install('.agents', { CODEX_THREAD_ID: 'thread-1' });
  const claude = install('.claude', { CLAUDE_CODE_SESSION_ID: 'session-2' });
  const a = codex('add', '仕様を確認', '--issue', '#42');
  const b = claude('add', 'テスト', '--issue', 'https://github.com/dev/app/issues/42', '--stage', 'review');
  assert.equal(a.session, 'thread-1');
  assert.equal(b.session, 'session-2');
  assert.deepEqual(codex('list', '--issue', '42'), [a, b]);
  assert.equal(codex('next').title, 'テスト');
  assert.deepEqual(codex('next', '--issue', '42', '--current-session'), a);
  assert.deepEqual(claude('list', '--current-session'), [b]);
  assert.deepEqual(claude('list', '--session', 'thread-1'), [a]);
  assert.equal(codex('done', String(b.id)).session, 'session-2');
  assert.deepEqual(claude('next'), a);
  assert.equal(claude('next', '--current-session'), null);
});

test('session-less clients still work, and session-only queries never silently broaden', t => {
  const install = clients(t);
  const generic = install('other');
  assert.equal(generic('add', 'A').session, '');
  assert.throws(() => generic('list', '--current-session'), /セッションを特定/);
  const custom = install('custom', { NEXTBOARD_SESSION: '共通作業', CODEX_THREAD_ID: 'c' });
  assert.equal(custom('add', 'B').session, '共通作業');
  assert.equal(custom('add', 'C', '--session', '個別作業').session, '個別作業');
  assert.equal(custom('list', '--current-session').length, 1);
  assert.equal(custom('list').length, 3);
  assert.throws(() => custom('list', '--current-session', '--session', '個別作業'), /併用/);
});
