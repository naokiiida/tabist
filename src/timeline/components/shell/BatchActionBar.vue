<script setup lang="ts">
/**
 * The floating bar shown while tabs are selected: open in a window, move
 * to a session, copy as, delete, clear. Owns its Move/Copy menus, which
 * close with the bar. The menus leave Esc and Tab alone (`close-keys`
 * "none"), so one Esc reaches the root's handler and clears the selection,
 * closing the bar and its menu.
 */
import {
	CheckSquare,
	Copy,
	ExternalLink,
	FolderInput,
	Plus,
	Trash2,
	X,
} from "@lucide/vue";
import { ref, watch } from "vue";
import { BATCH_COPY_FORMATS } from "../../../composables/useBatchActions";
import type { ExportFormat, Session } from "../../../types/session";
import MenuSurface from "../../../ui/MenuSurface.vue";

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

watch(
	() => count === 0,
	(empty) => {
		if (empty) {
			showMoveMenu.value = false;
			showCopyMenu.value = false;
		}
	},
);

function moveTo(targetSessionId: string) {
	showMoveMenu.value = false;
	emit("move", targetSessionId);
}

function copyAs(format: ExportFormat) {
	showCopyMenu.value = false;
	emit("copy", format);
}
</script>

<template>
  <Transition name="slide-up">
    <div v-if="count > 0" class="batch-action-bar">
      <div class="batch-count-badge">
        <CheckSquare :size="14" :stroke-width="1.75" />
        <span>{{ count }} tab{{ count > 1 ? 's' : '' }} selected</span>
      </div>

      <div class="batch-actions-group">
        <button
          type="button"
          class="btn-batch btn-batch-window"
          @click="emit('open-in-window')"
        >
          <ExternalLink :size="13" :stroke-width="1.75" />
          <span>Open in window</span>
        </button>

        <div class="batch-move-dropdown-wrapper">
          <button
            type="button"
            class="btn-batch btn-batch-move"
            @click="showMoveMenu = !showMoveMenu"
          >
            <FolderInput :size="13" :stroke-width="1.75" />
            <span>Move to…</span>
          </button>
          <MenuSurface
            v-if="showMoveMenu"
            label="Move selected tabs to"
            menu-class="batch-move-menu"
            close-keys="none"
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
              <span>New session</span>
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
          <button
            type="button"
            class="btn-batch btn-batch-export"
            aria-haspopup="menu"
            :aria-expanded="showCopyMenu"
            @click="showCopyMenu = !showCopyMenu"
          >
            <Copy :size="13" :stroke-width="1.75" />
            <span>Copy as…</span>
          </button>
          <MenuSurface
            v-if="showCopyMenu"
            label="Copy selected tabs as"
            menu-class="batch-move-menu"
            close-keys="none"
            @close="showCopyMenu = false"
            @click.stop
          >
            <button
              v-for="f in BATCH_COPY_FORMATS"
              :key="f.id"
              type="button"
              role="menuitem"
              class="move-menu-item batch-copy-item"
              @click="copyAs(f.id)"
            >
              {{ f.label }}
            </button>
          </MenuSurface>
        </div>

        <button
          type="button"
          class="btn-batch btn-batch-delete"
          @click="emit('delete')"
        >
          <Trash2 :size="13" :stroke-width="1.75" />
          <span>Delete</span>
        </button>

        <button
          type="button"
          class="btn-batch-close"
          data-tip="Clear selection (Esc)"
          data-tip-pos="top"
          data-tip-align="end"
          aria-label="Clear selection"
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
  border-radius: 9999px;
  box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.15);
}

.batch-count-badge {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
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
  border-radius: 9999px;
  font-size: 12px;
  font-weight: 500;
  color: var(--text-primary);
  cursor: pointer;
  transition: all 0.15s ease;
  white-space: nowrap;
}

.btn-batch:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
  color: var(--accent-text);
}

.btn-batch-delete:hover {
  border-color: #f87171;
  color: #f87171;
  background: rgba(248, 113, 113, 0.1);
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
  background: var(--bg-surface-hover);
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
  border-radius: 8px;
  box-shadow: 0 10px 20px rgba(0, 0, 0, 0.2);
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
  border-radius: 6px;
  font-size: 12px;
  color: var(--text-primary);
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.move-menu-item:hover {
  background: var(--bg-surface-hover);
  color: var(--accent-text);
}

.move-session-title {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

.move-session-count {
  font-size: 11px;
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
