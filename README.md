# Nextboard

複数のリポジトリや AI セッションを行き来するときに、次に自分がやる作業を 1 件だけ表示する個人用の開発タスクボードです。

## すぐに使う

Node.js 22.13 以上（推奨 24）と Git を使います。外部パッケージのインストールは不要です。展開または clone したディレクトリで実行してください。

```sh
npm run skill:install
npm start
```

- [ローカルボード](http://127.0.0.1:4318/) が既定のブラウザで開きます。終了は Ctrl+C です。自動で開かないときは URL を直接開いてください。
- 画面だけ使う場合は `npm start` だけで起動できます。初回のローカルボードは空です。
- WSL では Claude Code と Nextboard を同じディストリビューション・同じユーザーで実行してください。ブラウザは Windows 側で構いません。

## 作業するリポジトリから登録する

Claude Code で以下のように呼び出します。スキルが一覧にない場合は新しいセッションで開き直してください。

```text
/nextboard #42 ログイン失敗時に401が返るか確認する
/nextboard #42 次は？
/nextboard タスクID 1 を完了にする
```

- 1 行目は現在のリポジトリ、ブランチ、Claude Code のセッション ID を付けて登録します。Issue は省略できます。ステータスは既定で未着手です。
- 2 行目は現在のリポジトリの Issue #42 の中で、次にやる作業を 1 件返します。
- 3 行目の ID はボードのタスク ID です。Issue 番号とは別です。
- スキルは手動で呼び出したときだけ動きます。Hooks、GitHub の自動同期、会話ログの読み込みは使いません。コードや Issue 自体は変更しません。
- 登録時にブラウザやサーバーを起動しておく必要はありません。開いているボードは約 3 秒ごとにローカルの変更を確認します。編集フォームを開いている間は更新を保留します。

## ボードの見方

| 絞り込み | できること |
| --- | --- |
| リポジトリ | 選んだプロジェクトのタスクを横断して見る |
| Issue | 同じリポジトリの同じ番号に紐づくタスクをセッションをまたいで見る |
| セッション | 1 回の作業で扱ったタスクを Issue をまたいで見る |

1 枚のカードにはリポジトリ、Issue、セッションをそれぞれ 1 つずつ設定できます。1 つの Issue を複数のセッションで進める場合は、各作業を同じ Issue 番号で登録します。

- 画面上の選択欄、またはカード上のリポジトリ名・番号・セッション名で絞り込みます。選択条件は URL に残り、ブックマークできます。新規タスクにも引き継がれます。
- 選択範囲と検索結果の中から、手動で固定した 1 件、確認待ち、未着手の順で表示します。同じ優先度なら先に登録したものが先です。固定はボード全体で 1 件です。
- カードを選ぶとメモやステータスを編集できます。PC では列をまたいでドラッグできます。
- Issue 欄は `42`、`#42`、GitHub の Issue URL に対応します。番号の場合はリポジトリ名も指定してください。GitHub 形式の `owner/repo` と番号を登録すると編集画面から Issue を開けます。

## CLI

Nextboard のルートで実行する例です。別の作業ディレクトリからは `node /path/to/nextboard/src/cli.js` と絶対パスで呼び出せます。

```sh
node src/cli.js add "差分を確認" --repo team/api --issue 42 --session review --note "401のテストを見る" --stage review
node src/cli.js list --repo team/api --issue 42
node src/cli.js next --repo team/api --session review
node src/cli.js edit 1 --stage ai
node src/cli.js done 1
node src/cli.js list --all
```

GitHub の origin がある場合は `owner/repo`、それ以外は Git ルートのディレクトリ名を使用します。Git 管理外では `--repo` で明示できます。同じ名前のローカルプロジェクトを区別するときも指定してください。状態は `todo`、`ai`、`review`、`done` の 4 種類です。個別のタスクを優先する場合は `--pin` を付けてください。

## 保存場所と移行

- SQLite の既定の保存先は `~/.nextboard/board.sqlite` です。データはリポジトリ外に置きます。別の保存先を使う場合は CLI とサーバー両方に同じ絶対パスを `NEXTBOARD_HOME` として設定します。
- ブラウザ保存版から移行するときは、元の端末の右上の「データ管理」で「JSONを書き出す」を選び、ローカル版の同じメニューで「JSONを取り込む」を選びます。既存のタスクを残し、サンプルと内容が完全に一致する重複は取り込みません。タスク ID は新しく割り当て、固定は引き継ぎません。
- ホスト版とローカル版の間で自動同期は行いません。JSON に作業名やメモが入るため、共有先に注意してください。
- ローカルサーバーはループバック限定です。ポートは `NEXTBOARD_PORT` で変更できます。外部公開や共有端末での利用を想定していません。
- スキルは `~/.claude/skills/nextboard/`（`CLAUDE_CONFIG_DIR` 指定時はその配下の `skills/nextboard/`）に入ります。プロジェクトを移動したらインストールコマンドを再実行してください。解除するにはそこに作成した `SKILL.md` と `run.mjs` を取り除きます。

## 開発

```sh
npm test
npm run dev
```

| パス | 役割 |
| --- | --- |
| `public/model.js` | 登録・絞り込み・優先順位を UI と CLI で共有 |
| `public/app.js` | 画面、各カードの操作、検索 |
| `public/storage.js` | ローカル API とブラウザ保存の切り替え |
| `src/server.js`、`src/store.js` | HTTP と SQLite、競合チェック |
| `src/cli.js`、`src/git.js` | ターミナル操作と Git コンテキスト |
| `skills/nextboard/SKILL.md` | Claude Code からの手動操作 |
| `test/` | モデル、移行、SQLite、HTTP、CLI、スキルの起動処理のテスト |

[Claude Code のスキル仕様](https://code.claude.com/docs/en/skills)に沿ってセッション ID とスキルの配置先を参照します。
