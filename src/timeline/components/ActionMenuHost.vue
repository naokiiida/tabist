<script setup lang="ts">
/**
 * The timeline's context menu on sessions, saved tabs and live tabs:
 * right-click (press, drag onto an item and release to pick it), Shift+F10
 * or the ContextMenu key on the focused row. Its items are the command
 * registry's for that target (`buildActionMenu`), so a menu item runs the
 * same command as the card's buttons and keys.
 *
 * App renders it once with no props. One `contextmenu` listener on the
 * document; a right-click on a link (a row's title), Shift+right-click,
 * text fields, selected text and targets without commands keep the
 * browser's menu, so the row's background, its URL and the session header
 * open this one. From the keyboard (the ContextMenu key, Shift+F10, `.`)
 * it opens on the focused row even though focus sits on its title link.
 * The card's ⋯ menu stays.
 */
import { Check, X } from "@lucide/vue";
import { inject, onBeforeUnmount, onMounted, shallowRef, useId } from "vue";
import {
	type ActionMenuGroup,
	type ActionMenuItem,
	buildActionMenu,
	type MenuColorChoice,
} from "../../commands/menus";
import type { CommandTarget } from "../../commands/types";
import {
	isTextEntry,
	KEY_LAYER,
	useKeyLayer,
} from "../../composables/useKeyLayer";
import { targetsAt } from "../../composables/useKeymap";
import { t } from "../../i18n";
import { TAB_GROUP_COLORS, type TabGroupColor } from "../../types/session";
import MenuSurface, {
	type MenuCloseReason,
	type MenuPoint,
} from "../../ui/MenuSurface.vue";
import { COMMAND_REGISTRY } from "../context/commands";
import { SESSION_COMMANDS } from "../context/sessionCommands";

const TARGET_SELECTOR = "[data-session-id],[data-tab-id],[data-live-tab-id]";
// Inside any open menu (this one, a card's ⋯ menu) no menu opens
const IN_MENU = '[role="menu"]';

const ACTIONS_LABEL = t("timeline_actions");

interface OpenMenu {
	/** Remounts the menu when it reopens elsewhere */
	id: number;
	groups: readonly ActionMenuGroup[];
	/** The pointer, or under the focused element for a key */
	at: MenuPoint;
	/** Opened from the keyboard: the first item takes focus */
	keyboard: boolean;
	pressDrag: boolean;
	/** Where focus goes back after Esc or a pick */
	returnFocusTo: HTMLElement | null;
}

const registry = inject(COMMAND_REGISTRY, null);
const sessionCommands = inject(SESSION_COMMANDS, null);

// Holds constant components (icons): replaced whole, never proxied deeply
const menu = shallowRef<OpenMenu | null>(null);
let menuSeq = 0;

const idPrefix = useId();
/** Id of a group's heading, which names the group (`aria-labelledby`) */
function labelId(group: ActionMenuGroup): string {
	return `${idPrefix}-${group.key}`;
}

function isTabGroupColor(value: string | undefined): value is TabGroupColor {
	return TAB_GROUP_COLORS.includes(value as TabGroupColor);
}

/** The session's colour, read from its card (`data-color`) when the menu opens */
function colorChoice(
	el: Element,
	targets: readonly CommandTarget[],
): MenuColorChoice | undefined {
	const target = targets.find((target) => target.kind === "session");
	const card = el.closest<HTMLElement>("[data-session-id]");
	if (!target || !card || !sessionCommands) return undefined;
	const { color } = card.dataset;
	return {
		current: isTabGroupColor(color) ? color : undefined,
		set: (next) => {
			sessionCommands.updateColor(target.sessionId, next);
		},
	};
}

/** Opens the menu for the row or card around `el`; false when nothing applies. */
function openFor(el: Element, place: Omit<OpenMenu, "id" | "groups">): boolean {
	if (!registry) return false;
	const targets = targetsAt(el).filter((target) => target.kind !== "global");
	const groups = buildActionMenu(registry, targets, {
		color: colorChoice(el, targets),
	});
	if (groups.length === 0) return false;
	menu.value = { id: ++menuSeq, groups, ...place };
	return true;
}

/** Where a menu opened from the keyboard goes: under `el`, start-aligned */
function under(el: Element): MenuPoint {
	const r = el.getBoundingClientRect();
	return { x: r.left, y: r.bottom + 2 };
}

/**
 * A link (a row's title, with its text and anything else inside the
 * anchor) keeps the browser's menu: Copy link address, Open in new window…
 */
function onLink(el: Element): boolean {
	return !!el.closest("a[href]");
}

/** A pressed-in text selection keeps the browser's menu (Copy) */
function inSelectedText(node: Node): boolean {
	const selection = window.getSelection();
	return (
		!!selection &&
		!selection.isCollapsed &&
		selection.rangeCount > 0 &&
		selection.getRangeAt(0).intersectsNode(node)
	);
}

function onContextMenu(event: MouseEvent) {
	const el = event.target;
	if (!(el instanceof Element)) return;
	// No browser menu on top of an open menu
	if (el.closest(IN_MENU)) {
		event.preventDefault();
		return;
	}
	const hit = el.closest<HTMLElement>(TARGET_SELECTOR);
	if (!hit || isTextEntry(el)) return;
	// Chrome sends the ContextMenu key (and Shift+F10 elsewhere) as a
	// contextmenu event with no mouse button behind it. A mouse opening is a
	// right button (released on Windows/Linux) or a button still held: macOS
	// opens on press, and its Ctrl+click is a left button (button 0)
	const fromMouse = event.button === 2 || event.buttons !== 0;
	if (fromMouse && (event.shiftKey || onLink(el) || inSelectedText(el))) {
		return;
	}

	const focused =
		document.activeElement instanceof HTMLElement
			? document.activeElement
			: null;
	const opened = fromMouse
		? openFor(el, {
				at: { x: event.clientX, y: event.clientY },
				keyboard: false,
				// macOS opens on press: the button (right, or left with Ctrl)
				// is still down
				pressDrag: event.buttons !== 0,
				returnFocusTo: focused && hit.contains(focused) ? focused : null,
			})
		: openFor(el, {
				at: under(el),
				keyboard: true,
				pressDrag: false,
				returnFocusTo: focused,
			});
	if (opened) event.preventDefault();
}

// Shift+F10 and the ContextMenu key on a focused row (not in text fields)
useKeyLayer(KEY_LAYER.FEED, (event) => {
	const menuKey =
		event.key === "ContextMenu" ||
		(event.key === "F10" &&
			event.shiftKey &&
			!event.ctrlKey &&
			!event.altKey &&
			!event.metaKey);
	if (!menuKey) return;
	const el = document.activeElement;
	if (!(el instanceof HTMLElement) || el.closest(IN_MENU)) return;
	if (!el.closest(TARGET_SELECTOR)) return;
	return (
		openFor(el, {
			at: under(el),
			keyboard: true,
			pressDrag: false,
			returnFocusTo: el,
		}) || undefined
	);
});

onMounted(() => document.addEventListener("contextmenu", onContextMenu));
onBeforeUnmount(() =>
	document.removeEventListener("contextmenu", onContextMenu),
);

function close(reason: MenuCloseReason) {
	const closing = menu.value;
	menu.value = null;
	// MenuSurface refocuses on Esc itself; an outside press keeps its focus
	if (reason === "select" && closing?.returnFocusTo?.isConnected) {
		closing.returnFocusTo.focus({ preventScroll: true });
	}
}

// Focus goes back first, so a command that reads the focused element (show
// full session keeps the focused row in place) finds the row, not the menu
function pick(item: ActionMenuItem) {
	close("select");
	item.run();
}
</script>

<template>
  <div class="action-menu-host">
    <MenuSurface
      v-if="menu"
      :key="menu.id"
      :label="ACTIONS_LABEL"
      menu-class="action-menu"
      :autofocus="menu.keyboard ? 'first' : 'menu'"
      :at="menu.at"
      :press-drag="menu.pressDrag"
      :return-focus-to="menu.returnFocusTo"
      @close="close"
    >
      <template v-for="(group, gi) in menu.groups" :key="group.key">
        <div v-if="gi > 0" class="action-menu-separator" role="separator" />
        <!-- A menu owns only items, groups and separators: the heading
             names its group (aria-labelledby) and is hidden itself -->
        <div
          v-if="group.label"
          :id="labelId(group)"
          class="action-menu-label"
          aria-hidden="true"
        >
          {{ group.label }}
        </div>
        <div
          v-if="group.layout === 'swatches'"
          class="action-menu-swatches"
          role="group"
          :aria-labelledby="group.label ? labelId(group) : undefined"
        >
          <button
            v-for="item in group.items"
            :key="item.key"
            type="button"
            role="menuitemradio"
            class="action-menu-swatch"
            :class="{ 'is-none': !item.color, active: item.checked }"
            :aria-checked="item.checked"
            :aria-label="item.label"
            :title="item.label"
            :data-color="item.color ?? undefined"
            :style="item.color ? { backgroundColor: `var(--group-${item.color})` } : undefined"
            @click="pick(item)"
          >
            <X v-if="!item.color" :size="11" :stroke-width="1.75" />
          </button>
        </div>
        <div
          v-else
          class="action-menu-group"
          role="group"
          :aria-labelledby="group.label ? labelId(group) : undefined"
        >
          <button
            v-for="item in group.items"
            :key="item.key"
            type="button"
            :role="item.role"
            class="action-menu-item"
            :class="{ 'is-danger': item.danger }"
            :aria-checked="item.role === 'menuitem' ? undefined : item.checked"
            @click="pick(item)"
          >
            <component :is="item.icon" :size="14" :stroke-width="1.75" />
            <span class="action-menu-text">{{ item.label }}</span>
            <Check
              v-if="item.checked"
              class="action-menu-check"
              :size="14"
              :stroke-width="1.75"
            />
          </button>
        </div>
      </template>
    </MenuSurface>
  </div>
</template>

<style scoped>
.action-menu-host {
  display: contents;
}

/* The menu element is MenuSurface's (rule 0.4); it lives in the top layer */
.action-menu-host :deep(.action-menu) {
  min-width: 210px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  padding: 4px;
  box-shadow: var(--shadow-popover);
  display: flex;
  flex-direction: column;
}

.action-menu-group {
  display: flex;
  flex-direction: column;
}

.action-menu-label {
  padding: 6px 8px 2px;
  font-size: calc(var(--text-2xs) * var(--caps-scale));
  font-weight: var(--caps-weight);
  letter-spacing: var(--caps-tracking);
  text-transform: uppercase;
  color: var(--caps-color);
}

.action-menu-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--text-primary);
  font-size: var(--text-sm);
  text-align: left;
  cursor: pointer;
}

.action-menu-item:hover,
.action-menu-item:focus-visible {
  background: var(--bg-surface-hover);
  outline: none;
}

.action-menu-text {
  flex: 1;
}

.action-menu-check {
  color: var(--accent-text);
}

.action-menu-item.is-danger {
  color: var(--danger);
}

.action-menu-item.is-danger:hover,
.action-menu-item.is-danger:focus-visible {
  background: var(--danger-bg);
}

.action-menu-separator {
  height: 1px;
  margin: 4px 2px;
  background: var(--border-subtle);
}

.action-menu-swatches {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding: 4px 8px 6px;
}

.action-menu-swatch {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  padding: 0;
  border-radius: 50%;
  border: 2px solid transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease;
}

.action-menu-swatch.is-none {
  background: transparent;
  border-color: var(--border-color);
}

.action-menu-swatch:hover,
.action-menu-swatch:focus-visible {
  transform: scale(1.2);
  outline: none;
}

.action-menu-swatch.active,
.action-menu-swatch:focus-visible {
  border-color: var(--text-primary);
}
</style>
