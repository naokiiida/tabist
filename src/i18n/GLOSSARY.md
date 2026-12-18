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
- Counters: タブ `$1 個のタブ`, ウィンドウ `$1 個のウィンドウ`, セッション
  `$1 件のセッション`, items/results `$1 件`. In tight labels a bare `$1 タブ`
  is fine.
- Dates, times and numbers: `Intl` with `uiLocale()` from `src/i18n`, never a
  hard-coded `"en-US"`.
- Keep the Japanese free of spaces between Japanese words, but put a space
  between Japanese and Latin words or numbers (`Tabist に保存`, `$1 件`).
- Buttons are verbs without `する` (`保存`, `削除`, `コピー`); menu items that
  open a dialog end with `...` (`名前を変更...`) like the English.

## Terms

| English                                  | Japanese                            |
| ---------------------------------------- | ----------------------------------- |
| tab                                      | タブ                                |
| window                                   | ウィンドウ                          |
| session                                  | セッション                          |
| tab group                                | タブグループ                        |
| timeline (index tab)                     | タイムライン                        |
| side panel                               | サイドパネル                        |
| popup                                    | ポップアップ                        |
| settings / options                       | 設定                                |
| save                                     | 保存                                |
| save window                              | ウィンドウを保存                    |
| sleep (archive a window and start fresh) | スリープ                            |
| sleep window                             | ウィンドウをスリープ                |
| nightly sleep                            | 夜間スリープ                        |
| fresh window                             | 新しいウィンドウ                    |
| archive                                  | アーカイブ                          |
| restore / reopen                         | 復元 / もう一度開く                 |
| open                                     | 開く                                |
| open in new window                       | 新しいウィンドウで開く              |
| delete                                   | 削除                                |
| remove (from a list)                     | 削除 / 外す                         |
| close                                    | 閉じる                              |
| rename                                   | 名前を変更                          |
| title / name                             | タイトル / 名前                     |
| pin / pinned                             | 固定 / 固定済み                     |
| star / starred                           | スター / スター付き                 |
| tag                                      | タグ                                |
| search                                   | 検索                                |
| filter                                   | 絞り込み                            |
| copy                                     | コピー                              |
| copied                                   | コピーしました                      |
| export                                   | エクスポート                        |
| import                                   | インポート                          |
| backup / back up                         | バックアップ / バックアップする     |
| sync                                     | 同期                                |
| discard (free a tab's memory)            | メモリを解放                        |
| duplicate(s)                             | 重複                                |
| merge                                    | 結合                                |
| move                                     | 移動                                |
| undo                                     | 元に戻す                            |
| cancel                                   | キャンセル                          |
| done                                     | 完了                                |
| apply                                    | 適用                                |
| reset / restore defaults                 | リセット / デフォルトに戻す         |
| shortcut                                 | ショートカット                      |
| keymap / key bindings                    | キー割り当て                        |
| command                                  | コマンド                            |
| leader key                               | リーダーキー                        |
| theme / light / dark / system            | テーマ / ライト / ダーク / システム |
| appearance                               | 外観                                |
| performance                              | パフォーマンス                      |
| keyboard                                 | キーボード                          |
| schedule                                 | スケジュール                        |
| enabled / disabled                       | オン / オフ                         |
| today / yesterday                        | 今日 / 昨日                         |
| live window (open now)                   | 開いているウィンドウ                |
| current window                           | 現在のウィンドウ                    |
| untitled                                 | 無題                                |
| error / failed                           | エラー / 失敗しました               |
| sign in / sign out                       | ログイン / ログアウト               |
| API key                                  | API キー                            |
