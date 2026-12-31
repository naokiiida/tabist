import type { options as en } from "../en/options";

export const options: Record<keyof typeof en, string> = {
	options_pageTitle: "Tabist の設定",
	options_openTimelineTab: "タイムラインを開く",
	options_saved: "保存しました",

	options_section_sleep_label: "夜間スリープ",
	options_section_karakeep_label: "Karakeep 同期",
	options_section_shortcuts_label: "ショートカット",
	options_section_keyboard_label: "キーボード操作",
	options_section_backup_label: "バックアップと移行",
	options_section_performance_label: "パフォーマンスとタブ",
	options_section_appearance_label: "外観",

	options_sleep_desc:
		"毎晩決まった時刻に、開いているすべてのウィンドウのタブを日付付きのセッションに保存し、新しいウィンドウを 1 つ残します。",
	options_sleep_testConfirm:
		"現在のウィンドウのタブをアーカイブして、新しいウィンドウを開きます。続行しますか？",
	options_sleep_archiving: "アーカイブしています...",
	options_sleep_testNow: "スリープを今すぐテスト",

	options_keyboard_desc:
		"マウスを使わずにタイムラインを移動し、セッションを操作できます。行はキーボードフォーカスを受け取るので、Vim キーのオン / オフにかかわらず Tab、Enter、ブラウザのショートカットはそのまま使えます。キーは記録して追加し、チップから削除できます。行をリセットするとデフォルトのキーに戻ります。",

	options_backup_desc:
		"セッションを JSON にエクスポートしたり、Tabist や Tablerone のバックアップをインポートしたりします。",
	options_copy_title: "コピーとエクスポート",
	options_copy_desc:
		"セッションや選択したタブの「形式を選択してコピー」に適用されます。保存したセッション、バックアップ、Karakeep では常に元の URL が保持されます。",
	options_copy_cleanUrls: "コピー時に URL をクリーンアップ",
	options_copy_cleanUrlsHint:
		"トラッキング用パラメータ（utm_*、fbclid、gclid など）を削除し、リダイレクトリンクを展開します",

	options_export_title: "セッションのバックアップをエクスポート",
	options_export_desc:
		"すべてのセッションを、タブとタグを含めて 1 つの JSON ファイルにダウンロードします。",
	options_export_button: "すべてのセッションをエクスポート（JSON）",
	options_export_failed: "エクスポートに失敗しました: $1",
	options_import_title: "セッションのバックアップをインポート",
	options_import_desc:
		"Tabist または Tablerone で作った JSON のバックアップをインポートします。",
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
		"セッションと一緒に Tabist の設定（スリープのスケジュール、テーマ、Karakeep の設定）もバックアップします。バックアップとダウンロードしたファイルには、Karakeep の API キーが暗号化されずに含まれます。",
	options_drive_keep: "保持するバックアップ数",
	options_drive_backingUp: "バックアップしています...",
	options_drive_backUpNow: "今すぐバックアップ",
	options_drive_loading: "読み込んでいます...",
	options_drive_refresh: "バックアップを再読み込み",
	options_drive_browse: "Drive のバックアップを表示",
	options_drive_reconnect: "Google に再接続",
	options_drive_disconnect: "接続を解除",
	options_drive_disconnectNotRevoked:
		"Tabist 側の接続は解除しましたが、Google 側に Tabist のアクセス権が残っている可能性があります。削除するには、Google アカウントのサードパーティ接続を開いてください。",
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
		"セッションのタブを、REST API 経由でセルフホストの Karakeep（旧 Hoarder）に送ります。",
	options_karakeep_enable: "Karakeep 同期を有効にする",
	options_karakeep_enableHint:
		"セッションのタブを、手動または自動でインスタンスに送れるようにします",
	options_karakeep_autoSync: "セッションを自動同期",
	options_karakeep_autoSyncHint:
		"オフにすると、「Karakeep に同期」または「すべてのセッションを今すぐ同期」でのみ同期します",
	options_karakeep_autoSyncTipLabel: "自動同期のタイミング",
	options_karakeep_autoSyncTip:
		"ウィンドウを保存、ウィンドウをスリープ、夜間スリープのときに自動で Karakeep に送信します。手動でのみ同期する場合はオフにしてください。",
	options_karakeep_url: "Karakeep インスタンスの URL",
	options_karakeep_key: "API キー / トークン",
	options_karakeep_keyPlaceholder: "Bearer トークンまたは API キー",
	options_karakeep_list: "ルートリスト（アイコンと名前）",
	options_karakeep_iconTitle: "リストの絵文字アイコン",
	options_karakeep_nestNamed: "名前を付けたセッションをサブリストにする",
	options_karakeep_nestPinned: "固定したセッションやタブをサブリストにする",
	options_karakeep_tag: "追加のタグ（任意）",
	options_karakeep_tagPlaceholder: "例: tabist, reading",
	options_karakeep_connecting: "接続しています...",
	options_karakeep_test: "Karakeep の接続とリストをテスト",
	options_karakeep_syncing: "同期しています...",
	options_karakeep_syncAll: "すべてのセッションを今すぐ同期",
	options_karakeep_noRuntime: "拡張機能のランタイムを利用できません。",
	// Inside a sentence: the counter with 個 (GLOSSARY)
	options_karakeep_syncedTabs_one: "$1 個のタブ",
	options_karakeep_syncedTabs_other: "$1 個のタブ",
	options_karakeep_synced: "$2 の $1 を同期しました。",
	options_karakeep_syncedWarnings: "$2 の $1 を同期しました（警告あり）: $3",
	options_karakeep_syncFailed: "Karakeep との同期に失敗しました。",

	options_appearance_desc:
		"タイムライン、サイドパネル、ポップアップ、この画面の配色、文字サイズ、密度を設定します。",
	options_theme_system: "システムに合わせる",
	options_theme_systemDesc: "OS のライト / ダークの設定に合わせます",
	options_theme_light: "ライト",
	options_theme_lightDesc: "常にライト",
	options_theme_dark: "ダーク",
	options_theme_darkDesc: "常にダーク",
	options_appearance_credits:
		"Catppuccin の配色：© 2021 Catppuccin、MIT ライセンス。",
	options_palette_asagaoLight: "朝顔（ライト）",
	options_palette_asagaoDark: "朝顔（ダーク）",
	options_palette_classicLight: "クラシック（ライト）",
	options_palette_classicDark: "クラシック（ダーク）",
	options_appearance_densityComfortable: "ゆったり",
	options_appearance_densityCompact: "コンパクト",
	options_appearance_density: "密度",
	options_appearance_textLarge: "大",
	options_appearance_textMedium: "中",
	options_appearance_textSmall: "小",
	options_appearance_textSize: "文字サイズ",
	options_appearance_darkThemeHint: "Tabist がダークのときに使います",
	options_appearance_darkTheme: "ダーク用のテーマ",
	options_appearance_lightThemeHint: "Tabist がライトのときに使います",
	options_appearance_lightTheme: "ライト用のテーマ",
	options_appearance_mode: "モード",
	options_appearance_inUse: "使用中",

	options_perf_desc:
		"Tabist は Chromium 標準のメモリ解放（$1）とタブグループ（$2）を使います。タブの URL は書き換えません。",
	options_perf_pinTitle: "タイムラインの固定タブ",
	options_perf_pinDesc:
		"このウィンドウで、タイムラインを固定タブとして開いておきます。",
	options_perf_pinButton: "タイムラインを固定",
	options_perf_pinned: "タイムラインを固定しました",
	options_perf_pinCallout:
		"固定タブはタブバーの左端に残るので、いつでもワンクリックでタイムラインを開けます。",
	options_perf_discardTitle: "タブのメモリを解放",
	options_perf_discardDesc:
		"タブを閉じたり URL や履歴を変えたりせずに、バックグラウンドのタブのメモリを解放します。解放したタブを開くと、Chromium が再読み込みします。",
	options_perf_reclaiming: "解放しています...",
	options_perf_discardNow: "非アクティブなタブのメモリを今すぐ解放",
	options_perf_reclaimed_one: "$1 個の非アクティブなタブのメモリを解放しました",
	options_perf_reclaimed_other:
		"$1 個の非アクティブなタブのメモリを解放しました",
	options_perf_groupsTitle: "タブグループ",
	options_perf_groupsDesc:
		"ウィンドウを保存すると、タブグループの名前、色、折りたたみの状態も保存され、セッションを復元すると再現されます。",

	options_shortcuts_desc:
		"ショートカットはブラウザが管理します。ブラウザのショートカット設定で設定や変更をすると、ここに表示されます。",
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
		"現在のタブの横にサイドパネルを開くか、閉じます",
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
		"アドレスバーに入力して、保存したタブを探して開き直せます",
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
