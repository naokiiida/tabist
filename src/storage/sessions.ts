import type { Session } from "../types/session";
import { removeLocal, withLock, withLocks, writeLocal } from "./io";
import {
	byCreatedAtDesc,
	INDEX_KEY,
	INDEX_LOCK,
	isSession,
	isSessionListKey,
	sessionKey,
	sessionLock,
} from "./keys";
import {
	ensureMigrated,
	insertIds,
	pruneIndex,
	readIndex,
	readSessions,
} from "./migrate";

/**
 * Session reads and writes on schema v2: one key per session plus an id
 * index (docs/plans/2026-11-19-per-session-storage.md §4, §5). Every call
 * waits for ensureMigrated() first. Read-modify-writes hold Web Locks:
 * a patch locks only its session, while create / delete / import also lock
 * the index (always after the session locks).
 */

export type SessionPatch = Partial<Omit<Session, "id" | "createdAt">>;

/** Session locks for `ids`, deduplicated and sorted, then optionally the index lock. */
function locksFor(ids: Iterable<string>, index: boolean): string[] {
	const names = [...new Set(ids)].sort().map(sessionLock);
	if (index) names.push(INDEX_LOCK);
	return names;
}

let pruning = false;

/**
 * Drops index ids a read found no valid session for, once at a time. Only
 * those keys are re-read; a key holding something that is not a session is
 * left in storage (it may still be recoverable) but leaves the index, so
 * reads stop tripping over it.
 */
function schedulePrune(ids: string[]): void {
	if (pruning) return;
	pruning = true;
	pruneIndex(ids)
		.catch((err) => console.error("Failed to repair the session index:", err))
		.finally(() => {
			pruning = false;
		});
}

/**
 * All sessions, newest first: the index, then one batched get of its keys.
 * Rejects if storage can't be read, so callers can tell a failure from an
 * empty history.
 */
export async function getSessions(): Promise<Session[]> {
	await ensureMigrated();
	const ids = [...new Set(await readIndex())];
	const stored = await readSessions(ids);
	if (stored.size < ids.length)
		schedulePrune(ids.filter((id) => !stored.has(id)));
	// The index is already newest first; the stable sort only fixes drift
	return [...stored.values()].sort(byCreatedAtDesc);
}

/** One session, reading only its key. */
export async function getSession(id: string): Promise<Session | undefined> {
	await ensureMigrated();
	const key = sessionKey(id);
	const { [key]: s } = await chrome.storage.local.get(key);
	return isSession(s) ? s : undefined;
}

let prefetched: Promise<Session[]> | null = null;

/** Starts reading sessions now; the next takeSessions() gets this read. */
export function prefetchSessions(): void {
	if (prefetched) return;
	prefetched = getSessions();
	// The failure is reported to whoever takes the read, not as unhandled
	prefetched.catch(() => {});
}

/** The prefetched read if one is pending, else a fresh one. */
export function takeSessions(): Promise<Session[]> {
	const read = prefetched ?? getSessions();
	prefetched = null;
	return read;
}

/**
 * Creates `session`, or overwrites the stored one with the same id (then
 * with updatedAt set to now). Creating also adds it to the index, in the
 * same set call.
 */
export async function saveSession(session: Session): Promise<void> {
	await ensureMigrated();
	const key = sessionKey(session.id);
	await withLock(sessionLock(session.id), async () => {
		const { [key]: existing } = await chrome.storage.local.get(key);
		if (isSession(existing)) {
			await writeLocal({ [key]: { ...session, updatedAt: Date.now() } });
			return;
		}
		await withLock(INDEX_LOCK, async () => {
			const index = await readIndex();
			if (index.includes(session.id)) {
				await writeLocal({ [key]: session });
				return;
			}
			const next = await insertIds(index, [session]);
			await writeLocal({ [key]: session, [INDEX_KEY]: next });
		});
	});
}

/**
 * Writes `list` as is (import and undo), overwriting sessions with the same
 * id, and adds new ids to the index: one set call in all.
 */
export async function saveSessions(list: Session[]): Promise<void> {
	if (list.length === 0) return;
	await ensureMigrated();
	const byId = new Map(list.map((s) => [s.id, s]));
	await withLocks(locksFor(byId.keys(), true), async () => {
		const index = await readIndex();
		const inIndex = new Set(index);
		const added = [...byId.values()].filter((s) => !inIndex.has(s.id));
		const items: Record<string, unknown> = {};
		for (const [id, s] of byId) items[sessionKey(id)] = s;
		if (added.length > 0) items[INDEX_KEY] = await insertIds(index, added);
		await writeLocal(items);
	});
}

/**
 * Applies `patch` to one session, reading and writing only its key.
 * A caller-supplied updatedAt wins, so an optimistic local copy and the
 * stored session stay identical. Null if there is no such session.
 */
export async function updateSession(
	id: string,
	patch: SessionPatch,
): Promise<Session | null> {
	const updated = await updateSessions(new Map([[id, patch]]));
	return updated.get(id) ?? null;
}

/**
 * Applies several patches with one get and one set. Returns the updated
 * sessions; ids with no stored session are skipped.
 */
export async function updateSessions(
	patches: Map<string, SessionPatch>,
): Promise<Map<string, Session>> {
	const updated = new Map<string, Session>();
	if (patches.size === 0) return updated;
	await ensureMigrated();
	await withLocks(locksFor(patches.keys(), false), async () => {
		const stored = await readSessions([...patches.keys()]);
		const now = Date.now();
		const items: Record<string, unknown> = {};
		for (const [id, current] of stored) {
			const next: Session = { ...current, updatedAt: now, ...patches.get(id) };
			updated.set(id, next);
			items[sessionKey(id)] = next;
		}
		if (updated.size > 0) await writeLocal(items);
	});
	return updated;
}

export async function deleteSession(id: string): Promise<void> {
	await deleteSessions([id]);
}

/**
 * Removes sessions: the index first, then their keys, so an interruption
 * leaves at most orphan keys (restored on the next startup), never an
 * index pointing at nothing. The session locks keep a concurrent patch
 * from writing a deleted session back.
 */
export async function deleteSessions(ids: string[]): Promise<void> {
	if (ids.length === 0) return;
	await ensureMigrated();
	const gone = new Set(ids);
	await withLocks(locksFor(gone, true), async () => {
		const index = await readIndex();
		const next = index.filter((id) => !gone.has(id));
		if (next.length !== index.length) {
			await writeLocal({ [INDEX_KEY]: next });
		}
		await removeLocal([...gone].map(sessionKey));
	});
}

/**
 * Calls `callback` with all sessions whenever any of them, or the index,
 * changes. Each change re-reads through getSessions(); changes that arrive
 * during a read trigger one more read, and only the latest result is
 * delivered. A failed read goes to `onError` (the last delivered list
 * stays). Per-session propagation replaces this in PR 2.
 */
export function subscribeToSessions(
	callback: (sessions: Session[]) => void,
	onError: (err: unknown) => void = (err) =>
		console.error("Failed to load sessions:", err),
): () => void {
	let reading = false;
	let dirty = false;
	let closed = false;

	async function refresh() {
		if (reading) {
			dirty = true;
			return;
		}
		reading = true;
		try {
			do {
				dirty = false;
				try {
					const sessions = await getSessions();
					if (!closed && !dirty) callback(sessions);
				} catch (err) {
					if (!closed && !dirty) onError(err);
				}
			} while (dirty && !closed);
		} finally {
			reading = false;
		}
	}

	const listener = (
		changes: { [key: string]: chrome.storage.StorageChange },
		areaName: string,
	) => {
		if (areaName !== "local") return;
		if (Object.keys(changes).some(isSessionListKey)) void refresh();
	};
	chrome.storage.onChanged.addListener(listener);
	return () => {
		closed = true;
		chrome.storage.onChanged.removeListener(listener);
	};
}
