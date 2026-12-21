<script setup lang="ts">
import { Keyboard } from "@lucide/vue";
import { computed } from "vue";
import {
	openShortcutSettings,
	useCommandShortcuts,
} from "../../composables/useCommandShortcuts";
import { t } from "../../i18n";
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
			title: t("options_shortcuts_saveWindow"),
			description: t("options_shortcuts_saveWindowDesc"),
		},
		sleep_window: {
			title: t("options_shortcuts_sleepWindow"),
			description: t("options_shortcuts_sleepWindowDesc"),
		},
		open_timeline: {
			title: t("options_shortcuts_openTimeline"),
			description: t("options_shortcuts_openTimelineDesc"),
		},
		_execute_side_panel: {
			title: t("options_shortcuts_toggleSidePanel"),
			description: t("options_shortcuts_toggleSidePanelDesc"),
		},
		toggle_side_panel: {
			title: t("options_shortcuts_openSidePanel"),
			description: t("options_shortcuts_openSidePanelDesc"),
		},
		_execute_action: {
			title: t("options_shortcuts_openPopup"),
			description: t("options_shortcuts_openPopupDesc"),
		},
	};
const ORDER = Object.keys(KNOWN);

const OMNIBOX_KEYS: readonly string[] = [
	"t",
	t("options_shortcuts_keySpace"),
	t("options_shortcuts_keyQuery"),
];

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
      {{ t("options_shortcuts_desc") }}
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
            <span class="shortcut-unset">{{ t("options_shortcuts_notSet") }}</span>
            <button
              type="button"
              class="shortcut-set-link"
              :aria-label="t('options_shortcuts_setFor', row.title)"
              @click="openShortcutSettings()"
            >
              {{ t("options_shortcuts_set") }}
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
          <strong>{{ t("options_shortcuts_omnibox") }}</strong>
          <span>{{ t("options_shortcuts_omniboxDesc") }}</span>
        </div>
      </div>
    </div>

    <div class="action-footer">
      <button type="button" class="btn-action" @click="openShortcutSettings()">
        <Keyboard :size="14" />
        <span>{{ t("options_shortcuts_customize") }}</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.shortcuts-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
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
  font-size: var(--text-sm);
  color: var(--text-secondary);
}

.shortcut-keys kbd {
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  padding: 2px 6px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  font-weight: 600;
  color: var(--text-primary);
}

.shortcut-unset {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.shortcut-set-link {
  margin-left: 4px;
  background: none;
  border: none;
  padding: 0;
  font: inherit;
  font-size: var(--text-xs);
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
  font-size: var(--text-md);
  color: var(--text-primary);
}

.shortcut-desc span {
  font-size: var(--text-xs);
  color: var(--text-muted);
}
</style>
