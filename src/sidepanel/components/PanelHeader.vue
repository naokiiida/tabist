<script lang="ts">
/** The browser actions of the side panel's header buttons */
export type PanelAction =
	| "save_window"
	| "sleep_window"
	| "discard_tabs"
	| "open_timeline"
	| "open_options";
</script>

<script setup lang="ts">
/**
 * The side panel's header: brand, browser-action buttons and the session
 * search box. Clicks are reported as `action`; the panel runs them. The
 * default slot renders below the search box (the panel's status banner).
 */
import {
	CalendarDays,
	Moon,
	Save,
	Search,
	Settings as SettingsIcon,
	X,
	Zap,
} from "@lucide/vue";
import type { Component } from "vue";

const query = defineModel<string>("query", { required: true });

const emit = defineEmits<{ action: [action: PanelAction] }>();

defineSlots<{ default?(): unknown }>();

// Tooltips stay hardcoded (platform-aware shortcut hints are roadmap F2)
const ACTIONS: readonly {
	id: PanelAction;
	title: string;
	icon: Component;
}[] = [
	{ id: "save_window", title: "Save Window (Alt+Shift+S)", icon: Save },
	{ id: "sleep_window", title: "Sleep Window (Alt+Shift+Z)", icon: Moon },
	{
		id: "discard_tabs",
		title: "Discard Inactive Tabs (Reclaim RAM)",
		icon: Zap,
	},
	{
		id: "open_timeline",
		title: "Open Timeline Tab (Alt+Shift+O)",
		icon: CalendarDays,
	},
	{ id: "open_options", title: "Settings", icon: SettingsIcon },
];
</script>

<template>
  <header class="sidepanel-header">
    <div class="brand-row">
      <div class="brand">
        <img src="/icons/icon-48.png" class="brand-logo" alt="">
        <span class="brand-title">Tabist</span>
      </div>
      <div class="header-actions">
        <button
          v-for="a in ACTIONS"
          :key="a.id"
          type="button"
          class="btn-icon"
          :title="a.title"
          @click="emit('action', a.id)"
        >
          <component :is="a.icon" :size="13" />
        </button>
      </div>
    </div>

    <!-- Quick Search Bar -->
    <div class="search-bar">
      <Search :size="13" class="search-icon" />
      <input
        v-model="query"
        type="text"
        placeholder="Search sessions or tabs..."
        class="search-input"
      >
      <button
        v-if="query"
        type="button"
        class="btn-clear"
        @click="query = ''"
      >
        <X :size="11" />
      </button>
    </div>

    <slot />
  </header>
</template>

<style scoped>
.sidepanel-header {
  padding: 10px 12px;
  background: var(--bg-sidebar);
  border-bottom: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.brand-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.brand {
  display: flex;
  align-items: center;
  gap: 7px;
}

.brand-logo {
  width: 18px;
  height: 18px;
}

.brand-title {
  font-weight: 700;
  font-size: 13px;
  color: var(--text-primary);
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.btn-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: 1px solid var(--border-subtle);
  border-radius: 4px;
  color: var(--text-secondary);
  cursor: pointer;
  transition: all 0.12s ease;
}

.btn-icon:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
  border-color: var(--border-hover);
}

.search-bar {
  position: relative;
  display: flex;
  align-items: center;
}

.search-icon {
  position: absolute;
  left: 8px;
  color: var(--text-muted);
}

.search-input {
  width: 100%;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  border-radius: 5px;
  padding: 5px 24px 5px 26px;
  font-size: 11px;
  color: var(--text-primary);
  outline: none;
}

.search-input:focus {
  border-color: var(--accent);
}

.btn-clear {
  position: absolute;
  right: 5px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 2px;
  display: flex;
}
</style>
