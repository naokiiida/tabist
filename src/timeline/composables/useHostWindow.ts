import { onMounted, onUnmounted, type Ref, shallowRef } from "vue";

/**
 * Id of the browser window hosting the index tab, also when it holds no
 * other tab (the live tab list leaves the index tab out). Follows the index
 * tab when it is dragged to another window.
 */
export function useHostWindow(): Readonly<Ref<number | undefined>> {
	const windowId = shallowRef<number>();
	let ownTabId: number | undefined;

	function onAttached(tabId: number, info: chrome.tabs.OnAttachedInfo) {
		if (tabId === ownTabId) windowId.value = info.newWindowId;
	}

	onMounted(async () => {
		if (typeof chrome === "undefined" || !chrome.tabs?.getCurrent) return;
		chrome.tabs.onAttached?.addListener(onAttached);
		try {
			const tab = await chrome.tabs.getCurrent();
			ownTabId = tab?.id;
			windowId.value = tab?.windowId;
		} catch {
			// not in a tab (e.g. a test page); the live tabs' window stands in
		}
	});

	onUnmounted(() => {
		if (typeof chrome !== "undefined") {
			chrome.tabs?.onAttached?.removeListener(onAttached);
		}
	});

	return windowId;
}
