import type { Session } from "../types/session";

/**
 * Storage layout, schema v2 (docs/plans/2026-11-19-per-session-storage.md §3).
 *
 * - `tabist:schema`  marker, written last by the migration. Version 2 is
 *                    the per-session layout; 3 is the same layout with the
 *                    `data:` favicons pruned from every session key (§15)
 * - `tabist:index`   session ids, newest `createdAt` first (a hint: the
 *                    session keys are the source of truth)
 * - `tabist:s:<id>`  one Session per key
 * - `tabist_sessions` the v1 array, kept as a frozen read-only backup
 *
 * Lock names reuse the key they guard, so a lock on `tabist:s:<id>` means
 * "read-modify-write of that key in progress". Locks are always taken in
 * the order migrate → session locks (sorted) → index, which rules out
 * deadlocks between contexts.
 */

export const LEGACY_SESSIONS_KEY = "tabist_sessions";
export const SETTINGS_KEY = "tabist_settings";

export const SCHEMA_KEY = "tabist:schema";
export const INDEX_KEY = "tabist:index";
export const SESSION_KEY_PREFIX = "tabist:s:";
/** The per-session layout: a marker at or above it means v1 is migrated. */
export const SCHEMA_V2 = 2;
/** Current version: v2 whose session keys hold no `data:` favicons. */
export const SCHEMA_VERSION = 3;

export const MIGRATE_LOCK = "tabist:migrate";
export const INDEX_LOCK = INDEX_KEY;

/** Fingerprint of the v1 key, to notice a v0.2.x build writing it again. */
export interface LegacyFingerprint {
	count: number;
	/** chrome.storage.local.getBytesInUse(LEGACY_SESSIONS_KEY) */
	bytes: number;
	maxUpdatedAt: number;
	/**
	 * SHA-256 (hex) of JSON.stringify(v1 array). The other fields only cheaply
	 * rule changes in; an edit that keeps count, size and latest updatedAt
	 * is caught by this one.
	 */
	sha256?: string;
}

export interface SchemaMarker {
	version: number;
	migratedAt: number;
	legacy: LegacyFingerprint | null;
}

export function sessionKey(id: string): string {
	return SESSION_KEY_PREFIX + id;
}

export const sessionLock = sessionKey;

export function isSessionKey(key: string): boolean {
	return key.startsWith(SESSION_KEY_PREFIX);
}

export function idOfSessionKey(key: string): string {
	return key.slice(SESSION_KEY_PREFIX.length);
}

export function isSession(value: unknown): value is Session {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as Session).id === "string"
	);
}

export function isSchemaMarker(value: unknown): value is SchemaMarker {
	return (
		typeof value === "object" &&
		value !== null &&
		typeof (value as SchemaMarker).version === "number" &&
		(value as SchemaMarker).version >= SCHEMA_V2
	);
}

/** Newest first; Array.prototype.sort is stable, so ties keep their order. */
export function byCreatedAtDesc(a: Session, b: Session): number {
	return (b.createdAt ?? 0) - (a.createdAt ?? 0);
}
