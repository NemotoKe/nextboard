import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { apply, initialBoard } from '../assets/model.js';

export class Conflict extends Error {}

export function connect(dir = process.env.NEXTBOARD_HOME || join(homedir(), '.nextboard')) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, 'board.sqlite'));
  db.exec(`
    PRAGMA busy_timeout = 4000;
    CREATE TABLE IF NOT EXISTS board (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      snapshot TEXT NOT NULL
    );
  `);
  db.prepare('INSERT OR IGNORE INTO board VALUES (1, ?)').run(JSON.stringify(initialBoard()));
  const get = db.prepare('SELECT snapshot FROM board WHERE id = 1');
  const put = db.prepare('UPDATE board SET snapshot = ? WHERE id = 1');
  const read = () => JSON.parse(get.get().snapshot);

  function readCalendar() {
    let data;
    try {
      data = JSON.parse(readFileSync(join(dir, 'calendar.json'), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return null;
      throw new Error('カレンダーを読み込めません。');
    }
    if (data?.version !== 1 || !(data.from < data.to) || !Array.isArray(data.events) || !Array.isArray(data.periods)) {
      throw new Error('カレンダーを更新してください。');
    }
    const now = Date.now();
    return data.from <= now && now < data.to ? data : { expired: true };
  }

  function change(action, expectedRevision) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const board = read();
      if (expectedRevision !== undefined && board.revision !== expectedRevision) {
        throw new Conflict('別の操作でボードが更新されました。内容を再確認してください。');
      }
      const result = apply(board, action);
      put.run(JSON.stringify(result));
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  return { read, readCalendar, change, close: () => db.close() };
}
