import { apply } from './model.js';
import { fromLegacy } from './sample.js';

export const local = document.querySelector('meta[name="nextboard-storage"]').content === 'local';
const key = 'nextboard-v2';

function browserRead() {
  const current = localStorage.getItem(key);
  if (current) return JSON.parse(current);
  const board = fromLegacy(localStorage.getItem('nextboard-v1'));
  localStorage.setItem(key, JSON.stringify(board));
  return board;
}

export async function read(revision) {
  if (!local) return browserRead();
  const headers = revision == null ? {} : { 'If-None-Match': '"' + revision + '"' };
  const res = await fetch('/api/board', { headers });
  if (res.status === 304) return null;
  if (!res.ok) throw new Error('保存先に接続できません。');
  return res.json();
}

export async function save(action, revision) {
  if (!local) {
    const current = browserRead();
    if (current.revision !== revision) throw new Error('他のタブで更新されました。最新の内容を確認してください。');
    const board = apply(current, action);
    localStorage.setItem(key, JSON.stringify(board));
    return board;
  }
  const res = await fetch('/api/board', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, revision })
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error || '保存できません。');
  return result;
}
