import { type ShallowRef, shallowRef } from "vue";
import type { Settings } from "../../types/session";
import { testKarakeepConnection } from "../../utils/karakeep";
import { sendAction } from "../../utils/runtime";

export interface KarakeepResult {
	success: boolean;
	message: string;
}

export interface KarakeepActions {
	isTesting: Readonly<ShallowRef<boolean>>;
	isSyncing: Readonly<ShallowRef<boolean>>;
	/** Outcome of the last connection test; null while none or running */
	testResult: Readonly<ShallowRef<KarakeepResult | null>>;
	/** Outcome of the last "sync all"; null while none or running */
	syncResult: Readonly<ShallowRef<KarakeepResult | null>>;
	/** Checks the instance and the root list with the current draft. */
	test(): Promise<void>;
	/** Stores the Karakeep settings, then has the service worker sync every session. */
	syncAll(): Promise<void>;
}

function errorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/**
 * The Karakeep section's two buttons: test the connection and sync every
 * session now. `settings` reads the values to test (unsaved edits
 * included); `saveSettings` stores them before a sync.
 */
export function useKarakeepActions(options: {
	settings: () => Settings;
	saveSettings: () => Promise<void>;
}): KarakeepActions {
	const isTesting = shallowRef(false);
	const isSyncing = shallowRef(false);
	const testResult = shallowRef<KarakeepResult | null>(null);
	const syncResult = shallowRef<KarakeepResult | null>(null);

	async function test() {
		isTesting.value = true;
		testResult.value = null;
		try {
			testResult.value = await testKarakeepConnection(options.settings());
		} catch (err) {
			testResult.value = { success: false, message: errorMessage(err) };
		} finally {
			isTesting.value = false;
		}
	}

	async function syncAll() {
		isSyncing.value = true;
		syncResult.value = null;
		try {
			await options.saveSettings();
			if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
				syncResult.value = {
					success: false,
					message: "Extension runtime is unavailable.",
				};
				return;
			}
			const res = await sendAction({ action: "sync_all_karakeep" });
			if (res?.success) {
				syncResult.value = {
					success: true,
					message: res.error
						? `Synced ${res.syncedTabsCount} tab(s) across ${res.syncedSessionsCount} session(s) with warnings: ${res.error}`
						: `Synced ${res.syncedTabsCount} tab(s) across ${res.syncedSessionsCount} session(s).`,
				};
			} else {
				syncResult.value = {
					success: false,
					message: res?.error || "Karakeep sync failed.",
				};
			}
		} catch (err) {
			syncResult.value = { success: false, message: errorMessage(err) };
		} finally {
			isSyncing.value = false;
		}
	}

	return { isTesting, isSyncing, testResult, syncResult, test, syncAll };
}
