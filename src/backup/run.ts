import { type Preferences, pickPreferences } from "../storage/preferences";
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
	/**
	 * The stored UI preferences (`PREFERENCE_KEYS`), read only when the
	 * settings are included; a bundle carries them when any is stored.
	 */
	getPreferences?: () => Promise<Preferences>;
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
	/** Writes back the preferences a bundle carries (`PREFERENCE_KEYS`). */
	savePreferences?: (prefs: Preferences) => Promise<void>;
}

export interface RestoreResult {
	sessionCount: number;
	settingsRestored: boolean;
	/** Present and true when the backup's preferences were written back */
	preferencesRestored?: boolean;
}

/**
 * The backup bundle written when settings are included. `preferences` is
 * left out when none is stored, so a backup made without any is the same
 * text (and hash) as before preferences existed.
 */
interface BackupBundle {
	version: 1;
	sessions: Session[];
	settings: Settings;
	preferences?: Preferences;
}

/** The known preferences of a backup's JSON text; `{}` when it has none. */
function preferencesInBackup(json: string): Preferences {
	try {
		const data: unknown = JSON.parse(json);
		if (typeof data !== "object" || data === null || Array.isArray(data)) {
			return {};
		}
		return pickPreferences((data as { preferences?: unknown }).preferences);
	} catch {
		return {};
	}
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
		let payload: BackupBundle | Session[] = sessions;
		if (settings) {
			const preferences = pickPreferences(await deps.getPreferences?.());
			payload =
				Object.keys(preferences).length > 0
					? { version: 1, sessions, settings, preferences }
					: { version: 1, sessions, settings };
		}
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
 * (plus settings and preferences when present and enabled) into local
 * storage.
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
	const result: RestoreResult = {
		sessionCount: parsed.sessions.length,
		settingsRestored,
	};
	if (options.restoreSettings !== false && deps.savePreferences) {
		const preferences = preferencesInBackup(json);
		if (Object.keys(preferences).length > 0) {
			await deps.savePreferences(preferences);
			result.preferencesRestored = true;
		}
	}
	return result;
}
