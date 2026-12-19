import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';

function git(...args) {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
}

export function repositoryName(remote, root) {
  // Never put credentials or a full local path on a card.
  const match = remote.match(/^(?:git@github\.com:|(?:https?|ssh|git):\/\/(?:[^/]*@)?github\.com(?::\d+)?\/)([\w.-]+\/[\w.-]+)\/?$/i);
  return match ? match[1].replace(/\.git$/i, '') : basename(root);
}

export function context() {
  const repo = repositoryName(git('remote', 'get-url', 'origin'), git('rev-parse', '--show-toplevel'));
  return { repo, branch: git('branch', '--show-current') };
}
