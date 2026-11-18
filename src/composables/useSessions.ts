import { onMounted, onUnmounted, shallowRef } from "vue";
import { getSessions, subscribeToSessions } from "../storage/db";
import type { Session } from "../types/session";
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
	let unsubscribe: (() => void) | null = null;

	function set(next: Session[]) {
		sessions.value = reconcileSessions(sessions.value, next);
	}

	async function refresh() {
		set(await getSessions());
	}

	function find(id: string): Session | undefined {
		return sessions.value.find((s) => s.id === id);
	}

	/** Deep copies of the given sessions, for undo. */
	function snapshot(ids: Iterable<string>): Session[] {
		const set = new Set(ids);
		return sessions.value
			.filter((s) => set.has(s.id))
			.map((s) => structuredClone(s));
	}

	onMounted(() => {
		unsubscribe = subscribeToSessions(set);
	});

	onUnmounted(() => {
		unsubscribe?.();
	});

	return { sessions, refresh, find, snapshot };
}
