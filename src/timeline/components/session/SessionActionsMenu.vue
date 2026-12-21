<script setup lang="ts">
/**
 * A session card's "More actions" menu. The card mounts it with `v-if`
 * while open (a mouse press on the ⋯ button opens it, so press, drag onto
 * an item and release picks it), maps each `action` to its own events and closes it after
 * every action; `close` asks it to close without one (Esc, Tab, a click
 * outside). The colour picker opens inside the menu.
 *
 * The menu is a popover anchored under its trigger (MenuSurface v2), so the
 * header's `backdrop-filter` no longer traps it and light dismiss replaces
 * the backdrop; where popovers are unsupported it falls back to
 * `.menu-backdrop` + `.more-menu`. The card styles those two with
 * `:deep()` (the popover stays inside the card's DOM), the items are
 * styled here.
 */
import {
	BookmarkPlus,
	CheckSquare,
	ListChevronsUpDown,
	Palette,
	Pencil,
	Pin,
	Star,
	Tag,
	Trash2,
} from "@lucide/vue";
import { shallowRef } from "vue";
import { t } from "../../../i18n";
import type { Session, TabGroupColor } from "../../../types/session";
import MenuSurface, {
	type MenuCloseReason,
	type MenuPoint,
} from "../../../ui/MenuSurface.vue";
import ColorSwatchPicker from "./ColorSwatchPicker.vue";
import type { SessionMenuAction } from "./menuAction";

const {
	session,
	allSelected,
	rowsView = null,
	returnFocusTo,
	pressDrag = false,
	pressOrigin = null,
	keyboard = false,
} = defineProps<{
	session: Session;
	/** Every tab of the session is selected ("Deselect all tabs") */
	allSelected: boolean;
	/**
	 * While the search hides some of its rows: what the card shows (its
	 * matches or every tab), offered first to switch
	 */
	rowsView?: "matches" | "all" | null;
	/** The menu's trigger, focused again after Esc */
	returnFocusTo: HTMLElement | null;
	/**
	 * Opened by a mouse press still held on the trigger: releasing it over
	 * an item picks that item, off the items closes the menu (MenuSurface)
	 */
	pressDrag?: boolean;
	/** Where that press began (MenuSurface `pressOrigin`) */
	pressOrigin?: MenuPoint | null;
	/**
	 * Opened from the keyboard: the first item takes focus. Opened by the
	 * mouse, the menu itself does, so no item looks picked (Enter would
	 * otherwise run the first item, wherever the pointer is)
	 */
	keyboard?: boolean;
}>();

const emit = defineEmits<{
	action: [action: SessionMenuAction];
	close: [reason: MenuCloseReason];
}>();

const showColorPicker = shallowRef(false);

function selectColor(color: TabGroupColor | null) {
	showColorPicker.value = false;
	emit("action", { type: "set-color", color });
}
</script>

<template>
  <MenuSurface
    :label="t('timeline_sessionActions')"
    menu-class="more-menu"
    backdrop-class="menu-backdrop"
    :autofocus="keyboard ? 'first' : 'menu'"
    :anchor="returnFocusTo"
    :return-focus-to="returnFocusTo"
    :press-drag="pressDrag"
    :press-origin="pressOrigin"
    @close="emit('close', $event)"
  >
    <template v-if="rowsView">
      <button
        type="button"
        role="menuitem"
        class="menu-item btn-toggle-rows"
        @click="emit('action', { type: 'toggle-rows' })"
      >
        <ListChevronsUpDown :size="13" :stroke-width="1.75" />
        <span>{{ t(rowsView === 'all' ? 'commands_showMatchesOnly' : 'commands_showFullSession') }}</span>
      </button>
      <div class="menu-separator" role="separator" />
    </template>
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-star"
      :class="{ active: session.starred }"
      @click="emit('action', { type: 'toggle-star' })"
    >
      <Star :size="13" :stroke-width="1.75" :fill="session.starred ? 'currentColor' : 'none'" />
      <span>{{ t(session.starred ? 'timeline_unstarSession' : 'commands_menu_starSession') }}</span>
    </button>
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-pin"
      :class="{ active: session.pinned }"
      @click="emit('action', { type: 'toggle-pin' })"
    >
      <Pin :size="13" :stroke-width="1.75" />
      <span>{{ t(session.pinned ? 'timeline_unpinFromTop' : 'commands_menu_pinToTop') }}</span>
    </button>
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-rename"
      @click="emit('action', { type: 'rename' })"
    >
      <Pencil :size="13" :stroke-width="1.75" />
      <span>{{ t("common_rename") }}</span>
    </button>
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-add-tag"
      @click="emit('action', { type: 'add-tag' })"
    >
      <Tag :size="13" :stroke-width="1.75" />
      <span>{{ t("commands_addTag") }}</span>
    </button>
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-color"
      :class="{ active: !!session.color }"
      :aria-expanded="showColorPicker"
      @click="showColorPicker = !showColorPicker"
    >
      <span
        v-if="session.color"
        class="color-indicator-dot"
        :style="{ backgroundColor: `var(--group-${session.color})` }"
      />
      <Palette v-else :size="13" :stroke-width="1.75" />
      <span>{{ t("commands_group_color") }}</span>
    </button>
    <ColorSwatchPicker
      v-if="showColorPicker"
      :selected="session.color"
      @select="selectColor"
    />
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-select-session"
      :class="{ active: allSelected }"
      @click="emit('action', { type: 'toggle-select-session' })"
    >
      <CheckSquare :size="13" :stroke-width="1.75" />
      <span>{{ t(allSelected ? 'timeline_deselectAllTabs' : 'commands_selectAllTabs') }}</span>
    </button>
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-sync-karakeep"
      @click="emit('action', { type: 'sync-karakeep' })"
    >
      <BookmarkPlus :size="13" :stroke-width="1.75" />
      <span>{{ t("commands_syncKarakeep") }}</span>
    </button>
    <div class="menu-separator" role="separator" />
    <button
      type="button"
      role="menuitem"
      class="menu-item btn-delete"
      @click="emit('action', { type: 'delete' })"
    >
      <Trash2 :size="13" :stroke-width="1.75" />
      <span>{{ t("commands_deleteSession") }}</span>
    </button>
  </MenuSurface>
</template>

<style scoped>
.menu-item {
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

.menu-item:hover,
.menu-item:focus-visible {
  background: var(--bg-surface-hover);
}

.menu-item.active {
  color: var(--accent-text);
}

.btn-star.active {
  color: var(--star);
}

.menu-item.btn-delete {
  color: var(--danger);
}

.menu-item.btn-delete:hover {
  background: var(--danger-bg);
}

.menu-separator {
  height: 1px;
  margin: 4px 2px;
  background: var(--border-subtle);
}

.color-indicator-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  display: inline-block;
  box-shadow: 0 0 0 1px var(--swatch-outline);
}
</style>
