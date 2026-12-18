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
};
