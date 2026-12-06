import type { useActiveWindow } from "../../composables/useActiveWindow";
import { describeWriteError } from "../../utils/errors";
import { type ResponseFor, sendAction } from "../../utils/runtime";
import type { Toast } from "../context/toast";

interface WindowCommandDeps {
	activeWindow: Pick<
		ReturnType<typeof useActiveWindow>,
		"refresh" | "pinCurrentTab"
	>;
	toast: Pick<Toast, "trigger" | "error">;
}

/**
 * Commands on the browser window hosting the index tab (the live window
 * section and the rail's pin button), reported through the toast. Each one
 * refreshes the live tab list where it changes it.
 */
export function useWindowCommands({ activeWindow, toast }: WindowCommandDeps) {
	const { refresh } = activeWindow;
	const hasRuntime = () =>
		typeof chrome !== "undefined" && !!chrome.runtime?.sendMessage;

	/** Reports a save or sleep reply. */
	function reportSaved(
		res: ResponseFor<"save_window" | "sleep_window"> | undefined,
		done: string,
	) {
		if (res?.success) {
			toast.trigger(done);
			refresh();
		} else if (res?.error) {
			toast.error(describeWriteError(res.error));
		}
	}

	/** Saves the window's tabs as a session. */
	function saveWindow() {
		if (!hasRuntime()) return;
		sendAction({ action: "save_window" }).then((res) =>
			reportSaved(res, "Window saved successfully!"),
		);
	}

	/** Saves the window, closes its tabs and starts fresh. */
	function sleepWindow() {
		if (!hasRuntime()) return;
		sendAction({ action: "sleep_window" }).then((res) =>
			reportSaved(res, "Window archived (sleeping)!"),
		);
	}

	/** Frees the memory of background tabs. */
	function discardTabs() {
		if (!hasRuntime()) return;
		const report = (res: ResponseFor<"discard_tabs"> | undefined) =>
			toast.trigger(
				`⚡ Reclaimed memory from ${res?.count ?? 0} inactive tab(s)!`,
			);
		// A worker that fails to answer still reports (zero tabs)
		sendAction({ action: "discard_tabs" }).then(report, () =>
			report(undefined),
		);
	}

	/** Keeps the index tab open as a pinned tab. */
	async function pinIndexTab() {
		await activeWindow.pinCurrentTab();
		toast.trigger("Tabist Timeline pinned as your permanent index tab!");
	}

	/** Switches to a live tab. */
	function activateTab(tabId?: number) {
		if (typeof chrome !== "undefined" && chrome.tabs?.update && tabId) {
			chrome.tabs.update(tabId, { active: true });
		}
	}

	function closeTab(tabId?: number) {
		if (typeof chrome !== "undefined" && chrome.tabs?.remove && tabId) {
			chrome.tabs.remove(tabId).then(refresh);
		}
	}

	/** Moves a live tab to a new window of its own. */
	async function detachTab(tabId?: number) {
		if (!tabId) return;
		if (typeof chrome !== "undefined" && chrome.windows?.create) {
			try {
				await chrome.windows.create({ tabId });
				await refresh();
			} catch (err) {
				console.error("Failed to detach tab to new window:", err);
			}
		}
	}

	/** Opens `url` as the window's active tab (a row dropped on the window). */
	async function openUrl(url: string) {
		try {
			if (typeof chrome !== "undefined" && chrome.tabs?.create) {
				await chrome.tabs.create({ url, active: true });
				await refresh();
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
