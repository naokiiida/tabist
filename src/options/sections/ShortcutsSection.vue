<script setup lang="ts">
import { Keyboard } from "@lucide/vue";
import { computed } from "vue";
import {
	openShortcutSettings,
	useCommandShortcuts,
} from "../../composables/useCommandShortcuts";
import KbdHint from "../../ui/KbdHint.vue";

interface CommandRow {
	/** The manifest command */
	name: string;
	/** As Chrome reports it; "" when unassigned */
	shortcut: string;
	title: string;
	description: string;
}

/**
 * Wording and order of the manifest's commands. A command missing here
 * (added to the manifest later) still gets a row, after these, titled by its
 * manifest description.
 */
const KNOWN: Readonly<Record<string, { title: string; description: string }>> =
	{
		save_window: {
			title: "Save Window",
			description: "Snapshots all open tabs of current window into a session",
		},
		sleep_window: {
			title: "Sleep Window",
			description: "Archives current window tabs and leaves a fresh clean tab",
		},
		open_timeline: {
			title: "Open Timeline",
			description: "Opens or switches to the full visual Timeline index tab",
		},
		_execute_side_panel: {
			title: "Toggle Side Panel",
			description:
				"Opens the Tabist companion side panel docked beside your active tab",
		},
		toggle_side_panel: {
			title: "Open Side Panel",
			description:
				"Opens the side panel in the current window; never closes it",
		},
		_execute_action: {
			title: "Open Popup",
			description: "Opens the Tabist toolbar popup",
		},
	};
const ORDER = Object.keys(KNOWN);

const OMNIBOX_KEYS: readonly string[] = ["t", "Space", "<query>"];

const { commands, loaded } = useCommandShortcuts();

// Every manifest command with the user's shortcut, read from the browser
const rows = computed<readonly CommandRow[]>(() =>
	commands.value
		.map((c) => ({
			name: c.name,
			shortcut: c.shortcut,
			title: KNOWN[c.name]?.title ?? (c.description || c.name),
			description: KNOWN[c.name]?.description ?? "",
		}))
		.sort((a, b) => rank(a.name) - rank(b.name)),
);

function rank(name: string): number {
	const i = ORDER.indexOf(name);
	return i === -1 ? ORDER.length : i;
}
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Tabist integrates directly with Chromium native keyboard shortcuts and the address bar command line.
      Your browser manages the shortcuts: set or change them in its shortcut settings and they show here.
    </p>

    <div v-if="loaded" class="shortcuts-table">
      <div
        v-for="row in rows"
        :key="row.name"
        class="shortcut-row"
        :data-command="row.name"
      >
        <div class="shortcut-keys">
          <KbdHint v-if="row.shortcut" :shortcut="row.shortcut" />
          <template v-else>
            <span class="shortcut-unset">Not set</span>
            <button
              type="button"
              class="shortcut-set-link"
              :aria-label="`Set a shortcut for ${row.title}`"
              @click="openShortcutSettings()"
            >
              Set shortcut
            </button>
          </template>
        </div>
        <div class="shortcut-desc">
          <strong>{{ row.title }}</strong>
          <span v-if="row.description">{{ row.description }}</span>
        </div>
      </div>
      <div class="shortcut-row" data-command="omnibox">
        <div class="shortcut-keys"><template v-for="(key, i) in OMNIBOX_KEYS" :key="key"><template v-if="i > 0"> + </template><kbd>{{ key }}</kbd></template></div>
        <div class="shortcut-desc">
          <strong>Omnibox Address Bar Search</strong>
          <span>Type in URL bar to instantly find and restore saved tabs</span>
        </div>
      </div>
    </div>

    <div class="action-footer">
      <button type="button" class="btn-action" @click="openShortcutSettings()">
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

.shortcut-unset {
  font-size: 11px;
  color: var(--text-muted);
}

.shortcut-set-link {
  margin-left: 4px;
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  font-size: 11px;
  color: var(--accent-text);
  cursor: pointer;
  text-decoration: underline;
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
