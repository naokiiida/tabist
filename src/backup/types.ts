/**
 * Scheduled Google Drive backup (docs/plans/2026-11-19-per-session-storage.md
 * §16). The service worker is ephemeral, so the outcome of the last run
 * lives in chrome.storage.local under BACKUP_STATE_KEY.
 */

export const BACKUP_STATE_KEY = "tabist:backup";
export const BACKUP_ALARM = "tabist_backup_alarm";
export const BACKUP_LOCK = "tabist:backup";

export const MIN_GENERATIONS = 1;
export const MAX_GENERATIONS = 30;
export const DEFAULT_GENERATIONS = 3;

export type BackupErrorKind = "auth_required" | "network" | "api";

export class BackupError extends Error {
	constructor(
		readonly kind: BackupErrorKind,
		message: string,
	) {
		super(message);
		this.name = "BackupError";
	}
}

export interface BackupState {
	/** When the last run finished, whatever its outcome */
	lastRunAt: number;
	ok: boolean;
	/** The run had nothing new to send (ok is true) */
	skipped?: boolean;
	lastSuccessAt?: number;
	/** SHA-256 of the JSON last uploaded, to skip an unchanged snapshot */
	lastHash?: string;
	/** Backups in Drive after the last successful run */
	files?: number;
	error?: BackupErrorKind;
	message?: string;
}

export function clampGenerations(value: unknown): number {
	const n = typeof value === "number" ? Math.trunc(value) : Number.NaN;
	if (!Number.isFinite(n)) return DEFAULT_GENERATIONS;
	return Math.min(MAX_GENERATIONS, Math.max(MIN_GENERATIONS, n));
}

/** The failure of `state`, worded for the Options page and the toast. */
export function describeBackupFailure(state: BackupState): string {
	if (state.error === "auth_required") {
		return "Google Drive backup needs you to sign in again. Open Options → Backup to reconnect.";
	}
	const detail = state.message ? `: ${state.message}` : "";
	return state.error === "network"
		? `Google Drive backup failed, couldn't reach Google${detail}`
		: `Google Drive backup failed${detail}`;
}

/** The last run of `state`, worded for the Options page. */
export function describeBackupState(state: BackupState): string {
	if (!state.ok) return describeBackupFailure(state);
	const last = state.lastSuccessAt
		? `last backup ${new Date(state.lastSuccessAt).toLocaleString()}`
		: "no backup yet";
	return state.skipped
		? `No changes since the last backup (${last}).`
		: `Backed up ${new Date(state.lastRunAt).toLocaleString()}, ${state.files ?? 1} kept in Drive.`;
}
