import { initialBoard, stages } from './model.js';

const examples = [
  ['review', 'ログインAPIの差分をレビュー', '認証エラー時に401が返るか、テストと実装を確認する。', 'バックエンド', 'feat/login-api', 'demo/api', '42', '認証レビュー'],
  ['todo', 'パスワード再設定画面を作る', '入力フォームの項目を決める。', 'フロント', 'feat/reset-password', 'demo/web', '42', 'アカウント画面'],
  ['todo', '認証フローをREADMEに追記', 'ログインからログアウトまでの流れを書く。', 'ドキュメント', 'docs/auth-flow', 'demo/api', '42', '認証レビュー'],
  ['ai', 'ユーザー一覧の実装', 'ページ送りを確認する。', 'フロント', 'feat/user-list', 'demo/web', '51', 'ユーザー管理'],
  ['ai', 'バリデーションのテスト追加', '境界値のケースをチェックする。', 'テスト', 'test/validation', 'demo/api', '42', '認証実装'],
  ['review', 'セッション切れの挙動を確認', '期限切れの状態で画面を更新する。', 'テスト', 'fix/session-expiry', 'demo/web', '48', 'アカウント画面'],
  ['done', 'ユーザーテーブルを作成', '', 'バックエンド', 'feat/user-schema', 'demo/api', '37', '認証実装'],
  ['done', '開発環境のセットアップ', '', '環境構築', 'chore/setup', 'demo/web', '', '初期設定']
].map(([stage, title, note, tag, branch, repo, issue, session]) =>
  ({ stage, title, note, tag, branch, repo, issue, session, demo: true }));

export function fromLegacy(old) {
  if (!old) return initialBoard(examples);
  const tasks = JSON.parse(old).map(({ id, s, t, n, b, g, demo, pin }) => {
    const sample = demo ? examples[id] : null;
    return {
      title: t, stage: stages[s], note: n, branch: b, tag: g, pinned: pin, demo,
      repo: sample?.repo, issue: sample?.issue, session: sample?.session
    };
  });
  return initialBoard(tasks);
}
