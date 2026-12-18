import { nextTick } from "vue";
import { useCopyPreference } from "../composables/useCopyPreference";
import { targetsAt } from "../composables/useKeymap";
import { liveSourceId } from "../composables/useOpenWindows";
import { t } from "../i18n";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../types/session";
import {
	copyToClipboard,
	EXPORT_FORMATS,
	formatSession,
} from "../utils/export";
import { cardOf, dispatchCardEdit } from "./cardEdit";
import { defineCommand } from "./define";
import { colorCommandId } from "./navHelp";
import type { CommandDeps, CommandFactory, CommandTarget } from "./types";

/**
 * The vim-style commands of the timeline (roadmap F7; metadata, keys and
 * cheat sheet in `navMeta.ts` and `navHelp.ts`).
 *
 * The cursor is real DOM focus: a row's `a.tab-title` (saved sessions and
 * open windows alike), a saved session's header (the session cursor), or
 * the collapse button of a collapsed open window. No reactive per-row or
 * per-card state, so the cards' `v-memo` is untouched; every key reads the
 * DOM when pressed. Moving past the last mounted row mounts more of the
 * feed (`FEED_MOUNT`).
 *
 * Sessions and rows are two levels, as in a tree view (WAI-ARIA treeview):
 * `h` goes from a row up to its session, and on the session collapses it;
 * `l` (or Enter) on a session expands it and goes back down to the row it
 * came from (else its first row). A click on a card's header or background
 * also puts the cursor on the session. A session is not a stop of its own
 * in the `j`/`k` order (a collapsed one is, as before), so `j` and `k`
 * still walk row by row: from a session they go on to the rows after or
 * before it. `J`/`K` keep the level: from a row to the next session's first
 * row, from a session to the next session.
 */

/** Dispatched on `window` by `?`; `KeyHints` opens the cheat sheet. */
export const KEY_HINTS_EVENT = "tabist:key-hints";

const FEED = ".feed-content";
const STREAM = ".sessions-stream";
/** A saved card, an open window's section or a duplicated link (Duplicates) */
const SECTION = ".session-card, .active-window-section, .dup-group";
const ROW = ".tab-item, .active-tab-row, .dup-occ";
const ROW_STOP =
	".tab-item a.tab-title, .active-tab-row a.tab-title, .dup-occ a.tab-title";
/** A saved session card */
const CARD = ".session-card";
/** A saved session's header: the session cursor (`SessionCard`) */
const SESSION_STOP = `${CARD} > .session-sticky-header`;
/** A collapsed section: a saved session's header, an open window's button */
const HEADER_STOP = `${CARD}.is-collapsed > .session-sticky-header, .collapse-btn[aria-expanded="false"]:not(${CARD} *)`;
const STOPS = `${ROW_STOP}, ${HEADER_STOP}`;
/** Containers whose hidden state hides every stop inside (filters, views) */
const HIDING_BOXES = [STREAM, ".timeline-group", ".card-slot"];
/** Keys pressed in these stay theirs (roving focus, typeahead) */
const OVERLAY = '[role="menu"],[role="listbox"],[role="dialog"],[popover]';
const TARGET_SELECTOR = "[data-session-id],[data-tab-id],[data-live-tab-id]";

/** How long a move past the mounted rows waits for the feed to grow */
const GROW_WAIT_FRAMES = 30;

const isShown = (el: Element) => el.checkVisibility();

function feedRoot(): HTMLElement | null {
	return document.querySelector<HTMLElement>(FEED);
}

function activeElement(): HTMLElement | null {
	const el = document.activeElement;
	return el instanceof HTMLElement && el !== document.body ? el : null;
}

/** Focus is in a menu, listbox, dialog or popover: its keys stay its own */
export function inOverlay(): boolean {
	return !!activeElement()?.closest(OVERLAY);
}

/** Whether `el` is inside the feed (saved sessions and open windows) */
export function inFeed(el: Element): boolean {
	return !!el.closest(FEED);
}

/** Whether `el` is a cursor stop: a row's title, a session, a collapsed section */
export function isCursorStop(el: Element): boolean {
	return (el.matches(STOPS) || el.matches(SESSION_STOP)) && inFeed(el);
}

/** Whether `el` is a saved session's header, the session cursor */
export function isSessionStop(el: Element): boolean {
	return el.matches(SESSION_STOP) && inFeed(el);
}

/** A saved card's session cursor (its header) */
function sessionStopOf(card: Element): HTMLElement | null {
	return card.querySelector<HTMLElement>(":scope > .session-sticky-header");
}

function stopsIn(root: ParentNode | null): HTMLElement[] {
	return root ? [...root.querySelectorAll<HTMLElement>(STOPS)] : [];
}

/** The outermost hidden container of `el` among `HIDING_BOXES` */
function hiddenBox(el: Element): Element | null {
	for (const selector of HIDING_BOXES) {
		const box = el.closest(selector);
		if (box && !isShown(box)) return box;
	}
	return null;
}

/**
 * The first shown element of `list` from index `from` on, stepping by `dir`;
 * -1 when none. Skips a hidden card, group or the whole feed in one go.
 */
function nextShown(list: readonly HTMLElement[], from: number, dir: 1 | -1) {
	let i = from;
	while (i >= 0 && i < list.length) {
		const el = list[i];
		if (isShown(el)) return i;
		const box = hiddenBox(el);
		i += dir;
		if (box)
			while (i >= 0 && i < list.length && box.contains(list[i])) i += dir;
	}
	return -1;
}

/**
 * Index of the first element of `list` (in document order) that is `ref`,
 * contains it, or comes after it.
 */
function indexAtOrAfter(list: readonly Element[], ref: Element): number {
	let lo = 0;
	let hi = list.length;
	while (lo < hi) {
		const mid = (lo + hi) >> 1;
		const el = list[mid];
		const pos = ref.compareDocumentPosition(el);
		const before =
			el !== ref &&
			(pos & Node.DOCUMENT_POSITION_PRECEDING) !== 0 &&
			(pos & Node.DOCUMENT_POSITION_CONTAINS) === 0;
		if (before) lo = mid + 1;
		else hi = mid;
	}
	return lo;
}

/** Bottom of the page's sticky top header */
function topCover(): number {
	return (
		document.querySelector(".top-header")?.getBoundingClientRect().bottom ?? 0
	);
}

/**
 * Whether the cursor stop `el` is on show and at least partly on screen,
 * below the sticky top header (useFocusRelease puts the cursor back on it
 * only then: after a scroll or a jump elsewhere, the next move starts
 * from the top of the screen instead).
 */
export function cursorOnScreen(el: HTMLElement): boolean {
	if (!el.isConnected || !isCursorStop(el) || !isShown(el)) return false;
	const box = el.getBoundingClientRect();
	return box.bottom > topCover() && box.top < window.innerHeight;
}

/**
 * Where a move starts from: the focused element inside the feed, else the
 * row at the top of the screen (below the sticky headers).
 */
function reference(
	feed: HTMLElement,
): { el: Element; focused: boolean } | null {
	const active = activeElement();
	if (active && feed.contains(active)) return { el: active, focused: true };
	const box = feed.getBoundingClientRect();
	// Below the top header and a session header stuck under it
	const hit = document.elementFromPoint(
		box.left + box.width / 2,
		Math.max(box.top, topCover()) + 48,
	);
	if (!hit || !feed.contains(hit)) return null;
	return { el: hit.closest(ROW) ?? hit, focused: false };
}

/** Focuses `el` and scrolls it into view, clear of the sticky headers. */
function focusStop(el: HTMLElement): void {
	el.focus({ preventScroll: true });
	if (el.matches(SESSION_STOP)) {
		// A session's header sticks while its card is on screen: scroll only
		// when it is off screen, bringing the card's top under the top header
		const cover = topCover();
		const box = el.getBoundingClientRect();
		const card = el.closest(CARD);
		if (card && (box.top < cover || box.bottom > window.innerHeight)) {
			window.scrollBy({ top: card.getBoundingClientRect().top - cover });
		}
		return;
	}
	el.scrollIntoView({ block: "nearest" });
	let cover = topCover();
	const header = el.closest(SECTION)?.querySelector(":scope > header");
	if (header && !header.contains(el)) {
		cover = Math.max(cover, header.getBoundingClientRect().bottom);
	}
	const top = el.getBoundingClientRect().top;
	if (top < cover) window.scrollBy({ top: top - cover - 4 });
}

function frame(): Promise<void> {
	return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

/** The section's first stop: its first shown row, else its head */
function firstStopOf(section: Element): HTMLElement | null {
	const rows = [...section.querySelectorAll<HTMLElement>(ROW_STOP)];
	const i = nextShown(rows, 0, 1);
	return i === -1 ? headStopOf(section) : rows[i];
}

/** A section's head: a saved session's header, an open window's button */
function headStopOf(section: Element): HTMLElement | null {
	return section.matches(CARD)
		? sessionStopOf(section)
		: collapseButtonOf(section);
}

function collapseButtonOf(section: Element): HTMLElement | null {
	return section.querySelector<HTMLElement>(":scope > header .collapse-btn");
}

/**
 * The row `h` left for its session: `l`, Enter or Esc on that session go
 * back to it. Kept by ids, so it outlives the rows `h h` unmounts (the
 * collapsed session reopens at that row), and only while the session's
 * header keeps the focus `h` gave it: the focus leaving that header, a
 * click in the card or one use forgets it. A session reached another way
 * (a click, `J`/`K`) goes down to its first row, and Esc lets go.
 */
let returnTo: { sessionId: string; tabId: string } | null = null;
let watchingReturn = false;

function rememberReturnRow(card: HTMLElement, row: Element | null): void {
	const sessionId = card.dataset.sessionId;
	const tabId = row?.closest<HTMLElement>("[data-tab-id]")?.dataset.tabId;
	returnTo = sessionId && tabId ? { sessionId, tabId } : null;
	if (watchingReturn) return;
	watchingReturn = true;
	document.addEventListener("focusout", (event) => {
		if (event.target instanceof Element && event.target.matches(SESSION_STOP)) {
			returnTo = null;
		}
	});
}

/** Forgets the row `h` left: a click put the cursor on the session */
export function forgetReturnRow(): void {
	returnTo = null;
}

/** The row `h` left in `card`, if on show; forgets it either way */
function takeReturnRow(card: Element, to = returnTo): HTMLElement | null {
	returnTo = null;
	if (!to || (card as HTMLElement).dataset.sessionId !== to.sessionId) {
		return null;
	}
	const row = card.querySelector<HTMLElement>(
		`[data-tab-id="${CSS.escape(to.tabId)}"] a.tab-title`,
	);
	return row && isShown(row) ? row : null;
}

/**
 * From a session down to its rows (`l`, Enter on the session): expands it
 * if collapsed, then focuses the row `h` came from, else its first row.
 */
export async function enterSession(card: HTMLElement): Promise<void> {
	// Read first: expanding may move the focus off the header
	const to = returnTo;
	const button = collapseButtonOf(card);
	if (button?.getAttribute("aria-expanded") === "false") {
		button.click();
		await nextTick();
	}
	const stop = takeReturnRow(card, to) ?? firstStopOf(card);
	if (stop) focusStop(stop);
}

/**
 * Esc on a session: back to the row `h` came from when it is on screen,
 * else the focus is dropped (the next move starts from the top of the
 * screen), like Esc from a control outside the feed.
 */
export function leaveSession(head: HTMLElement): void {
	const card = head.closest(CARD);
	const row = card ? takeReturnRow(card) : null;
	if (row && cursorOnScreen(row)) {
		row.focus({ preventScroll: true });
	} else {
		head.blur();
	}
}

/** The targets around the focused element, most specific first */
function focusedTargets(): CommandTarget[] {
	return targetsAt(activeElement());
}

function focusedTarget<K extends CommandTarget["kind"]>(
	...kinds: K[]
): Extract<CommandTarget, { kind: K }> | undefined {
	return focusedTargets().find((t) => kinds.includes(t.kind as K)) as
		| Extract<CommandTarget, { kind: K }>
		| undefined;
}

export const navCommandFactory: CommandFactory = (deps: CommandDeps) => {
	const { feed, session: commands, selection, toast, findSession } = deps;

	/** The stream of saved sessions is on show (not the Open Windows view) */
	function streamShown(): boolean {
		const stream = document.querySelector(STREAM);
		return !!stream && isShown(stream);
	}

	/**
	 * Mounts more of the feed after the last mounted row: the rest of `cardId`
	 * if it is partly mounted, else whatever the progressive mount adds next.
	 * Resolves with whether anything was added.
	 */
	async function grow(cardId: string | undefined): Promise<boolean> {
		if (feed.allMounted.value || !streamShown()) return false;
		const before = feed.limit.value;
		if (cardId) await feed.ensureMounted(cardId);
		for (
			let i = 0;
			i < GROW_WAIT_FRAMES &&
			feed.limit.value === before &&
			!feed.allMounted.value;
			i++
		) {
			await frame();
		}
		await nextTick();
		return feed.limit.value !== before;
	}

	async function moveRow(dir: 1 | -1): Promise<void> {
		const root = feedRoot();
		if (!root) return;
		const ref = reference(root);
		let stops = stopsIn(root);
		let at = ref ? indexAtOrAfter(stops, ref.el) : 0;
		const exact =
			!!ref?.focused &&
			at < stops.length &&
			(stops[at] === ref.el || stops[at].contains(ref.el));
		// From a focused stop (or anything before one), step past it; from
		// the top of the screen, land on the row there
		const fromIndex = (i: number) =>
			ref?.focused ? (dir === 1 ? (exact ? i + 1 : i) : i - 1) : i;
		let next = nextShown(stops, fromIndex(at), dir);
		if (next === -1 && dir === 1 && ref) {
			if (await grow(cardOf(ref.el)?.dataset.sessionId)) {
				stops = stopsIn(root);
				at = indexAtOrAfter(stops, ref.el);
				next = nextShown(stops, fromIndex(at), dir);
			}
		}
		if (next !== -1) focusStop(stops[next]);
	}

	function shownSections(root: HTMLElement): HTMLElement[] {
		const all = [...root.querySelectorAll<HTMLElement>(SECTION)];
		return all.filter((s) => isShown(s));
	}

	async function moveSection(dir: 1 | -1): Promise<void> {
		const root = feedRoot();
		if (!root) return;
		const ref = reference(root);
		let sections = shownSections(root);
		const current = ref?.el.closest(SECTION);
		let at = current
			? sections.indexOf(current as HTMLElement)
			: ref
				? indexAtOrAfter(sections, ref.el)
				: 0;
		// Nothing focused: J/K land on the session at the top of the screen
		let target =
			current && ref?.focused ? sections[at + dir] : (sections[at] ?? null);
		if (!target && dir === 1 && current) {
			if (await grow((current as HTMLElement).dataset.sessionId)) {
				sections = shownSections(root);
				at = sections.indexOf(current as HTMLElement);
				target = sections[at + 1];
			}
		}
		// From a session, the next session (an open window has none: its row)
		const onSession = !!ref?.focused && isSessionStop(ref.el);
		const stop = !target
			? null
			: onSession && target.matches(CARD)
				? sessionStopOf(target)
				: firstStopOf(target);
		if (stop) focusStop(stop);
	}

	async function moveToEnd(dir: 1 | -1): Promise<void> {
		const root = feedRoot();
		if (!root) return;
		if (dir === 1 && streamShown() && !feed.allMounted.value) {
			feed.mountAll();
			await nextTick();
		}
		const stops = stopsIn(root);
		const i = nextShown(
			stops,
			dir === 1 ? stops.length - 1 : 0,
			dir === 1 ? -1 : 1,
		);
		if (i !== -1) focusStop(stops[i]);
	}

	function focusedSection(): HTMLElement | null {
		return activeElement()?.closest<HTMLElement>(SECTION) ?? null;
	}

	/** `h`: from a saved card's row (or control) up to its session; on it, collapse it */
	async function collapse(): Promise<void> {
		const section = focusedSection();
		const active = activeElement();
		if (!section?.matches(CARD) || !active) return setExpanded(false);
		const head = sessionStopOf(section);
		if (!head) return;
		if (active !== head) {
			focusStop(head);
			rememberReturnRow(section, active.closest(ROW));
			return;
		}
		const button = collapseButtonOf(section);
		if (button?.getAttribute("aria-expanded") === "true") {
			// Collapsing may move the focus off the header for a moment:
			// the row h left stays remembered for `l`
			const to = returnTo;
			button.click();
			await nextTick();
			focusStop(head);
			if (activeElement() === head) returnTo = to;
		}
	}

	/** `l`: on a saved session (or a control of it), down into its rows; on a row, stay */
	async function expand(): Promise<void> {
		const section = focusedSection();
		if (!section?.matches(CARD)) return setExpanded(true);
		if (activeElement()?.closest(ROW)) return;
		await enterSession(section);
	}

	/** An open window's section: collapse it (its button takes focus) or expand it */
	async function setExpanded(expand: boolean): Promise<void> {
		const section = focusedSection();
		const button = section ? collapseButtonOf(section) : null;
		if (!section || !button) return;
		const expanded = button.getAttribute("aria-expanded") === "true";
		if (expanded !== expand) {
			button.click();
			await nextTick();
		}
		if (!expand) {
			focusStop(button);
			return;
		}
		// Already on one of its rows: stay there
		if (activeElement()?.closest(ROW) && section.contains(activeElement())) {
			return;
		}
		const stop = firstStopOf(section);
		if (stop) focusStop(stop);
	}

	/** A saved tab's URL */
	function urlOf(t: { sessionId: string; tabId: string }): string | undefined {
		return findSession(t.sessionId)?.tabs.find((x) => x.id === t.tabId)?.url;
	}

	function open(background: boolean): void {
		const target = focusedTarget("tab", "live-tab");
		if (target?.kind === "tab") {
			const url = urlOf(target);
			if (url)
				commands.openTab(url, background, target.sessionId, target.tabId);
			return;
		}
		// An open window's row activates its tab on Enter (its own handler)
		const title = activeElement()
			?.closest(ROW)
			?.querySelector<HTMLElement>("a.tab-title");
		title?.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Enter",
				shiftKey: !background,
				bubbles: true,
				cancelable: true,
			}),
		);
	}

	function focusedCard(): HTMLElement | null {
		return cardOf(activeElement());
	}

	function hasCard(): boolean {
		return !inOverlay() && !!focusedCard();
	}

	function hasSession(): boolean {
		const t = focusedTarget("session");
		return !inOverlay() && !!t && !!findSession(t.sessionId);
	}

	function editCard(detail: Parameters<typeof dispatchCardEdit>[1]): void {
		const card = focusedCard();
		if (card) dispatchCardEdit(card, detail);
	}

	function copySession(): void {
		const id = focusedTarget("session")?.sessionId;
		const found = id ? findSession(id) : undefined;
		if (!found) return;
		const preference = useCopyPreference();
		const format = preference.last.value;
		const label = EXPORT_FORMATS.find((f) => f.id === format)?.short ?? format;
		// The clipboard write starts here, inside the key press's activation
		void copyToClipboard(formatSession(found, format)).then((ok) => {
			if (!ok) {
				toast.error(t("commands_copyFailed"));
				return;
			}
			toast.trigger(t("commands_copiedAs", label));
			void preference.record(format);
		});
	}

	async function openCopyMenu(): Promise<void> {
		const card = focusedCard();
		const chevron = card?.querySelector<HTMLElement>(".btn-copy-as");
		if (!card || !chevron) return;
		chevron.click();
		await nextTick();
		card.querySelector<HTMLElement>('[role="menu"] [role="menuitem"]')?.focus();
	}

	/**
	 * The stop to move to after the focused row (or section) goes away: the
	 * next one, else the one before; from a session, the next session.
	 */
	function neighbourAfterRemoval(scope: Element | null): HTMLElement | null {
		const root = feedRoot();
		const active = activeElement();
		if (!root || !active || !scope) return null;
		// A Duplicates link with two copies leaves the list with either one
		const group = scope.closest(".dup-group");
		const gone =
			group && group.querySelectorAll(".dup-occ").length <= 2 ? group : scope;
		const candidates = isSessionStop(active)
			? [...root.querySelectorAll<HTMLElement>(SESSION_STOP)]
			: stopsIn(root);
		const stops = candidates.filter((s) => !gone.contains(s));
		const at = indexAtOrAfter(stops, gone);
		const after = nextShown(stops, at, 1);
		const before = nextShown(stops, at - 1, -1);
		return stops[after] ?? stops[before] ?? null;
	}

	async function remove(): Promise<void> {
		const target = focusedTarget("tab", "session");
		if (!target) return;
		const active = activeElement();
		const scope =
			target.kind === "tab"
				? (active?.closest(ROW) ?? null)
				: (active?.closest(SECTION) ?? null);
		const neighbour = neighbourAfterRemoval(scope);
		if (target.kind === "tab") {
			await commands.removeTab(target.sessionId, target.tabId);
		} else {
			await commands.delete(target.sessionId);
		}
		await nextTick();
		if (neighbour?.isConnected && !activeElement()) focusStop(neighbour);
	}

	function toggleSelect(): void {
		const target = focusedTarget("tab", "live-tab");
		if (target?.kind === "tab") {
			selection.toggle(target.sessionId, target.tabId);
		} else if (target?.kind === "live-tab") {
			selection.toggle(liveSourceId(target.windowId), target.tabId);
		}
	}

	/**
	 * Runs `action` on the focused row or session and puts the cursor back on
	 * it if the change re-rendered it elsewhere (a pinned session moves to
	 * the Pinned group, a new card).
	 */
	async function keepCursor(action: () => Promise<void>): Promise<void> {
		const active = activeElement();
		const sessionId = cardOf(active)?.dataset.sessionId;
		const tabId = active?.closest<HTMLElement>("[data-tab-id]")?.dataset.tabId;
		const onSession = !!active && isSessionStop(active);
		await action();
		await nextTick();
		if (activeElement() || !sessionId) return;
		const card = document.querySelector(
			`[data-session-id="${CSS.escape(sessionId)}"]`,
		);
		if (!card) return;
		const stop = onSession
			? sessionStopOf(card)
			: tabId === undefined
				? firstStopOf(card)
				: card.querySelector<HTMLElement>(
						`[data-tab-id="${CSS.escape(tabId)}"] a.tab-title`,
					);
		if (stop && isShown(stop)) focusStop(stop);
	}

	function star(): Promise<void> | undefined {
		const target = focusedTarget("tab", "session");
		if (target?.kind === "tab") {
			const { sessionId, tabId } = target;
			return keepCursor(() => commands.toggleStarTab(sessionId, tabId));
		}
		if (target?.kind === "session") {
			const { sessionId } = target;
			return keepCursor(() => commands.toggleStarSession(sessionId));
		}
	}

	function pin(): Promise<void> | undefined {
		const target = focusedTarget("session");
		if (target) {
			return keepCursor(() => commands.togglePin(target.sessionId));
		}
	}

	function setColor(color: TabGroupColor | null) {
		return defineCommand(colorCommandId(color), {
			when: hasCard,
			run: () => editCard({ kind: "color", color }),
		});
	}

	const notInOverlay = () => !!feedRoot() && !inOverlay();

	return [
		defineCommand("nav.next_row", {
			when: notInOverlay,
			run: () => moveRow(1),
		}),
		defineCommand("nav.prev_row", {
			when: notInOverlay,
			run: () => moveRow(-1),
		}),
		defineCommand("nav.next_section", {
			when: notInOverlay,
			run: () => moveSection(1),
		}),
		defineCommand("nav.prev_section", {
			when: notInOverlay,
			run: () => moveSection(-1),
		}),
		defineCommand("nav.first", {
			when: notInOverlay,
			run: () => moveToEnd(-1),
		}),
		defineCommand("nav.last", {
			when: notInOverlay,
			run: () => moveToEnd(1),
		}),
		defineCommand("nav.collapse", {
			when: () => !inOverlay() && !!focusedSection(),
			run: collapse,
		}),
		defineCommand("nav.expand", {
			when: () => !inOverlay() && !!focusedSection(),
			run: expand,
		}),
		defineCommand("nav.open", {
			when: () => !inOverlay() && !!focusedTarget("tab", "live-tab"),
			run: () => open(true),
		}),
		defineCommand("nav.open_foreground", {
			when: () => !inOverlay() && !!focusedTarget("tab", "live-tab"),
			run: () => open(false),
		}),
		defineCommand("nav.toggle_select", {
			when: () => !inOverlay() && !!focusedTarget("tab", "live-tab"),
			run: toggleSelect,
		}),
		defineCommand("nav.star", { when: hasSession, run: star }),
		defineCommand("nav.pin", { when: hasSession, run: pin }),
		defineCommand("nav.rename", {
			when: hasCard,
			run: () => editCard({ kind: "rename" }),
		}),
		defineCommand("nav.tag", {
			when: hasCard,
			run: () => editCard({ kind: "tag" }),
		}),
		...[...TAB_GROUP_COLORS, null].map(setColor),
		defineCommand("nav.copy", { when: hasSession, run: copySession }),
		defineCommand("nav.copy_as", {
			when: () => hasCard() && !!focusedCard()?.querySelector(".btn-copy-as"),
			run: openCopyMenu,
		}),
		defineCommand("nav.delete", { when: hasSession, run: remove }),
		defineCommand("nav.undo", {
			when: () => !inOverlay() && !!toast.undo.value,
			run: () => toast.runUndo(),
		}),
		defineCommand("nav.actions", {
			when: () => !inOverlay() && !!activeElement()?.closest(TARGET_SELECTOR),
			run: () => {
				// The action menu opens for a contextmenu event with no mouse
				// button behind it as for the ContextMenu key: under the row,
				// even from its title link (only a mouse on a link gets the
				// browser's menu)
				activeElement()?.dispatchEvent(
					new MouseEvent("contextmenu", {
						bubbles: true,
						cancelable: true,
						button: 0,
						buttons: 0,
					}),
				);
			},
		}),
		defineCommand("nav.help", {
			when: () => !inOverlay(),
			run: () => {
				window.dispatchEvent(new CustomEvent(KEY_HINTS_EVENT));
			},
		}),
	];
};
