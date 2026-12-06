import type { InjectionKey } from "vue";
import type { TabGroupColor } from "../../types/session";

/** Moves one saved tab to `targetIndex` of a session (the same one or another). */
export interface MoveTabRequest {
	sourceSessionId: string;
	targetSessionId: string;
	tabId: string;
	/** Index in the target's tab list before the move */
	targetIndex: number;
}

/**
 * Every operation on a saved session or its tabs, one method per
 * `<SessionCard>` command emit (same names, camel-cased, same arguments).
 * Implemented once by the timeline root (`createSessionCommands`, branch A)
 * from today's App handlers; selection emits are not commands (see
 * `TabSelectionContext`). Consumed through `SESSION_COMMANDS` from roadmap
 * F1 on; during the refactor only the timeline root uses it.
 *
 * Methods resolve once storage is written; failures surface through the
 * storage write-error toast, not through rejections the caller must handle.
 */
export interface SessionCommands {
	/** Reopens the session's tabs in a new window and toasts it. */
	restore(sessionId: string): void;
	/** Deletes the session, with an undo toast. */
	delete(sessionId: string): Promise<void>;
	/** Renames the session and marks it explicitly named. */
	updateTitle(sessionId: string, title: string): Promise<void>;
	togglePin(sessionId: string): Promise<void>;
	toggleStarSession(sessionId: string): Promise<void>;
	/** `undefined` clears the colour. */
	updateColor(
		sessionId: string,
		color: TabGroupColor | undefined,
	): Promise<void>;
	/** Pushes the session to Karakeep and toasts the result. */
	syncKarakeep(sessionId: string): void;
	/** Adds `tag` unless the session already has it. */
	addTag(sessionId: string, tag: string): Promise<void>;
	removeTag(sessionId: string, tag: string): Promise<void>;
	/** Removes a tab (deleting an emptied session), with an undo toast. */
	removeTab(sessionId: string, tabId: string): Promise<void>;
	/**
	 * Opens `url` in a new tab (in the background unless `background` is
	 * false); with a session and tab id, also marks the row as opened.
	 */
	openTab(
		url: string,
		background?: boolean,
		sessionId?: string,
		tabId?: string,
	): void;
	/** An empty `note` removes the note. */
	updateTabNote(sessionId: string, tabId: string, note: string): Promise<void>;
	toggleStarTab(sessionId: string, tabId: string): Promise<void>;
	/** Reorders within a session or moves across (deleting an emptied source). */
	moveTab(request: MoveTabRequest): Promise<void>;
}

/** Provided by the timeline root (branch A); injected from roadmap F1 on. */
export const SESSION_COMMANDS: InjectionKey<SessionCommands> =
	Symbol("session-commands");
