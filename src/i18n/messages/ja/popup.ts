import type { popup as en } from "../en/popup";

export const popup: Record<keyof typeof en, string> = {
	popup_loadError: "保存したセッションを読み込めませんでした",
	popup_windowSaved: "ウィンドウを保存しました",
	popup_windowArchived: "ウィンドウをスリープしてアーカイブしました",
	popup_reclaimed_one: "非アクティブなタブ $1 個のメモリを解放しました",
	popup_reclaimed_other: "非アクティブなタブ $1 個のメモリを解放しました",
	popup_settingsTitle: "設定（専用タブ）",
	popup_setShortcut: "ショートカットを設定",
	popup_setShortcutFor: "「$1」のショートカットを設定",
	popup_tabsSaved_one: "$1 個のタブを保存済み",
	popup_tabsSaved_other: "$1 個のタブを保存済み",
	popup_sessionsUnknown: "– 件のセッション",
};
