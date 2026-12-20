# Nextboard

複数のリポジトリや AI セッションを行き来するときに、次に自分がやる作業を 1 件だけ表示する個人用の開発タスクボードです。

| 用途 | Codex | Claude Code |
| --- | --- | --- |
| 次の作業を 1 件選ぶ | `$nextboard 次は？` | `/nextboard 次は？` |
| 今日の予定を取り込む | `$nextboard-calendar` | `/nextboard-calendar` |
| Issue をボードに登録する | `$nextboard-issue #42 認証テスト` | `/nextboard-issue #42 認証テスト` |

「次は？」は全プロジェクトから選びます。今日の予定が同期済みなら残り時間に合う作業を提案し、予定中なら空く時刻を伝えます。未同期のときはタスクの優先順を使います。提案だけで Google へのアクセスやタスクの変更は行いません。

## インストール

Codex と Claude Code で同じ [Agent Skills](https://agentskills.io/specification) 形式のスキルを使います。Node.js 22.13 以上（推奨 24）、Git、`gh skill install` 対応の GitHub CLI が必要です。非公開リポジトリを読めるアカウントで `gh` にログインしてください。

使うツールのコマンドを実行します。Issue 登録用のスキルは本体と同じ場所に入れます。

```sh
gh skill install NemotoKe/nextboard nextboard --agent codex --scope user
gh skill install NemotoKe/nextboard nextboard-issue --agent codex --scope user
gh skill install NemotoKe/nextboard nextboard --agent claude-code --scope user
gh skill install NemotoKe/nextboard nextboard-issue --agent claude-code --scope user
```

- タスク操作とブラウザ画面はスキルに同梱しています。clone や npm のセットアップは不要です。
- 同じ端末の同じユーザーであれば、既定で同じ SQLite を使います。WSL では両方を同じディストリビューションに入れてください。
- 以前の 2 スキル構成からは `gh skill update nextboard nextboard-calendar` を実行し、上記の `nextboard-issue` の行だけを追加で実行してください。既存のカードやセッション ID はそのまま使えます。

### 今日の Google カレンダーを表示する（任意）

Google カレンダーを読み取れるプラグインをエージェントに接続し、本体と同じ環境に `nextboard-calendar` を追加します。既に本体を使っている場合は先に `gh skill update nextboard` を実行し、起動中の旧サーバーを一度再起動してください。

```sh
# Codex
gh skill install NemotoKe/nextboard nextboard-calendar --agent codex --scope user
# Claude Code
gh skill install NemotoKe/nextboard nextboard-calendar --agent claude-code --scope user
```

| 操作 | Codex | Claude Code |
| --- | --- | --- |
| 今日の予定を更新してボードを開く | `$nextboard-calendar 開いて` | `/nextboard-calendar 開いて` |
| 予定だけ更新 | `$nextboard-calendar` | `/nextboard-calendar` |
| 予定のローカルコピーを消す | `$nextboard-calendar キャッシュ削除` | `/nextboard-calendar キャッシュ削除` |

- 初回同期後、PC はボードの左、狭い画面では上に今日の予定が出ます。赤線は現在時刻です。予定を選ぶと Google カレンダーで開きます。リンクがない場合はその日の画面を開きます。
- 取得範囲は端末の今日の 0 時から翌日 0 時まで。既定では Google カレンダーで表示中のカレンダーを読み、一覧機能がない場合はメインだけを読みます。「メインだけ」と指定できます。
- キャンセルと本人が辞退した予定を除きます。「空き時間」と勤務場所は表示だけ行い、重複した会議は時間をまとめて集計します。終日は「予定あり」または不在の場合に時間を確保します。
- Google からの取得は手動です。時刻の更新とローカルの変更確認には AI を使いません。通常の `nextboard` はプラグインにアクセスしません。予定が変わったときや日付が変わったときはもう一度同期してください。
- `~/.nextboard/calendar.json`（または `NEXTBOARD_HOME` 内）に直近 1 日分の予定名・時刻・色・リンク・空き時間を平文で保存します。日付が変わると予定を非表示にし、次の同期で置き換えます。タスクの SQLite や書き出し JSON には含めません。Nextboard で Google のトークンを設定する必要はありません。

## 使い方

作業中のリポジトリで、エージェントの入力欄に次のように入力します。

| やりたいこと | Codex | Claude Code |
| --- | --- | --- |
| 今の作業を登録 | `$nextboard-issue #42 ログインのテストを追加` | `/nextboard-issue #42 ログインのテストを追加` |
| Issue 内の次の 1 件 | `$nextboard #42 次は？` | `/nextboard #42 次は？` |
| 今のセッションだけで確認 | `$nextboard このセッションの次は？` | `/nextboard このセッションの次は？` |
| タスクを完了 | `$nextboard タスクID 1 を完了にする` | `/nextboard タスクID 1 を完了にする` |
| ブラウザを開く | `$nextboard 開いて` | `/nextboard 開いて` |

`#42` の代わりに `https://github.com/team/api/issues/42` も使えます。Issue 指定は省略できます。登録時に Git のリポジトリ名とブランチを補完します。タスク ID と Issue 番号は別です。

タスクの登録・確認・更新はサーバーを止めたまま行えます。ボードを開くときにローカルサーバーを起動します。既定の URL は [http://127.0.0.1:4318/](http://127.0.0.1:4318/) です。画面は約 3 秒ごとにローカルの変更を確認し、編集中は更新を保留します。

### セッションをまたいで作業する

例えば Codex で Issue #42 の実装を登録し、Claude Code で `/nextboard #42 次は？` と入力すると、その Issue の全セッションが候補になります。別のツールで完了しても、元のセッション情報は残ります。

- 登録時は指定したセッション名、環境変数 `NEXTBOARD_SESSION`、エージェントの現在の ID の順に優先します。両方の環境で同じ `NEXTBOARD_SESSION` を指定すると、共通の作業名でまとめられます。
- Codex では `CODEX_THREAD_ID`、Claude Code では `CLAUDE_CODE_SESSION_ID` を利用します。ID を取得できない場合や異なるツールの ID が混在する場合は、セッション未設定で登録します。現在のセッションだけを指定した検索は、ID を特定できない場合に停止します。
- 他の Agent Skills 対応ツールでも、ローカルの Node.js とファイルを扱える環境なら同じ構成を利用できます。セッションは任意の名前で指定できます。

### 手動での呼び出し

共通の `SKILL.md` は Nextboard の明示的な呼び出しにだけ応じるよう指示しています。Hooks、会話の読み込み、GitHub の自動同期は行いません。Issue URL からはリポジトリと番号だけを読み取ります。

Codex は `agents/openai.yaml` でも自動呼び出しを無効にしています。Claude Code でもツール側で手動専用に制限する場合は、`/skills` で `nextboard` を `user-only` にするか、[skillOverrides](https://code.claude.com/docs/en/skills) に次の項目を追加してください。

```json
{
  "skillOverrides": {
    "nextboard": "user-invocable-only",
    "nextboard-issue": "user-invocable-only",
    "nextboard-calendar": "user-invocable-only"
  }
}
```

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

- SQLite の既定の保存先は `~/.nextboard/board.sqlite` です。データはリポジトリ外に置きます。別の保存先を使う場合は 各ツールとサーバーに同じ絶対パスを `NEXTBOARD_HOME` として設定します。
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
gh skill install . nextboard --from-local --agent codex --scope user
gh skill install . nextboard --from-local --agent claude-code --scope user
```

| パス | 役割 |
| --- | --- |
| `skills/nextboard/SKILL.md` | 作業の提案、ボード表示、既存カードの操作 |
| `skills/nextboard-issue/SKILL.md` | Issue や手入力の作業を本体の CLI で登録 |
| `skills/nextboard/agents/openai.yaml` | Codex の表示名と呼び出し設定 |
| `skills/nextboard/scripts/session.js` | セッションの判定 |
| `skills/nextboard/assets/` | 画面とタスクの共通ロジック |
| `skills/nextboard/scripts/cli.js` | スキルからのタスク操作 |
| `skills/nextboard/scripts/git.js` | Git のリポジトリとブランチの判定 |
| `skills/nextboard/scripts/server.js` | ブラウザ用の HTTP サーバー |
| `skills/nextboard/scripts/store.js` | SQLite と競合チェック |
| `skills/nextboard-calendar/SKILL.md` | Google カレンダーの読み取りと任意の作業提案 |
| `skills/nextboard-calendar/scripts/calendar.mjs` | 今日の範囲、予定の絞り込み、空き時間計算とキャッシュの更新 |
| `test/` | 絞り込み、移行、SQLite、HTTP、スキルのテスト |

[GitHub CLI のインストール仕様](https://cli.github.com/manual/gh_skill_install)、[Codex のスキル仕様](https://learn.chatgpt.com/docs/build-skills)、[Claude Code のスキル仕様](https://code.claude.com/docs/en/skills)を参照してください。
