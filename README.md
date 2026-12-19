# Nextboard

複数のリポジトリや AI セッションを行き来するときに、次に自分がやる作業を 1 件だけ表示する個人用の開発タスクボードです。

## Claude Code にインストール

Node.js 22.13 以上（推奨 24）、Git、`gh skill install` 対応の GitHub CLI を使います。この非公開リポジトリを読めるアカウントで `gh` にログインしてから実行してください。

```sh
gh skill install NemotoKe/nextboard nextboard --agent claude-code --scope user
```

すべてのプロジェクトで使えます。ボードと登録処理はスキルに同梱しているので、clone や npm でのセットアップは不要です。WSL では Claude Code を使うディストリビューションでインストールしてください。

- 更新は `gh skill update nextboard` で行います。
- 旧版から移行する場合、同名のスキルがあるときはローカルの変更を退避した上で上書きを選んでください。タスクの保存先は変わりません。

## 使い方

作業中のリポジトリで Claude Code を開いて呼び出します。スキルが一覧にない場合は新しいセッションで開き直してください。

| やりたいこと | 入力例 |
| --- | --- |
| 今のリポジトリとセッションに登録 | `/nextboard #42 ログイン失敗時に401が返るか確認する` |
| URL で Issue を指定 | `/nextboard https://github.com/team/api/issues/42 差分を確認` |
| 次にやる 1 件を確認 | `/nextboard #42 次は？` |
| タスクを完了 | `/nextboard タスクID 1 を完了にする` |
| ブラウザを開く | `/nextboard 開いて` |

- タスクの登録・確認・更新にはサーバーもブラウザも不要です。呼び出したときだけ、同梱のスクリプトがローカルの SQLite を読み書きします。
- 登録時に Git のリポジトリ名とブランチ、Claude Code のセッション ID を補完します。Issue は省略可能です。タスク ID と Issue 番号は別です。
- ボードを開くときにローカルサーバーを起動します。既定の URL は [http://127.0.0.1:4318/](http://127.0.0.1:4318/) です。画面は約 3 秒ごとにローカルの変更を確認し、編集中は更新を保留します。
- Hooks、GitHub の自動同期、会話ログの読み込みは使いません。Issue の URL からはリポジトリと番号を取得します。GitHub 上の Issue は変更しません。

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

## 保存場所と移行

- SQLite の既定の保存先は `~/.nextboard/board.sqlite` です。データはリポジトリ外に置きます。別の保存先を使う場合は Claude Code とサーバー両方に同じ絶対パスを `NEXTBOARD_HOME` として設定します。
- ブラウザ保存版から移行するときは、元の端末の右上の「データ管理」で「JSONを書き出す」を選び、ローカル版の同じメニューで「JSONを取り込む」を選びます。既存のタスクを残し、サンプルと内容が完全に一致する重複は取り込みません。タスク ID は新しく割り当て、固定は引き継ぎません。
- ホスト版とローカル版の間で自動同期は行いません。JSON に作業名やメモが入るため、共有先に注意してください。
- ローカルサーバーはループバック限定です。ポートは `NEXTBOARD_PORT` で変更できます。外部公開や共有端末での利用を想定していません。

## 開発

リポジトリを clone したルートからも起動できます。スキルをインストールしなくても画面の開発ができます。

```sh
npm start
npm test
```

ローカルで変更したスキルを試す場合は、プロジェクトのルートで以下を実行してください。GitHub からのインストールと同じ場所に入ります。

```sh
gh skill install . nextboard --from-local --agent claude-code --scope user
```

| パス | 役割 |
| --- | --- |
| `skills/nextboard/SKILL.md` | Claude Code からの手動操作 |
| `skills/nextboard/assets/` | 画面とタスクの共通ロジック |
| `skills/nextboard/scripts/cli.js` | スキルからのタスク操作 |
| `skills/nextboard/scripts/git.js` | Git のリポジトリとブランチの判定 |
| `skills/nextboard/scripts/server.js` | ブラウザ用の HTTP サーバー |
| `skills/nextboard/scripts/store.js` | SQLite と競合チェック |
| `test/` | 絞り込み、移行、SQLite、HTTP、スキルのテスト |

[GitHub CLI のインストール仕様](https://cli.github.com/manual/gh_skill_install)と [Claude Code のスキル仕様](https://code.claude.com/docs/en/skills)を参照してください。
