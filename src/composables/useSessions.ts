import { onUnmounted, shallowRef } from "vue";
import { followSessions, takeSessions, updateSession } from "../storage/db";
import type { Session } from "../types/session";
import { perfMark } from "../utils/perf";

/**
 * Saved sessions, live from `chrome.storage`. Held in a shallowRef: sessions
 * are only ever replaced through storage, never mutated in place, so deep
 * proxies over thousands of tabs would cost memory for nothing. After the
 * first full read, each storage change is applied per session
 * (followSessions()); unchanged sessions keep their object identity, so only
 * the cards of sessions that actually changed re-render.
 */
export function useSessions() {
	const sessions = shallowRef<Session[]>([]);
	/** Why the last read failed, until one succeeds; never "no sessions" */
	const loadError = shallowRef<unknown>(null);
	// Listening from setup on, so no change between the first read and
	// mount is missed. The timeline's prefetched read can't miss one either:
	// main.ts runs prefetchSessions() and mounts the app (so this listener
	// subscribes) in the same task, and the prefetch only issues its get
	// after awaiting ensureMigrated(). Keep useSessions() in synchronous
	// setup, after the prefetch; changes that land during the read are
	// queued and applied after it (followSessions())
	const follower = followSessions({
		get: () => sessions.value,
		set: (next) => {
			loadError.value = null;
			sessions.value = next;
		},
		onError: (err) => {
			loadError.value = err;
		},
	});

	/** Reads every session again. Rejects (and sets loadError) on failure. */
	function refresh(): Promise<void> {
		// The prefetched read if there is one (the page's first)
		return follower.refresh(() =>
			takeSessions().then((list) => {
				perfMark("storage-read-end");
				return list;
			}),
		);
	}

	function find(id: string): Session | undefined {
		return sessions.value.find((s) => s.id === id);
	}

	/**
	 * Applies `patch` on screen right away, then persists it. Going through
	 * storage first means a full read, write and change event before the next
	 * paint; the change event that follows carries only this session,
	 * deep-equals this copy and re-renders nothing.
	 */
	async function update(
		id: string,
		patch: Parameters<typeof updateSession>[1],
	): Promise<void> {
		const i = sessions.value.findIndex((s) => s.id === id);
		if (i === -1) return;
		const updated = { ...sessions.value[i], ...patch, updatedAt: Date.now() };
		const next = sessions.value.slice();
		next[i] = updated;
		sessions.value = next;
		try {
			await updateSession(id, { ...patch, updatedAt: updated.updatedAt });
		} catch (err) {
			// Not saved: show what storage really holds again
			await refresh().catch(() => {});
			throw err;
		}
	}

	/** Deep copies of the given sessions, for undo. */
	function snapshot(ids: Iterable<string>): Session[] {
		const set = new Set(ids);
		return sessions.value
			.filter((s) => set.has(s.id))
			.map((s) => structuredClone(s));
	}

	onUnmounted(follower.stop);

	return { sessions, loadError, refresh, find, update, snapshot };
}
