import { onMounted, onUnmounted, ref, shallowRef } from "vue";
import { deepEqual } from "../utils/sessions";

// Coalesces bursts (a page load fires several onUpdated events)
const REFRESH_DELAY_MS = 100;

/**
 * Tabs of the window hosting the index tab, kept current from `chrome.tabs`
 * events instead of polling, so an idle index costs no CPU. The list keeps
 * its identity while nothing visible changed, so dependants don't recompute.
 */
export function useActiveWindow() {
	const tabs = shallowRef<chrome.tabs.Tab[]>([]);
	const isCurrentTabPinned = ref(true);
	let timer: ReturnType<typeof setTimeout> | null = null;

	async function refresh() {
		if (typeof chrome === "undefined" || !chrome.tabs?.query) return;
		try {
			const all = await chrome.tabs.query({ currentWindow: true });
			const next = all.filter(
				(t) => t.url && !t.url.includes(chrome.runtime?.id || "---"),
			);
			if (!deepEqual(next, tabs.value)) tabs.value = next;
		} catch {
			// fallback
		}
	}

	function scheduleRefresh() {
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			timer = null;
			refresh();
		}, REFRESH_DELAY_MS);
	}

	function checkTabPinned() {
		if (typeof chrome !== "undefined" && chrome.tabs?.getCurrent) {
			chrome.tabs.getCurrent((tab) => {
				if (tab) isCurrentTabPinned.value = !!tab.pinned;
			});
		}
	}

	/** Pins the index tab; resolves once Chrome has applied it. */
	function pinCurrentTab(): Promise<void> {
		return new Promise((resolve) => {
			if (typeof chrome === "undefined" || !chrome.tabs?.getCurrent) return;
			chrome.tabs.getCurrent((tab) => {
				if (!tab?.id) return;
				chrome.tabs.update(tab.id, { pinned: true }, (updatedTab) => {
					isCurrentTabPinned.value = updatedTab ? !!updatedTab.pinned : true;
					resolve();
				});
			});
		});
	}

	function onUpdated(_tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) {
		if (typeof changeInfo.pinned !== "undefined") checkTabPinned();
		scheduleRefresh();
	}

	// Every event that can change which tabs the window shows, or their order
	const structuralEvents = (): chrome.events.Event<() => void>[] =>
		typeof chrome !== "undefined" && chrome.tabs?.onCreated
			? [
					chrome.tabs.onCreated,
					chrome.tabs.onRemoved,
					chrome.tabs.onMoved,
					chrome.tabs.onActivated,
					chrome.tabs.onAttached,
					chrome.tabs.onDetached,
					chrome.tabs.onReplaced,
				]
			: [];

	onMounted(() => {
		checkTabPinned();
		for (const e of structuralEvents()) e.addListener(scheduleRefresh);
		if (typeof chrome !== "undefined") {
			chrome.tabs?.onUpdated?.addListener(onUpdated);
		}
	});

	onUnmounted(() => {
		if (timer) clearTimeout(timer);
		for (const e of structuralEvents()) e.removeListener(scheduleRefresh);
		if (typeof chrome !== "undefined") {
			chrome.tabs?.onUpdated?.removeListener(onUpdated);
		}
	});

	return { tabs, isCurrentTabPinned, refresh, pinCurrentTab };
}
