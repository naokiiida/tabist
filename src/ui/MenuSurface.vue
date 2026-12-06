<script lang="ts">
/** Why a menu asks its owner to close it. */
export type MenuCloseReason = "escape" | "outside" | "tab" | "select";

/** A viewport point in CSS pixels (`clientX`/`clientY`), e.g. a right-click. */
export interface MenuPoint {
	x: number;
	y: number;
}
</script>

<script setup lang="ts">
/**
 * Keyboard and dismissal behaviour shared by every menu: roving focus over
 * `[role="menuitem"]` (Arrow keys, Home/End), Esc (closes, returns focus,
 * stops the key reaching page handlers), Tab (closes) and outside clicks.
 * `closeKeys="none"` turns the Esc and Tab handling off.
 * The owner renders its items (with their existing classes) in the slot,
 * mounts this with `v-if` and closes it on `close`.
 *
 * Renders a fragment `[backdrop?, div[role=menu]]`, so `.menu-backdrop`
 * stays a sibling of the menu. Attributes (`class`, `@click.stop`, …) go to
 * the menu element. It has no styles: adopters keep their rules and reach
 * these elements with `:deep(.more-menu)` etc. from their own template.
 * Registers no window listener.
 */
import { computed, onBeforeUnmount, onMounted, useTemplateRef } from "vue";

defineOptions({ inheritAttrs: false });

const {
	label,
	menuClass,
	backdropClass,
	dismiss,
	autofocus = "none",
	returnFocusTo,
	closeKeys = "escape-tab",
} = defineProps<{
	/** `aria-label` of the menu */
	label: string;
	/** Class of the menu element: "more-menu" | "dropdown-menu" | "batch-move-menu" */
	menuClass: string;
	/** Class of a full-screen backdrop rendered before the menu; omitted = none */
	backdropClass?: string;
	/**
	 * How a click outside closes it: on the backdrop (default when there is
	 * one), anywhere in the document outside the menu and `returnFocusTo`,
	 * or not at all (default without a backdrop). Keep each menu's current
	 * mechanism.
	 */
	dismiss?: "backdrop" | "document" | "none";
	/** Focus the first item when mounted (default `none`) */
	autofocus?: "first" | "none";
	/** Focused again after Esc (normally the trigger button) */
	returnFocusTo?: HTMLElement | null;
	/**
	 * `escape-tab` (default, SessionCard's behaviour): Esc closes the menu
	 * and stops there, Tab closes it. `none`: the atom ignores Esc and Tab,
	 * so Esc still bubbles to page handlers (e.g. the timeline's window
	 * handler clearing the selection) and Tab moves focus without closing.
	 * ExportMenu and the batch Copy/Move menus pass `none` to keep today's
	 * behaviour.
	 */
	closeKeys?: "escape-tab" | "none";
	/**
	 * v2 (accepted, not used yet): the element the menu is positioned
	 * against. Today every adopter positions the menu with its own CSS.
	 */
	anchor?: HTMLElement | null;
	/**
	 * v2 (accepted, not used yet): open at this viewport point instead of
	 * against `anchor`, for context menus and press-and-hold. Wins over
	 * `anchor` when both are set.
	 */
	at?: MenuPoint | null;
	/**
	 * v2 (accepted, not used yet): the menu was opened by pressing on its
	 * trigger, so releasing the mouse over an item selects it.
	 */
	pressDrag?: boolean;
}>();

const emit = defineEmits<{
	/**
	 * The menu should close. The atom emits `escape`, `tab` and `outside`;
	 * `select` is never emitted here, it exists so an owner can route its
	 * own item activation through the same `MenuCloseReason` handler.
	 */
	close: [reason: MenuCloseReason];
}>();

defineSlots<{
	/** The menu items: elements with `role="menuitem"` take part in roving focus */
	default(): unknown;
}>();

const menu = useTemplateRef<HTMLElement>("menu");
const dismissMode = computed(
	() => dismiss ?? (backdropClass ? "backdrop" : "none"),
);

function menuItems(): HTMLElement[] {
	return Array.from(
		menu.value?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
	);
}

function focusFirst(): void {
	menuItems()[0]?.focus();
}

function handleKeydown(event: KeyboardEvent) {
	const items = menuItems();
	const current = items.indexOf(document.activeElement as HTMLElement);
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
	} else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
		event.preventDefault();
		const step = event.key === "ArrowDown" ? 1 : -1;
		items[(current + step + items.length) % items.length]?.focus();
	} else if (event.key === "Home" || event.key === "End") {
		event.preventDefault();
		items[event.key === "Home" ? 0 : items.length - 1]?.focus();
	} else if (event.key === "Tab") {
		emit("close", "tab");
	}
}

function handleBackdropClick() {
	if (dismissMode.value === "backdrop") emit("close", "outside");
}

function handleDocumentPointerDown(event: PointerEvent) {
	const target = event.target as Node | null;
	if (!target || menu.value?.contains(target)) return;
	// The trigger toggles the menu itself
	if (returnFocusTo?.contains(target)) return;
	emit("close", "outside");
}

onMounted(() => {
	if (dismissMode.value === "document") {
		document.addEventListener("pointerdown", handleDocumentPointerDown, true);
	}
	if (autofocus === "first") focusFirst();
});

onBeforeUnmount(() => {
	document.removeEventListener("pointerdown", handleDocumentPointerDown, true);
});

defineExpose({
	/** Moves focus to the first menu item. */
	focusFirst,
});
</script>

<template>
  <div v-if="backdropClass" :class="backdropClass" @click="handleBackdropClick" />
  <div
    ref="menu"
    v-bind="$attrs"
    :class="menuClass"
    role="menu"
    :aria-label="label"
    @keydown="handleKeydown"
  >
    <slot />
  </div>
</template>
