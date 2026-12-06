import {
	getSessions,
	getSettings,
	saveSessions,
	saveSettings,
} from "../storage/db";
import { withLock, writeLocal } from "../storage/io";
import { readPreferences, writePreferences } from "../storage/preferences";
import { getToken } from "./auth";
import type { BackupFile } from "./drive";
import {
	type BackupDeps,
	downloadDriveBackup,
	listDriveBackups,
	type RestoreDeps,
	type RestoreResult,
	restoreDriveBackup,
	runBackup,
} from "./run";
import { BACKUP_LOCK, BACKUP_STATE_KEY, type BackupState } from "./types";

export type { BackupFile, RestoreResult };

export async function readBackupState(): Promise<BackupState | undefined> {
	const stored = await chrome.storage.local.get(BACKUP_STATE_KEY);
	return stored[BACKUP_STATE_KEY] as BackupState | undefined;
}

const chromeDeps: BackupDeps = {
	getToken,
	getSessions,
	getSettings,
	getPreferences: readPreferences,
	readState: readBackupState,
	writeState: (state) => writeLocal({ [BACKUP_STATE_KEY]: state }),
	now: () => Date.now(),
};

const restoreDeps: RestoreDeps = {
	getToken,
	saveSessions,
	saveSettings,
	savePreferences: writePreferences,
};

/**
 * One backup run with the user's settings. The lock keeps the alarm and a
 * click on "Back up now" from uploading twice.
 */
export function runBackupNow(interactive = false): Promise<BackupState> {
	return withLock(BACKUP_LOCK, async () => {
		const settings = await getSettings();
		return runBackup(chromeDeps, {
			interactive,
			generations: settings.backupGenerations,
			includeSettings: settings.backupIncludeSettings,
		});
	});
}

export function listBackupsNow(interactive = false): Promise<BackupFile[]> {
	return listDriveBackups(chromeDeps, interactive);
}

export function downloadBackupNow(
	fileId: string,
	interactive = false,
): Promise<string> {
	return downloadDriveBackup(chromeDeps, fileId, interactive);
}

export function restoreBackupNow(
	fileId: string,
	options: { interactive?: boolean; restoreSettings?: boolean } = {},
): Promise<RestoreResult> {
	return withLock(BACKUP_LOCK, () =>
		restoreDriveBackup(restoreDeps, fileId, {
			interactive: options.interactive ?? false,
			restoreSettings: options.restoreSettings,
		}),
	);
}
