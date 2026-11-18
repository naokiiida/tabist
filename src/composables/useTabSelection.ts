import { reactive, type ShallowRef } from "vue";
import type { SelectedTabRef, Session } from "../types/session";

/** Session id used for tabs of the live active window */
export const ACTIVE_SESSION_ID = "active";

/**
 * Multi-tab selection across saved sessions and the active window.
 *
 * `selected` is keyed by `${sessionId}:${tabId}`; `selectedTabIds` mirrors
 * it by tab id for the cards. Both are reactive collections mutated in place,
 * so toggling one tab only re-renders rows that read that key instead of
 * every card on the page.
 */
export function useTabSelection(
	sessions: ShallowRef<Session[]>,
	activeWindowTabs: ShallowRef<chrome.tabs.Tab[]>,
) {
	const selected = reactive(new Map<string, SelectedTabRef>());
	const selectedTabIds = reactive(new Set<string>());
	// How many selected keys share a tab id (ids can repeat across sessions)
	const tabIdRefs = new Map<string, number>();

	const keyOf = (sessionId: string, tabId: string) => `${sessionId}:${tabId}`;

	function add(ref: SelectedTabRef) {
		const key = keyOf(ref.sessionId, ref.tabId);
		if (!selected.has(key)) {
			tabIdRefs.set(ref.tabId, (tabIdRefs.get(ref.tabId) ?? 0) + 1);
			selectedTabIds.add(ref.tabId);
		}
		selected.set(key, ref);
	}

	function remove(sessionId: string, tabId: string) {
		if (!selected.delete(keyOf(sessionId, tabId))) return;
		const n = (tabIdRefs.get(tabId) ?? 1) - 1;
		if (n > 0) {
			tabIdRefs.set(tabId, n);
		} else {
			tabIdRefs.delete(tabId);
			selectedTabIds.delete(tabId);
		}
	}

	const savedRef = (sessionId: string, t: Session["tabs"][number]) => ({
		sessionId,
		tabId: t.id,
		url: t.url,
		title: t.title || t.url,
	});

	function toggle(sessionId: string, tabId: string) {
		if (selected.has(keyOf(sessionId, tabId))) {
			remove(sessionId, tabId);
			return;
		}
		if (sessionId === ACTIVE_SESSION_ID) {
			const tab = activeWindowTabs.value.find((t) => String(t.id) === tabId);
			if (tab?.url) {
				add({
					sessionId,
					tabId,
					url: tab.url,
					title: tab.title || tab.url,
					activeWindowTabId: Number(tabId),
				});
			}
		} else {
			const tab = sessions.value
				.find((s) => s.id === sessionId)
				?.tabs.find((t) => t.id === tabId);
			if (tab?.url) add(savedRef(sessionId, tab));
		}
	}

	/** Shift-click: select from the last selected tab in the session to `targetIndex` */
	function selectRange(sessionId: string, targetIndex: number) {
		const session = sessions.value.find((s) => s.id === sessionId);
		if (!session) return;
		let lastIndex = -1;
		session.tabs.forEach((t, idx) => {
			if (selected.has(keyOf(sessionId, t.id))) lastIndex = idx;
		});
		if (lastIndex === -1) lastIndex = 0;
		const start = Math.min(lastIndex, targetIndex);
		const end = Math.max(lastIndex, targetIndex);
		for (let i = start; i <= end; i++) {
			add(savedRef(sessionId, session.tabs[i]));
		}
	}

	function toggleSession(sessionId: string) {
		const session = sessions.value.find((s) => s.id === sessionId);
		if (!session) return;
		const allSelected = session.tabs.every((t) =>
			selected.has(keyOf(sessionId, t.id)),
		);
		for (const t of session.tabs) {
			if (allSelected) remove(sessionId, t.id);
			else add(savedRef(sessionId, t));
		}
	}

	function isSelected(sessionId: string, tabId: string | number) {
		return selected.has(keyOf(sessionId, String(tabId)));
	}

	function items(): SelectedTabRef[] {
		return Array.from(selected.values());
	}

	function clear() {
		selected.clear();
		selectedTabIds.clear();
		tabIdRefs.clear();
	}

	return {
		selected,
		selectedTabIds,
		toggle,
		selectRange,
		toggleSession,
		isSelected,
		items,
		clear,
	};
}
