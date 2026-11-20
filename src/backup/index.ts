import { getSessions, getSettings } from "../storage/db";
import { withLock, writeLocal } from "../storage/io";
import { getToken } from "./auth";
import { type BackupDeps, runBackup } from "./run";
import { BACKUP_LOCK, BACKUP_STATE_KEY, type BackupState } from "./types";

export async function readBackupState(): Promise<BackupState | undefined> {
	const stored = await chrome.storage.local.get(BACKUP_STATE_KEY);
	return stored[BACKUP_STATE_KEY] as BackupState | undefined;
}

const chromeDeps: BackupDeps = {
	getToken,
	getSessions,
	readState: readBackupState,
	writeState: (state) => writeLocal({ [BACKUP_STATE_KEY]: state }),
	now: () => Date.now(),
};

/**
 * One backup run with the user's settings. The lock keeps the alarm and a
 * click on "Back up now" from uploading twice.
 */
export function runBackupNow(interactive = false): Promise<BackupState> {
	return withLock(BACKUP_LOCK, async () =>
		runBackup(chromeDeps, {
			interactive,
			generations: (await getSettings()).backupGenerations,
		}),
	);
}
