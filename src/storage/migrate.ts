import type { Session } from "../types/session";
import { withoutDataFavicons } from "../utils/favicon";
import { perfMark } from "../utils/perf";
import { withLock, withLocks, writeLocal } from "./io";
import {
	byCreatedAtDesc,
	INDEX_KEY,
	INDEX_LOCK,
	idOfSessionKey,
	isSchemaMarker,
	isSession,
	isSessionKey,
	LEGACY_SESSIONS_KEY,
	type LegacyFingerprint,
	MIGRATE_LOCK,
	SCHEMA_KEY,
	SCHEMA_VERSION,
	type SchemaMarker,
	sessionKey,
	sessionLock,
} from "./keys";

/**
 * v1 → v2 migration, the rollback re-merge, the v2 → v3 favicon prune and
 * index repair (docs/plans/2026-11-19-per-session-storage.md §5.3, §6, §7,
 * §15).
 */

// ---------------------------------------------------------------------------
// Index helpers (also used by sessions.ts)

export async function readIndex(): Promise<string[]> {
	const { [INDEX_KEY]: ids } = await chrome.storage.local.get(INDEX_KEY);
	if (!Array.isArray(ids)) return [];
	return ids.filter((id): id is string => typeof id === "string");
}

/** The stored sessions for `ids` in one batched get; missing ones are left out. */
export async function readSessions(
	ids: string[],
): Promise<Map<string, Session>> {
	const out = new Map<string, Session>();
	if (ids.length === 0) return out;
	const rows = await chrome.storage.local.get(ids.map(sessionKey));
	for (const id of ids) {
		const s = rows[sessionKey(id)];
		if (isSession(s)) out.set(id, s);
	}
	return out;
}

/**
 * `index` with the ids of `added` placed by createdAt (newest first). The
 * usual case (a new snapshot, newer than everything) costs one read of the
 * first session; anything else reads the indexed sessions once to sort.
 * Ids without a stored session are dropped on that slow path.
 */
export async function insertIds(
	index: string[],
	added: Session[],
): Promise<string[]> {
	if (added.length === 0) return index;
	const addedIds = new Set(added.map((s) => s.id));
	const rest = [...new Set(index)].filter((id) => !addedIds.has(id));
	const fresh = [...added].sort(byCreatedAtDesc);
	const freshIds = fresh.map((s) => s.id);
	if (rest.length === 0) return freshIds;

	const oldest = fresh[fresh.length - 1].createdAt ?? 0;
	const head = (await readSessions([rest[0]])).get(rest[0]);
	if (head && oldest >= (head.createdAt ?? 0)) return [...freshIds, ...rest];

	const stored = await readSessions(rest);
	const kept = rest.flatMap((id) => {
		const s = stored.get(id);
		return s ? [s] : [];
	});
	return [...fresh, ...kept].sort(byCreatedAtDesc).map((s) => s.id);
}

// ---------------------------------------------------------------------------
// Migration

let migrated: Promise<void> | null = null;

/**
 * Resolves once storage is in the current schema, migrating the v1 array
 * (or pruning a v2 store's favicons) if no context has yet. Memoized per context; every session read and write
 * awaits it. `thorough` (the service worker on update) compares the full
 * v1 fingerprint instead of only its byte size, see maybeRemergeLegacy().
 */
export function ensureMigrated(
	options: { thorough?: boolean } = {},
): Promise<void> {
	if (!migrated || options.thorough) {
		const run = withLock(MIGRATE_LOCK, () =>
			migrateLocked(options.thorough ?? false),
		);
		migrated = run;
		// A failed attempt (e.g. a full disk) is retried by the next caller
		run.catch(() => {
			if (migrated === run) migrated = null;
		});
	}
	return migrated;
}

async function migrateLocked(thorough: boolean): Promise<void> {
	// Re-checked inside the lock: another context may have just finished
	const { [SCHEMA_KEY]: schema } = await chrome.storage.local.get(SCHEMA_KEY);
	if (isSchemaMarker(schema)) {
		// Re-merge first: it compares updatedAt, which the prune keeps, and
		// strips what it writes, so the prune then has the final say
		const marker = await maybeRemergeLegacy(schema, thorough);
		if (marker.version < SCHEMA_VERSION) await pruneDataFavicons(marker);
		return;
	}
	perfMark("migrate-start");
	await migrateFromLegacy();
	perfMark("migrate-end");
}

/** Last occurrence of each id wins, as when v1 imported duplicates. */
function legacyById(raw: unknown): Map<string, Session> {
	const byId = new Map<string, Session>();
	if (!Array.isArray(raw)) return byId;
	for (const s of raw) if (isSession(s)) byId.set(s.id, s);
	return byId;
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

export async function legacyFingerprint(
	raw: unknown,
	bytes: number,
): Promise<LegacyFingerprint | null> {
	if (raw === undefined) return null;
	const list = Array.isArray(raw) ? raw : [];
	let maxUpdatedAt = 0;
	for (const s of list) {
		if (!isSession(s)) continue;
		const t = Number(s.updatedAt ?? s.createdAt) || 0;
		if (t > maxUpdatedAt) maxUpdatedAt = t;
	}
	return {
		count: list.length,
		bytes,
		maxUpdatedAt,
		sha256: await sha256Hex(JSON.stringify(raw)),
	};
}

function sameFingerprint(
	a: LegacyFingerprint | null,
	b: LegacyFingerprint | null,
): boolean {
	if (a === null || b === null) return a === b;
	return (
		a.count === b.count &&
		a.bytes === b.bytes &&
		a.maxUpdatedAt === b.maxUpdatedAt &&
		a.sha256 === b.sha256
	);
}

/** Whether `a` was updated strictly later than `b`. */
function updatedAfter(a: Session, b: Session): boolean {
	return (Number(a.updatedAt) || 0) > (Number(b.updatedAt) || 0);
}

/**
 * One set of every session key plus the index, then the marker. The input
 * is the frozen v1 key, so rerunning after an interruption writes the same
 * thing again. Session keys that already exist are merged in, never
 * clobbered: one the v1 array lacks (written by a context that still
 * believed storage was migrated, e.g. after a storage clear) is kept, and
 * one it has is kept unless the v1 copy is strictly newer, the same rule as
 * maybeRemergeLegacy(). `data:` favicons are dropped on the way, so the
 * marker says v3 straight away. Never writes the v1 key.
 */
async function migrateFromLegacy(): Promise<void> {
	const local = chrome.storage.local;
	const [got, bytes, keys] = await Promise.all([
		local.get(LEGACY_SESSIONS_KEY),
		local.getBytesInUse(LEGACY_SESSIONS_KEY),
		local.getKeys(),
	]);
	const raw = got[LEGACY_SESSIONS_KEY];
	const byId = legacyById(raw);
	const present = keys.filter(isSessionKey).map(idOfSessionKey);
	for (const [id, existing] of await readSessions(present)) {
		const old = byId.get(id);
		if (!old || !updatedAfter(old, existing)) byId.set(id, existing);
	}

	const sessions = [...byId.values()].sort(byCreatedAtDesc);
	const items: Record<string, unknown> = {
		[INDEX_KEY]: sessions.map((s) => s.id),
	};
	for (const s of sessions) items[sessionKey(s.id)] = withoutDataFavicons(s);
	await writeLocal(items);

	const marker: SchemaMarker = {
		version: SCHEMA_VERSION,
		migratedAt: Date.now(),
		legacy: await legacyFingerprint(raw, bytes),
	};
	await writeLocal({ [SCHEMA_KEY]: marker });
}

/**
 * After a rollback to v0.2.x and a re-upgrade, the v1 key no longer matches
 * the fingerprint recorded at migration. Merge it back per session, keeping
 * whichever copy has the newer updatedAt; sessions deleted under v0.3 but
 * still in the v1 key come back (the data-preserving side, plan §13-1).
 * Then record the new fingerprint so this runs once.
 *
 * Pages only compare the byte size (getBytesInUse, which reads nothing into
 * the page); with `thorough` the v1 array is read and fully fingerprinted.
 * Sessions taken from the v1 key lose their `data:` favicons (the key
 * itself is not touched), and the prune keeps updatedAt, so a pruned
 * session never looks newer than its v0.2.x edit. Runs inside the migrate
 * lock. Returns the marker as it now stands.
 */
export async function maybeRemergeLegacy(
	marker: SchemaMarker,
	thorough = false,
): Promise<SchemaMarker> {
	const local = chrome.storage.local;
	const bytes = await local.getBytesInUse(LEGACY_SESSIONS_KEY);
	const known = marker.legacy;
	if (!thorough && bytes === (known?.bytes ?? 0)) return marker;

	const { [LEGACY_SESSIONS_KEY]: raw } = await local.get(LEGACY_SESSIONS_KEY);
	const now = await legacyFingerprint(raw, bytes);
	if (sameFingerprint(known, now)) return marker;

	const legacy = legacyById(raw);
	if (legacy.size > 0) {
		const ids = [...legacy.keys()].sort();
		// Session locks (sorted) then the index lock, like every writer
		await withLocks([...ids.map(sessionLock), INDEX_LOCK], async () => {
			const index = await readIndex();
			const inIndex = new Set(index);
			const current = await readSessions(ids);
			const items: Record<string, unknown> = {};
			const added: Session[] = [];
			for (const [id, s] of legacy) {
				const cur = current.get(id);
				const newer = !cur || updatedAfter(s, cur);
				if (newer) items[sessionKey(id)] = withoutDataFavicons(s);
				if (!inIndex.has(id)) added.push(newer ? s : (cur as Session));
			}
			if (added.length > 0) items[INDEX_KEY] = await insertIds(index, added);
			if (Object.keys(items).length > 0) await writeLocal(items);
		});
	}
	const next: SchemaMarker = { ...marker, legacy: now };
	await writeLocal({ [SCHEMA_KEY]: next });
	return next;
}

/** Session keys read and rewritten per set by pruneDataFavicons(). */
const PRUNE_CHUNK = 25;

/**
 * v2 → v3: drops the `data:` favicons from every session key, then raises
 * the marker's version. Pruning is not an edit: updatedAt and every other
 * field stay as they were, and keys without a `data:` icon are not
 * rewritten. Session keys are handled PRUNE_CHUNK at a time, each chunk
 * read and written under its session locks, so no set is large and a
 * concurrent patch is never overwritten. Interrupted, it starts over on
 * the next ensureMigrated(): chunks already done read clean and write
 * nothing, and the marker is written last. The v1 key is never touched.
 * Runs inside the migrate lock.
 */
async function pruneDataFavicons(marker: SchemaMarker): Promise<void> {
	perfMark("prune-start");
	const keys = await chrome.storage.local.getKeys();
	const ids = keys.filter(isSessionKey).map(idOfSessionKey).sort();
	for (let i = 0; i < ids.length; i += PRUNE_CHUNK) {
		const chunk = ids.slice(i, i + PRUNE_CHUNK);
		await withLocks(chunk.map(sessionLock), async () => {
			const items: Record<string, unknown> = {};
			for (const [id, s] of await readSessions(chunk)) {
				const pruned = withoutDataFavicons(s);
				if (pruned !== s) items[sessionKey(id)] = pruned;
			}
			if (Object.keys(items).length > 0) await writeLocal(items);
		});
	}
	await writeLocal({ [SCHEMA_KEY]: { ...marker, version: SCHEMA_VERSION } });
	perfMark("prune-end");
}

/**
 * Writes the current sessions back to the v1 key (newest first), so a
 * v0.2.x build loaded afterwards sees today's data instead of the snapshot
 * frozen at migration. Records the new fingerprint, so a later re-upgrade
 * does not merge it back. Returns the number of sessions written.
 *
 * Under the migrate lock it first runs the full re-merge, so v0.2.x edits
 * that the byte-size check missed are not overwritten. It then holds every
 * indexed session's lock and the index lock while reading, writing and
 * fingerprinting, so no concurrent patch slips in between.
 */
export async function exportLegacySnapshot(): Promise<number> {
	await ensureMigrated();
	const local = chrome.storage.local;
	return withLock(MIGRATE_LOCK, async () => {
		const { [SCHEMA_KEY]: before } = await local.get(SCHEMA_KEY);
		if (isSchemaMarker(before)) await maybeRemergeLegacy(before, true);

		for (let attempt = 0; ; attempt++) {
			const ids = [...new Set(await readIndex())].sort();
			const locks = [...ids.map(sessionLock), INDEX_LOCK];
			const written = await withLocks(locks, async () => {
				const index = [...new Set(await readIndex())];
				const locked = new Set(ids);
				// A session created since the first read: lock it too
				if (attempt < 3 && index.some((id) => !locked.has(id))) return null;
				const stored = await readSessions(index);
				const sessions = [...stored.values()].sort(byCreatedAtDesc);
				await writeLocal({ [LEGACY_SESSIONS_KEY]: sessions });
				const [bytes, { [SCHEMA_KEY]: marker }] = await Promise.all([
					local.getBytesInUse(LEGACY_SESSIONS_KEY),
					local.get(SCHEMA_KEY),
				]);
				const next: SchemaMarker = {
					...(isSchemaMarker(marker)
						? marker
						: { version: SCHEMA_VERSION, migratedAt: Date.now() }),
					legacy: await legacyFingerprint(sessions, bytes),
				};
				await writeLocal({ [SCHEMA_KEY]: next });
				return sessions.length;
			});
			if (written !== null) return written;
		}
	});
}

// ---------------------------------------------------------------------------
// Repair (§5.3)

export interface RepairResult {
	/** orphan session keys put back into the index */
	restored: string[];
	/** index ids without a session key, removed from the index */
	pruned: string[];
}

/**
 * Brings the index in line with the session keys, under the index lock:
 * ids without a key (dangling) are dropped and session keys missing from
 * the index are put back. An interrupted delete and an interrupted create
 * look the same, so orphans are kept rather than deleted. Run by the
 * service worker on startup and install.
 */
export async function repairIndex(): Promise<RepairResult> {
	await ensureMigrated();
	return withLock(INDEX_LOCK, async () => {
		const [index, keys] = await Promise.all([
			readIndex(),
			chrome.storage.local.getKeys(),
		]);
		const present = new Set(keys.filter(isSessionKey).map(idOfSessionKey));
		const seen = new Set<string>();
		const kept: string[] = [];
		const pruned: string[] = [];
		for (const id of index) {
			if (seen.has(id)) continue;
			seen.add(id);
			if (present.has(id)) kept.push(id);
			else pruned.push(id);
		}
		let next = kept;
		let restored: string[] = [];
		const orphans = [...present].filter((id) => !seen.has(id));
		if (orphans.length > 0) {
			// Keys holding something that is not a session stay out
			const stored = await readSessions(orphans);
			restored = [...stored.keys()];
			next = await insertIds(kept, [...stored.values()]);
		}
		const changed =
			next.length !== index.length || next.some((id, i) => id !== index[i]);
		if (changed) await writeLocal({ [INDEX_KEY]: next });
		return { restored, pruned };
	});
}

/**
 * Removes from the index those of `ids` that, re-read under the index
 * lock, have no key or a value that is not a session. The raw keys are left
 * alone (data-preserving); they just stop being listed. Returns the ids
 * removed.
 */
export async function pruneIndex(ids: string[]): Promise<string[]> {
	if (ids.length === 0) return [];
	return withLock(INDEX_LOCK, async () => {
		const valid = await readSessions(ids);
		const drop = new Set(ids.filter((id) => !valid.has(id)));
		if (drop.size === 0) return [];
		const index = await readIndex();
		const next = [...new Set(index)].filter((id) => !drop.has(id));
		if (next.length !== index.length) await writeLocal({ [INDEX_KEY]: next });
		return [...drop];
	});
}
