/**
 * The drag payload of a saved tab row. Rows of one session card are dropped
 * on another card (move) or on the live window (open); other apps receive
 * the URL as plain text.
 */
export interface TabDragPayload {
	sessionId: string;
	tabId: string;
	url: string;
	title: string;
}

/** The DataTransfer methods the helpers use (a fake works in tests). */
export type TabDragTransfer = Pick<DataTransfer, "setData" | "getData">;

/** MIME type of the JSON payload */
export const TAB_DRAG_MIME = "application/json";

/**
 * Whether a drag carries a saved row's payload (readable during `dragover`,
 * when the payload itself is not). A rail tag's drag does not.
 */
export function isTabDrag(
	dt: Pick<DataTransfer, "types"> | null | undefined,
): boolean {
	return !!dt && Array.from(dt.types).includes(TAB_DRAG_MIME);
}

/**
 * Writes `payload` as JSON plus its URL as `text/plain`. Setting
 * `effectAllowed` stays with the caller.
 */
export function encodeTabDrag(
	dt: TabDragTransfer,
	payload: TabDragPayload,
): void {
	dt.setData(TAB_DRAG_MIME, JSON.stringify(payload));
	dt.setData("text/plain", payload.url);
}

/**
 * Reads a payload written by `encodeTabDrag`. Returns null when the drag
 * carries no JSON, invalid JSON, or JSON without a session and tab id (for
 * example a link dragged in from another page).
 */
export function decodeTabDrag(dt: TabDragTransfer): TabDragPayload | null {
	let data: unknown;
	try {
		const raw = dt.getData(TAB_DRAG_MIME);
		if (!raw) return null;
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	if (typeof data !== "object" || data === null) return null;
	const { sessionId, tabId, url, title } = data as Record<string, unknown>;
	if (typeof sessionId !== "string" || !sessionId) return null;
	if (typeof tabId !== "string" || !tabId) return null;
	return {
		sessionId,
		tabId,
		url: typeof url === "string" ? url : "",
		title: typeof title === "string" ? title : "",
	};
}
