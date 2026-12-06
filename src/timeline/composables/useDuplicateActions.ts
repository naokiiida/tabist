import { type ShallowRef, shallowRef } from "vue";
import { useFlashMessage } from "../../composables/useFlashMessage";
import { updateSession, updateSessions } from "../../storage/db";
import type { Session } from "../../types/session";
import {
	type DuplicateGroup,
	planCloseDuplicateTabs,
	planSessionDedup,
} from "../../utils/duplicates";

export interface DuplicateActionSources {
	/** The duplicate scan the bulk "close open tabs" action works from */
	groups: () => readonly DuplicateGroup[];
	sessions: () => readonly Session[];
	/** Open tabs were closed: re-read the live window */
	onActiveChanged(): void;
	/** Saved sessions were written: re-read them */
	onSessionsChanged(): void;
}

export interface DuplicateActions {
	/** True while a bulk action runs; a second one is ignored meanwhile */
	isProcessing: Readonly<ShallowRef<boolean>>;
	/** Outcome of the last bulk action, shown for a few seconds; "" when none */
	message: Readonly<ShallowRef<string>>;
	/** Closes the extra open tabs of every duplicated URL, keeping one each. */
	closeDuplicateOpenTabs(): Promise<void>;
	/** Removes repeated URLs inside each saved session, in one write. */
	removeDuplicatesFromSessions(): Promise<void>;
	/** Closes one open tab. */
	closeOpenTab(tabId?: number): Promise<void>;
	/** Removes one tab from one saved session. */
	removeSessionTab(sessionId?: string, tabId?: string): Promise<void>;
}

const MESSAGE_MS = 3000;

function plural(n: number, word: string): string {
	return `${n} ${word}${n > 1 ? "s" : ""}`;
}

/**
 * The Deduplication Tool's writes: bulk and single-item removal of
 * duplicate open tabs and saved-session tabs, with a status message.
 */
export function useDuplicateActions(
	sources: DuplicateActionSources,
): DuplicateActions {
	const isProcessing = shallowRef(false);
	const flash = useFlashMessage(MESSAGE_MS);

	async function runExclusive(action: () => Promise<void>) {
		if (isProcessing.value) return;
		isProcessing.value = true;
		try {
			await action();
		} finally {
			isProcessing.value = false;
		}
	}

	function closeDuplicateOpenTabs() {
		return runExclusive(async () => {
			try {
				const tabIdsToRemove = planCloseDuplicateTabs(sources.groups());
				if (tabIdsToRemove.length > 0) {
					if (typeof chrome !== "undefined" && chrome.tabs?.remove) {
						await chrome.tabs.remove(tabIdsToRemove);
					}
					flash.show(
						`Closed ${plural(tabIdsToRemove.length, "duplicate open tab")}`,
					);
					sources.onActiveChanged();
				} else {
					flash.show("No duplicate open tabs to close");
				}
			} catch (err) {
				console.error("Failed to close duplicate open tabs:", err);
				flash.show("Error closing duplicate tabs");
			}
		});
	}

	function removeDuplicatesFromSessions() {
		return runExclusive(async () => {
			try {
				const { patches, removedCount } = planSessionDedup(sources.sessions());
				// Every deduplicated session in one write; each keeps the first
				// tab of every URL, so none ends up empty
				await updateSessions(patches);
				if (patches.size > 0) {
					flash.show(
						`Removed ${plural(removedCount, "duplicate tab")} across ${plural(patches.size, "session")}`,
					);
					sources.onSessionsChanged();
				} else {
					flash.show("No duplicate tabs found within sessions");
				}
			} catch (err) {
				console.error("Failed to remove duplicates from sessions:", err);
				flash.show("Error removing duplicate session tabs");
			}
		});
	}

	async function closeOpenTab(tabId?: number) {
		if (!tabId) return;
		try {
			if (typeof chrome !== "undefined" && chrome.tabs?.remove) {
				await chrome.tabs.remove(tabId);
			}
			sources.onActiveChanged();
		} catch (err) {
			console.error("Failed to close tab:", err);
		}
	}

	async function removeSessionTab(sessionId?: string, tabId?: string) {
		if (!sessionId || !tabId) return;
		try {
			const session = sources.sessions().find((s) => s.id === sessionId);
			if (session) {
				const updatedTabs = session.tabs.filter((t) => t.id !== tabId);
				await updateSession(sessionId, { tabs: updatedTabs });
				sources.onSessionsChanged();
			}
		} catch (err) {
			console.error("Failed to remove session tab:", err);
		}
	}

	return {
		isProcessing,
		message: flash.message,
		closeDuplicateOpenTabs,
		removeDuplicatesFromSessions,
		closeOpenTab,
		removeSessionTab,
	};
}
