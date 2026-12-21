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

/**
 * The tail of this page's settings write queue. A save reads, merges and
 * writes with awaits in between, so two overlapping saves of different keys
 * would both merge into the same stored object and the later write would put
 * back the value the earlier one replaced. Chaining them makes each save read
 * what the previous one stored. This orders writes within one page (or the
 * service worker) only.
 */
let settingsWrites: Promise<unknown> = Promise.resolve();

export function saveSettings(settings: Partial<Settings>): Promise<Settings> {
	const write = settingsWrites.then(async () => {
		// Read without getSettings' fallback: a failed read must fail the
		// save, not write the defaults over every stored setting
		const result = await chrome.storage.local.get(SETTINGS_KEY);
		const updated: Settings = {
			...DEFAULT_SETTINGS,
			...(result[SETTINGS_KEY] || {}),
			...settings,
		};
		await writeLocal({ [SETTINGS_KEY]: updated });
		return updated;
	});
	settingsWrites = write.catch(() => {});
	return write;
}
