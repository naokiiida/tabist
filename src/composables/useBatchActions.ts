import { t, tn, uiLocale } from "../i18n";
import {
	deleteSession,
	editSessions,
	type SessionPatch,
	saveSession,
	saveSessions,
	updateSession,
} from "../storage/db";
import type {
	ExportFormat,
	SelectedTabRef,
	Session,
	TabItem,
} from "../types/session";
import { EXPORT_FORMATS, formatTabs } from "../utils/export";
import { addMovedTabs, type MovedTab } from "../utils/moveTabs";
import type { LiveTabSource } from "./useOpenWindows";
import type { useSessions } from "./useSessions";
import type { useTabSelection } from "./useTabSelection";
import type { UndoFn } from "./useToast";

export const BATCH_COPY_FORMATS: { id: ExportFormat; label: string }[] = [
	{ id: "markdown-list", label: t("shared_copyFormatMarkdownList") },
	{ id: "markdown-table", label: t("shared_copyFormatMarkdownTable") },
	{ id: "text-list", label: t("shared_copyFormatPlainText") },
	{ id: "csv", label: "CSV" },
];

interface BatchDeps {
	selection: ReturnType<typeof useTabSelection>;
	store: ReturnType<typeof useSessions>;
	toast: (msg: string, undo?: UndoFn) => void;
	/** The open window behind a live source id (`window:<id>`), if any */
	liveSource: (sourceId: string) => Pick<LiveTabSource, "refresh"> | undefined;
}

/** A selected row of an open window (its Chrome tab id is known) */
const isLiveItem = (item: SelectedTabRef) =>
	item.activeWindowTabId !== undefined;

/**
 * Actions of the floating bar shown while tabs are selected. Each one ends
 * by clearing the selection (which closes the bar).
 */
export function useBatchActions({
	selection,
	store,
	toast,
	liveSource,
}: BatchDeps) {
	const clear = () => selection.clear();

	const asTabItems = (): TabItem[] =>
		selection.items().map((t) => ({ id: t.tabId, url: t.url, title: t.title }));

	/**
	 * The selected tabs to add to `targetId` (those already in it stay put):
	 * a saved tab whole, with its group's definition, and an open tab as its
	 * URL and title.
	 */
	function tabsToMove(targetId: string): MovedTab[] {
		const moved: MovedTab[] = [];
		for (const item of selection.items()) {
			if (item.sessionId === targetId) continue;
			const source = isLiveItem(item) ? undefined : store.find(item.sessionId);
			const tab = source?.tabs.find((t) => t.id === item.tabId);
			if (tab) {
				const group = source?.groups?.find((g) => g.id === tab.groupId);
				moved.push({ tab, group });
			} else {
				moved.push({
					tab: { id: item.tabId, url: item.url, title: item.title },
				});
			}
		}
		return moved;
	}

	/** Saved-session tab ids of the selection, grouped by session */
	function savedTabIdsBySession(): Map<string, Set<string>> {
		const bySession = new Map<string, Set<string>>();
		for (const item of selection.items()) {
			if (isLiveItem(item)) continue;
			const ids = bySession.get(item.sessionId) ?? new Set<string>();
			ids.add(item.tabId);
			bySession.set(item.sessionId, ids);
		}
		return bySession;
	}

	/**
	 * Drops `ids` from each session, deleting sessions left empty, in one
	 * editSessions() call: one set and one remove whatever the number of
	 * sessions.
	 */
	async function removeFromSessions(bySession: Map<string, Set<string>>) {
		const patches = new Map<string, SessionPatch>();
		const emptied: string[] = [];
		for (const [sessionId, ids] of bySession) {
			const session = store.find(sessionId);
			if (!session) continue;
			const tabs = session.tabs.filter((t) => !ids.has(t.id));
			if (tabs.length === 0) emptied.push(sessionId);
			else patches.set(sessionId, { tabs });
		}
		await editSessions(patches, emptied);
	}

	/**
	 * Closes selected open tabs one window at a time, so a tab that closed
	 * meanwhile fails only its own window's call, then re-reads each window.
	 */
	async function closeLiveTabs(items: readonly SelectedTabRef[]) {
		if (typeof chrome === "undefined" || !chrome.tabs?.remove) return;
		const bySource = new Map<string, number[]>();
		for (const item of items) {
			if (!isLiveItem(item)) continue;
			const ids = bySource.get(item.sessionId) ?? [];
			ids.push(item.activeWindowTabId as number);
			bySource.set(item.sessionId, ids);
		}
		await Promise.all(
			Array.from(bySource, async ([sourceId, tabIds]) => {
				try {
					await chrome.tabs.remove(tabIds);
				} catch (err) {
					console.error("Failed to close open tabs:", err);
				}
				await liveSource(sourceId)?.refresh();
			}),
		);
	}

	async function openInWindow() {
		const items = selection.items();
		if (items.length === 0) return;
		const urls = items.map((t) => t.url);
		if (typeof chrome !== "undefined" && chrome.windows?.create) {
			await chrome.windows.create({ url: urls });
		} else {
			for (const u of urls) window.open(u, "_blank");
		}
		clear();
		toast(tn("shared_batchOpened", items.length));
	}

	async function copyAs(format: ExportFormat = "markdown-list") {
		const count = selection.items().length;
		if (count === 0) return;
		const text = formatTabs(asTabItems(), format);
		const label =
			BATCH_COPY_FORMATS.find((f) => f.id === format)?.label ??
			EXPORT_FORMATS.find((f) => f.id === format)?.short ??
			format;
		try {
			await navigator.clipboard.writeText(text);
			toast(tn("shared_batchCopied", count, label));
		} catch (err) {
			console.error("Clipboard copy failed:", err);
		}
		clear();
	}

	async function remove() {
		const items = selection.items();
		if (items.length === 0) return;

		// 1. Close the selected tabs of each open window
		await closeLiveTabs(items);

		// 2. Remove tabs from saved sessions
		const bySession = savedTabIdsBySession();
		const snapshot = store.snapshot(bySession.keys());
		await removeFromSessions(bySession);

		toast(
			tn("shared_batchDeleted", items.length),
			snapshot.length > 0 ? () => saveSessions(snapshot) : undefined,
		);
		clear();
	}

	async function moveTo(targetSessionId: string) {
		const items = selection.items();
		if (items.length === 0) return;
		const moved = tabsToMove(targetSessionId);
		const bySession = savedTabIdsBySession();
		bySession.delete(targetSessionId);
		const snapshot = store.snapshot([...bySession.keys(), targetSessionId]);
		let createdId: string | undefined;

		// The target first: the tabs leave their sessions only once they are
		// saved in it
		if (targetSessionId === "new") {
			const newSession: Session = {
				id:
					typeof crypto !== "undefined" && crypto.randomUUID
						? crypto.randomUUID()
						: Date.now().toString(),
				title: t(
					"shared_batchSessionTitle",
					new Date().toLocaleDateString(uiLocale()),
				),
				createdAt: Date.now(),
				updatedAt: Date.now(),
				...addMovedTabs({ tabs: [] }, moved),
				tags: [],
			};
			await saveSession(newSession);
			createdId = newSession.id;
		} else {
			const target = store.find(targetSessionId);
			const saved =
				target &&
				(await updateSession(targetSessionId, addMovedTabs(target, moved)));
			if (!saved) {
				toast(t("shared_batchTargetGone"));
				return;
			}
		}

		// Remove from source sessions in one write (selected open tabs stay
		// open)
		await removeFromSessions(bySession);

		toast(tn("shared_batchMoved", items.length), async () => {
			await saveSessions(snapshot);
			if (createdId) await deleteSession(createdId);
		});
		clear();
	}

	return {
		openInWindow,
		copyAs,
		remove,
		moveTo,
	};
}
