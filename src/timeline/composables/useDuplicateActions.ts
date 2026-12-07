import { type ShallowRef, shallowRef } from "vue";
import type { UndoFn } from "../../composables/useToast";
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
	/** Open tabs were closed or reopened: re-read the windows */
	onOpenTabsChanged(): void | Promise<void>;
}

export interface DuplicateActions {
	/** True while an action runs; another one is ignored meanwhile */
	isProcessing: Readonly<ShallowRef<boolean>>;
	/** Keeps one copy of the group's link (`keptOccurrence`). */
	keepOne(group: DuplicateGroup): Promise<void>;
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
}

const hasTabsApi = () => typeof chrome !== "undefined" && !!chrome.tabs?.remove;

function plural(n: number, word: string, words = `${word}s`): string {
	return `${n} ${n === 1 ? word : words}`;
}

/** "closed 1 open tab, removed 3 saved copies (1 session emptied)" */
function describeRemoval(closed: number, saved: number, emptied: number) {
	const parts: string[] = [];
	if (closed > 0) parts.push(`closed ${plural(closed, "open tab")}`);
	if (saved > 0) {
		parts.push(`removed ${plural(saved, "saved copy", "saved copies")}`);
	}
	let text = parts.join(", ");
	if (emptied > 0) text += ` (${plural(emptied, "session")} emptied)`;
	return text;
}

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

	async function reopen(closed: readonly ClosedTab[]) {
		// In index order, so each one lands where it was
		for (const tab of [...closed].sort((a, b) => a.index - b.index)) {
			const { url, pinned } = tab;
			try {
				await chrome.tabs.create({
					url,
					pinned,
					windowId: tab.windowId,
					index: tab.index,
					active: false,
				});
			} catch {
				// Its window is gone: the current one takes it
				await chrome.tabs
					.create({ url, pinned, active: false })
					.catch(() => {});
			}
		}
		await deps.onOpenTabsChanged();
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
		await deps.onOpenTabsChanged();
		const closed: ClosedTab[] = tabs.map((t) => ({
			url: t.pendingUrl || t.url || "",
			windowId: t.windowId,
			index: t.index,
			pinned: t.pinned,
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

	/** Applies a keep-one plan; resolves with the toast's text and undo */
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
		const closed = await closeTabs(plan.closeTabIds);
		return {
			summary: describeRemoval(closed.count, plan.savedCount, emptied.length),
			undo: combine([savedUndo, closed.undo]),
		};
	}

	function keepOne(group: DuplicateGroup) {
		return runExclusive(async () => {
			try {
				const { summary, undo } = await applyKeepOne([group]);
				if (!undo) return;
				deps.toast.trigger(`Kept one copy: ${summary}`, undo);
			} catch (err) {
				console.error("Failed to keep one copy:", err);
				deps.toast.error("Couldn't remove the other copies");
			}
		});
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
				deps.toast.trigger(
					`Kept one of ${plural(groups.length, "link")}: ${summary}`,
					undo,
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
				if (count > 0) {
					deps.toast.trigger(
						`Closed ${plural(count, "duplicate open tab")}`,
						undo,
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
				deps.toast.trigger(
					`Removed ${plural(removedCount, "duplicate tab")} across ${plural(patches.size, "session")}`,
					() => saveSessions(before),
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
			if (count > 0 && undo) deps.toast.triggerUndo("tab", "Tab closed", undo);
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
