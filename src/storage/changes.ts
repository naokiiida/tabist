import type { Session } from "../types/session";
import { deepEqual } from "../utils/sessions";
import {
	byCreatedAtDesc,
	INDEX_KEY,
	idOfSessionKey,
	isSession,
	isSessionKey,
} from "./keys";

/**
 * Per-session change propagation (docs/plans/2026-11-19-per-session-
 * storage.md §8). Pure: no chrome APIs, so it can be unit-tested in Node.
 */

/** What one chrome.storage.onChanged event did to the session list. */
export interface SessionsChange {
	/** new values of `tabist:s:*` keys */
	upserts: Session[];
	/** ids whose `tabist:s:*` key was removed (or no longer holds a session) */
	removed: string[];
	/** the new `tabist:index`, only when it changed */
	order: string[] | null;
}

/**
 * The session part of an onChanged event, or null if it touched no session
 * key and not the index. oldValue is never read.
 */
export function toSessionsChange(changes: {
	[key: string]: chrome.storage.StorageChange;
}): SessionsChange | null {
	const upserts: Session[] = [];
	const removed: string[] = [];
	let order: string[] | null = null;
	let touched = false;
	for (const [key, { newValue }] of Object.entries(changes)) {
		if (key === INDEX_KEY) {
			touched = true;
			order = Array.isArray(newValue)
				? newValue.filter((id): id is string => typeof id === "string")
				: [];
		} else if (isSessionKey(key)) {
			touched = true;
			if (isSession(newValue)) upserts.push(newValue);
			else removed.push(idOfSessionKey(key));
		}
	}
	return touched ? { upserts, removed, order } : null;
}

/**
 * `prev` (newest first) with `change` applied:
 *
 * - removed ids leave the list;
 * - an upsert that deep-equals the session it replaces keeps the old
 *   object, so only cards whose data changed re-render;
 * - with an `order`, the list holds exactly the ids in it that have a
 *   session (ids with none yet are left for the caller to fetch, see
 *   missingIds()); without one, a new upsert is placed by createdAt, since
 *   its index write may arrive in a later event;
 * - the result is stably sorted newest first, like getSessions().
 *
 * Returns `prev` itself when nothing changed.
 */
export function applySessionsChange(
	prev: Session[],
	change: SessionsChange,
): Session[] {
	const byId = new Map(prev.map((s) => [s.id, s]));
	const fresh: Session[] = [];
	let changed = false;
	for (const id of change.removed) {
		if (byId.delete(id)) changed = true;
	}
	for (const s of change.upserts) {
		const old = byId.get(s.id);
		if (old && deepEqual(old, s)) continue;
		if (!old) fresh.push(s);
		byId.set(s.id, s);
		changed = true;
	}

	// A change that only repeats what is shown (the echo of this page's own
	// optimistic edit) costs one deepEqual
	if (!changed && !change.order) return prev;

	let next: Session[];
	if (change.order) {
		next = [];
		const seen = new Set<string>();
		for (const id of change.order) {
			const s = byId.get(id);
			if (s && !seen.has(id)) {
				seen.add(id);
				next.push(s);
			}
		}
	} else {
		// New ones first, so a createdAt tie puts them ahead, as insertIds() does
		next = fresh;
		for (const s of prev) {
			const cur = byId.get(s.id);
			if (cur) next.push(cur);
		}
	}
	next.sort(byCreatedAtDesc);
	const same =
		next.length === prev.length && next.every((s, i) => s === prev[i]);
	return same ? prev : next;
}

/** Ids in `order` that `list` has no session for. */
export function missingIds(list: Session[], order: string[]): string[] {
	const have = new Set(list.map((s) => s.id));
	return [...new Set(order)].filter((id) => !have.has(id));
}
