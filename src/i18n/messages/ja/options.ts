import type { options as en } from "../en/options";

export const options: Record<keyof typeof en, string> = {
	options_pageTitle: "Tabist の設定",
	options_brandSubtitle: "設定",
	options_openTimelineTab: "タイムラインを開く",
	options_saved: "設定を自動保存しました",

	options_section_sleep_label: "夜間スリープ",
	options_section_sleep_title: "夜間スリープと新しいウィンドウ",
	options_section_karakeep_label: "Karakeep 同期",
	options_section_karakeep_title: "Karakeep（Hoarder）セルフホスト同期",
	options_section_shortcuts_label: "ショートカットとアドレスバー",
	options_section_shortcuts_title: "キーボードショートカットとアドレスバー検索",
	options_section_keyboard_label: "キーボード操作",
	options_section_keyboard_title: "タイムラインのキーボード操作",
	options_section_backup_label: "バックアップと移行",
	options_section_backup_title:
		"データのバックアップとインポート / エクスポート",
	options_section_performance_label: "パフォーマンスとタブ",
	options_section_performance_title: "パフォーマンスとメモリ解放",
	options_section_appearance_label: "外観とテーマ",
	options_section_appearance_title: "外観とテーマ",

	options_sleep_desc:
		"寝ている間に開いているタブをすべて日付付きのセッションに保存してブラウザをリセットします。毎朝、すっきりした新しいウィンドウから始められます。",
	options_sleep_testConfirm:
		"現在のウィンドウのタブをアーカイブして、新しいウィンドウを開きます。続行しますか？",
	options_sleep_archiving: "アーカイブしています...",
	options_sleep_testNow: "スリープを今すぐテスト",

	options_keyboard_desc:
		"マウスを使わずにタイムラインを移動し、セッションを操作できます。行はキーボードフォーカスを受け取るので、Vim キーのオン / オフにかかわらず Tab、Enter、ブラウザのショートカットはそのまま使えます。キーは記録して追加し、チップから削除できます。行をリセットするとデフォルトのキーに戻ります。",

	options_backup_desc:
		"すべてのセッション履歴を標準の JSON にエクスポートしたり、Tabist や Tablerone のバックアップをインポートしたりできます。",
	options_copy_title: "コピーとエクスポート",
	options_copy_desc:
		"セッションや選択したタブの「形式を選択してコピー」に適用されます。保存したセッション、バックアップ、Karakeep では常に元の URL が保持されます。",
	options_copy_cleanUrls: "コピー時に URL をクリーンアップ",
	options_copy_cleanUrlsHint:
		"トラッキング用パラメータ（utm_*、fbclid、gclid など）を削除し、リダイレクトリンクを展開します",

	options_export_title: "セッションのバックアップをエクスポート",
	options_export_desc:
		"すべてのセッション、タブ、タグを含む完全な JSON スナップショットをダウンロードします。",
	options_export_button: "すべてのセッションをエクスポート（JSON）",
	options_export_failed: "エクスポートに失敗しました: $1",
	options_import_title: "セッションのバックアップをインポート",
	options_import_desc:
		"Tabist のバックアップ JSON や、以前の Tablerone のアーカイブをインポートします。",
	options_import_button: "JSON ファイルをインポート",
	options_import_failed: "インポートに失敗しました: $1",
	options_import_formatTablerone: "Tablerone のバックアップ",
	options_import_formatTabistSession: "Tabist のセッション",
	options_import_formatTabistBackup: "Tabist のバックアップ",
	options_import_done_one: "$2 から $1 件のセッションをインポートしました。",
	options_import_done_other: "$2 から $1 件のセッションをインポートしました。",
	options_import_doneSettings_one:
		"$2 から $1 件のセッションと設定をインポートしました。",
	options_import_doneSettings_other:
		"$2 から $1 件のセッションと設定をインポートしました。",

	options_drive_title: "Google Drive バックアップ",
	options_drive_desc:
		"1 日 1 回、Google Drive の非公開アプリフォルダ（Tabist だけがアクセスできます）にバックアップをアップロードし、新しいものから保持します。下から一覧表示、ダウンロード、復元ができます。",
	options_drive_daily: "毎日バックアップ",
	options_drive_dailyHint: "前回のバックアップから変更がなければスキップします",
	options_drive_includeSettings: "設定を含める",
	options_drive_includeSettingsHint:
		"セッションと一緒に Tabist の設定（スリープのスケジュール、テーマ、Karakeep の設定）もバックアップします",
	options_drive_keep: "保持するバックアップ数:",
	options_drive_backingUp: "バックアップしています...",
	options_drive_backUpNow: "今すぐバックアップ",
	options_drive_loading: "読み込んでいます...",
	options_drive_refresh: "バックアップを再読み込み",
	options_drive_browse: "Drive のバックアップを表示",
	options_drive_reconnect: "Google に再接続",
	options_drive_disconnect: "接続を解除",
	options_drive_empty: "Google Drive にバックアップが見つかりません。",
	options_drive_restoreSettings: "バックアップに含まれている場合は設定も復元",
	options_drive_restoreSettingsHint:
		"セッションのみの古いバックアップでは、設定を変更せずにセッションだけを復元します",
	options_drive_download: "ダウンロード",
	options_drive_restoring: "復元しています...",
	options_drive_loadFailed:
		"Google Drive からバックアップを読み込めませんでした。",
	options_drive_downloaded: "$1 をダウンロードしました。",
	options_drive_downloadFailed: "$1 をダウンロードできませんでした。",
	options_drive_restoreConfirm:
		"$1 からセッションを復元しますか？同じ ID のセッションは上書きされます。",
	options_drive_restoreConfirmSettings:
		"$1 からセッション（含まれている場合は設定も）を復元しますか？同じ ID のセッションは上書きされます。",
	options_drive_restored_one: "$2 から $1 件のセッションを復元しました。",
	options_drive_restored_other: "$2 から $1 件のセッションを復元しました。",
	options_drive_restoredSettings_one:
		"$2 から $1 件のセッションと設定を復元しました。",
	options_drive_restoredSettings_other:
		"$2 から $1 件のセッションと設定を復元しました。",
	options_drive_restoreFailed: "$1 を復元できませんでした。",

	options_legacy_summary: "開発者向け",
	options_legacy_desc:
		"現在のセッションを v0.2 のストレージ形式で書き出し、後から読み込んだ古い Tabist でも表示できるようにします。",
	options_legacy_button: "v0.2 のバックアップを書き出す",
	options_legacy_confirm:
		"v0.2 のストレージのバックアップを現在のセッションで上書きしますか？古い Tabist を読み込む前にだけ必要です。",
	options_legacy_done_one: "$1 件のセッションを v0.2 形式で書き出しました。",
	options_legacy_done_other: "$1 件のセッションを v0.2 形式で書き出しました。",

	options_karakeep_desc:
		"セッションのタブを、REST API 経由でセルフホストの Karakeep（Hoarder）に直接同期できます（任意）。",
	options_karakeep_enable: "Karakeep 同期を有効にする",
	options_karakeep_enableHint:
		"セッションのタブをワンクリックまたは自動でセルフホストのインスタンスに送信します",
	options_karakeep_autoSync: "セッションを自動同期",
	options_karakeep_autoSyncHint:
		"オフにすると、「Karakeep に同期」または「すべてのセッションを今すぐ同期」でのみ同期します",
	options_karakeep_autoSyncTipLabel: "自動同期のタイミング",
	options_karakeep_autoSyncTip:
		"ウィンドウを保存、ウィンドウをスリープ、夜間スリープのときに自動で Karakeep に送信します。手動でのみ同期する場合はオフにしてください。",
	options_karakeep_url: "Karakeep インスタンスの URL:",
	options_karakeep_key: "API キー / トークン:",
	options_karakeep_keyPlaceholder: "Bearer トークンまたは API キー",
	options_karakeep_list: "ルートリスト（アイコンと名前）:",
	options_karakeep_iconTitle: "リストの絵文字アイコン",
	options_karakeep_nestNamed: "名前を付けたセッションをサブリストにする",
	options_karakeep_nestPinned: "固定したセッションやタブをサブリストにする",
	options_karakeep_tag: "追加のタグ（任意）:",
	options_karakeep_tagPlaceholder: "例: tabist, reading",
	options_karakeep_connecting: "接続しています...",
	options_karakeep_test: "Karakeep の接続とリストをテスト",
	options_karakeep_syncing: "同期しています...",
	options_karakeep_syncAll: "すべてのセッションを今すぐ同期",
	options_karakeep_noRuntime: "拡張機能のランタイムを利用できません。",
	options_karakeep_synced: "$2 の $1 を同期しました。",
	options_karakeep_syncedWarnings: "$2 の $1 を同期しました（警告あり）: $3",
	options_karakeep_syncFailed: "Karakeep との同期に失敗しました。",

	options_appearance_desc:
		"タイムライン、サイドパネル、ポップアップでの Tabist の見た目をカスタマイズします。",
	options_theme_system: "システムのデフォルト",
	options_theme_systemDesc:
		"OS のダーク / ライトモードの設定に自動で合わせます",
	options_theme_light: "ライトモード",
	options_theme_lightDesc: "白を基調にした、コントラストの高いグレーの配色",
	options_theme_dark: "ダークモード",
	options_theme_darkDesc: "目の負担を抑える、深いチャコールの配色",

	options_perf_desc:
		"Tabist は Chromium 標準のメモリ解放（$1）とタブグループ（$2）を使い、URL を書き換えずに高いパフォーマンスを実現します。",
	options_perf_pinTitle: "全般 / タブとウィンドウの管理",
	options_perf_pinDesc:
		"Tabist をブラウザウィンドウの固定タブとして常に開いておけます。",
	options_perf_pinButton: "Tabist を固定タブにする",
	options_perf_pinned: "Tabist のタイムラインを固定タブにしました",
	options_perf_pinCallout:
		"Tabist を固定しておくと、閲覧履歴のスクロールバック、セッションの整理、メモリ解放にいつでもワンクリックでアクセスできます。",
	options_perf_discardTitle: "タブのメモリを解放",
	options_perf_discardDesc:
		"タブを閉じたり URL や履歴を変更したりせずに、バックグラウンドのタブが使うメモリの最大 95% をすぐに解放します。解放したタブをクリックすると、Chromium が元どおりに再読み込みします。",
	options_perf_reclaiming: "解放しています...",
	options_perf_discardNow: "非アクティブなタブのメモリを今すぐ解放",
	options_perf_reclaimed_one: "$1 個の非アクティブなタブのメモリを解放しました",
	options_perf_reclaimed_other:
		"$1 個の非アクティブなタブのメモリを解放しました",
	options_perf_groupsTitle: "タブグループに対応",
	options_perf_groupsDesc:
		"ウィンドウを保存するときに、色と名前の付いたタブグループを自動で認識します。セッションを復元すると、タブグループが元の色、名前、折りたたみの状態で再現されます。",

	options_shortcuts_desc:
		"Tabist は Chromium のキーボードショートカットとアドレスバーに直接統合されています。ショートカットはブラウザが管理します。ブラウザのショートカット設定で設定や変更をすると、ここに表示されます。",
	options_shortcuts_saveWindow: "ウィンドウを保存",
	options_shortcuts_saveWindowDesc:
		"現在のウィンドウで開いているタブをすべてセッションに保存します",
	options_shortcuts_sleepWindow: "ウィンドウをスリープ",
	options_shortcuts_sleepWindowDesc:
		"現在のウィンドウのタブをアーカイブし、新しい空のタブを残します",
	options_shortcuts_openTimeline: "タイムラインを開く",
	options_shortcuts_openTimelineDesc:
		"タイムラインのタブを開くか、そのタブに切り替えます",
	options_shortcuts_toggleSidePanel: "サイドパネルを切り替え",
	options_shortcuts_toggleSidePanelDesc:
		"アクティブなタブの横に Tabist のサイドパネルを開きます",
	options_shortcuts_openSidePanel: "サイドパネルを開く",
	options_shortcuts_openSidePanelDesc:
		"現在のウィンドウでサイドパネルを開きます（閉じることはありません）",
	options_shortcuts_openPopup: "ポップアップを開く",
	options_shortcuts_openPopupDesc: "ツールバーの Tabist ポップアップを開きます",
	options_shortcuts_notSet: "未設定",
	options_shortcuts_setFor: "$1 のショートカットを設定",
	options_shortcuts_set: "ショートカットを設定",
	options_shortcuts_omnibox: "アドレスバー検索",
	options_shortcuts_omniboxDesc:
		"アドレスバーに入力して、保存したタブをすぐに見つけて復元できます",
	options_shortcuts_keySpace: "スペース",
	options_shortcuts_keyQuery: "<検索語>",
	options_shortcuts_customize: "Chrome の設定でショートカットをカスタマイズ",

	options_keymap_vim: "Vim キー",
	options_keymap_vimHint:
		"タイムラインの 1 キーショートカット: j/k で移動、o で開く、dd で削除、およびリーダーキーのシーケンス。音声入力やほかのツールの妨げになる場合はオフにしてください。",
	options_keymap_leader: "リーダーキー",
	options_keymap_leaderHint:
		"下のリーダーシーケンスを開始します（$1 でセッションを復元）。途中で止まると、次に押せるキーのメニューが表示されます。ボタンやテキストフィールドにフォーカスがあるときは、通常の動作のままです。",
	options_keymap_leaderSpace: "スペース",
	options_keymap_leaderComma: "カンマ（ , ）",
	options_keymap_leaderBackslash: "バックスラッシュ（ \\ ）",
	options_keymap_conflicts_one:
		"$1 件のキーが競合しています。下の印の付いた行に、どちらのキーが優先されるかが表示されます。",
	options_keymap_conflicts_other:
		"$1 件のキーが競合しています。下の印の付いた行に、どちらのキーが優先されるかが表示されます。",
	options_keymap_conflictSameWinner:
		"$1 は「$2」にも割り当てられていますが、そちらでは使われなくなります",
	options_keymap_conflictSameLoser: "$1 は「$2」で使われています",
	options_keymap_conflictPrefixShadowed:
		"$1 は実行されません: $2（「$3」）の始まりになっています",
	options_keymap_conflictPrefixShadowing:
		"$1 があるため $2（「$3」）は実行されません",
	options_keymap_invalid:
		"$1 はショートカットにできません: $2 には何も追加されませんでした",
	options_keymap_duplicate: "$1 はすでに $2 のキーです",
	options_keymap_added: "$1 を $2 に追加しました",
	options_keymap_cancelled: "記録をキャンセルしました",
	options_keymap_recording: "記録中: $1",
	options_keymap_remove: "$2 から $1 を削除",
	options_keymap_builtIn: "組み込み: 常にオン",
	options_keymap_recordingLabel: "$1 のキーを記録中: $2。Esc でキャンセル",
	options_keymap_recordingSoFar: "ここまで $1",
	options_keymap_recordingPress: "キーを押してください",
	options_keymap_addFor: "$1 にキーを追加",
	options_keymap_pressKeys: "キーを押してください…",
	options_keymap_add: "追加",
	options_keymap_resetRow: "$1 をデフォルトのキーに戻す",
	options_keymap_resetDefault: "デフォルトに戻す",
	options_keymap_browserGroup: "ブラウザ全体",
	options_keymap_changeFor: "ブラウザの設定で $1 のショートカットを変更",
	options_keymap_changeInBrowser: "ブラウザで変更",
	options_keymap_resetAll: "すべてのキーをリセット",
	options_keymap_sessionsAndTabs: "セッションとタブ",
	options_keymap_color: "色: $1",
	options_color_blue: "青",
	options_color_green: "緑",
	options_color_yellow: "黄",
	options_color_red: "赤",
	options_color_purple: "紫",
	options_color_orange: "オレンジ",
	options_color_cyan: "シアン",
	options_color_pink: "ピンク",
	options_color_grey: "グレー",
};
