/**
 * The drag payload of a rail tag, dropped on a session card to tag it. It
 * has its own MIME type, so no tab drop target (another card's rows, the
 * live window) mistakes it for a saved row, and it carries no `text/plain`,
 * so a text field or another app receives nothing from it.
 */

/** The DataTransfer parts the helpers use (a fake works in tests). */
export type TagDragTransfer = Pick<DataTransfer, "setData" | "getData">;

/** MIME type of the tag (the payload is the tag itself) */
export const TAG_DRAG_MIME = "application/x-tabist-tag";

/** Writes `tag` as the drag's payload. Setting `effectAllowed` stays with the caller. */
export function encodeTagDrag(dt: TagDragTransfer, tag: string): void {
	dt.setData(TAG_DRAG_MIME, tag);
}

/**
 * Whether a drag carries a tag. Readable during `dragover`, when the
 * payload itself is not (only its types are).
 */
export function isTagDrag(
	dt: Pick<DataTransfer, "types"> | null | undefined,
): boolean {
	return !!dt && Array.from(dt.types).includes(TAG_DRAG_MIME);
}

/** The tag a drop carries, or null (no tag, or a blank one). */
export function decodeTagDrag(dt: TagDragTransfer): string | null {
	const tag = dt.getData(TAG_DRAG_MIME).trim();
	return tag || null;
}
