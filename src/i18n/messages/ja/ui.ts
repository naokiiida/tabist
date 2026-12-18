import type { ui as en } from "../en/ui";

export const ui: Record<keyof typeof en, string> = {
	ui_sleep_enable: "夜間スリープを有効にする",
	ui_sleep_enableHint:
		"指定した時刻に開いているウィンドウを自動でアーカイブします",
	ui_sleep_time: "スリープする時刻:",
	ui_sleep_freshDestination: "新しいウィンドウで開くページ:",
	ui_sleep_destBlank: "about:blank（空白のタブ）",
	ui_sleep_destTimeline: "Tabist のタイムライン",
	ui_sleep_destNewTab: "ブラウザの新しいタブ",
	ui_sleep_includePinned: "固定したタブも含めて閉じる",
	ui_sleep_includePinnedHint: "オフにすると、固定したタブはそのまま残ります",
};
