import { onMounted, onScopeDispose, type Ref, watch } from "vue";
import {
	BACKUP_STATE_KEY,
	type BackupState,
	describeBackupFailure,
} from "../../backup/types";
import { onStorageWriteError } from "../../storage/db";
import { describeReadError, describeWriteError } from "../../utils/errors";
import type { Toast } from "../context/toast";

/**
 * Failures that would otherwise only reach the console, shown as error
 * toasts: writes from this page (stars, notes, renames, deletes, imports),
 * a failed sessions read, and a scheduled Drive backup that failed while
 * the page was open.
 */
export function useStorageErrorToasts(
	loadError: Readonly<Ref<unknown>>,
	toast: Pick<Toast, "error">,
): void {
	const stopWriteErrors = onStorageWriteError((err) =>
		toast.error(describeWriteError(err)),
	);

	watch(loadError, (err) => {
		if (err) toast.error(describeReadError(err));
	});

	function onBackupStateChanged(
		changes: Record<string, chrome.storage.StorageChange>,
		areaName: string,
	) {
		if (areaName !== "local" || !(BACKUP_STATE_KEY in changes)) return;
		const state = changes[BACKUP_STATE_KEY].newValue as BackupState | undefined;
		if (state && !state.ok) toast.error(describeBackupFailure(state));
	}

	onMounted(() => {
		chrome.storage?.onChanged?.addListener(onBackupStateChanged);
	});

	onScopeDispose(() => {
		stopWriteErrors();
		chrome.storage?.onChanged?.removeListener(onBackupStateChanged);
	});
}
