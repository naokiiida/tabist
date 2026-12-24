import type { duplicates as en } from "../en/duplicates";

export const duplicates: Record<keyof typeof en, string> = {
	duplicates_back: "戻る",
	duplicates_summary_one: "$1 件のリンクが重複 · 余分は$2",
	duplicates_summary_other: "$1 件のリンクが重複 · 余分は$2",
	duplicates_openTabs_one: "開いているタブ $1 個",
	duplicates_openTabs_other: "開いているタブ $1 個",
	duplicates_savedCopies_one: "保存済みのコピー $1 件",
	duplicates_savedCopies_other: "保存済みのコピー $1 件",
	duplicates_and: "$1と$2",
	duplicates_keepAll: "すべてのリンクを 1 つに",
	duplicates_keepAllTip:
		"各リンクの開いているタブ、または最新の保存済みコピーを残します（スター付き、メモ付き、固定済みのコピーも残ります）",
	duplicates_closeTabs: "重複した開いているタブを閉じる",
	duplicates_closeTabsTip: "余分な開いているタブを閉じ、1 つずつ残します",
	duplicates_dedupeSessions: "各セッション内の重複を削除",
	duplicates_dedupeSessionsTip:
		"同じセッション内で繰り返されているリンクを削除します",
	duplicates_none: "重複はありません",
	duplicates_noneHint:
		"開いているウィンドウと保存したセッションのリンクは、すべて 1 つずつです。",

	// One link
	duplicates_copies_one: "$1 件",
	duplicates_copies_other: "$1 件",
	duplicates_keepOne: "1 つ残す",
	duplicates_keepOneNamed: "1 つ残す: $1",
	duplicates_keepOneOnlyProtected:
		"スター付き、メモ付き、固定済みのコピーだけが残っています。1 つずつ削除してください",
	duplicates_keepOneOpenTab:
		"開いているタブとスター付き、メモ付き、固定済みのコピーを残し、ほかを削除します",
	duplicates_keepOneNewest:
		"最新の保存済みコピーとスター付き、メモ付き、固定済みのコピーを残し、ほかを削除します",
	duplicates_closeIn: "$1 のタブを閉じる",
	duplicates_removeFrom: "$1 から削除",
	duplicates_openTab: "開いているタブ",
	duplicates_savedCopy: "保存済みのコピー",
	duplicates_goToTab: "このタブに移動",
	duplicates_openCopy: "このコピーを開く",
	duplicates_hasNote: "メモ付き",
	duplicates_pinnedSession: "固定済みのセッション",
	duplicates_starredSession: "スター付きのセッション",
	duplicates_keptTip: "「1 つ残す」ではこのコピーが残ります",
	duplicates_kept: "残す",
	duplicates_keptSr: "（「1 つ残す」の対象）",
	duplicates_remove: "削除",

	// Toasts
	duplicates_closed_one: "開いているタブ $1 個を閉じました",
	duplicates_closed_other: "開いているタブ $1 個を閉じました",
	duplicates_removed_one: "保存済みのコピー $1 件を削除しました",
	duplicates_removed_other: "保存済みのコピー $1 件を削除しました",
	duplicates_nothingRemoved: "削除したものはありません",
	duplicates_emptied_one: "$1 件のセッションが空になりました",
	duplicates_emptied_other: "$1 件のセッションが空になりました",
	duplicates_protectedLeft_one:
		"スター付き、メモ付き、固定済みのコピー $1 件は残しました",
	duplicates_protectedLeft_other:
		"スター付き、メモ付き、固定済みのコピー $1 件は残しました",
	duplicates_tabsFailed: "一部のタブを閉じられませんでした",
	duplicates_notes: "$1（$2）",
	duplicates_noteSeparator: "、",
	duplicates_keptOneCopy: "1 つ残しました: $1",
	duplicates_keptOneCopyStacked_one: "$1 件のリンクを 1 つずつ残しました",
	duplicates_keptOneCopyStacked_other: "$1 件のリンクを 1 つずつ残しました",
	duplicates_keptOneOfEach_one: "$1 件のリンクを 1 つずつ残しました: $2",
	duplicates_keptOneOfEach_other: "$1 件のリンクを 1 つずつ残しました: $2",
	duplicates_closedDuplicates_one: "重複した開いているタブ $1 個を閉じました",
	duplicates_closedDuplicates_other: "重複した開いているタブ $1 個を閉じました",
	duplicates_dedupedSessions_one: "$2から重複したタブ $1 個を削除しました",
	duplicates_dedupedSessions_other: "$2から重複したタブ $1 個を削除しました",
	duplicates_tabClosed: "タブを閉じました",
	duplicates_nothingToRemove: "削除する重複はありません",
	duplicates_nothingToClose: "閉じる重複タブはありません",
	duplicates_nothingInSessions: "セッション内に重複したタブはありません",
	duplicates_keepOneFailed: "ほかのコピーを削除できませんでした",
	duplicates_keepAllFailed: "重複を削除できませんでした",
	duplicates_closeTabsFailed: "重複したタブを閉じられませんでした",
	duplicates_dedupeFailed: "セッション内の重複したタブを削除できませんでした",
	duplicates_closeTabFailed: "タブを閉じられませんでした",
	duplicates_repeatedHeading: "同じ日に重複して保存されたセッション",
	duplicates_repeatedHint:
		"同じ日に保存された、リンクとタグがまったく同じセッションです。スター・メモ・ピン付きのコピーは残します。",
	duplicates_repeatedCopies_one: "余分なコピー $1 件",
	duplicates_repeatedCopies_other: "余分なコピー $1 件",
	duplicates_removeRepeated: "重複セッションを削除",
	duplicates_removeRepeatedTip:
		"同じ日に重複して保存されたセッションを 1 つずつ残して削除",
	duplicates_removedRepeated_one: "重複セッションを $1 件削除しました",
	duplicates_removedRepeated_other: "重複セッションを $1 件削除しました",
	duplicates_removeRepeatedFailed: "重複セッションを削除できませんでした",
};
