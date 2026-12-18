import type { sidepanel as en } from "../en/sidepanel";

export const sidepanel: Record<keyof typeof en, string> = {
	sidepanel_windowSaved: "ウィンドウを保存しました",
	sidepanel_windowSleeping: "ウィンドウをスリープしました",
	sidepanel_reclaimed_one: "$1 個のタブのメモリを解放しました",
	sidepanel_reclaimed_other: "$1 個のタブのメモリを解放しました",
	sidepanel_confirmDelete: "このセッションを削除しますか？",
	sidepanel_noMatches: "一致するセッションはありません",
	sidepanel_restoreWindow: "ウィンドウを復元",
	sidepanel_saveWindow: "ウィンドウを保存",
	sidepanel_sleepWindow: "ウィンドウをスリープ",
	sidepanel_discardTabs: "非アクティブなタブのメモリを解放",
	sidepanel_openTimeline: "タイムラインを開く",
	sidepanel_searchPlaceholder: "セッションやタブを検索...",
};
