<script setup lang="ts">
/**
 * A modal dialog shell: `.modal-backdrop > .modal-dialog[role=dialog]`,
 * with the owner's header, body and footer slotted in directly (no wrapper
 * elements). Closes on a backdrop click and on Esc; when it unmounts, focus
 * goes back to the element that had it when the dialog opened.
 *
 * Esc is the top (MODAL) key layer, which also keeps every lower layer's
 * keys away from the page behind the dialog: one Esc closes the dialog
 * and nothing else. The base `.modal-backdrop`/`.modal-dialog` look lives
 * here; owners style what they slot in.
 */
import { onBeforeUnmount, onMounted } from "vue";
import { KEY_LAYER, useKeyLayer } from "../composables/useKeyLayer";

const { titleId, dialogClass } = defineProps<{
	/** Id of the element in the header slot that names the dialog */
	titleId: string;
	/** Extra class on `.modal-dialog` */
	dialogClass?: string;
}>();

const emit = defineEmits<{
	/** Backdrop click or Esc; the owner unmounts the dialog */
	close: [];
}>();

defineSlots<{
	header(): unknown;
	default(): unknown;
	footer?(): unknown;
}>();

let previousFocus: HTMLElement | null = null;

useKeyLayer(
	KEY_LAYER.MODAL,
	(event) => {
		if (event.key !== "Escape") return;
		emit("close");
		return true;
	},
	{ allowInInputs: true, exclusive: true },
);

onMounted(() => {
	previousFocus =
		document.activeElement instanceof HTMLElement
			? document.activeElement
			: null;
});

onBeforeUnmount(() => {
	if (previousFocus?.isConnected) previousFocus.focus();
	previousFocus = null;
});
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div
      class="modal-dialog"
      :class="dialogClass"
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
    >
      <slot name="header" />
      <slot />
      <slot name="footer" />
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background-color: rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
}

.modal-dialog {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 12px;
  width: 100%;
  max-width: 680px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.45);
  overflow: hidden;
  animation: modal-pop 0.16s ease-out;
}

@keyframes modal-pop {
  from {
    opacity: 0;
    transform: scale(0.97);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
