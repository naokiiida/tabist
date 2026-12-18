import { type MaybeRefOrGetter, type Ref, shallowRef, toValue } from "vue";
import type { Session, TabItem } from "../../types/session";
import { decodeTabDrag, encodeTabDrag, isTabDrag } from "../../utils/tabDrag";

/** A saved tab dropped on a session card (the card's `move-tab` payload). */
export interface TabMove {
	sourceSessionId: string;
	targetSessionId: string;
	tabId: string;
	targetIndex: number;
}

export type DropPosition = "before" | "after";

export interface TabDragDropOptions {
	/** The card's session: the drag source of its rows and the drop target */
	session: MaybeRefOrGetter<Session>;
	/** Called once per drop of a saved tab on the card */
	onMove: (move: TabMove) => void;
}

export interface TabDragDrop {
	/** The row of this card being dragged */
	draggingTabId: Readonly<Ref<string | null>>;
	/** The row under the pointer and which half of it */
	dropTargetIndex: Readonly<Ref<number | null>>;
	dropPosition: Readonly<Ref<DropPosition | null>>;
	onRowDragStart(e: DragEvent, tab: TabItem): void;
	onRowDragEnd(): void;
	onRowDragOver(e: DragEvent, index: number): void;
	onRowDragLeave(e: DragEvent, index: number): void;
	/**
	 * Bind with `.prevent`: it stops a saved tab's drop itself (so the list's
	 * drop doesn't also fire) and lets any other drop (a rail tag) bubble on
	 * to the card
	 */
	onRowDrop(e: DragEvent, index: number): void;
	/** A drop on the list but not on a row: appends the tab */
	onListDrop(e: DragEvent): void;
}

/**
 * Dragging a session card's rows and dropping saved tabs on it: before or
 * after the row under the pointer, or at the end when dropped on the list
 * itself. Other cards and the live window read the same payload
 * (`encodeTabDrag`).
 */
export function useTabDragDrop(options: TabDragDropOptions): TabDragDrop {
	const { session, onMove } = options;

	const draggingTabId = shallowRef<string | null>(null);
	const dropTargetIndex = shallowRef<number | null>(null);
	const dropPosition = shallowRef<DropPosition | null>(null);

	function reset() {
		dropTargetIndex.value = null;
		dropPosition.value = null;
		draggingTabId.value = null;
	}

	function onRowDragStart(e: DragEvent, tab: TabItem) {
		if (!e.dataTransfer) return;
		e.dataTransfer.effectAllowed = "move";
		encodeTabDrag(e.dataTransfer, {
			sessionId: toValue(session).id,
			tabId: tab.id,
			url: tab.url,
			title: tab.title,
		});
		draggingTabId.value = tab.id;
	}

	function onRowDragOver(e: DragEvent, index: number) {
		// Only a saved tab is placed between rows (a rail tag goes on the card)
		if (!isTabDrag(e.dataTransfer)) return;
		if (!e.dataTransfer) return;
		e.dataTransfer.dropEffect = "move";
		const currentTarget = e.currentTarget as HTMLElement | null;
		if (currentTarget) {
			const rect = currentTarget.getBoundingClientRect();
			const midY = rect.top + rect.height / 2;
			dropPosition.value = e.clientY < midY ? "before" : "after";
			dropTargetIndex.value = index;
		}
	}

	function onRowDragLeave(e: DragEvent, index: number) {
		const currentTarget = e.currentTarget as HTMLElement | null;
		if (
			currentTarget &&
			!currentTarget.contains(e.relatedTarget as Node | null)
		) {
			if (dropTargetIndex.value === index) {
				dropTargetIndex.value = null;
				dropPosition.value = null;
			}
		}
	}

	function drop(e: DragEvent, targetIndex: (count: number) => number) {
		if (!e.dataTransfer) return;
		try {
			const data = decodeTabDrag(e.dataTransfer);
			if (!data) return;
			const target = toValue(session);
			onMove({
				sourceSessionId: data.sessionId,
				targetSessionId: target.id,
				tabId: data.tabId,
				targetIndex: targetIndex(target.tabs.length),
			});
		} finally {
			reset();
		}
	}

	function onRowDrop(e: DragEvent, index: number) {
		if (!isTabDrag(e.dataTransfer)) return;
		e.stopPropagation();
		drop(e, () => (dropPosition.value === "after" ? index + 1 : index));
	}

	function onListDrop(e: DragEvent) {
		if (!isTabDrag(e.dataTransfer) || dropTargetIndex.value !== null) return;
		drop(e, (count) => count);
	}

	return {
		draggingTabId,
		dropTargetIndex,
		dropPosition,
		onRowDragStart,
		onRowDragEnd: reset,
		onRowDragOver,
		onRowDragLeave,
		onRowDrop,
		onListDrop,
	};
}
