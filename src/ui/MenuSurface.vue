<script lang="ts">
/**
 * Why a menu asks its owner to close it. `release`: a press-and-drag
 * gesture ended outside any item (macOS: letting go off the menu closes it).
 */
export type MenuCloseReason =
	| "escape"
	| "outside"
	| "tab"
	| "select"
	| "release";

/** A viewport point in CSS pixels (`clientX`/`clientY`), e.g. a right-click. */
export interface MenuPoint {
	x: number;
	y: number;
}

/** Everything roving focus moves over */
export const MENU_ITEM_SELECTOR =
	'[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]';

// Feature detection, once per page. Without popover support the menu keeps
// the pre-v2 behaviour (positioned by the adopter's CSS, backdrop element);
// without anchor positioning it is placed from the anchor's rectangle
const SUPPORTS_POPOVER =
	typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;
const SUPPORTS_ANCHOR =
	typeof CSS !== "undefined" && CSS.supports?.("anchor-name: --a") === true;
const SUPPORTS_FOCUSGROUP =
	typeof HTMLElement !== "undefined" && "focusgroup" in HTMLElement.prototype;

/** Gap between an anchored menu and its anchor, as the menus had before v2 */
const ANCHOR_GAP = 4;
/** Closest a menu placed by script comes to the viewport edges */
const VIEWPORT_MARGIN = 4;
/** Press-and-drag: a release selects after this much movement… */
const DRAG_SELECT_DISTANCE = 4;
/** …or this long after the menu opened; anything quicker is a click */
const DRAG_SELECT_DELAY_MS = 250;

let anchorSeq = 0;
</script>

<script setup lang="ts">
/**
 * Keyboard and dismissal behaviour shared by every menu: roving focus over
 * menu items (Arrow keys, Home/End), Esc (closes, returns focus, stops the
 * key reaching page handlers), Tab (closes) and outside clicks.
 * `closeKeys="none"` turns the Esc and Tab handling off.
 * The owner renders its items (with their existing classes) in the slot,
 * mounts this with `v-if` and closes it on `close`.
 *
 * With `anchor` or `at` (v2) the menu is a native `popover="auto"` in the
 * top layer, so no ancestor (a `backdrop-filter` header, a contained card)
 * can clip or trap it. It sits under `anchor` (CSS anchor positioning,
 * flipping to stay in view) or at the point `at`, and the browser's light
 * dismiss replaces the backdrop element. The triggers (`anchor`, and
 * `returnFocusTo` of a press-and-drag menu) that are buttons become the
 * popover's invokers, so pressing one again (or releasing the press that
 * opened the menu) leaves the toggling to its owner. Browsers without
 * popover support get the behaviour below.
 *
 * Without them it renders a fragment `[backdrop?, div[role=menu]]`, so
 * `.menu-backdrop` stays a sibling of the menu, and the adopter's CSS
 * positions it. Attributes (`class`, `@click.stop`, …) go to the menu
 * element. It has no styles of its own beyond resetting the browser's
 * popover defaults: adopters keep their rules and reach these elements
 * with `:deep(.more-menu)` etc. from their own template (the popover stays
 * in their DOM subtree). Registers no window listener, except for the
 * press-and-drag gesture and while a script-placed menu follows its anchor.
 */
import { onBeforeUnmount, onMounted, useTemplateRef, watch } from "vue";

defineOptions({ inheritAttrs: false });

const {
	label,
	menuClass,
	backdropClass,
	dismiss,
	autofocus = "none",
	returnFocusTo,
	closeKeys = "escape-tab",
	anchor,
	at,
	pressDrag = false,
	pressOrigin,
} = defineProps<{
	/** `aria-label` of the menu */
	label: string;
	/** Class of the menu element: "more-menu" | "dropdown-menu" | "batch-move-menu" */
	menuClass: string;
	/**
	 * Class of a full-screen backdrop rendered before the menu; omitted =
	 * none. Not rendered when the menu is a popover (light dismiss).
	 */
	backdropClass?: string;
	/**
	 * How a click outside closes it: on the backdrop (default when there is
	 * one), anywhere in the document outside the menu and `returnFocusTo`,
	 * or not at all (default without a backdrop). Keep each menu's current
	 * mechanism. A popover menu always uses the browser's light dismiss.
	 */
	dismiss?: "backdrop" | "document" | "none";
	/**
	 * Focus when mounted: the first item (opened from the keyboard), the
	 * menu itself (opened by the mouse: no item looks picked, the arrow keys
	 * still work) or nothing (default `none`)
	 */
	autofocus?: "first" | "menu" | "none";
	/** Focused again after Esc (normally the trigger button) */
	returnFocusTo?: HTMLElement | null;
	/**
	 * `escape-tab` (default, SessionCard's behaviour): Esc closes the menu
	 * and stops there, Tab closes it. `none`: the atom ignores Esc and Tab,
	 * so Esc still bubbles to page handlers (e.g. the timeline's window
	 * handler clearing the selection) and Tab moves focus without closing.
	 * ExportMenu and the batch Copy/Move menus pass `none` to keep today's
	 * behaviour. (A popover menu still closes on Esc: the browser's light
	 * dismiss.)
	 */
	closeKeys?: "escape-tab" | "none";
	/**
	 * Opens the menu as a popover under this element (its end edges
	 * aligned, flipping above or to the other side when it does not fit).
	 * Fixed when the menu mounts: mount the menu after its anchor.
	 */
	anchor?: HTMLElement | null;
	/**
	 * Opens the menu as a popover with its corner at this viewport point
	 * (context menus, press-and-hold), kept inside the viewport. Wins over
	 * `anchor` when both are set; a new point moves the open menu.
	 */
	at?: MenuPoint | null;
	/**
	 * The menu opened while the mouse button is still down on its trigger:
	 * releasing it over an item selects that item, once the pointer has
	 * moved more than 4 px or 250 ms have passed. A quicker release leaves
	 * the menu open like a click, and so does a release without moving on
	 * the item the menu opened under (a menu clamped into a small viewport).
	 * Released back on the trigger without the pointer ever reaching a menu
	 * item, however long it was held or far it wandered, it is a slow click
	 * and the menu stays open (macOS menu titles). After a drag (more than
	 * 4 px), releasing anywhere else but on an enabled item (outside the
	 * menu, on a separator or heading, on the trigger after visiting an
	 * item) closes the menu with `release` and refocuses `returnFocusTo`.
	 * The click such a release would send (back on the trigger, say) is
	 * swallowed. Mouse only; the pointer is not captured.
	 */
	pressDrag?: boolean;
	/**
	 * With `pressDrag` and no `at` (a menu anchored to its trigger): the
	 * viewport point where the opening press began, so the drag is measured
	 * from the press. Omitted, it is measured from the first pointer move.
	 */
	pressOrigin?: MenuPoint | null;
}>();

const emit = defineEmits<{
	/**
	 * The menu should close. The atom emits `escape`, `tab`, `outside` and
	 * `release`; `select` is never emitted here, it exists so an owner can
	 * route its own item activation through the same `MenuCloseReason`
	 * handler.
	 */
	close: [reason: MenuCloseReason];
}>();

defineSlots<{
	/** The menu items: `menuitem`, `menuitemcheckbox` and `menuitemradio` take part in roving focus */
	default(): unknown;
}>();

const menu = useTemplateRef<HTMLElement>("menu");

// Popover or not is decided once: an owner mounts the menu with v-if
const placed = at != null || anchor != null;
const floating = SUPPORTS_POPOVER && placed;
// Without popovers a placed menu with no backdrop closes on outside presses
const dismissMode = floating
	? "popover"
	: (dismiss ?? (backdropClass ? "backdrop" : placed ? "document" : "none"));
// The browser moves focus itself where `focusgroup` exists
const nativeRoving = floating && SUPPORTS_FOCUSGROUP;

function menuItems(): HTMLElement[] {
	return Array.from(
		menu.value?.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR) ?? [],
	).filter((el) => !(el as HTMLButtonElement).disabled);
}

function focusFirst(): void {
	menuItems()[0]?.focus();
}

// An Esc the browser handled itself (light dismiss with closeKeys "none")
let escapePressed = false;

function handleKeydown(event: KeyboardEvent) {
	escapePressed = event.key === "Escape";
	if (
		closeKeys === "none" &&
		(event.key === "Escape" || event.key === "Tab")
	) {
		return;
	}
	if (event.key === "Escape") {
		event.preventDefault();
		event.stopPropagation();
		emit("close", "escape");
		returnFocusTo?.focus();
		return;
	}
	if (event.key === "Tab") {
		emit("close", "tab");
		return;
	}
	if (nativeRoving) return;
	const items = menuItems();
	const current = items.indexOf(document.activeElement as HTMLElement);
	if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		const down = event.key === "ArrowDown";
		// From the menu itself (no item focused yet) to the first or last
		const next =
			current === -1
				? down
					? 0
					: items.length - 1
				: (current + (down ? 1 : -1) + items.length) % items.length;
		items[next]?.focus();
	} else if (event.key === "Home" || event.key === "End") {
		event.preventDefault();
		items[event.key === "Home" ? 0 : items.length - 1]?.focus();
	}
}

function handleBackdropClick() {
	if (dismissMode === "backdrop") emit("close", "outside");
}

function handleDocumentPointerDown(event: PointerEvent) {
	const target = event.target as Node | null;
	if (!target || menu.value?.contains(target)) return;
	// The trigger toggles the menu itself
	if (returnFocusTo?.contains(target)) return;
	emit("close", "outside");
}

// ─── Popover placement ────────────────────────────────────────────────

const cleanups: (() => void)[] = [];
let unmounting = false;

function setStyles(el: HTMLElement, styles: Record<string, string>) {
	for (const [prop, value] of Object.entries(styles)) {
		el.style.setProperty(prop, value);
	}
}

/** Corner at `point`, moved left/up by the menu's size where it would overflow. */
function placeAtPoint(el: HTMLElement, point: MenuPoint) {
	const vw = document.documentElement.clientWidth;
	const vh = document.documentElement.clientHeight;
	const maxHeight = vh - 2 * VIEWPORT_MARGIN;
	setStyles(el, {
		left: "0px",
		top: "0px",
		"max-height": `${maxHeight}px`,
	});
	// Taller than the viewport: scroll inside instead of spilling out
	if (el.scrollHeight > el.clientHeight) {
		el.style.setProperty("overflow-y", "auto");
	}
	const { width, height } = el.getBoundingClientRect();
	let x = point.x;
	let y = point.y;
	if (x + width > vw - VIEWPORT_MARGIN) x -= width;
	if (y + height > vh - VIEWPORT_MARGIN) y -= height;
	x = Math.max(
		VIEWPORT_MARGIN,
		Math.min(x, vw - width - VIEWPORT_MARGIN),
	);
	y = Math.max(
		VIEWPORT_MARGIN,
		Math.min(y, vh - height - VIEWPORT_MARGIN),
	);
	setStyles(el, { left: `${x}px`, top: `${y}px` });
}

/** Script fallback of anchor positioning: under the anchor, end-aligned, flipping. */
function placeUnderAnchor(el: HTMLElement, target: HTMLElement) {
	const vw = document.documentElement.clientWidth;
	const vh = document.documentElement.clientHeight;
	const a = target.getBoundingClientRect();
	const { width, height } = el.getBoundingClientRect();
	let y = a.bottom + ANCHOR_GAP;
	if (y + height > vh && a.top - ANCHOR_GAP - height >= 0) {
		y = a.top - ANCHOR_GAP - height;
	}
	let x = a.right - width;
	if (x < VIEWPORT_MARGIN) x = Math.min(a.left, vw - width - VIEWPORT_MARGIN);
	setStyles(el, {
		left: `${Math.max(VIEWPORT_MARGIN, x)}px`,
		top: `${y}px`,
	});
}

function anchorWithCss(el: HTMLElement, target: HTMLElement) {
	const name = `--tabist-menu-anchor-${++anchorSeq}`;
	const previous = target.style.getPropertyValue("anchor-name");
	target.style.setProperty("anchor-name", name);
	cleanups.push(() => {
		if (target.style.getPropertyValue("anchor-name") !== name) return;
		if (previous) target.style.setProperty("anchor-name", previous);
		else target.style.removeProperty("anchor-name");
	});
	setStyles(el, {
		"position-anchor": name,
		top: "anchor(bottom)",
		right: "anchor(right)",
		"margin-top": `${ANCHOR_GAP}px`,
		// Older Chromium spelled it position-try-options; unknown names are dropped
		"position-try-options": "flip-block, flip-inline, flip-block flip-inline",
		"position-try-fallbacks": "flip-block, flip-inline, flip-block flip-inline",
	});
}

function followAnchorWithScript(el: HTMLElement, target: HTMLElement) {
	const place = () => placeUnderAnchor(el, target);
	place();
	window.addEventListener("scroll", place, { capture: true, passive: true });
	window.addEventListener("resize", place, { passive: true });
	cleanups.push(() => {
		window.removeEventListener("scroll", place, { capture: true });
		window.removeEventListener("resize", place);
	});
}

/**
 * Makes each trigger the popover's invoker (`popoverTargetElement`, action
 * "show"): light dismiss then ignores presses on it, and since showing an
 * open popover does nothing, its owner's click handler alone toggles it.
 * The triggers are `anchor` and, for a press-and-drag menu, `returnFocusTo`
 * (the control still held down): only buttons and inputs can invoke, so an
 * anchor that merely wraps the controls (a split button) adopts nothing and
 * the held control still keeps its release from light-dismissing the menu.
 */
function adoptTriggers(el: HTMLElement) {
	const candidates = new Set([anchor, pressDrag ? returnFocusTo : null]);
	for (const trigger of candidates) {
		if (
			trigger instanceof HTMLButtonElement ||
			trigger instanceof HTMLInputElement
		) {
			adoptTrigger(el, trigger);
		}
	}
}

function adoptTrigger(
	el: HTMLElement,
	trigger: HTMLButtonElement | HTMLInputElement,
) {
	const { popoverTargetElement } = trigger;
	const action = trigger.getAttribute("popovertargetaction");
	trigger.popoverTargetElement = el;
	trigger.popoverTargetAction = "show";
	cleanups.push(() => {
		if (trigger.popoverTargetElement !== el) return;
		trigger.popoverTargetElement = popoverTargetElement;
		if (action === null) trigger.removeAttribute("popovertargetaction");
		else trigger.setAttribute("popovertargetaction", action);
	});
}

function handleToggle(event: Event) {
	if (unmounting || (event as ToggleEvent).newState !== "closed") return;
	// Light dismiss: an outside press, Esc, or another menu opening
	emit("close", escapePressed ? "escape" : "outside");
}

function openPopover(el: HTMLElement) {
	el.popover = "auto";
	setStyles(el, {
		position: "fixed",
		inset: "auto",
		margin: "0",
		// In the top layer the menu leaves its ancestors' :hover and
		// :focus-within chains, so a hover-revealed toolbar it sits in (a
		// card's header actions) turns `pointer-events: none` as soon as the
		// pointer reaches the menu. Inherited, that would make every item
		// click through to the page; the menu answers the pointer itself.
		"pointer-events": "auto",
	});
	if (nativeRoving) el.setAttribute("focusgroup", "menu");
	adoptTriggers(el);
	el.addEventListener("toggle", handleToggle);
	try {
		el.showPopover();
	} catch (err) {
		console.error("[Tabist] Could not open the menu:", err);
		return;
	}
	if (at) placeAtPoint(el, at);
	else if (anchor && SUPPORTS_ANCHOR) anchorWithCss(el, anchor);
	else if (anchor) followAnchorWithScript(el, anchor);
}

// A context menu re-opened elsewhere moves instead of remounting
watch(
	() => (at ? { x: at.x, y: at.y } : null),
	(point) => {
		if (point && menu.value) placeAtPoint(menu.value, point);
	},
);

// ─── Press and drag ───────────────────────────────────────────────────

/** The menu item at a viewport point, if it is one of this menu's */
function itemAt(point: MenuPoint): HTMLElement | null {
	const item = document
		.elementFromPoint(point.x, point.y)
		?.closest<HTMLElement>(MENU_ITEM_SELECTOR);
	return item && menu.value?.contains(item) ? item : null;
}

/** The item of this menu that `target` is (or is inside), if any */
function itemOf(target: EventTarget | null): HTMLElement | null {
	if (!(target instanceof Element)) return null;
	const item = target.closest<HTMLElement>(MENU_ITEM_SELECTOR);
	return item && menu.value?.contains(item) ? item : null;
}

/** The enabled item of this menu that `target` is (or is inside), if any */
function enabledItemOf(target: EventTarget | null): HTMLElement | null {
	const item = itemOf(target);
	if (!item) return null;
	const disabled =
		(item as HTMLButtonElement).disabled ||
		item.getAttribute("aria-disabled") === "true";
	return disabled ? null : item;
}

/**
 * Swallows the click the release ending a gesture is about to send: back
 * on the trigger it would toggle the menu the release just closed (or
 * reopen it), elsewhere it would click whatever the press and release
 * share. That click comes in the same task as its pointerup, so the guard
 * lasts until the next task.
 */
function swallowNextClick() {
	const swallow = (e: MouseEvent) => {
		e.preventDefault();
		e.stopPropagation();
	};
	window.addEventListener("click", swallow, { capture: true, once: true });
	setTimeout(() =>
		window.removeEventListener("click", swallow, { capture: true }),
	);
}

function trackPressDrag() {
	const openedAt = performance.now();
	const start = at ?? pressOrigin;
	let origin: MenuPoint | null = start ? { x: start.x, y: start.y } : null;
	let moved = false;
	// The pointer reached one of the menu's items on the way
	let visitedItem = false;
	// A menu clamped into a small viewport can open over the pointer: the
	// item under it then was never chosen, so holding still and releasing
	// on it does nothing (only a real drag selects it)
	const itemUnderPress = origin ? itemAt(origin) : null;

	const movedFrom = (e: PointerEvent) =>
		!!origin &&
		Math.hypot(e.clientX - origin.x, e.clientY - origin.y) >
			DRAG_SELECT_DISTANCE;
	const onTrigger = (e: PointerEvent) =>
		!!returnFocusTo && returnFocusTo.contains(e.target as Node | null);

	function onMove(e: PointerEvent) {
		if (e.pointerType !== "mouse") return;
		if (!origin) origin = { x: e.clientX, y: e.clientY };
		else if (movedFrom(e)) moved = true;
		// On an item is on it, however small the move (a fast flick's first
		// move can already be on the menu)
		if (!visitedItem && itemOf(e.target)) visitedItem = true;
	}
	function onUp(e: PointerEvent) {
		stop();
		if (e.pointerType !== "mouse") return;
		const dragged = moved || movedFrom(e);
		const held = performance.now() - openedAt > DRAG_SELECT_DELAY_MS;
		if (!dragged && !held) return; // a click: the menu stays open
		const item = enabledItemOf(e.target);
		if (item) {
			if (!dragged && item === itemUnderPress) return;
			// The press began outside the menu, so no native click reaches the item
			item.click();
			swallowNextClick();
			return;
		}
		// Held still, or back on the trigger without having reached an item:
		// a slow click, the menu stays open (macOS menu titles)
		if (!dragged || (onTrigger(e) && !visitedItem)) return;
		// Dragged and let go off the items (outside, on a separator or
		// heading, back on the trigger after visiting one): macOS closes it
		swallowNextClick();
		emit("close", "release");
		returnFocusTo?.focus({ preventScroll: true });
	}
	// A new press means the opening one was already over
	function stop() {
		window.removeEventListener("pointermove", onMove, true);
		window.removeEventListener("pointerup", onUp, true);
		window.removeEventListener("pointerdown", stop, true);
	}
	window.addEventListener("pointermove", onMove, true);
	window.addEventListener("pointerup", onUp, true);
	window.addEventListener("pointerdown", stop, true);
	cleanups.push(stop);
}

onMounted(() => {
	const el = menu.value;
	if (floating && el) openPopover(el);
	else if (at && el) {
		// No popover: a fixed menu at the point (an anchored one keeps the
		// adopter's CSS, as before v2)
		setStyles(el, { position: "fixed", "z-index": "1000", margin: "0" });
		placeAtPoint(el, at);
	}
	if (dismissMode === "document") {
		document.addEventListener("pointerdown", handleDocumentPointerDown, true);
	}
	if (pressDrag) trackPressDrag();
	applyAutofocus(el);
	if (pressDrag && autofocus !== "none" && returnFocusTo) {
		refocusAfterPress(el, returnFocusTo);
	}
});

function applyAutofocus(el: HTMLElement | null) {
	if (autofocus === "first") focusFirst();
	else if (autofocus === "menu") el?.focus({ preventScroll: true });
}

/**
 * A menu its trigger's pointerdown mounted: the mousedown that follows (same
 * task) focuses the trigger, so take the focus back when it does. Mouse
 * focus first keeps the item's ring off (`:focus-visible`).
 */
function refocusAfterPress(el: HTMLElement | null, trigger: HTMLElement) {
	const refocus = () => applyAutofocus(el);
	trigger.addEventListener("focus", refocus, { once: true });
	const stop = () => trigger.removeEventListener("focus", refocus);
	const timer = setTimeout(stop);
	cleanups.push(() => {
		clearTimeout(timer);
		stop();
	});
}

onBeforeUnmount(() => {
	unmounting = true;
	const el = menu.value;
	el?.removeEventListener("toggle", handleToggle);
	// Leave the top layer before leaving the DOM: removing a showing popover
	// from under the pointer leaves Chrome's :hover chain without the page's
	// ancestors (a card's hover-revealed buttons then ignore the pointer)
	if (floating && el?.matches(":popover-open")) el.hidePopover();
	document.removeEventListener("pointerdown", handleDocumentPointerDown, true);
	for (const cleanup of cleanups.splice(0)) cleanup();
});

defineExpose({
	/** Moves focus to the first menu item. */
	focusFirst,
});
</script>

<template>
  <div
    v-if="backdropClass && !floating"
    :class="backdropClass"
    @click="handleBackdropClick"
  />
  <div
    ref="menu"
    v-bind="$attrs"
    :class="menuClass"
    role="menu"
    :aria-label="label"
    :tabindex="autofocus === 'menu' ? -1 : undefined"
    @keydown="handleKeydown"
  >
    <slot />
  </div>
</template>

<style>
/*
 * Undo the browser's popover defaults (margin, border, padding, colours,
 * scrolling) at zero specificity, so every adopter's own menu rules win.
 * Position, inset and margin are set inline while open.
 */
:where([role="menu"][popover]) {
  padding: 0;
  border: 0;
  color: inherit;
  background: none;
  overflow: visible;
}

/* Focus sits on the menu itself only until an arrow key picks an item */
:where([role="menu"][tabindex="-1"]):focus {
  outline: none;
}
</style>
