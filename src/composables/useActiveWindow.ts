import { onScopeDispose, type Ref, shallowRef } from "vue";

/**
 * The index tab itself: whether it is pinned, and pinning it. The tabs of
 * the windows live in `useOpenWindows`; this follows only the index tab's
 * own `pinned` changes, so a page load elsewhere costs nothing here.
 */
export function useActiveWindow() {
	const isCurrentTabPinned = shallowRef(true);
	let ownTabId: number | undefined;

	async function checkTabPinned() {
		if (typeof chrome === "undefined" || !chrome.tabs?.getCurrent) return;
		const tab = await chrome.tabs.getCurrent();
		ownTabId = tab?.id;
		if (tab) isCurrentTabPinned.value = !!tab.pinned;
	}

	/** Pins the index tab; resolves once Chrome has applied it. */
	async function pinCurrentTab(): Promise<void> {
		if (typeof chrome === "undefined" || !chrome.tabs?.getCurrent) return;
		const tab = await chrome.tabs.getCurrent();
		if (!tab?.id) return;
		const updatedTab = await chrome.tabs.update(tab.id, { pinned: true });
		isCurrentTabPinned.value = updatedTab ? !!updatedTab.pinned : true;
	}

	function onUpdated(tabId: number, changeInfo: chrome.tabs.OnUpdatedInfo) {
		if (typeof changeInfo.pinned === "undefined") return;
		if (tabId === ownTabId) isCurrentTabPinned.value = changeInfo.pinned;
		else if (ownTabId === undefined) checkTabPinned().catch(() => {});
	}

	if (typeof chrome !== "undefined" && chrome.tabs?.onUpdated) {
		checkTabPinned().catch(() => {});
		chrome.tabs.onUpdated.addListener(onUpdated);
		onScopeDispose(() => chrome.tabs.onUpdated.removeListener(onUpdated));
	}

	return {
		isCurrentTabPinned: isCurrentTabPinned as Readonly<Ref<boolean>>,
		pinCurrentTab,
	};
}
