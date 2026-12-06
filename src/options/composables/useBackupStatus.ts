import {
	getCurrentScope,
	onScopeDispose,
	type ShallowRef,
	shallowRef,
} from "vue";
import { BACKUP_STATE_KEY, type BackupState } from "../../backup/types";

export interface BackupStatus {
	/** The last backup run (stored by the service worker, or a failure shown here) */
	state: Readonly<ShallowRef<BackupState | null>>;
	/**
	 * Shows a failure of an action on this page (signing in during a click,
	 * a Drive request) without storing it.
	 */
	fail(error: "auth_required" | "api", err: unknown): void;
	/** Forgets the last run: removes the stored state and hides it. */
	clear(): Promise<void>;
}

/**
 * The Google Drive backup state: read once, then followed through
 * `storage.onChanged` while the calling scope lives.
 */
export function useBackupStatus(): BackupStatus {
	const state = shallowRef<BackupState | null>(null);
	// Bumped by each change, so a slower first read can't undo it
	let version = 0;

	function onChanged(
		changes: Record<string, chrome.storage.StorageChange>,
		area: string,
	) {
		if (area === "local" && changes[BACKUP_STATE_KEY]) {
			version++;
			state.value =
				(changes[BACKUP_STATE_KEY].newValue as BackupState | undefined) ?? null;
		}
	}

	chrome.storage.onChanged.addListener(onChanged);
	if (getCurrentScope()) {
		onScopeDispose(() => chrome.storage.onChanged.removeListener(onChanged));
	}

	const firstRead = version;
	void chrome.storage.local.get(BACKUP_STATE_KEY).then((stored) => {
		if (firstRead === version) {
			state.value = (stored[BACKUP_STATE_KEY] as BackupState) ?? null;
		}
	});

	function fail(error: "auth_required" | "api", err: unknown) {
		version++;
		state.value = {
			lastRunAt: Date.now(),
			ok: false,
			error,
			message: err instanceof Error ? err.message : String(err),
		};
	}

	async function clear() {
		await chrome.storage.local.remove(BACKUP_STATE_KEY);
		version++;
		state.value = null;
	}

	return { state, fail, clear };
}
