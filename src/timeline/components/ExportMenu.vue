<script setup lang="ts">
import { ref } from "vue";
import type { ExportFormat, Session } from "../../types/session";
import { copyToClipboard, formatSession } from "../../utils/export";

const props = defineProps<{
	session: Session;
}>();

const emit = defineEmits<(e: "copied", format: ExportFormat) => void>();

const isOpen = ref(false);
const showToast = ref(false);
const toastMessage = ref("");

const formats: { id: ExportFormat; label: string; icon: string }[] = [
	{ id: "markdown-list", label: "Markdown List (- [Title](url))", icon: "📝" },
	{
		id: "markdown-table",
		label: "Markdown Table (| Title | URL |)",
		icon: "📊",
	},
	{ id: "text-list", label: "Plain Text List", icon: "📄" },
	{ id: "text-table", label: "Plain Text Table", icon: "📋" },
	{ id: "html-list", label: "HTML List (<ul><li>)", icon: "🌐" },
	{ id: "html-table", label: "HTML Table (<table>)", icon: "📑" },
	{ id: "csv", label: "CSV Spreadsheet", icon: "📈" },
	{ id: "json", label: "JSON Data", icon: "💾" },
];

async function handleExport(format: ExportFormat) {
	const formatted = formatSession(props.session, format);
	const ok = await copyToClipboard(formatted);
	isOpen.value = false;

	if (ok) {
		toastMessage.value = `Copied as ${format}`;
		showToast.value = true;
		emit("copied", format);
		setTimeout(() => {
			showToast.value = false;
		}, 2000);
	} else {
		toastMessage.value = "Failed to copy";
		showToast.value = true;
		setTimeout(() => {
			showToast.value = false;
		}, 2000);
	}
}
</script>

<template>
  <div class="export-menu-container">
    <button
      type="button"
      class="btn-icon"
      title="Copy as..."
      @click="isOpen = !isOpen"
    >
      <span class="icon">📋</span>
      <span>Copy as</span>
      <span class="chevron">▾</span>
    </button>

    <div v-if="isOpen" class="dropdown-backdrop" @click="isOpen = false" />

    <div v-if="isOpen" class="dropdown-menu">
      <div class="dropdown-header">Copy Format</div>
      <button
        v-for="fmt in formats"
        :key="fmt.id"
        type="button"
        class="dropdown-item"
        @click="handleExport(fmt.id)"
      >
        <span class="fmt-icon">{{ fmt.icon }}</span>
        <span class="fmt-label">{{ fmt.label }}</span>
      </button>
    </div>

    <!-- Toast feedback -->
    <transition name="fade">
      <div v-if="showToast" class="export-toast">
        ✓ {{ toastMessage }}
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
  gap: 6px;
  background: var(--bg-surface-elevated, #2a2d36);
  color: var(--text-primary, #f0f2f5);
  border: 1px solid var(--border-color, #3d424f);
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-icon:hover {
  background: var(--bg-surface-hover, #373b47);
  border-color: var(--accent-color, #0284c7);
}

.chevron {
  font-size: 10px;
  opacity: 0.7;
}

.dropdown-backdrop {
  position: fixed;
  inset: 0;
  z-index: 100;
}

.dropdown-menu {
  position: absolute;
  top: calc(100% + 4px);
  right: 0;
  background: var(--bg-surface-elevated, #22252c);
  border: 1px solid var(--border-color, #383c48);
  border-radius: 8px;
  box-shadow: 0 10px 25px rgba(0, 0, 0, 0.4);
  min-width: 260px;
  z-index: 101;
  padding: 6px 0;
  animation: fadeIn 0.15s ease;
}

.dropdown-header {
  padding: 6px 14px;
  font-size: 11px;
  text-transform: uppercase;
  color: var(--text-muted, #8b92a5);
  font-weight: 600;
  letter-spacing: 0.5px;
}

.dropdown-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 14px;
  background: none;
  border: none;
  color: var(--text-primary, #e2e8f0);
  font-size: 13px;
  text-align: left;
  cursor: pointer;
  transition: background 0.12s ease;
}

.dropdown-item:hover {
  background: var(--accent-hover, #0284c7);
  color: #fff;
}

.fmt-icon {
  font-size: 14px;
}

.fmt-label {
  flex: 1;
}

.export-toast {
  position: absolute;
  bottom: calc(100% + 6px);
  left: 50%;
  transform: translateX(-50%);
  background: #10b981;
  color: #fff;
  padding: 4px 10px;
  border-radius: 4px;
  font-size: 12px;
  font-weight: 500;
  white-space: nowrap;
  pointer-events: none;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
  z-index: 102;
}

.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

@keyframes fadeIn {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}
</style>
