<script setup lang="ts">
/**
 * The floating bar shown while tabs are selected: open in a window, move
 * to a session, copy (a SplitButton sharing the last-used format with the
 * session cards), delete, clear. Owns its Move/Copy menus, which close
 * with the bar. The menus leave Esc and Tab alone (`close-keys` "none"),
 * so one Esc reaches the root's handler and clears the selection, closing
 * the bar and its menu.
 */
import {
	CheckSquare,
	ExternalLink,
	FolderInput,
	Plus,
	Trash2,
	X,
} from "@lucide/vue";
import { ref, shallowRef, useTemplateRef, watch } from "vue";
import { BATCH_COPY_FORMATS } from "../../../composables/useBatchActions";
import {
	type MenuOpening,
	useMenuTrigger,
} from "../../../composables/useMenuTrigger";
import { t, tn } from "../../../i18n";
import type { ExportFormat, Session } from "../../../types/session";
import MenuSurface from "../../../ui/MenuSurface.vue";
import SplitButton from "../SplitButton.vue";

const { count, sessions } = defineProps<{
	/** Selected tabs; the bar shows while there are any */
	count: number;
	/** Sessions the selection can move to */
	sessions: readonly Session[];
}>();

const emit = defineEmits<{
	"open-in-window": [];
	/** `"new"` moves into a new session */
	move: [targetSessionId: string];
	copy: [format: ExportFormat];
	delete: [];
	/** Clear the selection */
	clear: [];
}>();

const showMoveMenu = ref(false);
const showCopyMenu = ref(false);
// Opened by a mouse press still held on its button, so releasing on a
// session picks it (MenuSurface press-and-drag, measured from `pressAt`),
// or from the keyboard, so the first session takes focus
const moveMenu = shallowRef<MenuOpening>({
	pressDrag: false,
	pressAt: null,
	keyboard: false,
});
const moveButton = useTemplateRef<HTMLButtonElement>("moveButton");

const moveTrigger = useMenuTrigger({
	isOpen: () => showMoveMenu.value,
	open: (how) => {
		moveMenu.value = how;
		showMoveMenu.value = true;
	},
	close: () => {
		showMoveMenu.value = false;
	},
});

watch(
	() => count === 0,
	(empty) => {
		if (empty) {
			showMoveMenu.value = false;
			showCopyMenu.value = false;
		}
	},
);

const CLEAR_TIP = t("common_withShortcut", t("commands_clearSelection"), "Esc");

function moveTo(targetSessionId: string) {
	showMoveMenu.value = false;
	emit("move", targetSessionId);
}

/** From the click: App's handler writes the clipboard synchronously. */
function copyAs(format: ExportFormat) {
	emit("copy", format);
}
</script>

<template>
  <Transition name="slide-up">
    <div v-if="count > 0" class="batch-action-bar">
      <div class="batch-count-badge">
        <CheckSquare :size="14" :stroke-width="1.75" />
        <span>{{ tn("timeline_tabsSelected", count) }}</span>
      </div>

      <div class="batch-actions-group">
        <button
          type="button"
          class="btn-batch btn-batch-window"
          @click="emit('open-in-window')"
        >
          <ExternalLink :size="13" :stroke-width="1.75" />
          <span>{{ t("timeline_openInWindow") }}</span>
        </button>

        <div class="batch-move-dropdown-wrapper">
          <button
            ref="moveButton"
            type="button"
            class="btn-batch btn-batch-move"
            aria-haspopup="menu"
            :aria-expanded="showMoveMenu"
            @pointerdown="moveTrigger.onPointerdown"
            @click="moveTrigger.onClick"
          >
            <FolderInput :size="13" :stroke-width="1.75" />
            <span>{{ t("timeline_moveTo") }}</span>
          </button>
          <MenuSurface
            v-if="showMoveMenu"
            :label="t('timeline_moveSelectedTo')"
            menu-class="batch-move-menu"
            close-keys="none"
            :press-drag="moveMenu.pressDrag"
            :press-origin="moveMenu.pressAt"
            :autofocus="moveMenu.keyboard ? 'first' : 'none'"
            :return-focus-to="moveButton"
            @close="showMoveMenu = false"
            @click.stop
          >
            <button
              type="button"
              role="menuitem"
              class="move-menu-item"
              @click="moveTo('new')"
            >
              <Plus :size="12" :stroke-width="1.75" />
              <span>{{ t("timeline_newSession") }}</span>
            </button>
            <div class="move-menu-divider" />
            <button
              v-for="s in sessions"
              :key="s.id"
              type="button"
              role="menuitem"
              class="move-menu-item"
              @click="moveTo(s.id)"
            >
              <span class="move-session-title">{{ s.title }}</span>
              <span class="move-session-count">({{ s.tabs.length }})</span>
            </button>
          </MenuSurface>
        </div>

        <div class="batch-move-dropdown-wrapper">
          <SplitButton
            v-model:open="showCopyMenu"
            :formats="BATCH_COPY_FORMATS"
            variant="pill"
            :menu-label="t('timeline_copySelectedAs')"
            menu-class="batch-move-menu"
            chevron-class="btn-batch-export"
            tip-pos="top"
            @copy="copyAs"
          >
            <template #item="{ format, select }">
              <button
                type="button"
                role="menuitem"
                class="move-menu-item batch-copy-item"
                @click="select"
              >
                {{ format.label }}
              </button>
            </template>
          </SplitButton>
        </div>

        <button
          type="button"
          class="btn-batch btn-batch-delete"
          @click="emit('delete')"
        >
          <Trash2 :size="13" :stroke-width="1.75" />
          <span>{{ t("common_delete") }}</span>
        </button>

        <button
          type="button"
          class="btn-batch-close"
          :data-tip="CLEAR_TIP"
          data-tip-pos="top"
          data-tip-align="end"
          :aria-label="t('commands_clearSelection')"
          @click="emit('clear')"
        >
          <X :size="14" :stroke-width="1.75" />
        </button>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.batch-action-bar {
  position: fixed;
  bottom: 28px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 8px 16px 8px 20px;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(16px);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-full);
  box-shadow: var(--shadow-floating);
}

.batch-count-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: var(--text-md);
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
}

.batch-actions-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-batch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-full);
  font-size: var(--text-sm);
  font-weight: 500;
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.btn-batch:hover {
  background: var(--bg-elevated-hover);
  border-color: var(--border-hover);
  color: var(--accent-text);
}

.btn-batch-delete:hover {
  border-color: var(--danger-hover);
  color: var(--danger-hover);
  background: var(--danger-hover-bg);
}

.btn-batch-close {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 50%;
  color: var(--text-muted);
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-batch-close:hover {
  background: var(--bg-elevated-hover);
  color: var(--text-primary);
}

.batch-move-dropdown-wrapper {
  position: relative;
}

/* The menu element is MenuSurface's (rule 0.4) */
.batch-move-dropdown-wrapper :deep(.batch-move-menu) {
  position: absolute;
  bottom: calc(100% + 8px);
  left: 0;
  min-width: 200px;
  max-height: 260px;
  overflow-y: auto;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-floating-sm);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  z-index: 101;
}

.move-menu-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 10px;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.move-menu-item:hover {
  background: var(--bg-elevated-hover);
  color: var(--accent-text);
}

.move-session-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.move-session-count {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.move-menu-divider {
  height: 1px;
  background: var(--border-subtle);
  margin: 4px 0;
}

/* Slide up animation */
.slide-up-enter-active,
.slide-up-leave-active {
  transition: all 0.25s cubic-bezier(0.16, 1, 0.3, 1);
}

.slide-up-enter-from,
.slide-up-leave-to {
  transform: translate(-50%, 20px);
  opacity: 0;
}
</style>
