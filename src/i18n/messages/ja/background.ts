import type { background as en } from "../en/background";

export const background: Record<keyof typeof en, string> = {
	background_menuSaveWindow: "Tabist: 現在のウィンドウを保存",
	background_menuSleepWindow: "Tabist: 現在のウィンドウをスリープ",
	background_menuDiscardTabs: "Tabist: 非アクティブなタブのメモリを解放",
	background_menuOpenSidePanel: "Tabist: サイドパネルを開く",
	background_menuOpenTimeline: "Tabist: タイムラインを開く",
	background_omniboxDefault:
		"保存したタブを検索: <match>%s</match> <dim>· site: tag: is:starred after: before: -除外語</dim>",
	background_sleepArchiveTitle: "スリープ - $1",
	background_dailySleepTitle: "毎日のスリープ - $1 (ウィンドウ $2)",
	background_nightlyArchiveTitle: "夜間スリープ - $1 (ウィンドウ $2)",
};
