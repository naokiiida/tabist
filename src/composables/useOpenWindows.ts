import { onScopeDispose, type Ref, type ShallowRef, shallowRef } from "vue";
import { deriveWindowName, type NamingGroup } from "../utils/naming";

// Coalesces bursts (a page load fires several onUpdated events)
const REFRESH_DELAY_MS = 100;

/** The fields a live row, the window's name and the dedup scan read. */
export interface SlimTab {
	id: number;
	windowId: number;
	url: string;
	title: string;
	favIconUrl?: string;
	active: boolean;
	/** Chrome's group id; -1 when ungrouped */
	groupId: number;
}

/** Selection / batch source id of a live window's rows */
export type LiveSourceId = `window:${number}`;

/**
 * One open window as the selection and batch actions see it: its rows by
 * `id`, a list that keeps its identity while nothing shown changed, and a
 * re-read for after a change made from the page.
 */
export interface LiveTabSource {
	id: LiveSourceId;
	windowId: number;
	tabs: Readonly<ShallowRef<readonly SlimTab[]>>;
	refresh(): Promise<void>;
}

/** A live window as the Open Windows view renders it */
export interface LiveWindow extends LiveTabSource {
	/** The window's titled tab groups, for its name */
	groups: Readonly<ShallowRef<readonly NamingGroup[]>>;
}

export const liveSourceId = (windowId: number): LiveSourceId =>
	`window:${windowId}`;

/** True for the source id of a live window's rows (not a saved session). */
export function isLiveSource(id: string): id is LiveSourceId {
	return /^window:\d+$/.test(id);
}

/** A window's derived name ("Work", "github.com, mdn.dev +2", "Evening"). */
export function windowName(win: LiveWindow): string {
	return deriveWindowName(win.tabs.value, { groups: win.groups.value });
}

// onUpdated fields a row, the window's name or the dedup scan shows; any
// other change (status, audible, discarded, …) leaves the list as it was
const SHOWN_FIELDS = ["url", "title", "favIconUrl", "groupId"] as const;

const EMPTY_TABS: readonly SlimTab[] = Object.freeze([]);
const EMPTY_GROUPS: readonly NamingGroup[] = Object.freeze([]);

const hasChrome = () => typeof chrome !== "undefined" && !!chrome.tabs?.query;

/** Leaves out tabs without a URL yet and this extension's own pages. */
function slimTabs(tabs: readonly chrome.tabs.Tab[] = []): SlimTab[] {
	const ownId = chrome.runtime?.id || "---";
	const out: SlimTab[] = [];
	for (const t of tabs) {
		if (t.id === undefined || !t.url || t.url.includes(ownId)) continue;
		out.push({
			id: t.id,
			windowId: t.windowId,
			url: t.url,
			title: t.title ?? "",
			favIconUrl: t.favIconUrl || undefined,
			active: !!t.active,
			groupId: t.groupId ?? -1,
		});
	}
	return out;
}

function sameTabs(a: readonly SlimTab[], b: readonly SlimTab[]): boolean {
	if (a.length !== b.length) return false;
	for (let i = 0; i < a.length; i++) {
		const x = a[i];
		const y = b[i];
		if (
			x.id !== y.id ||
			x.windowId !== y.windowId ||
			x.url !== y.url ||
			x.title !== y.title ||
			x.favIconUrl !== y.favIconUrl ||
			x.active !== y.active ||
			x.groupId !== y.groupId
		) {
			return false;
		}
	}
	return true;
}

function sameGroups(
	a: readonly NamingGroup[],
	b: readonly NamingGroup[],
): boolean {
	return (
		a.length === b.length &&
		a.every((g, i) => g.id === b[i].id && g.title === b[i].title)
	);
}

const isShown = (win: chrome.windows.Window) =>
	win.id !== undefined &&
	(win.type === undefined || win.type === "normal") &&
	!win.incognito;

/**
 * Every normal window of the profile, live (incognito ones are left out).
 *
 * One `getAll` reads them all at first; after that each window re-reads
 * only its own tabs (`tabs.query({ windowId })`), 100 ms after the last
 * tab event naming it, so an idle index costs no CPU and a page load in one
 * window leaves the others alone. Each window's list keeps its identity
 * while nothing shown changed, so its section does not re-render.
 */
export function useOpenWindows() {
	// The list holds stable per-window objects; it is replaced only when a
	// window opens or closes
	const windows = shallowRef<readonly LiveWindow[]>([]);
	const focusedWindowId = shallowRef<number>();
	const timers = new Map<number, ReturnType<typeof setTimeout>>();
	let disposed = false;

	const find = (windowId: number) =>
		windows.value.find((w) => w.windowId === windowId);

	/** Looks a live window up by its selection source id. */
	function source(id: string): LiveWindow | undefined {
		return isLiveSource(id) ? find(Number(id.slice(7))) : undefined;
	}

	async function readGroups(
		windowId: number,
		tabs: readonly SlimTab[],
	): Promise<NamingGroup[]> {
		if (!chrome.tabGroups?.query || !tabs.some((t) => t.groupId >= 0)) {
			return [];
		}
		try {
			const groups = await chrome.tabGroups.query({ windowId });
			return groups.map((g) => ({ id: g.id, title: g.title }));
		} catch {
			return [];
		}
	}

	function apply(
		win: LiveWindow,
		tabs: readonly SlimTab[],
		groups: readonly NamingGroup[],
	) {
		const tabsRef = win.tabs as ShallowRef<readonly SlimTab[]>;
		const groupsRef = win.groups as ShallowRef<readonly NamingGroup[]>;
		if (!sameTabs(tabs, tabsRef.value)) {
			tabsRef.value = tabs.length ? tabs : EMPTY_TABS;
		}
		if (!sameGroups(groups, groupsRef.value)) {
			groupsRef.value = groups.length ? groups : EMPTY_GROUPS;
		}
	}

	function createWindow(windowId: number): LiveWindow {
		const win: LiveWindow = {
			id: liveSourceId(windowId),
			windowId,
			tabs: shallowRef(EMPTY_TABS),
			groups: shallowRef(EMPTY_GROUPS),
			refresh: () => refreshWindow(windowId),
		};
		return win;
	}

	/** Re-reads one window's tabs. */
	async function refreshWindow(windowId: number): Promise<void> {
		if (!hasChrome()) return;
		try {
			const tabs = slimTabs(await chrome.tabs.query({ windowId }));
			const groups = await readGroups(windowId, tabs);
			const win = find(windowId);
			if (win && !disposed) apply(win, tabs, groups);
		} catch {
			// The window closed meanwhile; windows.onRemoved drops it
		}
	}

	/**
	 * Windows opened or closed while a `refreshAll` awaits, so its snapshot
	 * neither drops a window opened meanwhile nor brings back a closed one
	 */
	interface WindowJournal {
		created: Set<number>;
		removed: Set<number>;
	}
	const journals = new Set<WindowJournal>();

	/** Re-reads every window (on load, and after the dedup tool closes tabs). */
	async function refreshAll(): Promise<void> {
		if (!hasChrome() || !chrome.windows?.getAll) return;
		const journal: WindowJournal = { created: new Set(), removed: new Set() };
		journals.add(journal);
		try {
			const all = (
				await chrome.windows.getAll({ populate: true, windowTypes: ["normal"] })
			).filter(isShown);
			if (disposed) return;
			// Stable objects for known windows, in getAll's (creation) order
			const read = all.map(
				(w) => find(w.id as number) ?? createWindow(w.id as number),
			);
			const tabs = all.map((w) => slimTabs(w.tabs));
			const groups = await Promise.all(
				read.map((win, i) => readGroups(win.windowId, tabs[i])),
			);
			if (disposed) return;
			read.forEach((win, i) => {
				apply(win, tabs[i], groups[i]);
			});
			// Reconcile with the window events that arrived during the awaits:
			// drop the windows closed meanwhile and keep the ones opened meanwhile
			// (onWindowCreated listed them and scheduled their own read)
			const next = read.filter((w) => !journal.removed.has(w.windowId));
			for (const id of journal.created) {
				if (journal.removed.has(id) || next.some((w) => w.windowId === id)) {
					continue;
				}
				const created = find(id);
				if (created) next.push(created);
			}
			const prev = windows.value;
			if (next.length !== prev.length || next.some((w, i) => w !== prev[i])) {
				windows.value = next;
			}
			const focused = all.find((w) => w.focused)?.id;
			if (focused !== undefined && !journal.removed.has(focused)) {
				focusedWindowId.value = focused;
			}
		} catch {
			// keep what is shown
		} finally {
			journals.delete(journal);
		}
	}

	function schedule(windowId: number | undefined) {
		if (windowId === undefined || !find(windowId)) return;
		const pending = timers.get(windowId);
		if (pending) clearTimeout(pending);
		timers.set(
			windowId,
			setTimeout(() => {
				timers.delete(windowId);
				refreshWindow(windowId);
			}, REFRESH_DELAY_MS),
		);
	}

	/** The window holding `tabId`, as currently shown */
	function windowOfTab(tabId: number): number | undefined {
		for (const w of windows.value) {
			if (w.tabs.value.some((t) => t.id === tabId)) return w.windowId;
		}
		return undefined;
	}

	// Tab events carry the window they touch
	const onCreated = (tab: chrome.tabs.Tab) => schedule(tab.windowId);
	const onRemoved = (_id: number, info: chrome.tabs.OnRemovedInfo) => {
		if (!info.isWindowClosing) schedule(info.windowId);
	};
	const onMoved = (_id: number, info: chrome.tabs.OnMovedInfo) =>
		schedule(info.windowId);
	const onActivated = (info: chrome.tabs.OnActivatedInfo) =>
		schedule(info.windowId);
	const onAttached = (_id: number, info: chrome.tabs.OnAttachedInfo) =>
		schedule(info.newWindowId);
	const onDetached = (_id: number, info: chrome.tabs.OnDetachedInfo) =>
		schedule(info.oldWindowId);
	const onReplaced = (_added: number, removed: number) =>
		schedule(windowOfTab(removed));
	const onUpdated = (
		_id: number,
		changeInfo: chrome.tabs.OnUpdatedInfo,
		tab: chrome.tabs.Tab,
	) => {
		if (SHOWN_FIELDS.some((f) => f in changeInfo)) schedule(tab.windowId);
	};
	const onGroupUpdated = (group: chrome.tabGroups.TabGroup) =>
		schedule(group.windowId);

	const onWindowCreated = (win: chrome.windows.Window) => {
		if (!isShown(win)) return;
		for (const j of journals) j.created.add(win.id as number);
		if (find(win.id as number)) return;
		const created = createWindow(win.id as number);
		windows.value = [...windows.value, created];
		schedule(created.windowId);
	};
	const onWindowRemoved = (windowId: number) => {
		const pending = timers.get(windowId);
		if (pending) clearTimeout(pending);
		timers.delete(windowId);
		for (const j of journals) j.removed.add(windowId);
		if (!find(windowId)) return;
		windows.value = windows.value.filter((w) => w.windowId !== windowId);
	};
	const onFocusChanged = (windowId: number) => {
		if (windowId !== chrome.windows.WINDOW_ID_NONE) {
			focusedWindowId.value = windowId;
		}
	};

	type Listener = [chrome.events.Event<never>, (...args: never[]) => void];
	const listeners = (): Listener[] => {
		if (!hasChrome()) return [];
		const list: Listener[] = [
			[chrome.tabs.onCreated, onCreated],
			[chrome.tabs.onRemoved, onRemoved],
			[chrome.tabs.onMoved, onMoved],
			[chrome.tabs.onActivated, onActivated],
			[chrome.tabs.onAttached, onAttached],
			[chrome.tabs.onDetached, onDetached],
			[chrome.tabs.onReplaced, onReplaced],
			[chrome.tabs.onUpdated, onUpdated],
		];
		if (chrome.tabGroups?.onUpdated) {
			list.push([chrome.tabGroups.onUpdated, onGroupUpdated]);
		}
		if (chrome.windows?.onCreated) {
			list.push(
				[chrome.windows.onCreated, onWindowCreated],
				[chrome.windows.onRemoved, onWindowRemoved],
				[chrome.windows.onFocusChanged, onFocusChanged],
			);
		}
		return list.filter(([event]) => !!event);
	};

	const registered = listeners();
	for (const [event, fn] of registered) event.addListener(fn as never);

	onScopeDispose(() => {
		disposed = true;
		for (const t of timers.values()) clearTimeout(t);
		timers.clear();
		for (const [event, fn] of registered) event.removeListener(fn as never);
	});

	/** Tabs open across every window, host first when one is given */
	function allTabs(firstWindowId?: number): readonly SlimTab[] {
		const list = windows.value;
		const first = list.find((w) => w.windowId === firstWindowId);
		const out: SlimTab[] = first ? [...first.tabs.value] : [];
		for (const w of list) if (w !== first) out.push(...w.tabs.value);
		return out;
	}

	return {
		windows: windows as Readonly<Ref<readonly LiveWindow[]>>,
		focusedWindowId: focusedWindowId as Readonly<Ref<number | undefined>>,
		source,
		allTabs,
		refreshAll,
		refreshWindow,
	};
}

export type OpenWindows = ReturnType<typeof useOpenWindows>;
