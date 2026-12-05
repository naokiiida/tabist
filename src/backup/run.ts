import type { Session, Settings } from "../types/session";
import { parseImportData } from "../utils/importer";
import {
	type BackupFile,
	backupFileName,
	downloadBackup,
	listBackups,
	pruneBackups,
	uploadBackup,
} from "./drive";
import { BackupError, type BackupState, clampGenerations } from "./types";

/** Everything runBackup touches outside this module, so tests can fake it. */
export interface BackupDeps {
	getToken(interactive: boolean): Promise<string>;
	getSessions(): Promise<Session[]>;
	getSettings?: () => Promise<Settings>;
	readState(): Promise<BackupState | undefined>;
	writeState(state: BackupState): Promise<void>;
	now(): number;
}

export interface BackupOptions {
	interactive: boolean;
	generations: number;
	includeSettings?: boolean;
}

export interface RestoreDeps {
	getToken(interactive: boolean): Promise<string>;
	saveSessions(sessions: Session[]): Promise<void>;
	saveSettings(settings: Partial<Settings>): Promise<Settings>;
}

export interface RestoreResult {
	sessionCount: number;
	settingsRestored: boolean;
}

async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(text),
	);
	return Array.from(new Uint8Array(digest), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
}

function failure(err: unknown): Pick<BackupState, "error" | "message"> {
	if (err instanceof BackupError) {
		return { error: err.kind, message: err.message };
	}
	return {
		error: "api",
		message: err instanceof Error ? err.message : String(err),
	};
}

/**
 * Uploads every session as JSON, the same text as Options → Export, to
 * Drive and keeps the newest `generations` backups. Nothing is sent, and
 * so no token is needed, when the sessions match the last upload. The
 * outcome is saved through deps.writeState and returned.
 */
export async function runBackup(
	deps: BackupDeps,
	options: BackupOptions,
): Promise<BackupState> {
	const previous = await deps.readState();
	const carried = {
		lastSuccessAt: previous?.lastSuccessAt,
		lastHash: previous?.lastHash,
		files: previous?.files,
	};
	let state: BackupState;
	try {
		const sessions = await deps.getSessions();
		const settings =
			options.includeSettings && deps.getSettings
				? await deps.getSettings()
				: undefined;
		const payload = settings
			? { version: 1 as const, sessions, settings }
			: sessions;
		const json = JSON.stringify(payload, null, 2);
		const hash = await sha256Hex(json);
		// An empty snapshot would push real backups out of the generations
		if (sessions.length === 0 || hash === previous?.lastHash) {
			state = { ...carried, lastRunAt: deps.now(), ok: true, skipped: true };
		} else {
			const token = await deps.getToken(options.interactive);
			const file = await uploadBackup(
				token,
				backupFileName(new Date(deps.now())),
				json,
			);
			// Uploaded: later runs compare against it even if pruning fails
			carried.lastHash = hash;
			carried.lastSuccessAt = deps.now();
			const files = await pruneBackups(
				token,
				clampGenerations(options.generations),
				file,
			);
			state = {
				lastRunAt: deps.now(),
				ok: true,
				lastSuccessAt: carried.lastSuccessAt,
				lastHash: hash,
				files,
			};
		}
	} catch (err) {
		state = { ...carried, lastRunAt: deps.now(), ok: false, ...failure(err) };
	}
	await deps.writeState(state);
	return state;
}

/** Lists Tabist backup files in Drive's appDataFolder, newest first. */
export async function listDriveBackups(
	deps: Pick<BackupDeps, "getToken">,
	interactive: boolean,
): Promise<BackupFile[]> {
	const token = await deps.getToken(interactive);
	return listBackups(token);
}

/** Downloads the raw JSON text of a backup file from Drive. */
export async function downloadDriveBackup(
	deps: Pick<BackupDeps, "getToken">,
	fileId: string,
	interactive: boolean,
): Promise<string> {
	const token = await deps.getToken(interactive);
	return downloadBackup(token, fileId);
}

/**
 * Downloads a backup from Drive, parses it (supporting both session-only
 * Session[] backups and v1 bundles with settings), and writes sessions
 * (plus settings when present and enabled) into local storage.
 */
export async function restoreDriveBackup(
	deps: RestoreDeps,
	fileId: string,
	options: { interactive: boolean; restoreSettings?: boolean },
): Promise<RestoreResult> {
	const token = await deps.getToken(options.interactive);
	const json = await downloadBackup(token, fileId);
	const parsed = parseImportData(json);
	await deps.saveSessions(parsed.sessions);
	let settingsRestored = false;
	if (options.restoreSettings !== false && parsed.settings) {
		await deps.saveSettings(parsed.settings);
		settingsRestored = true;
	}
	return {
		sessionCount: parsed.sessions.length,
		settingsRestored,
	};
}
