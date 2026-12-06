import { onScopeDispose, reactive } from "vue";
import {
	LEGACY_OPENED_URLS_KEY,
	OPENED_TABS_KEY,
	type OpenedTabs,
	openedTabKey,
	pruneOpenedTabs,
	startOfLocalDay,
} from "../../utils/opened";

export interface OpenedMarks {
	/**
	 * Opened rows by `openedTabKey`. A reactive Map edited in place: cards
	 * look keys up with has(), so opening one row re-renders only that row's
	 * card instead of every card.
	 */
	tabs: ReadonlyMap<string, number>;
	/**
	 * Reads the stored marks, then follows changes from other pages and
	 * expires the marks at local midnight.
	 */
	load(): Promise<void>;
	/** Marks a saved row as opened now and stores it. */
	mark(sessionId: string, tabId: string): void;
}

/**
 * Rows opened from the index today, marked so you keep your place.
 * Kept in chrome.storage.session so a discarded/reloaded index tab
 * remembers; marks expire at local midnight and are cleared by the nightly
 * sleep.
 */
export function useOpenedMarks(): OpenedMarks {
	const tabs = reactive(new Map<string, number>());
	// One timer armed for the next local midnight, so an index tab left open
	// past midnight un-dims without any polling
	let midnightTimer: ReturnType<typeof setTimeout> | undefined;
	let following = false;

	function setTabs(next: OpenedTabs) {
		for (const key of [...tabs.keys()]) {
			if (!(key in next)) tabs.delete(key);
		}
		for (const [key, at] of Object.entries(next)) {
			if (tabs.get(key) !== at) tabs.set(key, at);
		}
	}

	function persist() {
		chrome.storage?.session
			?.set({ [OPENED_TABS_KEY]: Object.fromEntries(tabs) })
			.catch(() => {});
	}

	async function read() {
		try {
			const res = await chrome.storage?.session?.get(OPENED_TABS_KEY);
			setTabs(pruneOpenedTabs(res?.[OPENED_TABS_KEY]));
			chrome.storage.session.remove(LEGACY_OPENED_URLS_KEY).catch(() => {});
		} catch {
			// storage.session unavailable: keep in-memory only
		}
	}

	function expire() {
		const pruned = pruneOpenedTabs(Object.fromEntries(tabs));
		if (Object.keys(pruned).length !== tabs.size) {
			setTabs(pruned);
			persist();
		}
		scheduleExpiry();
	}

	function scheduleExpiry() {
		clearTimeout(midnightTimer);
		const nextMidnight = new Date(startOfLocalDay());
		nextMidnight.setDate(nextMidnight.getDate() + 1);
		midnightTimer = setTimeout(
			expire,
			nextMidnight.getTime() - Date.now() + 1000,
		);
	}

	function onStorageChanged(
		changes: Record<string, chrome.storage.StorageChange>,
		areaName: string,
	) {
		if (areaName !== "session" || !(OPENED_TABS_KEY in changes)) return;
		setTabs(pruneOpenedTabs(changes[OPENED_TABS_KEY].newValue));
	}

	async function load() {
		await read();
		if (following) return;
		following = true;
		chrome.storage?.onChanged?.addListener(onStorageChanged);
		scheduleExpiry();
	}

	function mark(sessionId: string, tabId: string) {
		setTabs(pruneOpenedTabs(Object.fromEntries(tabs)));
		tabs.set(openedTabKey(sessionId, tabId), Date.now());
		persist();
	}

	onScopeDispose(() => {
		clearTimeout(midnightTimer);
		chrome.storage?.onChanged?.removeListener(onStorageChanged);
	});

	return { tabs, load, mark };
}
