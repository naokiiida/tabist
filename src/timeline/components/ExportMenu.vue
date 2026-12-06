<script setup lang="ts">
import {
	Braces,
	Check,
	ChevronDown,
	Code,
	Copy,
	FileCode,
	FileSpreadsheet,
	FileText,
	Table,
	TableProperties,
} from "@lucide/vue";
import { type Component, shallowRef } from "vue";
import { useFlashMessage } from "../../composables/useFlashMessage";
import type { ExportFormat, Session } from "../../types/session";
import MenuSurface from "../../ui/MenuSurface.vue";
import {
	copyToClipboard,
	EXPORT_FORMATS,
	formatSession,
} from "../../utils/export";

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

async function handleExport(format: ExportFormat) {
	const formatted = formatSession(session, format);
	const ok = await copyToClipboard(formatted);
	isOpen.value = false;

	if (ok) {
		showToast(`Copied as ${format}`);
		emit("copied", format);
	} else {
		showToast("Failed to copy");
	}
}
</script>

<template>
  <div class="export-menu-container">
    <button
      type="button"
      class="btn-icon btn-copy-as"
      title="Copy as..."
      @click="isOpen = !isOpen"
    >
      <Copy :size="13" class="icon" />
      <span>Copy as</span>
      <ChevronDown :size="12" class="chevron" />
    </button>

    <!-- Esc and Tab stay with the page (close-keys none), as before -->
    <MenuSurface
      v-if="isOpen"
      label="Copy as"
      menu-class="dropdown-menu"
      backdrop-class="dropdown-backdrop"
      close-keys="none"
      @close="isOpen = false"
    >
      <div class="dropdown-header">Export & Copy Format</div>
      <button
        v-for="fmt in formats"
        :key="fmt.id"
        type="button"
        role="menuitem"
        class="dropdown-item"
        @click="handleExport(fmt.id)"
      >
        <component :is="fmt.icon" :size="14" class="fmt-icon" />
        <span class="fmt-label">{{ fmt.label }}</span>
      </button>
    </MenuSurface>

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

.btn-icon {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-icon:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
  border-color: var(--border-hover);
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
  border-radius: 6px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
  padding: 4px 0;
  display: flex;
  flex-direction: column;
}

.dropdown-header {
  padding: 6px 12px;
  font-size: 10px;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--text-muted);
  font-weight: 600;
  border-bottom: 1px solid var(--border-subtle);
}

.dropdown-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 12px;
  font-size: 12px;
  color: var(--text-primary);
  background: transparent;
  border: none;
  cursor: pointer;
  text-align: left;
  transition: background 0.12s ease;
}

.dropdown-item:hover {
  background: var(--bg-surface-hover);
  color: var(--accent);
}

.fmt-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}

.dropdown-item:hover .fmt-icon {
  color: var(--accent);
}

.export-toast {
  position: absolute;
  bottom: calc(100% + 6px);
  right: 0;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 5px 9px;
  border-radius: 4px;
  font-size: 11px;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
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
