import { onMounted, onUnmounted, shallowRef } from "vue";
import {
	subscribeToSessions,
	takeSessions,
	updateSession,
} from "../storage/db";
import type { Session } from "../types/session";
import { perfMark } from "../utils/perf";
import { reconcileSessions } from "../utils/sessions";

/**
 * Saved sessions, live from `chrome.storage`. Held in a shallowRef: sessions
 * are only ever replaced through storage, never mutated in place, so deep
 * proxies over thousands of tabs would cost memory for nothing. Unchanged
 * sessions keep their object identity across updates, so only the cards of
 * sessions that actually changed re-render.
 */
export function useSessions() {
	const sessions = shallowRef<Session[]>([]);
	/** Why the last read failed, until one succeeds; never "no sessions" */
	const loadError = shallowRef<unknown>(null);
	let unsubscribe: (() => void) | null = null;

	function set(next: Session[]) {
		loadError.value = null;
		sessions.value = reconcileSessions(sessions.value, next);
	}

	/** Reads every session again. Rejects (and sets loadError) on failure. */
	async function refresh() {
		try {
			const next = await takeSessions();
			perfMark("storage-read-end");
			set(next);
		} catch (err) {
			loadError.value = err;
			throw err;
		}
	}

	function find(id: string): Session | undefined {
		return sessions.value.find((s) => s.id === id);
	}

	/**
	 * Applies `patch` on screen right away, then persists it. Going through
	 * storage first means a full read, write and change event before the next
	 * paint (hundreds of ms with thousands of tabs); the change event that
	 * follows deep-equals this copy and re-renders nothing.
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

	onMounted(() => {
		unsubscribe = subscribeToSessions(set, (err) => {
			loadError.value = err;
		});
	});

	onUnmounted(() => {
		unsubscribe?.();
	});

	return { sessions, loadError, refresh, find, update, snapshot };
}
