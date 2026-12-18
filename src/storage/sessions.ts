import type { Session } from "../types/session";
import { reconcileSessions } from "../utils/sessions";
import {
	applySessionsChange,
	missingIds,
	type SessionsChange,
	toSessionsChange,
} from "./changes";
import { removeLocal, withLock, withLocks, writeLocal } from "./io";
import {
	byCreatedAtDesc,
	INDEX_KEY,
	INDEX_LOCK,
	isSession,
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
 * the index (always after the session locks). Open pages follow changes
 * per session (§8): subscribeToSessionChanges() and followSessions().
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
export function getSessions(): Promise<Session[]> {
	return readAllSessions();
}

/** getSessions(), calling `onRequested` once the sessions' get is issued */
async function readAllSessions(onRequested?: () => void): Promise<Session[]> {
	await ensureMigrated();
	const ids = [...new Set(await readIndex())];
	const read = readSessions(ids);
	onRequested?.();
	const stored = await read;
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
let prefetchRequested: Promise<void> = Promise.resolve();

/** Starts reading sessions now; the next takeSessions() gets this read. */
export function prefetchSessions(): void {
	if (prefetched) return;
	let requested = () => {};
	prefetchRequested = new Promise<void>((resolve) => {
		requested = resolve;
	});
	prefetched = readAllSessions(requested);
	// The failure is reported to whoever takes the read, not as unhandled
	prefetched.catch(() => {}).finally(requested);
}

/**
 * Resolves once the prefetch has issued its sessions' get, or has failed
 * before it: the rest of the read happens in the browser process. Resolved
 * in the same task as the get is issued, so code that runs on it (the
 * timeline's mount, which starts following changes) still subscribes before
 * any change event that the read could predate is delivered.
 */
export function sessionsPrefetchRequested(): Promise<void> {
	return prefetchRequested;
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
	return editSessions(patches, []);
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
	await editSessions(new Map(), ids);
}

/**
 * Patches some sessions and deletes others in one go, for edits that span
 * many sessions (bulk delete or move): one get, one set (the patched
 * sessions together with the new index) and one remove (the deleted keys),
 * whatever the number of sessions. An id both patched and deleted is
 * deleted. Returns the patched sessions; ids with no stored session are
 * skipped.
 */
export async function editSessions(
	patches: Map<string, SessionPatch>,
	deletes: Iterable<string>,
): Promise<Map<string, Session>> {
	const gone = new Set(deletes);
	const patchIds = [...patches.keys()].filter((id) => !gone.has(id));
	const updated = new Map<string, Session>();
	if (patchIds.length === 0 && gone.size === 0) return updated;
	await ensureMigrated();
	await withLocks(locksFor([...patchIds, ...gone], gone.size > 0), async () => {
		const items: Record<string, unknown> = {};
		if (patchIds.length > 0) {
			const stored = await readSessions(patchIds);
			const now = Date.now();
			for (const [id, current] of stored) {
				const next: Session = {
					...current,
					updatedAt: now,
					...patches.get(id),
				};
				updated.set(id, next);
				items[sessionKey(id)] = next;
			}
		}
		if (gone.size > 0) {
			const index = await readIndex();
			const next = index.filter((id) => !gone.has(id));
			if (next.length !== index.length) items[INDEX_KEY] = next;
		}
		// Patches and the shortened index in one set, then the keys: the
		// index never lists a removed key
		if (Object.keys(items).length > 0) await writeLocal(items);
		await removeLocal([...gone].map(sessionKey));
	});
	return updated;
}

/**
 * Calls `callback` with the session part of every chrome.storage.onChanged
 * event (see toSessionsChange()). A session key and the index written by
 * one set() may arrive in separate events, in either order.
 */
export function subscribeToSessionChanges(
	callback: (change: SessionsChange) => void,
): () => void {
	const listener = (
		changes: { [key: string]: chrome.storage.StorageChange },
		areaName: string,
	) => {
		if (areaName !== "local") return;
		const change = toSessionsChange(changes);
		if (change) callback(change);
	};
	chrome.storage.onChanged.addListener(listener);
	return () => chrome.storage.onChanged.removeListener(listener);
}

export interface SessionsFollower {
	/**
	 * Reads every session again (by default through getSessions()) and
	 * delivers them. A failure goes to onError and rejects. Concurrent calls
	 * share one read; one made during a read reads again after it.
	 */
	refresh(read?: () => Promise<Session[]>): Promise<void>;
	stop(): void;
}

/**
 * Keeps a session list (newest first, read with `get`) in step with
 * storage: a full read through refresh(), then one applySessionsChange()
 * per change event, so a star toggle costs the toggled session only.
 *
 * - `set` gets a new list only when something changed, except after a
 *   successful full read, which always delivers (so a caller can clear an
 *   error).
 * - Changes that arrive during a full read are applied after it.
 * - Until a full read has succeeded (none yet, or it failed), a change
 *   triggers a full read instead: there is no list to apply it to.
 * - Ids the index lists before their session key has arrived are read
 *   once with a batched get; a session changed or removed meanwhile is not
 *   overwritten by that older read.
 */
export function followSessions(options: {
	get: () => Session[];
	set: (sessions: Session[]) => void;
	onError: (err: unknown) => void;
}): SessionsFollower {
	const { get, set, onError } = options;
	let closed = false;
	let loaded = false;
	let reading: Promise<void> | null = null;
	let nextRead: (() => Promise<Session[]>) | null = null;
	const queued: SessionsChange[] = [];
	// Event count, and the last event that touched each id, so a lagging
	// fill-in read never overwrites a newer change
	let seq = 0;
	const touched = new Map<string, number>();
	let lastOrder: string[] | null = null;

	function commit(change: SessionsChange, fillIn = true) {
		const prev = get();
		const next = applySessionsChange(prev, change);
		if (next !== prev) set(next);
		if (fillIn && change.order) void fill(missingIds(next, change.order));
	}

	async function fill(ids: string[]) {
		if (ids.length === 0) return;
		const since = seq;
		let found: Map<string, Session>;
		try {
			await ensureMigrated();
			found = await readSessions(ids);
		} catch (err) {
			if (!closed) onError(err);
			return;
		}
		if (closed) return;
		const upserts = [...found.values()].filter(
			(s) => (touched.get(s.id) ?? 0) <= since,
		);
		if (upserts.length === 0 || !lastOrder) return;
		// The latest order drops any of them deleted from the index meanwhile
		const change = { upserts, removed: [], order: lastOrder };
		if (reading) queued.push(change);
		else commit(change, false);
	}

	function refresh(read: () => Promise<Session[]> = getSessions) {
		nextRead = read;
		if (reading) return reading;
		const run = (async () => {
			try {
				while (nextRead && !closed) {
					const current = nextRead;
					nextRead = null;
					let list: Session[];
					try {
						list = await current();
					} catch (err) {
						if (nextRead || closed) continue;
						if (!loaded && queued.length > 0) {
							// Storage changed meanwhile: try once more, as a
							// change after the failure would
							queued.length = 0;
							nextRead = getSessions;
							continue;
						}
						// The shown list is still whole: keep applying changes
						for (const c of queued.splice(0)) commit(c);
						onError(err);
						throw err;
					}
					// A newer read was asked for; this result may predate it
					if (nextRead || closed) continue;
					loaded = true;
					let next = reconcileSessions(get(), list);
					const pending = queued.splice(0);
					for (const c of pending) next = applySessionsChange(next, c);
					set(next);
					for (const c of pending)
						if (c.order) void fill(missingIds(get(), c.order));
				}
			} finally {
				reading = null;
			}
		})();
		reading = run;
		return run;
	}

	const unsubscribe = subscribeToSessionChanges((change) => {
		seq++;
		for (const s of change.upserts) touched.set(s.id, seq);
		for (const id of change.removed) touched.set(id, seq);
		if (change.order) lastOrder = change.order;
		if (reading) queued.push(change);
		else if (!loaded) refresh().catch(() => {});
		else commit(change);
	});

	return {
		refresh,
		stop() {
			closed = true;
			unsubscribe();
		},
	};
}
