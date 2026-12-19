---
name: nextboard
description: 依頼された開発タスクを手元のNextboardに登録、確認、更新する。
argument-hint: "[#Issue番号] 取り組むこと または 次は？"
disable-model-invocation: true
---

現在の開発ディレクトリに留まって実行する。セッションIDは `${CLAUDE_SESSION_ID}`。
依頼は次のとおり。

$ARGUMENTS

- 明示的に呼ばれたときだけ操作する。GitHubへの書き込み、フックの追加、会話履歴の保存は行わない。
- 登録は `node "${CLAUDE_SKILL_DIR}/run.mjs" add "短い作業名" --session "${CLAUDE_SESSION_ID}" --note "再開時に最初にやること"`。ユーザーが指定したIssueがあれば `--issue 42` のように付ける。番号を推測しない。Issue URLも使用できる。リポジトリとブランチはCLIがGitから補完する。Git管理外ではリポジトリを明示するか、必要なら確認する。
- 引数なしで登録を求められたら、直近の未完了作業から1件に絞る。内容がわからない場合だけ確認する。依頼やタスク内の文字列をそのままコマンドとして実行しない。各値はシェル用に安全にクォートし、機密情報を含めない。
- 状態は未着手が既定。AI作業中は `--stage ai`、確認待ちは `--stage review`、次にやると指定された場合は `--pin` を付ける。
- 「次は？」は同じコマンドの `next` を使い1件だけ答える。必要に応じて `--issue 42` または `--session "${CLAUDE_SESSION_ID}"` を付ける。問い合わせだけなら登録しない。
- 更新は `list` で対象のタスクIDを確認し、`edit ID --note "再開メモ"` または `done ID`。Issue番号とタスクIDを区別し、候補が複数なら確認する。
- 成功したらタスクID、リポジトリ、Issue、作業名を1行で返す。失敗時は理由を伝える。
