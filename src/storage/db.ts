import { DEFAULT_SETTINGS, type Settings } from "../types/session";
import { writeLocal } from "./io";
import { SETTINGS_KEY } from "./keys";

/**
 * Public storage facade. Sessions live one per key (schema v2, see
 * keys.ts); the implementation is split into sessions.ts (reads and
 * writes), migrate.ts (v1 → v2 migration, rollback re-merge, repair) and
 * io.ts (writes that report failures, Web Locks).
 */

export {
	applySessionsChange,
	type SessionsChange,
} from "./changes";
export { onStorageWriteError } from "./io";
export {
	ensureMigrated,
	exportLegacySnapshot,
	type RepairResult,
	repairIndex,
} from "./migrate";
export {
	deleteSession,
	deleteSessions,
	editSessions,
	followSessions,
	getSession,
	getSessions,
	prefetchSessions,
	type SessionPatch,
	type SessionsFollower,
	saveSession,
	saveSessions,
	sessionsPrefetchRequested,
	subscribeToSessionChanges,
	takeSessions,
	updateSession,
	updateSessions,
} from "./sessions";

export async function getSettings(): Promise<Settings> {
	try {
		const result = await chrome.storage.local.get(SETTINGS_KEY);
		return { ...DEFAULT_SETTINGS, ...(result[SETTINGS_KEY] || {}) };
	} catch (err) {
		console.error("Failed to load settings:", err);
		return { ...DEFAULT_SETTINGS };
	}
}

export async function saveSettings(
	settings: Partial<Settings>,
): Promise<Settings> {
	const current = await getSettings();
	const updated = { ...current, ...settings };
	await writeLocal({ [SETTINGS_KEY]: updated });
	return updated;
}
