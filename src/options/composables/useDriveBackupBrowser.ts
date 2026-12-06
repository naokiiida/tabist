import { type ShallowRef, shallowRef } from "vue";
import { getToken } from "../../backup/auth";
import type { BackupFile } from "../../backup/drive";
import type { BackupErrorKind } from "../../backup/types";
import { useThemeState } from "../../composables/useTheme";
import { getSettings } from "../../storage/db";
import { triggerJsonDownload } from "../../utils/download";
import { sendAction } from "../../utils/runtime";

export interface DriveActionStatus {
	ok: boolean;
	message: string;
}

export interface DriveBackupBrowser {
	/** The backups listed by the last `load()` */
	files: Readonly<ShallowRef<readonly BackupFile[]>>;
	/** A list has been loaded (it may be empty) */
	loaded: Readonly<ShallowRef<boolean>>;
	loading: Readonly<ShallowRef<boolean>>;
	/** The file being downloaded or restored; one at a time */
	activeFileId: Readonly<ShallowRef<string | null>>;
	/** Restore also applies the settings a backup carries */
	restoreIncludeSettings: ShallowRef<boolean>;
	/** Outcome of the last list/download/restore; null while none or running */
	status: Readonly<ShallowRef<DriveActionStatus | null>>;
	load(): Promise<void>;
	download(file: BackupFile): Promise<void>;
	/** Asks first (native confirm), then restores `file`. */
	restore(file: BackupFile): Promise<void>;
	/** Forgets the list and the last outcome (after disconnecting). */
	reset(): void;
}

function errorMessage(err: unknown): string {
	return err instanceof Error ? err.message : String(err);
}

/**
 * Browsing the backups in Google Drive: list, download one as a file,
 * restore one. Each action signs in first, in the click (`getToken(true)`
 * is its first await, as the sign-in window needs the user gesture).
 * `onAuthError` reports a failure that needs the user to sign in again.
 */
export function useDriveBackupBrowser(options: {
	onAuthError: (err: unknown) => void;
}): DriveBackupBrowser {
	const { setTheme } = useThemeState();
	const files = shallowRef<readonly BackupFile[]>([]);
	const loaded = shallowRef(false);
	const loading = shallowRef(false);
	const activeFileId = shallowRef<string | null>(null);
	const restoreIncludeSettings = shallowRef(true);
	const status = shallowRef<DriveActionStatus | null>(null);

	/** A failed reply from the service worker */
	function replyFailed(
		res: { error?: string; errorKind?: BackupErrorKind } | undefined,
		fallback: string,
	) {
		const message = res?.error || fallback;
		if (res?.errorKind === "auth_required") options.onAuthError(message);
		status.value = { ok: false, message };
	}

	/** Signing in (or the request) threw */
	function requestFailed(err: unknown) {
		const message = errorMessage(err);
		options.onAuthError(message);
		status.value = { ok: false, message };
	}

	async function load() {
		loading.value = true;
		status.value = null;
		try {
			await getToken(true);
			const res = await sendAction({ action: "list_backups" });
			if (res?.success) {
				files.value = res.files ?? [];
				loaded.value = true;
			} else {
				replyFailed(res, "Failed to load backups from Google Drive.");
			}
		} catch (err) {
			requestFailed(err);
		} finally {
			loading.value = false;
		}
	}

	async function download(file: BackupFile) {
		activeFileId.value = file.id;
		status.value = null;
		try {
			await getToken(true);
			const res = await sendAction({
				action: "download_backup",
				fileId: file.id,
			});
			if (res?.success && typeof res.json === "string") {
				triggerJsonDownload(file.name, res.json);
				status.value = { ok: true, message: `Downloaded ${file.name}.` };
			} else {
				replyFailed(res, `Failed to download ${file.name}.`);
			}
		} catch (err) {
			requestFailed(err);
		} finally {
			activeFileId.value = null;
		}
	}

	async function restore(file: BackupFile) {
		const withSettings = restoreIncludeSettings.value;
		const promptText = withSettings
			? `Restore sessions (and settings if included) from ${file.name}? Matching session IDs will be overwritten.`
			: `Restore sessions from ${file.name}? Matching session IDs will be overwritten.`;
		if (!confirm(promptText)) return;

		activeFileId.value = file.id;
		status.value = null;
		try {
			await getToken(true);
			const res = await sendAction({
				action: "restore_backup",
				fileId: file.id,
				restoreSettings: withSettings,
			});
			if (res?.success) {
				if (res.settingsRestored) {
					// The settings store follows the restored settings through
					// storage.onChanged; the theme is applied here
					const restored = await getSettings();
					await setTheme(restored.theme || "system");
				}
				const count = res.sessionCount ?? 0;
				status.value = {
					ok: true,
					message: res.settingsRestored
						? `Restored ${count} session(s) and settings from ${file.name}.`
						: `Restored ${count} session(s) from ${file.name}.`,
				};
			} else {
				replyFailed(res, `Failed to restore ${file.name}.`);
			}
		} catch (err) {
			requestFailed(err);
		} finally {
			activeFileId.value = null;
		}
	}

	function reset() {
		files.value = [];
		loaded.value = false;
		status.value = null;
	}

	return {
		files,
		loaded,
		loading,
		activeFileId,
		restoreIncludeSettings,
		status,
		load,
		download,
		restore,
		reset,
	};
}
