import type { useSessions } from "../../composables/useSessions";
import { t, tn } from "../../i18n";
import { deleteSession, saveSessions } from "../../storage/db";
import type { TabGroupColor } from "../../types/session";
import { type ResponseFor, sendAction } from "../../utils/runtime";
import type {
	MoveTabRequest,
	SessionCommands,
} from "../context/sessionCommands";
import { stackedTabsLabel, TAB_UNDO_KIND, type Toast } from "../context/toast";
import type { OpenedMarks } from "./useOpenedMarks";

/** The extension runtime is there (not when the page is opened as a file) */
const hasRuntime = () =>
	typeof chrome !== "undefined" && !!chrome.runtime?.sendMessage;

interface SessionCommandDeps {
	store: ReturnType<typeof useSessions>;
	toast: Pick<Toast, "trigger" | "error" | "triggerUndo">;
	opened: Pick<OpenedMarks, "mark">;
}

/**
 * Every operation on a saved session or its tabs (`SessionCommands`).
 * Edits go through `store.update`, which shows them at once; a tab edit
 * replaces only the tab it changes, so every other `TabItem` keeps its
 * object identity and its row does not re-render.
 */
export function createSessionCommands({
	store,
	toast,
	opened,
}: SessionCommandDeps): SessionCommands {
	/** Undo for a removal: writes the sessions back as they were. */
	function snapshotSessions(ids: Iterable<string>) {
		const snapshot = store.snapshot(ids);
		return () => saveSessions(snapshot);
	}

	/** Applies `edit` to the session if it exists. */
	async function edit(
		sessionId: string,
		patch: (
			session: NonNullable<ReturnType<typeof store.find>>,
		) => Parameters<typeof store.update>[1],
	) {
		const session = store.find(sessionId);
		if (session) await store.update(sessionId, patch(session));
	}

	function restore(sessionId: string) {
		if (!hasRuntime()) return;
		sendAction({ action: "restore_session", sessionId });
		const count = store.find(sessionId)?.tabs.length;
		toast.trigger(tn("timeline_restoring", count ?? 0));
	}

	async function remove(sessionId: string) {
		const undo = snapshotSessions([sessionId]);
		await deleteSession(sessionId);
		toast.triggerUndo("session", t("common_sessionDeleted"), undo, {
			stackedLabel: (n) => tn("timeline_sessionsRemoved", n),
		});
	}

	async function updateTitle(sessionId: string, title: string) {
		await store.update(sessionId, { title, isExplicitlyNamed: true });
	}

	function togglePin(sessionId: string) {
		return edit(sessionId, (s) => ({ pinned: !s.pinned }));
	}

	function toggleStarSession(sessionId: string) {
		return edit(sessionId, (s) => ({ starred: !s.starred }));
	}

	async function updateColor(
		sessionId: string,
		color: TabGroupColor | undefined,
	) {
		await store.update(sessionId, { color });
	}

	function syncKarakeep(sessionId: string) {
		if (!hasRuntime()) return;
		const report = (res: ResponseFor<"sync_karakeep"> | undefined) => {
			if (res?.success && !res.error) {
				toast.trigger(tn("timeline_karakeepSynced", res.syncedCount ?? 0));
			} else if (res?.success && res.error) {
				toast.error(
					tn(
						"timeline_karakeepSyncedWarnings",
						res.syncedCount ?? 0,
						res.error,
					),
				);
			} else {
				toast.error(res?.error || t("timeline_karakeepFailed"));
			}
		};
		// A worker that fails to answer reads as a failed sync
		sendAction({ action: "sync_karakeep", sessionId }).then(report, () =>
			report(undefined),
		);
	}

	async function addTag(sessionId: string, tag: string) {
		const session = store.find(sessionId);
		if (session && !session.tags.includes(tag)) {
			await store.update(sessionId, { tags: [...session.tags, tag] });
		}
	}

	function removeTag(sessionId: string, tag: string) {
		return edit(sessionId, (s) => ({
			tags: s.tags.filter((other) => other !== tag),
		}));
	}

	async function removeTab(sessionId: string, tabId: string) {
		const session = store.find(sessionId);
		if (!session) return;
		const undo = snapshotSessions([sessionId]);
		const tabs = session.tabs.filter((t) => t.id !== tabId);
		if (tabs.length === 0) {
			await deleteSession(sessionId);
		} else {
			await store.update(sessionId, { tabs });
		}
		toast.triggerUndo(
			TAB_UNDO_KIND,
			t(
				tabs.length === 0
					? "timeline_tabRemovedEmptied"
					: "timeline_tabRemoved",
			),
			undo,
			{ stackedLabel: stackedTabsLabel },
		);
	}

	function openTab(
		url: string,
		background = true,
		sessionId?: string,
		tabId?: string,
	) {
		if (typeof chrome !== "undefined" && chrome.tabs?.create) {
			chrome.tabs.create({ url, active: !background });
		} else {
			window.open(url, "_blank");
		}
		if (sessionId && tabId) opened.mark(sessionId, tabId);
	}

	function updateTabNote(sessionId: string, tabId: string, note: string) {
		return edit(sessionId, (s) => ({
			tabs: s.tabs.map((t) =>
				t.id === tabId ? { ...t, note: note || undefined } : t,
			),
		}));
	}

	function toggleStarTab(sessionId: string, tabId: string) {
		return edit(sessionId, (s) => ({
			tabs: s.tabs.map((t) =>
				t.id === tabId ? { ...t, starred: !t.starred } : t,
			),
		}));
	}

	async function moveTab({
		sourceSessionId,
		targetSessionId,
		tabId,
		targetIndex,
	}: MoveTabRequest) {
		if (sourceSessionId === targetSessionId) {
			const session = store.find(sourceSessionId);
			if (!session) return;
			const fromIndex = session.tabs.findIndex((t) => t.id === tabId);
			if (fromIndex === -1) return;

			const tabs = [...session.tabs];
			const [movedTab] = tabs.splice(fromIndex, 1);

			let insertionIndex = targetIndex;
			if (fromIndex < targetIndex) {
				insertionIndex -= 1;
			}
			insertionIndex = Math.max(0, Math.min(insertionIndex, tabs.length));

			if (insertionIndex === fromIndex) return;

			tabs.splice(insertionIndex, 0, movedTab);
			await store.update(sourceSessionId, { tabs });
			return;
		}

		const sourceSession = store.find(sourceSessionId);
		const targetSession = store.find(targetSessionId);
		if (!sourceSession || !targetSession) return;

		const fromIndex = sourceSession.tabs.findIndex((t) => t.id === tabId);
		if (fromIndex === -1) return;

		const sourceTabs = [...sourceSession.tabs];
		const [movedTab] = sourceTabs.splice(fromIndex, 1);

		const targetTabs = [...targetSession.tabs];
		const insertionIndex = Math.max(
			0,
			Math.min(targetIndex, targetTabs.length),
		);
		targetTabs.splice(insertionIndex, 0, movedTab);

		// The target first: if its write fails, the tab is still in the source
		// (a failure after it leaves the tab in both, never in neither)
		await store.update(targetSessionId, { tabs: targetTabs });
		if (sourceTabs.length === 0) {
			await deleteSession(sourceSessionId);
		} else {
			await store.update(sourceSessionId, { tabs: sourceTabs });
		}
	}

	return {
		restore,
		delete: remove,
		updateTitle,
		togglePin,
		toggleStarSession,
		updateColor,
		syncKarakeep,
		addTag,
		removeTag,
		removeTab,
		openTab,
		updateTabNote,
		toggleStarTab,
		moveTab,
	};
}
