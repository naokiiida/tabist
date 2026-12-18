import { type ShallowRef, shallowRef } from "vue";
import type { UndoFn, UndoOptions } from "../../composables/useToast";
import { editSessions, saveSessions, updateSessions } from "../../storage/db";
import type { Session } from "../../types/session";
import {
	type DuplicateGroup,
	type DuplicateOccurrence,
	planCloseDuplicateTabs,
	planKeepOne,
	planSessionDedup,
	planSessionRemoval,
} from "../../utils/duplicates";
import type { Toast } from "../context/toast";

export interface DuplicateActionDeps {
	/** The duplicate scan the actions work from */
	groups: () => readonly DuplicateGroup[];
	sessions: () => readonly Session[];
	toast: Pick<Toast, "trigger" | "error" | "triggerUndo">;
	/** Removes one saved tab with its own undo toast (`SessionCommands`) */
	removeSavedTab(sessionId: string, tabId: string): Promise<void>;
	/**
	 * Open tabs were closed or reopened: re-reads the windows, resolving once
	 * the view lists what is open now
	 */
	refreshOpenTabs(): Promise<void>;
}

export interface DuplicateActions {
	/** True while an action runs; another one is ignored meanwhile */
	isProcessing: Readonly<ShallowRef<boolean>>;
	/**
	 * Keeps one copy of the group's link (`keptOccurrence`); resolves true
	 * once other copies were removed (false when nothing ran or it failed).
	 */
	keepOne(group: DuplicateGroup): Promise<boolean>;
	/** Keeps one copy of every duplicated link. */
	keepOneOfEach(): Promise<void>;
	/** Closes the extra open tabs of every duplicated URL, keeping one each. */
	closeDuplicateOpenTabs(): Promise<void>;
	/** Removes repeated URLs inside each saved session, in one write. */
	dedupeWithinSessions(): Promise<void>;
	/** Closes or removes one copy. */
	removeOccurrence(occ: DuplicateOccurrence): Promise<void>;
}

/** What it takes to open a closed tab again where it was */
interface ClosedTab {
	url: string;
	windowId: number;
	index: number;
	pinned: boolean;
	/** Its native tab group, if it was in one */
	groupId?: number;
}

const hasTabsApi = () => typeof chrome !== "undefined" && !!chrome.tabs?.remove;

function plural(n: number, word: string, words = `${word}s`): string {
	return `${n} ${n === 1 ? word : words}`;
}

/** What a keep-one removed, for its toast */
interface RemovalCounts {
	closed: number;
	saved: number;
	emptied: number;
	/** Starred, noted or pinned-session copies left in place */
	kept: number;
	/** Some tabs could not be closed */
	tabsFailed: boolean;
}

/**
 * "closed 1 open tab, removed 3 saved copies (1 session emptied; 1 starred,
 * noted or pinned copy left)"
 */
function describeRemoval(c: RemovalCounts) {
	const parts: string[] = [];
	if (c.closed > 0) parts.push(`closed ${plural(c.closed, "open tab")}`);
	if (c.saved > 0) {
		parts.push(`removed ${plural(c.saved, "saved copy", "saved copies")}`);
	}
	let text = parts.join(", ") || "nothing removed";
	const notes: string[] = [];
	if (c.emptied > 0) notes.push(`${plural(c.emptied, "session")} emptied`);
	if (c.kept > 0) {
		notes.push(
			`${plural(c.kept, "starred, noted or pinned copy", "starred, noted or pinned copies")} left`,
		);
	}
	if (c.tabsFailed) notes.push("some tabs couldn't be closed");
	if (notes.length > 0) text += ` (${notes.join("; ")})`;
	return text;
}

/** The view's undos chain onto whatever is on show, so none is dropped */
const KEEP_EARLIER: UndoOptions = { keepEarlier: true };

/**
 * The Duplicates view's writes: keep one copy of a link (or of every link),
 * the bulk cleanups, and removing a single copy. Every change can be undone
 * from the toast, as other removals in Tabist: saved sessions are written
 * back from a snapshot (emptied ones too) and closed tabs reopen where they
 * were.
 */
export function useDuplicateActions(
	deps: DuplicateActionDeps,
): DuplicateActions {
	const isProcessing = shallowRef(false);

	async function runExclusive(action: () => Promise<void>) {
		if (isProcessing.value) return;
		isProcessing.value = true;
		try {
			await action();
		} finally {
			isProcessing.value = false;
		}
	}

	/** Deep copies of the given sessions, for undo */
	function snapshot(ids: Iterable<string>): Session[] {
		const set = new Set(ids);
		return deps
			.sessions()
			.filter((s) => set.has(s.id))
			.map((s) => structuredClone(s));
	}

	/** Puts a reopened tab back in its native group, if that still exists */
	async function regroup(tabId: number | undefined, groupId?: number) {
		if (tabId === undefined || groupId === undefined || groupId < 0) return;
		if (!chrome.tabs.group) return;
		try {
			await chrome.tabs.group({ groupId, tabIds: [tabId] });
		} catch {
			// The group closed meanwhile: the tab stays ungrouped
		}
	}

	async function reopen(closed: readonly ClosedTab[]) {
		// In index order, so each one lands where it was
		for (const tab of [...closed].sort((a, b) => a.index - b.index)) {
			const { url, pinned } = tab;
			try {
				const created = await chrome.tabs.create({
					url,
					pinned,
					windowId: tab.windowId,
					index: tab.index,
					active: false,
				});
				await regroup(created.id, tab.groupId);
			} catch {
				// Its window is gone: the current one takes it
				await chrome.tabs
					.create({ url, pinned, active: false })
					.catch(() => {});
			}
		}
		await deps.refreshOpenTabs();
	}

	/**
	 * Closes the tabs; resolves with how many closed and the undo that opens
	 * them again. Tabs that closed meanwhile are skipped.
	 */
	async function closeTabs(
		tabIds: readonly number[],
	): Promise<{ count: number; undo?: UndoFn }> {
		if (tabIds.length === 0 || !hasTabsApi()) return { count: 0 };
		const found = await Promise.all(
			tabIds.map((id) => chrome.tabs.get(id).catch(() => undefined)),
		);
		const tabs = found.filter((t): t is chrome.tabs.Tab => !!t?.id);
		if (tabs.length === 0) return { count: 0 };
		await chrome.tabs.remove(tabs.map((t) => t.id as number));
		await deps.refreshOpenTabs();
		const closed: ClosedTab[] = tabs.map((t) => ({
			url: t.pendingUrl || t.url || "",
			windowId: t.windowId,
			index: t.index,
			pinned: t.pinned,
			groupId: t.groupId >= 0 ? t.groupId : undefined,
		}));
		return {
			count: tabs.length,
			undo: () => reopen(closed.filter((t) => t.url)),
		};
	}

	/** Runs the undos newest first (the reverse of how the change was made) */
	function combine(undos: readonly (UndoFn | undefined)[]): UndoFn | undefined {
		const list = undos.filter((u): u is UndoFn => !!u);
		if (list.length === 0) return undefined;
		return async () => {
			for (const undo of [...list].reverse()) await undo();
		};
	}

	/**
	 * Applies a keep-one plan; resolves with the toast's text and undo. The
	 * saved copies go in one write first; if closing the tabs then fails, the
	 * undo of that write is still returned (the toast says what failed).
	 */
	async function applyKeepOne(groups: readonly DuplicateGroup[]) {
		const plan = planKeepOne(groups);
		const { patches, emptied } = planSessionRemoval(
			deps.sessions(),
			plan.savedTabIds,
		);
		let savedUndo: UndoFn | undefined;
		if (patches.size > 0 || emptied.length > 0) {
			const before = snapshot([...patches.keys(), ...emptied]);
			await editSessions(patches, emptied);
			savedUndo = () => saveSessions(before);
		}
		let closed: { count: number; undo?: UndoFn } = { count: 0 };
		let tabsFailed = false;
		try {
			closed = await closeTabs(plan.closeTabIds);
		} catch (err) {
			// A tab closed meanwhile or tabs are locked (a drag): the saved
			// copies are gone already, so their undo must still be offered
			if (!savedUndo) throw err;
			console.error("Failed to close duplicate tabs:", err);
			tabsFailed = true;
			await deps.refreshOpenTabs().catch(() => {});
		}
		return {
			summary: describeRemoval({
				closed: closed.count,
				saved: plan.savedCount,
				emptied: emptied.length,
				kept: plan.protectedCount,
				tabsFailed,
			}),
			undo: combine([savedUndo, closed.undo]),
		};
	}

	async function keepOne(group: DuplicateGroup) {
		let applied = false;
		await runExclusive(async () => {
			try {
				const { summary, undo } = await applyKeepOne([group]);
				if (!undo) return;
				applied = true;
				// Link after link, as the list is worked down: one Undo for all
				deps.toast.triggerUndo("link", `Kept one copy: ${summary}`, undo, {
					...KEEP_EARLIER,
					stackedLabel: (n) => `Kept one copy of ${n} links`,
				});
			} catch (err) {
				console.error("Failed to keep one copy:", err);
				deps.toast.error("Couldn't remove the other copies");
			}
		});
		return applied;
	}

	function keepOneOfEach() {
		return runExclusive(async () => {
			try {
				const groups = deps.groups();
				const { summary, undo } = await applyKeepOne(groups);
				if (!undo) {
					deps.toast.trigger("No duplicates to remove");
					return;
				}
				deps.toast.triggerUndo(
					"keep-all",
					`Kept one of ${plural(groups.length, "link")}: ${summary}`,
					undo,
					KEEP_EARLIER,
				);
			} catch (err) {
				console.error("Failed to keep one of every link:", err);
				deps.toast.error("Couldn't remove the duplicates");
			}
		});
	}

	function closeDuplicateOpenTabs() {
		return runExclusive(async () => {
			try {
				const { count, undo } = await closeTabs(
					planCloseDuplicateTabs(deps.groups()),
				);
				if (count > 0 && undo) {
					deps.toast.triggerUndo(
						"close-duplicates",
						`Closed ${plural(count, "duplicate open tab")}`,
						undo,
						KEEP_EARLIER,
					);
				} else {
					deps.toast.trigger("No duplicate open tabs to close");
				}
			} catch (err) {
				console.error("Failed to close duplicate open tabs:", err);
				deps.toast.error("Couldn't close the duplicate tabs");
			}
		});
	}

	function dedupeWithinSessions() {
		return runExclusive(async () => {
			try {
				const { patches, removedCount } = planSessionDedup(deps.sessions());
				if (patches.size === 0) {
					deps.toast.trigger("No duplicate tabs within sessions");
					return;
				}
				const before = snapshot(patches.keys());
				// Every deduplicated session in one write; each keeps the first
				// tab of every URL, so none ends up empty
				await updateSessions(patches);
				deps.toast.triggerUndo(
					"session-dedup",
					`Removed ${plural(removedCount, "duplicate tab")} across ${plural(patches.size, "session")}`,
					() => saveSessions(before),
					KEEP_EARLIER,
				);
			} catch (err) {
				console.error("Failed to remove duplicates from sessions:", err);
				deps.toast.error("Couldn't remove the duplicate session tabs");
			}
		});
	}

	async function removeOccurrence(occ: DuplicateOccurrence) {
		if (occ.type === "session") {
			if (occ.sessionId && occ.sessionTabId) {
				await deps.removeSavedTab(occ.sessionId, occ.sessionTabId);
			}
			return;
		}
		if (typeof occ.tabId !== "number") return;
		try {
			const { count, undo } = await closeTabs([occ.tabId]);
			// Stacks with saved copies removed in a row ("3 tabs removed")
			if (count > 0 && undo) {
				deps.toast.triggerUndo("tab", "Tab closed", undo, KEEP_EARLIER);
			}
		} catch (err) {
			console.error("Failed to close tab:", err);
			deps.toast.error("Couldn't close the tab");
		}
	}

	return {
		isProcessing,
		keepOne,
		keepOneOfEach,
		closeDuplicateOpenTabs,
		dedupeWithinSessions,
		removeOccurrence,
	};
}
