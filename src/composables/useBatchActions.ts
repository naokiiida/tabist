import { ref } from "vue";
import {
	editSessions,
	type SessionPatch,
	saveSession,
	saveSessions,
	updateSession,
} from "../storage/db";
import type { ExportFormat, Session, TabItem } from "../types/session";
import { formatTabs } from "../utils/export";
import type { useSessions } from "./useSessions";
import { ACTIVE_SESSION_ID, type useTabSelection } from "./useTabSelection";
import type { UndoFn } from "./useToast";

export const BATCH_COPY_FORMATS: { id: ExportFormat; label: string }[] = [
	{ id: "markdown-list", label: "Markdown list" },
	{ id: "markdown-table", label: "Markdown table" },
	{ id: "text-list", label: "Plain text" },
	{ id: "csv", label: "CSV" },
];

interface BatchDeps {
	selection: ReturnType<typeof useTabSelection>;
	store: ReturnType<typeof useSessions>;
	toast: (msg: string, undo?: UndoFn) => void;
	refreshActiveWindow: () => Promise<void>;
}

/** Actions of the floating bar shown while tabs are selected. */
export function useBatchActions({
	selection,
	store,
	toast,
	refreshActiveWindow,
}: BatchDeps) {
	const showMoveMenu = ref(false);
	const showCopyMenu = ref(false);

	function clear() {
		selection.clear();
		showMoveMenu.value = false;
	}

	const asTabItems = (): TabItem[] =>
		selection.items().map((t) => ({ id: t.tabId, url: t.url, title: t.title }));

	/** Saved-session tab ids of the selection, grouped by session */
	function savedTabIdsBySession(): Map<string, Set<string>> {
		const bySession = new Map<string, Set<string>>();
		for (const item of selection.items()) {
			if (item.sessionId === ACTIVE_SESSION_ID) continue;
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
		toast(`Opened ${items.length} tab(s) in new window`);
	}

	async function copyAs(format: ExportFormat = "markdown-list") {
		showCopyMenu.value = false;
		const count = selection.items().length;
		if (count === 0) return;
		const text = formatTabs(asTabItems(), format);
		const label =
			BATCH_COPY_FORMATS.find((f) => f.id === format)?.label ?? format;
		try {
			await navigator.clipboard.writeText(text);
			toast(`Copied ${count} tab(s) as ${label}`);
		} catch (err) {
			console.error("Clipboard copy failed:", err);
		}
		clear();
	}

	async function remove() {
		const items = selection.items();
		if (items.length === 0) return;

		// 1. Close live tabs of the active window
		const activeTabIds = items
			.filter((t) => t.sessionId === ACTIVE_SESSION_ID && t.activeWindowTabId)
			.map((t) => t.activeWindowTabId as number);
		if (
			activeTabIds.length > 0 &&
			typeof chrome !== "undefined" &&
			chrome.tabs?.remove
		) {
			try {
				await chrome.tabs.remove(activeTabIds);
				await refreshActiveWindow();
			} catch (err) {
				console.error("Failed to close active tabs:", err);
			}
		}

		// 2. Remove tabs from saved sessions
		const bySession = savedTabIdsBySession();
		const snapshot = store.snapshot(bySession.keys());
		await removeFromSessions(bySession);

		toast(
			`Deleted ${items.length} tab(s)`,
			snapshot.length > 0 ? () => saveSessions(snapshot) : undefined,
		);
		clear();
	}

	async function moveTo(targetSessionId: string) {
		showMoveMenu.value = false;
		const items = selection.items();
		if (items.length === 0) return;
		const newTabs = asTabItems();

		if (targetSessionId === "new") {
			const newSession: Session = {
				id:
					typeof crypto !== "undefined" && crypto.randomUUID
						? crypto.randomUUID()
						: Date.now().toString(),
				title: `Batch Session (${new Date().toLocaleDateString()})`,
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: newTabs,
				tags: [],
			};
			await saveSession(newSession);
		} else {
			const target = store.find(targetSessionId);
			if (target) {
				const existingUrls = new Set(target.tabs.map((t) => t.url));
				await updateSession(targetSessionId, {
					tabs: [
						...target.tabs,
						...newTabs.filter((t) => !existingUrls.has(t.url)),
					],
				});
			}
		}

		// Remove from source sessions in one write (live active-window tabs
		// stay open)
		const bySession = savedTabIdsBySession();
		bySession.delete(targetSessionId);
		await removeFromSessions(bySession);

		toast(`Moved ${items.length} tab(s)`);
		clear();
	}

	return {
		showMoveMenu,
		showCopyMenu,
		clear,
		openInWindow,
		copyAs,
		remove,
		moveTo,
	};
}
