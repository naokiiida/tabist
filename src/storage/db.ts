import {
	DEFAULT_SETTINGS,
	type Session,
	type Settings,
} from "../types/session";

const SESSIONS_KEY = "tabist_sessions";
const SETTINGS_KEY = "tabist_settings";

type WriteErrorListener = (err: unknown) => void;
const writeErrorListeners = new Set<WriteErrorListener>();

/**
 * Calls `listener` whenever a write from this page fails (for example
 * when storage is full). The error still reaches the caller.
 */
export function onStorageWriteError(listener: WriteErrorListener): () => void {
	writeErrorListeners.add(listener);
	return () => writeErrorListeners.delete(listener);
}

async function writeLocal(items: Record<string, unknown>): Promise<void> {
	try {
		await chrome.storage.local.set(items);
	} catch (err) {
		console.error("Failed to save to storage:", err);
		for (const listener of writeErrorListeners) listener(err);
		throw err;
	}
}

export async function getSessions(): Promise<Session[]> {
	try {
		const result = await chrome.storage.local.get(SESSIONS_KEY);
		const sessions = (result[SESSIONS_KEY] as Session[]) || [];
		// Sort by createdAt descending (newest first)
		return sessions.sort((a, b) => b.createdAt - a.createdAt);
	} catch (err) {
		console.error("Failed to load sessions:", err);
		return [];
	}
}

let prefetched: Promise<Session[]> | null = null;

/** Starts reading sessions now; the next takeSessions() gets this read. */
export function prefetchSessions(): void {
	prefetched ??= getSessions();
}

/** The prefetched read if one is pending, else a fresh one. */
export function takeSessions(): Promise<Session[]> {
	const read = prefetched ?? getSessions();
	prefetched = null;
	return read;
}

export async function saveSession(session: Session): Promise<void> {
	const sessions = await getSessions();
	const existingIndex = sessions.findIndex((s) => s.id === session.id);
	if (existingIndex >= 0) {
		sessions[existingIndex] = { ...session, updatedAt: Date.now() };
	} else {
		sessions.unshift(session);
	}
	await writeLocal({ [SESSIONS_KEY]: sessions });
}

export async function saveSessions(newSessions: Session[]): Promise<void> {
	if (newSessions.length === 0) return;
	const sessions = await getSessions();
	const sessionMap = new Map(sessions.map((s) => [s.id, s]));
	for (const s of newSessions) {
		sessionMap.set(s.id, s);
	}
	const merged = Array.from(sessionMap.values()).sort(
		(a, b) => b.createdAt - a.createdAt,
	);
	await writeLocal({ [SESSIONS_KEY]: merged });
}

export async function deleteSession(id: string): Promise<void> {
	const sessions = await getSessions();
	const filtered = sessions.filter((s) => s.id !== id);
	await writeLocal({ [SESSIONS_KEY]: filtered });
}

export async function updateSession(
	id: string,
	updater: Partial<Omit<Session, "id" | "createdAt">>,
): Promise<Session | null> {
	const sessions = await getSessions();
	const idx = sessions.findIndex((s) => s.id === id);
	if (idx === -1) return null;

	// A caller-supplied updatedAt wins, so an optimistic local copy and the
	// stored session stay identical
	const updated: Session = {
		...sessions[idx],
		updatedAt: Date.now(),
		...updater,
	};
	sessions[idx] = updated;
	await writeLocal({ [SESSIONS_KEY]: sessions });
	return updated;
}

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

export function subscribeToSessions(
	callback: (sessions: Session[]) => void,
): () => void {
	const listener = (
		changes: { [key: string]: chrome.storage.StorageChange },
		areaName: string,
	) => {
		if (areaName === "local" && changes[SESSIONS_KEY]) {
			const newSessions = (changes[SESSIONS_KEY].newValue as Session[]) || [];
			callback(newSessions.sort((a, b) => b.createdAt - a.createdAt));
		}
	};
	chrome.storage.onChanged.addListener(listener);
	return () => chrome.storage.onChanged.removeListener(listener);
}
