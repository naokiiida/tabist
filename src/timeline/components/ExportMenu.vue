<script lang="ts">
import { t } from "../../i18n";

// Every card has one: looked up once for the page
const COPY_AS = t("timeline_copyAs");
const MENU_HEADER = t("timeline_exportCopyFormat");
</script>

<script setup lang="ts">
/**
 * The session card's copy control: a "Copy" split button whose primary part
 * copies the whole session in the last-used format and whose chevron (or a
 * held press) opens the "Copy as" menu of every format. Owns the
 * `.export-toast` confirming a copy.
 */
import {
	Braces,
	Check,
	Code,
	FileCode,
	FileSpreadsheet,
	FileText,
	Table,
	TableProperties,
} from "@lucide/vue";
import { type Component, shallowRef } from "vue";
import { useFlashMessage } from "../../composables/useFlashMessage";
import type { ExportFormat, Session } from "../../types/session";
import {
	copyToClipboard,
	EXPORT_FORMATS,
	formatSession,
} from "../../utils/export";
import SplitButton from "./SplitButton.vue";

const { session } = defineProps<{
	session: Session;
}>();

const emit = defineEmits<(e: "copied", format: ExportFormat) => void>();

const FORMAT_ICONS: Readonly<Record<ExportFormat, Component>> = {
	"markdown-list": FileCode,
	"markdown-table": Table,
	"text-list": FileText,
	"text-table": TableProperties,
	"html-list": Code,
	"html-table": Table,
	csv: FileSpreadsheet,
	json: Braces,
};

// Static: icon components must not become reactive
const formats = EXPORT_FORMATS.map((f) => ({ ...f, icon: FORMAT_ICONS[f.id] }));

const isOpen = shallowRef(false);
const { message: toastMessage, show: showToast } = useFlashMessage(2000);

/**
 * Called synchronously from the click, so the clipboard write starts inside
 * the user gesture, before the first await.
 */
async function handleCopy(format: ExportFormat) {
	const ok = await copyToClipboard(formatSession(session, format));
	if (ok) {
		// The format's display name, as the keyboard copy (nav.ts) shows it
		const label = EXPORT_FORMATS.find((f) => f.id === format)?.short ?? format;
		showToast(t("commands_copiedAs", label));
		emit("copied", format);
	} else {
		showToast(t("commands_copyFailed"));
	}
}
</script>

<template>
  <div class="export-menu-container">
    <SplitButton
      v-model:open="isOpen"
      :formats="formats"
      :menu-label="COPY_AS"
      menu-class="dropdown-menu"
      backdrop-class="dropdown-backdrop"
      chevron-class="btn-icon"
      anchored
      @copy="handleCopy"
    >
      <template #header>
        <div class="dropdown-header">{{ MENU_HEADER }}</div>
      </template>
      <template #item="{ format, select }">
        <button
          type="button"
          role="menuitem"
          class="dropdown-item"
          @click="select"
        >
          <component :is="format.icon" :size="14" class="fmt-icon" />
          <span class="fmt-label">{{ format.label }}</span>
        </button>
      </template>
    </SplitButton>

    <!-- Toast feedback -->
    <transition name="fade">
      <div v-if="toastMessage" class="export-toast">
        <Check :size="12" class="toast-check" />
        <span>{{ toastMessage }}</span>
      </div>
    </transition>
  </div>
</template>

<style scoped>
.export-menu-container {
  position: relative;
  display: inline-block;
}

.export-menu-container :deep(.dropdown-backdrop) {
  position: fixed;
  inset: 0;
  z-index: 99;
}

.export-menu-container :deep(.dropdown-menu) {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  z-index: 100;
  width: 250px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-menu);
  padding: 4px 0;
  display: flex;
  flex-direction: column;
}

.dropdown-header {
  padding: 6px 12px;
  font-size: calc(var(--text-2xs) * var(--caps-scale));
  text-transform: uppercase;
  letter-spacing: var(--caps-tracking);
  color: var(--caps-color);
  font-weight: var(--caps-weight);
  border-bottom: 1px solid var(--border-subtle);
}

.dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  font-size: var(--text-sm);
  color: var(--text-primary);
  background: transparent;
  border: none;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.dropdown-item:hover {
  background: var(--bg-surface-hover);
  color: var(--accent-text);
}

.fmt-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.dropdown-item:hover .fmt-icon {
  color: var(--accent-text);
}

.export-toast {
  position: absolute;
  bottom: calc(100% + 6px);
  right: 0;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 5px 9px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-shadow: var(--shadow-menu-sm);
  z-index: 101;
}

.toast-check {
  color: var(--success);
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
  transform: translateY(3px);
}
</style>
