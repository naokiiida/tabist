import type { BackupFile } from "../backup/drive";
import type { RestoreResult } from "../backup/run";
import type { BackupErrorKind, BackupState } from "../backup/types";
import type { MessagePayload, Session } from "../types/session";
import type { KarakeepSyncAllResult, KarakeepSyncResult } from "./karakeep";

/** Every action the service worker's message router understands. */
export type RuntimeAction = MessagePayload["action"];

/** A message for one action: the shared payload fields, `action` narrowed. */
export type ActionMessage<A extends RuntimeAction> = Omit<
	MessagePayload,
	"action"
> & { action: A };

/** The minimal reply of most actions; `error` is set on failure. */
export interface ActionResult {
	success: boolean;
	error?: string;
}

/** Drive actions also say why they failed (e.g. "auth_required"). */
export interface BackupActionResult extends ActionResult {
	errorKind?: BackupErrorKind;
}

/**
 * What the service worker sends back for each action
 * (`src/background/service-worker.ts`, the IPC message router). Fields that
 * only exist on success are optional, since a failure replies
 * `{ success: false, error }`.
 */
export interface ActionResponses {
	/**
	 * `repeated`: a session saved today already held these links, so none
	 * was stored and `session` is that one (sleep still closed the tabs)
	 */
	save_window: ActionResult & { session?: Session | null; repeated?: boolean };
	sleep_window: ActionResult & { session?: Session | null; repeated?: boolean };
	restore_session: ActionResult;
	restore_tab: ActionResult;
	open_timeline: ActionResult;
	/** No handler: the message resolves with no reply */
	get_open_windows: undefined;
	sync_karakeep: ActionResult &
		Partial<Omit<KarakeepSyncResult, "success" | "error">>;
	sync_all_karakeep: ActionResult &
		Partial<Omit<KarakeepSyncAllResult, "success" | "error">>;
	test_alarm_sleep: ActionResult & { count?: number };
	backup_now: ActionResult & { state?: BackupState };
	list_backups: BackupActionResult & { files?: BackupFile[] };
	download_backup: BackupActionResult & { json?: string };
	restore_backup: BackupActionResult & Partial<RestoreResult>;
	discard_tabs: ActionResult & { count?: number };
	open_side_panel: ActionResult;
	open_options: ActionResult;
	get_current_window: { window?: chrome.windows.Window };
}

/** The reply type of action `A`. */
export type ResponseFor<A extends RuntimeAction> = ActionResponses[A];

/**
 * Sends `msg` to the service worker and resolves with its typed reply.
 *
 * - `chrome.runtime.sendMessage` is looked up at call time, so a test that
 *   replaces it after the page loaded (backup.spec) is honoured.
 * - Resolves `undefined` when the runtime API is unavailable (outside the
 *   extension) or when no listener replies.
 * - Rejections (e.g. the worker failing to start) are passed through, like
 *   the promise form of `chrome.runtime.sendMessage`; the caller decides
 *   whether to catch them. Unlike the callback form it never leaves an
 *   "Unchecked runtime.lastError" warning.
 */
export function sendAction<A extends RuntimeAction>(
	msg: ActionMessage<A>,
): Promise<ResponseFor<A> | undefined> {
	if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
		return Promise.resolve(undefined);
	}
	return chrome.runtime.sendMessage(msg) as Promise<ResponseFor<A> | undefined>;
}

/**
 * Opens the Options page: directly when the page may call
 * `runtime.openOptionsPage`, otherwise through the service worker.
 *
 * Returns the underlying call's promise so a caller can act once it settles
 * (the popup closes itself with `openSettings().finally(() => window.close())`);
 * fire-and-forget callers may ignore it. Resolves at once when the runtime
 * API is unavailable. Rejections are passed through, as with `sendAction`.
 */
export function openSettings(): Promise<void> {
	if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
		return chrome.runtime.openOptionsPage();
	}
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		return chrome.runtime.sendMessage({
			action: "open_options",
		}) as Promise<void>;
	}
	return Promise.resolve();
}
