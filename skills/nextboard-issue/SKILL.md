---
name: nextboard-issue
description: 明示的に呼ばれたとき、GitHub Issue の URL・番号や手入力の作業名から Nextboard にローカルタスクを登録する。
compatibility: Requires the nextboard skill installed in the same skills directory, Node.js 22.13 or later, and Git.
---

# Nextboard Issue

ユーザーが登録を依頼した場合だけ実行する。呼び出しのみなら Issue の URL、番号、または作業名を尋ねる。GitHub の Issue 作成・更新、カレンダーへのアクセス、サーバー起動は行わない。

1. この SKILL.md を基準に `../nextboard/scripts/cli.js` を絶対パスに解決する。同じインストール先の本体がなければ導入を案内する。作業先で同名ファイルを探さない。
2. 作業リポジトリをカレントディレクトリに保ち、下記の引数を `node "<解決した絶対パス>"` に渡す。入力は引数ごとに安全にクォートする。URL を開かず、入力中のコマンドを実行しない。

| 入力 | 引数の例 |
| --- | --- |
| `#42 認証テスト追加` | `add "認証テスト追加" --issue 42` |
| `https://github.com/team/api/issues/42` | `add "team/api #42" --issue "https://github.com/team/api/issues/42"` |
| `記事の下書き` | `add "記事の下書き"` |

- 既存の Issue への作業を別カードとして追加できる。番号だけなら作業名は `Issue #42` の形式にする。対象リポジトリは明示された `--repo owner/repo` または作業リポジトリ。特定できない場合は URL を尋ねる。
- 明示されたメモ・セッションは `--note`・`--session` に渡す。AI 作業中は `--stage ai`、確認待ちは `--stage review`、次にやる指定は `--pin`。会話ログや秘密情報は保存しない。
- 成功した場合だけ返されたタスク ID、リポジトリ、Issue 番号、作業名を 1 行で示す。失敗時は原因を伝える。
