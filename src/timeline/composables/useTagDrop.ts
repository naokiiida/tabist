import type { Session } from "../../types/session";
import { decodeTagDrag, encodeTagDrag, isTagDrag } from "../../utils/tagDrag";

/**
 * Dragging a tag from the rail onto a saved session tags it.
 *
 * The rail's tags start the drag (`startTagDrag`); the feed handles the
 * rest with one set of delegated listeners (`useTagDrop`), not one per card.
 * The card under the pointer gets `data-tag-drop`: "add" while a drop would
 * tag it, "present" when it has the tag already (no drop, so nothing
 * happens). A tag has its own drag type (`TAG_DRAG_MIME`), so the rows and
 * the live window, which take saved tabs, ignore it.
 */

const CARD = ".session-card[data-session-id]";

/**
 * The tag dragged from this page's rail. During `dragover` the payload
 * cannot be read, only its types, so this is what tells "present" apart
 * from "add" there; the drop reads the payload itself.
 */
let draggedTag: string | null = null;

/** A rail tag's `dragstart`. */
export function startTagDrag(event: DragEvent, tag: string): void {
	if (!event.dataTransfer) return;
	event.dataTransfer.effectAllowed = "copy";
	encodeTagDrag(event.dataTransfer, tag);
	draggedTag = tag;
}

/** A rail tag's `dragend` (dropped, or cancelled). */
export function endTagDrag(): void {
	draggedTag = null;
}

export type TagDropState = "add" | "present";

export interface TagDropOptions {
	/** The saved session a card shows */
	findSession(id: string): Session | undefined;
	/** Tags the session (only called when it does not have the tag) */
	addTag(sessionId: string, tag: string): void;
}

export interface TagDrop {
	onDragOver(event: DragEvent): void;
	onDragLeave(event: DragEvent): void;
	onDrop(event: DragEvent): void;
}

/** The feed's side of a tag drag: bind the handlers on the feed's root. */
export function useTagDrop({ findSession, addTag }: TagDropOptions): TagDrop {
	/** The card marked as the drop target, and how */
	let target: HTMLElement | null = null;
	let state: TagDropState | null = null;

	function mark(card: HTMLElement | null, next: TagDropState | null = null) {
		if (target && target !== card) delete target.dataset.tagDrop;
		target = card;
		state = card ? next : null;
		if (card && next) card.dataset.tagDrop = next;
	}

	function cardOf(event: DragEvent): HTMLElement | null {
		const el = event.target;
		return el instanceof Element ? el.closest<HTMLElement>(CARD) : null;
	}

	function hasTag(card: HTMLElement, tag: string | null): boolean {
		if (!tag) return false;
		const id = card.dataset.sessionId;
		return !!id && !!findSession(id)?.tags.includes(tag);
	}

	function onDragOver(event: DragEvent) {
		if (!isTagDrag(event.dataTransfer)) return;
		const card = cardOf(event);
		if (!card) {
			mark(null);
			return;
		}
		// Looked up once per card entered, not on every dragover
		if (card !== target) {
			mark(card, hasTag(card, draggedTag) ? "present" : "add");
		}
		// Not cancelled: no drop where the session already has the tag
		if (state === "present") return;
		event.preventDefault();
		if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
	}

	function onDragLeave(event: DragEvent) {
		if (!target) return;
		const to = event.relatedTarget;
		if (!(to instanceof Node) || !target.contains(to)) mark(null);
	}

	function onDrop(event: DragEvent) {
		if (!event.dataTransfer || !isTagDrag(event.dataTransfer)) return;
		event.preventDefault();
		const card = cardOf(event);
		mark(null);
		const tag = decodeTagDrag(event.dataTransfer);
		const id = card?.dataset.sessionId;
		if (!tag || !id) return;
		const session = findSession(id);
		// Dropping a tag the session already has changes nothing
		if (session && !session.tags.includes(tag)) addTag(id, tag);
	}

	return { onDragOver, onDragLeave, onDrop };
}
