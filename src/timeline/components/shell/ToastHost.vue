<script setup lang="ts">
/**
 * Renders the timeline's global toast (`provideToast`): the message, an
 * error or check icon, and Undo when the toast offers one. Hovering or
 * focusing it keeps it up.
 */
import { Check, TriangleAlert, Undo2 } from "@lucide/vue";
import { t } from "../../../i18n";
import { useToastContext } from "../../context/toast";

const { message, visible, undo, isError, runUndo, startTimer, pauseTimer } =
	useToastContext();
</script>

<template>
  <Transition name="fade">
    <div
      v-if="visible"
      class="global-toast"
      :class="{ 'is-error': isError }"
      :role="isError ? 'alert' : 'status'"
      @mouseenter="pauseTimer"
      @mouseleave="startTimer"
      @focusin="pauseTimer"
      @focusout="startTimer"
    >
      <TriangleAlert
        v-if="isError"
        :size="14"
        :stroke-width="1.75"
        class="toast-error-icon"
      />
      <Check v-else :size="14" :stroke-width="1.75" class="toast-check" />
      <span>{{ message }}</span>
      <button
        v-if="undo"
        type="button"
        class="toast-undo-btn"
        @click="runUndo"
      >
        <Undo2 :size="13" :stroke-width="1.75" />
        <span>{{ t("common_undo") }}</span>
      </button>
    </div>
  </Transition>
</template>

<style scoped>
/* Floating Toast (with optional Undo). `.toast-check` stays with the root:
   ExportMenu's toast uses it too */
.global-toast {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  background: var(--tooltip-bg);
  color: var(--tooltip-fg);
  padding: 8px 10px 8px 14px;
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-toast);
  font-size: var(--text-md);
  font-weight: 500;
  display: flex;
  align-items: center;
  gap: 8px;
  z-index: 999;
}

/* The root's shared `.fade-*` transition, restated here so it still beats
   the toast's own (now scoped) transform while it enters and leaves */
.global-toast.fade-enter-active,
.global-toast.fade-leave-active {
  transition: opacity 0.2s ease, transform 0.2s ease;
}

.global-toast.fade-enter-from,
.global-toast.fade-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

.toast-error-icon {
  color: var(--danger);
}

.toast-undo-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-left: 6px;
  background: transparent;
  border: none;
  color: var(--tooltip-accent);
  font: inherit;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  cursor: pointer;
}

.toast-undo-btn:hover {
  background: var(--tooltip-hover);
}
</style>
