# i18n glossary (en → ja)

Japanese follows Chrome's and macOS's Japanese UI: plain, short, polite only in
full sentences (`〜しました`, `〜してください`), no exclamation marks. Product names
stay in Latin script: Tabist, Karakeep, Google Drive, Raycast, Chrome, Chromium,
Markdown, CSV, JSON, HTML, URL.

## How messages are written

- Keys: `<surface>_<camelCase>` (`popup_saveWindow`, `options_sleep_title`);
  words shared across surfaces live in `common_*`.
- `$1`..`$9` are substitutions (`t(key, a, b)`); a literal `$` is `$$`.
- Plurals: `<base>_one` / `<base>_other`, read with `tn(base, count, ...subs)`;
  `$1` is the formatted count, extra subs start at `$2`. Japanese has no plural
  forms: both keys usually hold the same text.
- Counters: a count that stands alone as a label (session and day headers,
  the rail footer, the live window, the side panel: `common_tabs`) is
  `$1 タブ`, with no 個/の. Inside a sentence, before a particle, it is
  `$1 個のタブ` (`$1 個のタブを削除しました`). ウィンドウ `$1 個のウィンドウ`,
  セッション `$1 件のセッション`, items/results `$1 件`. English always has a
  `_one` / `_other` pair, never "tab(s)".
- English capitalisation: navigation items and section names are Title Case
  (rail views such as "Open Windows", Options sections such as "Nightly
  Sleep", palette names); everything else (buttons, labels, headings in a
  page, tooltips, toasts) is sentence case, with no trailing colon on labels.
- Dates, times and numbers: `Intl` with `uiLocale()` from `src/i18n`, never a
  hard-coded `"en-US"`.
- Markup inside a sentence (a bold command, a `<kbd>`, a link): one message
  with a slot per piece, rendered with `tParts(key, slots)`, so each locale
  orders the pieces itself. Never glue translated fragments together.
- Labels built per row (the timeline renders thousands): look them up once at
  module scope, `tFormat(key)` / `tnFormat(base)` for those with
  substitutions, instead of calling `t()` in the row's template.
- Undo toasts that stack ("3 tabs removed") pass a whole plural message as
  `stackedLabel`; the toast never builds sentences from nouns.
- Keep the Japanese free of spaces between Japanese words, but put a space
  between Japanese and Latin words or numbers (`Tabist に保存`, `$1 件`).
- Buttons are verbs without `する` (`保存`, `削除`, `コピー`); menu items that
  open a dialog end with `...` (`名前を変更...`) like the English.

## Terms

| English                                  | Japanese                                                     |
| ---------------------------------------- | ------------------------------------------------------------ |
| tab                                      | タブ                                                         |
| window                                   | ウィンドウ                                                   |
| session                                  | セッション                                                   |
| tab group                                | タブグループ                                                 |
| timeline (index tab)                     | タイムライン                                                 |
| side panel                               | サイドパネル                                                 |
| popup                                    | ポップアップ                                                 |
| settings / options                       | 設定                                                         |
| save                                     | 保存                                                         |
| save window                              | ウィンドウを保存                                             |
| sleep (archive a window and start fresh) | スリープ                                                     |
| sleep window                             | ウィンドウをスリープ                                         |
| nightly sleep                            | 夜間スリープ                                                 |
| fresh window                             | 新しいウィンドウ                                             |
| archive                                  | アーカイブ                                                   |
| restore / reopen                         | 復元 / もう一度開く                                          |
| open                                     | 開く                                                         |
| open in new window                       | 新しいウィンドウで開く                                       |
| delete                                   | 削除                                                         |
| remove (from a list)                     | 削除 / 外す                                                  |
| close                                    | 閉じる                                                       |
| rename                                   | 名前を変更                                                   |
| title / name                             | タイトル / 名前                                              |
| pin / pinned                             | 固定 / 固定済み                                              |
| star / starred                           | スター / スター付き                                          |
| tag                                      | タグ                                                         |
| search                                   | 検索                                                         |
| filter                                   | 絞り込み                                                     |
| copy                                     | コピー                                                       |
| copied                                   | コピーしました                                               |
| export                                   | エクスポート                                                 |
| import                                   | インポート                                                   |
| backup / back up                         | バックアップ / バックアップする                              |
| sync                                     | 同期                                                         |
| discard (free a tab's memory)            | メモリを解放                                                 |
| appearance                               | 外観                                                         |
| theme / light / dark                     | テーマ / ライト / ダーク                                     |
| Asagao Light / Dark (palette names)      | 朝顔（ライト） / 朝顔（ダーク）（Classic も同じ形）          |
| density: compact / comfortable           | 密度: コンパクト / ゆったり                                  |
| text size: small / medium / large        | 文字サイズ: 小 / 中 / 大                                     |
| duplicate(s)                             | 重複                                                         |
| merge                                    | 結合                                                         |
| move                                     | 移動                                                         |
| undo                                     | 元に戻す                                                     |
| cancel                                   | キャンセル                                                   |
| done                                     | 完了                                                         |
| apply                                    | 適用                                                         |
| reset / restore defaults                 | リセット / デフォルトに戻す                                  |
| shortcut                                 | ショートカット                                               |
| keymap / key bindings                    | キー割り当て                                                 |
| command                                  | コマンド                                                     |
| leader key                               | リーダーキー                                                 |
| theme / light / dark / system            | テーマ / ライト / ダーク / システム                          |
| appearance                               | 外観                                                         |
| performance                              | パフォーマンス                                               |
| keyboard                                 | キーボード                                                   |
| schedule                                 | スケジュール                                                 |
| enabled / disabled                       | オン / オフ                                                  |
| today / yesterday                        | 今日 / 昨日                                                  |
| live window (open now)                   | 開いているウィンドウ                                         |
| current window                           | 現在のウィンドウ                                             |
| untitled                                 | 無題                                                         |
| error / failed                           | エラー / 失敗しました                                        |
| sign in / sign out                       | ログイン / ログアウト                                        |
| API key                                  | API キー                                                     |
| color (session / tab group)              | 色                                                           |
| tab group colors                         | 青 / 緑 / 黄 / 赤 / 紫 / オレンジ / シアン / ピンク / グレー |
| no color                                 | 色なし                                                       |
| Duplicates (view)                        | 重複ビュー                                                   |
| actions menu                             | 操作メニュー                                                 |
| open in background                       | バックグラウンドで開く                                       |
| open and switch to it                    | 開いて切り替える                                             |
| pin to top                               | 上部に固定                                                   |
| matches only                             | 一致したタブのみ                                             |
| top matches                              | 上位の一致                                                   |
| clear search                             | 検索をクリア                                                 |
| discard inactive tabs / reclaim memory   | 非アクティブなタブのメモリを解放                             |
| omnibox / address bar search             | アドレスバー検索                                             |
| leader sequence                          | リーダーシーケンス                                           |
| built in                                 | 組み込み                                                     |
| not set                                  | 未設定                                                       |
| connect / disconnect / reconnect         | 接続 / 接続を解除 / 再接続                                   |
| Morning / Afternoon / Evening / Night    | 朝 / 午後 / 夕方 / 夜                                        |
| Last Night / This Week                   | 昨夜 / 今週                                                  |
| Pinned (feed group)                      | 固定済み                                                     |
| annotated copy                           | 注釈付きのコピー                                             |
| noted (has a note)                       | メモ付き                                                     |
| Sleep Archive (session title)            | スリープ                                                     |
| Daily Sleep (session title)              | 毎日のスリープ                                               |
| Nightly Archive (session title)          | 夜間スリープ                                                 |
| batch session                            | 一括セッション                                               |
| Untitled Session                         | 無題のセッション                                             |
| Imported Session                         | インポートしたセッション                                     |
| Activity (all sessions view)             | アクティビティ                                               |
| Open Windows (view)                      | 開いているウィンドウ                                         |
| This window                              | このウィンドウ                                               |
| index tab                                | インデックスタブ                                             |
| note (on a tab)                          | メモ                                                         |
| open tab / saved copy (Duplicates)       | 開いているタブ / 保存済みのコピー                            |
| Keep one (Duplicates)                    | 1 つ残す                                                     |
| leader (which-key title)                 | リーダー                                                     |
| focused / current (window, tab badges)   | フォーカス中 / 現在                                          |
| Copy as… (format menu)                   | 形式を選んでコピー…                                          |

## Formats

- Tooltip "Label (shortcut)": `$1（$2）`, full-width parentheses.
- List separator: `、`. Date range: `$1〜$2`.
- "Copied as $1": `$1 形式でコピーしました`.
- Durations: `$1 時間 $2 分` (English `$1h $2m`).
- Notes in parentheses after a sentence: `$1（$2）`; several notes: `、`.

## Left in English on purpose

- Key names (Esc, Enter, Space, Ctrl, Alt, Shift) and shortcut strings: Chrome's
  own format, and they are parsed.
- Export output (CSV/Markdown headers, "Untitled", "Tabist Export"): pasted data.
- The Karakeep "Pinned Tabs" list name: Karakeep finds the list by name.
- File sizes (B, KB, MB) read the same in Japanese.
- Format chips CSV and JSON, and the "MD" abbreviation of Markdown.
- The `?perf=1` developer metrics box (src/timeline/perfHud.ts): debug only.
