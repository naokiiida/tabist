import type { sidepanel as en } from "../en/sidepanel";

export const sidepanel: Record<keyof typeof en, string> = {
	sidepanel_loadError: "セッションを読み込めませんでした: $1",
	sidepanel_windowSaved: "ウィンドウを保存しました",
	sidepanel_windowSleeping: "ウィンドウをスリープしました",
	sidepanel_reclaimed_one: "$1 個のタブのメモリを解放しました",
	sidepanel_reclaimed_other: "$1 個のタブのメモリを解放しました",
	sidepanel_confirmDelete: "このセッションを削除しますか？",
	sidepanel_sessionDeleted: "セッションを削除しました",
	sidepanel_topMatches: "上位の一致",
	sidepanel_noMatches: "一致するセッションはありません",
	sidepanel_restoreWindow: "ウィンドウを復元",
	sidepanel_deleteSession: "セッションを削除",
	sidepanel_saveWindow: "ウィンドウを保存",
	sidepanel_sleepWindow: "ウィンドウをスリープ",
	sidepanel_discardTabs: "非アクティブなタブのメモリを解放",
	sidepanel_openTimeline: "タイムラインを開く",
	sidepanel_withShortcut: "$1（$2）",
	sidepanel_searchPlaceholder: "セッションやタブを検索...",
	sidepanel_clearSearch: "検索をクリア",
};
