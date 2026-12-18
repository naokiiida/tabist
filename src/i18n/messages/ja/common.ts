import type { common as en } from "../en/common";

export const common: Record<keyof typeof en, string> = {
	extName: "Tabist",
	extDescription:
		"タイムラインで遡れる、軽量で高速なタブセッション管理。夜間スリープとバックアップ、ワンクリックのエクスポートに対応。",
	extActionTitle: "Tabist",
	cmd_executeAction: "Tabist のポップアップを開く",
	cmd_executeSidePanel: "Tabist のサイドパネルを開く",
	cmd_saveWindow: "現在のウィンドウのタブを Tabist に保存",
	cmd_sleepWindow:
		"現在のウィンドウをスリープしてアーカイブ（新しいウィンドウで再開）",
	cmd_openTimeline: "Tabist のタイムラインを開く",
	cmd_toggleSidePanel: "Tabist のサイドパネルを開く",
	common_cancel: "キャンセル",
	common_save: "保存",
	common_delete: "削除",
	common_close: "閉じる",
	common_copy: "コピー",
	common_copied: "コピーしました",
	common_rename: "名前を変更",
	common_restore: "復元",
	common_open: "開く",
	common_done: "完了",
	common_settings: "設定",
	common_undo: "元に戻す",
	common_untitled: "無題",
	common_tabs_one: "$1 個のタブ",
	common_tabs_other: "$1 個のタブ",
	common_windows_one: "$1 個のウィンドウ",
	common_windows_other: "$1 個のウィンドウ",
	common_sessions_one: "$1 件のセッション",
	common_sessions_other: "$1 件のセッション",
};
