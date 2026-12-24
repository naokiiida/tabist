import type { useActiveWindow } from "../../composables/useActiveWindow";
import { t, tn } from "../../i18n";
import { describeWriteError } from "../../utils/errors";
import { type ResponseFor, sendAction } from "../../utils/runtime";
import type { Toast } from "../context/toast";

interface WindowCommandDeps {
	/** Re-reads one window's tabs (the open windows list) */
	refreshWindow: (windowId: number) => Promise<void>;
	indexTab: Pick<ReturnType<typeof useActiveWindow>, "pinCurrentTab">;
	toast: Pick<Toast, "trigger" | "error">;
}

/**
 * Commands on the open browser windows (each live window section) and on
 * the index tab (the rail's pin button), reported through the toast.
 * `windowId` names the window acted on; without it the service worker picks
 * the last focused one and new tabs open in the index tab's window. Each
 * command re-reads the window where it changes its tabs (tab events do too,
 * debounced; this shows the result without waiting for them).
 */
export function useWindowCommands({
	refreshWindow,
	indexTab,
	toast,
}: WindowCommandDeps) {
	const hasRuntime = () =>
		typeof chrome !== "undefined" && !!chrome.runtime?.sendMessage;
	const refresh = (windowId?: number) =>
		windowId === undefined ? Promise.resolve() : refreshWindow(windowId);

	/** Reports a save or sleep reply. */
	function reportSaved(
		res: ResponseFor<"save_window" | "sleep_window"> | undefined,
		done: string,
		windowId?: number,
	) {
		if (res?.success) {
			toast.trigger(done);
			refresh(windowId);
		} else if (res?.error) {
			toast.error(describeWriteError(res.error));
		}
	}

	/** Saves the window's tabs as a session. */
	function saveWindow(windowId?: number) {
		if (!hasRuntime()) return;
		sendAction({ action: "save_window", windowId }).then((res) =>
			reportSaved(
				res,
				res?.repeated
					? t("common_windowAlreadySaved")
					: t("timeline_windowSaved"),
				windowId,
			),
		);
	}

	/** Saves the window, closes its tabs and starts fresh. */
	function sleepWindow(windowId?: number) {
		if (!hasRuntime()) return;
		sendAction({ action: "sleep_window", windowId }).then((res) =>
			reportSaved(res, t("common_windowArchived"), windowId),
		);
	}

	/** Frees the memory of the window's background tabs. */
	function discardTabs(windowId?: number) {
		if (!hasRuntime()) return;
		const report = (res: ResponseFor<"discard_tabs"> | undefined) =>
			toast.trigger(tn("timeline_reclaimed", res?.count ?? 0));
		// A worker that fails to answer still reports (zero tabs)
		sendAction({ action: "discard_tabs", windowId }).then(report, () =>
			report(undefined),
		);
	}

	/** Keeps the index tab open as a pinned tab. */
	async function pinIndexTab() {
		await indexTab.pinCurrentTab();
		toast.trigger(t("timeline_indexTabPinned"));
	}

	/**
	 * Switches to a live tab, and to its window when that is another one
	 * (activating a tab alone leaves its window behind the current one).
	 */
	function activateTab(tabId?: number, windowId?: number) {
		if (typeof chrome === "undefined" || !chrome.tabs?.update || !tabId) {
			return;
		}
		chrome.tabs.update(tabId, { active: true });
		if (windowId !== undefined && chrome.windows?.update) {
			chrome.windows.update(windowId, { focused: true }).catch(() => {});
		}
	}

	function closeTab(tabId?: number, windowId?: number) {
		if (typeof chrome !== "undefined" && chrome.tabs?.remove && tabId) {
			chrome.tabs.remove(tabId).then(() => refresh(windowId));
		}
	}

	/** Moves a live tab to a new window of its own. */
	async function detachTab(tabId?: number, windowId?: number) {
		if (!tabId) return;
		if (typeof chrome !== "undefined" && chrome.windows?.create) {
			try {
				await chrome.windows.create({ tabId });
				await refresh(windowId);
			} catch (err) {
				console.error("Failed to detach tab to new window:", err);
			}
		}
	}

	/** Opens `url` as the window's active tab (a row dropped on the window). */
	async function openUrl(url: string, windowId?: number) {
		try {
			if (typeof chrome !== "undefined" && chrome.tabs?.create) {
				await chrome.tabs.create({ url, active: true, windowId });
				await refresh(windowId);
			} else {
				window.open(url, "_blank");
			}
		} catch {
			// ignore a URL Chrome refuses
		}
	}

	return {
		saveWindow,
		sleepWindow,
		discardTabs,
		pinIndexTab,
		activateTab,
		closeTab,
		detachTab,
		openUrl,
	};
}
