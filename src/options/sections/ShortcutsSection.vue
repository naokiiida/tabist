<script setup lang="ts">
import { Keyboard } from "@lucide/vue";
import { COMMAND_META } from "../../commands/meta";

interface ShortcutRow {
	/** One `<kbd>` each, joined by "+" */
	keys: readonly string[];
	title: string;
	description: string;
}

/** The manifest's default keys of a command, e.g. ["Alt", "Shift", "S"] */
function defaultKeys(id: string): readonly string[] {
	const meta = COMMAND_META.find((c) => c.id === id);
	return meta?.manifestDefault?.split("+") ?? [];
}

const SHORTCUTS: readonly ShortcutRow[] = [
	{
		keys: defaultKeys("save_window"),
		title: "Save Window",
		description: "Snapshots all open tabs of current window into a session",
	},
	{
		keys: defaultKeys("sleep_window"),
		title: "Sleep Window",
		description: "Archives current window tabs and leaves a fresh clean tab",
	},
	{
		keys: defaultKeys("open_timeline"),
		title: "Open Timeline",
		description: "Opens or switches to the full visual Timeline index tab",
	},
	{
		keys: defaultKeys("open_side_panel"),
		title: "Toggle Side Panel",
		description:
			"Opens the Tabist companion side panel docked beside your active tab",
	},
	{
		keys: ["t", "Space", "<query>"],
		title: "Omnibox Address Bar Search",
		description: "Type in URL bar to instantly find and restore saved tabs",
	},
];

function openShortcutsSettings() {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
	}
}
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Tabist integrates directly with Chromium native keyboard shortcuts and the address bar command line.
    </p>

    <div class="shortcuts-table">
      <div v-for="row in SHORTCUTS" :key="row.title" class="shortcut-row">
        <div class="shortcut-keys"><template v-for="(key, i) in row.keys" :key="key"><template v-if="i > 0"> + </template><kbd>{{ key }}</kbd></template></div>
        <div class="shortcut-desc">
          <strong>{{ row.title }}</strong>
          <span>{{ row.description }}</span>
        </div>
      </div>
    </div>

    <div class="action-footer">
      <button type="button" class="btn-action" @click="openShortcutsSettings">
        <Keyboard :size="14" />
        <span>Customize Shortcuts in Chrome Settings</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.shortcuts-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  overflow: hidden;
}

.shortcut-row {
  display: flex;
  align-items: center;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.shortcut-row:last-child {
  border-bottom: none;
}

.shortcut-keys {
  width: 220px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

.shortcut-keys kbd {
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-primary);
}

.shortcut-desc {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shortcut-desc strong {
  font-size: 13px;
  color: var(--text-primary);
}

.shortcut-desc span {
  font-size: 11px;
  color: var(--text-muted);
}
</style>
