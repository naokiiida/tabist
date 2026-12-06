import { isRef, type Ref, type ShallowRef, shallowRef } from "vue";
import type {
	SelectionTabId,
	TabSelectionContext,
} from "../timeline/context/tabSelection";
import type { SelectedTabRef, Session } from "../types/session";

/**
 * Source id a single live window's rows had before the timeline listed
 * every window. Kept for callers that pass that one window's tabs as a ref
 * (see `useTabSelection`); live windows now use `window:<id>`
 * (`liveSourceId` in useOpenWindows).
 *
 * @deprecated Only tests/keymap.spec.ts (F1-owned) still uses it. Follow-up
 * at the W2 merge: move those lines to `window:<id>` with a lookup, then drop
 * this id and the ref overload of `useTabSelection`, and update the doc
 * comment in src/timeline/context/tabSelection.ts.
 */
export const ACTIVE_SESSION_ID = "active";

/** The fields the selection reads from a live tab */
export interface LiveTabLike {
	id?: number;
	url?: string;
	title?: string;
}

/** A live source's current tabs, or undefined when `sourceId` is not live */
export type LiveTabsLookup = (
	sourceId: string,
) => readonly LiveTabLike[] | undefined;

const EMPTY: ReadonlySet<string> = Object.freeze(new Set<string>());

export interface TabSelection extends TabSelectionContext {
	/** The selected tabs, in the order they were selected */
	items(): SelectedTabRef[];
}

/**
 * Multi-tab selection across saved sessions and the open windows, keyed by
 * (source, tab) pair.
 *
 * `live` finds a live window's tabs by source id (`window:<id>`); a ref of
 * one window's tabs instead stands for the single source
 * `ACTIVE_SESSION_ID`. Every other id is a saved session's.
 *
 * Each source's selected tab ids live in a `shallowRef` of their own,
 * replaced (never mutated) on change; the map holding them is plain. A card
 * reading `isSelected(itsId, …)` while rendering therefore depends on its
 * own source only: selecting a row re-renders one card, not every card.
 */
export function useTabSelection(
	sessions: Readonly<ShallowRef<Session[]>>,
	live: LiveTabsLookup | Readonly<Ref<readonly LiveTabLike[]>>,
): TabSelection {
	const liveTabsOf: LiveTabsLookup = isRef(live)
		? (id) => (id === ACTIVE_SESSION_ID ? live.value : undefined)
		: live;

	// Created on first read too, so a card that rendered before its source
	// had any selection still tracks it
	const bySource = new Map<string, ShallowRef<ReadonlySet<string>>>();
	// What each selected row stands for, in selection order
	const refs = new Map<string, SelectedTabRef>();
	const count = shallowRef(0);

	const keyOf = (sourceId: string, tabId: string) => `${sourceId}\n${tabId}`;

	function sourceRef(sourceId: string): ShallowRef<ReadonlySet<string>> {
		let ref = bySource.get(sourceId);
		if (!ref) {
			ref = shallowRef(EMPTY);
			bySource.set(sourceId, ref);
		}
		return ref;
	}

	/** Every row of a source, as the selection records it */
	function rowsOf(sourceId: string): SelectedTabRef[] {
		const liveTabs = liveTabsOf(sourceId);
		if (liveTabs) {
			const rows: SelectedTabRef[] = [];
			for (const t of liveTabs) {
				if (t.id === undefined || !t.url) continue;
				rows.push({
					sessionId: sourceId,
					tabId: String(t.id),
					url: t.url,
					title: t.title || t.url,
					activeWindowTabId: t.id,
				});
			}
			return rows;
		}
		const session = sessions.value.find((s) => s.id === sourceId);
		if (!session) return [];
		return session.tabs
			.filter((t) => t.url)
			.map((t) => ({
				sessionId: sourceId,
				tabId: t.id,
				url: t.url,
				title: t.title || t.url,
			}));
	}

	/** Adds and removes rows of one source in a single update */
	function update(
		sourceId: string,
		add: readonly SelectedTabRef[],
		remove: readonly string[] = [],
	) {
		const ref = sourceRef(sourceId);
		const prev = ref.value;
		const next = new Set(prev);
		// Adds skip selected rows and removes skip unselected ones; when
		// neither did anything, keep the old set (no re-render). The size
		// alone cannot tell: one add and one remove leave it unchanged
		let changed = false;
		for (const tabId of remove) {
			if (!next.delete(tabId)) continue;
			refs.delete(keyOf(sourceId, tabId));
			changed = true;
		}
		for (const row of add) {
			if (next.has(row.tabId)) continue;
			next.add(row.tabId);
			refs.set(keyOf(sourceId, row.tabId), row);
			changed = true;
		}
		if (!changed) return;
		ref.value = next.size === 0 ? EMPTY : next;
		count.value += next.size - prev.size;
	}

	function isSelected(sourceId: string, tabId: SelectionTabId): boolean {
		return sourceRef(sourceId).value.has(String(tabId));
	}

	/** Shift-click: select from the source's last selected row to `index` */
	function selectRange(
		sourceId: string,
		rows: SelectedTabRef[],
		index: number,
	) {
		const selected = sourceRef(sourceId).value;
		let last = 0;
		rows.forEach((r, i) => {
			if (selected.has(r.tabId)) last = i;
		});
		const start = Math.min(last, index);
		const end = Math.max(last, index);
		update(sourceId, rows.slice(start, end + 1));
	}

	function toggle(
		sourceId: string,
		tabId: SelectionTabId,
		opts?: { range?: boolean },
	) {
		const id = String(tabId);
		const rows = rowsOf(sourceId);
		// A range extends within a saved session; on a live row it toggles
		if (opts?.range && !liveTabsOf(sourceId)) {
			const index = rows.findIndex((r) => r.tabId === id);
			if (index >= 0) {
				selectRange(sourceId, rows, index);
				return;
			}
		}
		if (isSelected(sourceId, id)) {
			update(sourceId, [], [id]);
			return;
		}
		const row = rows.find((r) => r.tabId === id);
		if (row) update(sourceId, [row]);
	}

	function toggleAll(sourceId: string) {
		const rows = rowsOf(sourceId);
		if (rows.length === 0) return;
		const selected = sourceRef(sourceId).value;
		if (rows.every((r) => selected.has(r.tabId))) {
			update(
				sourceId,
				[],
				rows.map((r) => r.tabId),
			);
		} else {
			update(sourceId, rows);
		}
	}

	function clear() {
		for (const ref of bySource.values()) {
			if (ref.value.size > 0) ref.value = EMPTY;
		}
		refs.clear();
		count.value = 0;
	}

	function items(): SelectedTabRef[] {
		return Array.from(refs.values());
	}

	return {
		isSelected,
		toggle,
		toggleAll,
		clear,
		count: count as Readonly<Ref<number>>,
		items,
	};
}
