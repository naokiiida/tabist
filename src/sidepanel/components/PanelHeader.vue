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
import type { ChromeCommand } from "../../commands/meta";
import { t } from "../../i18n";
import { useCommandShortcuts } from "../../composables/useCommandShortcuts";
import { formatShortcut } from "../../utils/shortcut";
import TabistWordmark from "../../ui/TabistWordmark.vue";

const query = defineModel<string>("query", { required: true });

const emit = defineEmits<{ action: [action: PanelAction] }>();

defineSlots<{ default?(): unknown }>();

const ACTIONS: readonly {
	id: PanelAction;
	title: string;
	icon: Component;
	/** The manifest command whose shortcut the tooltip names */
	command?: ChromeCommand;
}[] = [
	{ id: "save_window", title: t("sidepanel_saveWindow"), icon: Save, command: "save_window" },
	{
		id: "sleep_window",
		title: t("sidepanel_sleepWindow"),
		icon: Moon,
		command: "sleep_window",
	},
	{
		id: "discard_tabs",
		title: t("sidepanel_discardTabs"),
		icon: Zap,
	},
	{
		id: "open_timeline",
		title: t("sidepanel_openTimeline"),
		icon: CalendarDays,
		command: "open_timeline",
	},
	{ id: "open_options", title: t("common_settings"), icon: SettingsIcon },
];

const { shortcutFor } = useCommandShortcuts();

// The user's shortcut, written for their platform as the popup's badges
// (KbdHint) write it: "Save window (⌥⇧S)" on macOS, "Save window
// (Alt+Shift+S)" elsewhere; none when unassigned
function tooltip(a: (typeof ACTIONS)[number]): string {
	const keys = a.command ? formatShortcut(shortcutFor(a.command)) : "";
	return keys ? t("common_withShortcut", a.title, keys) : a.title;
}
</script>

<template>
  <header class="sidepanel-header">
    <div class="brand-row">
      <div class="brand">
        <img src="/icons/tabist-mark.svg" class="brand-logo" alt="">
        <span class="brand-title"><TabistWordmark /></span>
      </div>
      <div class="header-actions">
        <button
          v-for="a in ACTIONS"
          :key="a.id"
          type="button"
          class="btn-icon"
          :title="tooltip(a)"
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
        :placeholder="t('sidepanel_searchPlaceholder')"
        class="search-input"
      >
      <button
        v-if="query"
        type="button"
        class="btn-clear"
        :aria-label="t('common_clearSearch')"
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
  width: 20px;
  height: 20px;
}

.brand-title {
  /* Holds the wordmark; its font sets the wordmark's height (ex) */
  display: flex;
  font-weight: 700;
  font-size: var(--text-lg);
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
  border-radius: var(--radius-sm);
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
  border-radius: var(--radius-md);
  padding: 5px 24px 5px 26px;
  font-size: var(--text-xs);
  color: var(--text-primary);
  outline: none;
}

.search-input:focus {
  border-color: var(--accent-text);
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
