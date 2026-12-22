<script setup lang="ts">
/**
 * The timeline's keymap, editable (`tabist:keymap`): the "Vim keys" switch,
 * the leader key, and every rebindable command with its keys. A key is
 * added by recording it (Esc cancels; Tab is never recorded and moves on;
 * a sequence ends after a one-second pause, at `MAX_SEQUENCE_CHORDS` keys
 * or when focus leaves), removed from its chip, and a
 * rebound row resets to its defaults. Keys two commands share, or that one
 * shadows by starting another, are flagged on both rows.
 *
 * Always-on keys (⌘K, Enter on a row) are shown but fixed. The browser-wide
 * shortcuts belong to the browser: their rows link to its shortcut page.
 */
import { ExternalLink, Plus, RotateCcw, TriangleAlert, X } from "@lucide/vue";
import { computed, onBeforeUnmount, shallowRef, useId } from "vue";
import {
	bindingFromChords,
	createKeymap,
	eventChord,
	formatChords,
	isLeaderKey,
	isReservedChord,
	isValidBinding,
	type KeyBinding,
	type KeyConflict,
	LEADER_CHOICES,
	type LeaderKey,
	MAX_SEQUENCE_CHORDS,
	SEQUENCE_TIMEOUT_MS,
} from "../../commands/keymap";
import { BROWSER_ACTIONS, COMMAND_META } from "../../commands/meta";
import { colorCommandId, VIM_KEY_HELP } from "../../commands/navHelp";
import {
	openShortcutSettings,
	useCommandShortcuts,
} from "../../composables/useCommandShortcuts";
import {
	DEFAULT_BINDINGS,
	useKeymapPrefs,
} from "../../composables/useKeymapPrefs";
import { type MessageKey, t, tn } from "../../i18n";
import { TAB_GROUP_COLORS } from "../../types/session";
import KbdHint from "../../ui/KbdHint.vue";
import SwitchRow from "../../ui/SwitchRow.vue";

// --- Static data: the rows and the keys nobody can change here ---------------

/**
 * Command titles without the vim commands' metadata (`navMeta.ts` and its
 * icons stay out of Options): the registry's for `COMMAND_META`, the cheat
 * sheet's for the vim commands (a line covering two, "Next / previous row",
 * carries a title for each), and the colours by name.
 */
const TITLES: ReadonlyMap<string, string> = (() => {
	const map = new Map<string, string>(COMMAND_META.map((m) => [m.id, m.title]));
	const add = (id: string, title: string) => {
		if (!map.has(id)) map.set(id, title);
	};
	for (const group of VIM_KEY_HELP) {
		for (const { commands, label, titles } of group.entries) {
			if (commands.length === 1) {
				add(commands[0], label);
			} else if (titles?.length === commands.length) {
				commands.forEach((id, i) => {
					add(id, titles[i]);
				});
			}
		}
	}
	for (const color of TAB_GROUP_COLORS) {
		add(
			colorCommandId(color),
			t("options_keymap_color", t(`options_color_${color}` as MessageKey)),
		);
	}
	return map;
})();
const titleOf = (id: string) => TITLES.get(id) ?? id;

interface RowSpec {
	readonly id: string;
	readonly label: string;
}

/** The cheat sheet's groups, one row per command, then the leader-only ones */
const GROUPS: readonly { title: string; rows: readonly RowSpec[] }[] = (() => {
	const seen = new Set<string>();
	const groups = VIM_KEY_HELP.map((group) => ({
		title: group.title,
		rows: group.entries.flatMap((entry) =>
			entry.commands.map((id) => {
				seen.add(id);
				return {
					id,
					label: entry.commands.length === 1 ? entry.label : titleOf(id),
				};
			}),
		),
	}));
	const rest = [...new Set(DEFAULT_BINDINGS.map((b) => b.command))]
		.filter((id) => !seen.has(id))
		.map((id) => ({ id, label: titleOf(id) }));
	if (rest.length > 0)
		groups.push({ title: t("options_keymap_sessionsAndTabs"), rows: rest });
	return groups;
})();

/** Each row's label, by command id */
const ROW_LABELS: ReadonlyMap<string, string> = new Map(
	GROUPS.flatMap((group) => group.rows.map((row) => [row.id, row.label])),
);

/**
 * Keys that work whatever the keymap says (the cheat sheet's "also" keys,
 * the registry's defaults): listed on their rows and checked for
 * conflicts, last so a user binding on the same keys wins.
 */
const FIXED: readonly KeyBinding[] = (() => {
	const out: KeyBinding[] = [];
	const add = (keys: string, command: string) => {
		if (!out.some((b) => b.keys === keys && b.command === command)) {
			out.push({ keys, command });
		}
	};
	for (const group of VIM_KEY_HELP) {
		for (const entry of group.entries) {
			for (const keys of entry.also ?? []) add(keys, entry.commands[0]);
		}
	}
	for (const meta of COMMAND_META) {
		for (const keys of meta.defaultKeys ?? []) add(keys, meta.id);
	}
	return out;
})();

const LEADER_LABELS: Readonly<Record<LeaderKey, string>> = {
	Space: t("options_keymap_leaderSpace"),
	",": t("options_keymap_leaderComma"),
	"\\": t("options_keymap_leaderBackslash"),
};

/** The browser-wide commands, with the manifest command Chrome knows them by */
const BROWSER_ROWS = BROWSER_ACTIONS.filter((c) => c.chromeCommand);

// --- The user's keymap ----------------------------------------------------------

const prefs = useKeymapPrefs();
const { vim, leader, overrides, loaded } = prefs;
const { shortcutFor } = useCommandShortcuts();
const leaderId = `${useId()}-leader`;

const format = (keys: string) => formatChords(keys, { leader: leader.value });

/** The user's keys by command, in binding order */
const keysByCommand = computed(() => {
	const map = new Map<string, string[]>();
	for (const b of prefs.bindings.value) {
		const list = map.get(b.command) ?? [];
		list.push(b.keys);
		map.set(b.command, list);
	}
	return map;
});

const conflicts = computed<KeyConflict[]>(() =>
	createKeymap([...prefs.bindings.value, ...FIXED], {
		leader: leader.value,
	}).conflicts(),
);

/** What a conflict means for the row of one side (`a` runs, `b` loses) */
function conflictNote(conflict: KeyConflict, side: "a" | "b"): string {
	const { a, b } = conflict;
	const ka = format(a.keys).join(" ");
	const kb = format(b.keys).join(" ");
	if (conflict.kind === "same") {
		return side === "a"
			? t("options_keymap_conflictSameWinner", ka, titleOf(b.command))
			: t("options_keymap_conflictSameLoser", kb, titleOf(a.command));
	}
	return side === "a"
		? t("options_keymap_conflictPrefixShadowed", ka, kb, titleOf(b.command))
		: t("options_keymap_conflictPrefixShadowing", kb, ka, titleOf(a.command));
}

const notesByCommand = computed(() => {
	const map = new Map<string, string[]>();
	const note = (command: string, text: string) => {
		const list = map.get(command) ?? [];
		if (!list.includes(text)) list.push(text);
		map.set(command, list);
	};
	for (const c of conflicts.value) {
		note(c.a.command, conflictNote(c, "a"));
		note(c.b.command, conflictNote(c, "b"));
	}
	return map;
});

const hasOverrides = computed(() => Object.keys(overrides.value).length > 0);

const groups = computed(() =>
	GROUPS.map((group) => ({
		title: group.title,
		rows: group.rows.map((row) => ({
			...row,
			keys: (keysByCommand.value.get(row.id) ?? []).map((raw) => ({
				raw,
				chords: format(raw),
			})),
			fixed: FIXED.filter((b) => b.command === row.id).map((b) => ({
				raw: b.keys,
				chords: format(b.keys),
			})),
			overridden: Object.hasOwn(overrides.value, row.id),
			notes: notesByCommand.value.get(row.id) ?? [],
		})),
	})),
);

const browserRows = computed(() =>
	BROWSER_ROWS.map((meta) => ({
		id: meta.id,
		title: meta.title,
		shortcut: shortcutFor(meta.chromeCommand ?? ""),
	})),
);

function onLeaderChange(event: Event) {
	const value = (event.target as HTMLSelectElement).value;
	if (isLeaderKey(value)) void prefs.setLeader(value);
}

function removeKey(command: string, keys: string) {
	const current = keysByCommand.value.get(command) ?? [];
	void prefs.setKeys(
		command,
		current.filter((k) => k !== keys),
	);
}

// --- Recording a key ------------------------------------------------------------

/** The command whose new key is being recorded */
const recording = shallowRef<string | null>(null);
/** Canonical chords typed so far */
const recorded = shallowRef<readonly string[]>([]);
const recordedLabels = computed(() =>
	recorded.value.flatMap((chord) => formatChords(chord)),
);
let recordTimer: ReturnType<typeof setTimeout> | undefined;
/** Keys pressed while recording: their keyup must not press the button */
const heldKeys = new Set<string>();
/**
 * What the recording live region says: the keys typed so far, and what
 * became of them (the Add button's aria-label hides its content).
 */
const announcement = shallowRef("");

function stopRecording() {
	clearTimeout(recordTimer);
	recording.value = null;
	recorded.value = [];
}

function finishRecording() {
	const command = recording.value;
	const chords = recorded.value;
	stopRecording();
	if (!command || chords.length === 0) return;
	const keys = bindingFromChords(chords, { leader: leader.value });
	const shown = format(keys).join(" ");
	const label = ROW_LABELS.get(command) ?? titleOf(command);
	const current = keysByCommand.value.get(command) ?? [];
	if (!isValidBinding(keys)) {
		announcement.value = t("options_keymap_invalid", shown, label);
		return;
	}
	if (current.includes(keys)) {
		announcement.value = t("options_keymap_duplicate", shown, label);
		return;
	}
	announcement.value = t("options_keymap_added", shown, label);
	void prefs.setKeys(command, [...current, keys]);
}

function toggleRecording(command: string, event: MouseEvent) {
	if (recording.value === command) {
		finishRecording();
		return;
	}
	stopRecording();
	recording.value = command;
	announcement.value = "";
	// A click may leave focus elsewhere (macOS): keys go to the button
	(event.currentTarget as HTMLElement).focus();
}

function onRecordKeydown(command: string, event: KeyboardEvent) {
	if (recording.value !== command) return;
	const chord = eventChord(event);
	// Tab and Shift+Tab are never recorded: they move focus as usual, and
	// the blur ends the recording (keeping the keys typed before them)
	if (chord && isReservedChord(chord)) return;
	event.preventDefault();
	event.stopPropagation();
	heldKeys.add(event.code);
	if (event.repeat || event.isComposing) return;
	if (!chord) return;
	if (chord === "Escape") {
		stopRecording();
		announcement.value = t("options_keymap_cancelled");
		return;
	}
	recorded.value = [...recorded.value, chord];
	announcement.value = t(
		"options_keymap_recording",
		recordedLabels.value.join(" "),
	);
	clearTimeout(recordTimer);
	if (recorded.value.length >= MAX_SEQUENCE_CHORDS) finishRecording();
	else recordTimer = setTimeout(finishRecording, SEQUENCE_TIMEOUT_MS);
}

function onRecordKeyup(event: KeyboardEvent) {
	if (heldKeys.delete(event.code)) event.preventDefault();
}

function onRecordBlur(command: string) {
	if (recording.value === command) finishRecording();
}

onBeforeUnmount(() => clearTimeout(recordTimer));
</script>

<template>
  <div class="keymap-editor">
    <div class="keymap-settings">
      <SwitchRow
        :model-value="vim"
        class="vim-keys-toggle"
        :title="t('options_keymap_vim')"
        :hint="t('options_keymap_vimHint')"
        :disabled="!loaded"
        @update:model-value="prefs.setVim($event)"
      />
      <div class="field-row leader-field">
        <label :for="leaderId">{{ t("options_keymap_leader") }}</label>
        <select
          :id="leaderId"
          class="select-input leader-select"
          :value="leader"
          :disabled="!loaded"
          @change="onLeaderChange"
        >
          <option v-for="choice in LEADER_CHOICES" :key="choice" :value="choice">
            {{ LEADER_LABELS[choice] }}
          </option>
        </select>
        <small class="leader-hint">
          {{ t("options_keymap_leaderHint", format("<leader> s r").join(" ")) }}
        </small>
      </div>
    </div>

    <!-- Always mounted, so a conflict that appears is announced -->
    <p
      class="keymap-conflict-summary"
      :class="{ 'sr-only': conflicts.length === 0 }"
      role="status"
    >
      <template v-if="conflicts.length > 0">
        <TriangleAlert :size="14" :stroke-width="1.75" />
        <span>{{ tn("options_keymap_conflicts", conflicts.length) }}</span>
      </template>
    </p>
    <p class="keymap-announcement sr-only" aria-live="polite">{{ announcement }}</p>

    <div class="keyboard-table" :class="{ 'is-off': !vim }">
      <section v-for="group in groups" :key="group.title" class="keyboard-group">
        <h3 class="keyboard-group-title">{{ group.title }}</h3>
        <div
          v-for="row in group.rows"
          :key="row.id"
          class="keymap-row"
          :class="{ 'has-conflict': row.notes.length > 0 }"
          :data-command="row.id"
        >
          <span class="keyboard-label">{{ row.label }}</span>
          <div class="keymap-keys">
            <span
              v-for="key in row.keys"
              :key="key.raw"
              class="keymap-chip"
              :data-keys="key.raw"
            >
              <kbd v-for="(chord, i) in key.chords" :key="i">{{ chord }}</kbd>
              <button
                type="button"
                class="keymap-remove"
                :aria-label="t('options_keymap_remove', key.chords.join(' '), row.label)"
                @click="removeKey(row.id, key.raw)"
              >
                <X :size="12" :stroke-width="1.75" />
              </button>
            </span>
            <span
              v-for="key in row.fixed"
              :key="`fixed-${key.raw}`"
              class="keymap-chip is-fixed"
              :title="t('options_keymap_builtIn')"
            >
              <kbd v-for="(chord, i) in key.chords" :key="i">{{ chord }}</kbd>
            </span>
            <button
              type="button"
              class="keymap-add"
              :class="{ 'is-recording': recording === row.id }"
              :aria-label="recording === row.id
                ? t(
                  'options_keymap_recordingLabel',
                  row.label,
                  recordedLabels.length > 0
                    ? t('options_keymap_recordingSoFar', recordedLabels.join(' '))
                    : t('options_keymap_recordingPress'),
                )
                : t('options_keymap_addFor', row.label)"
              :disabled="!loaded"
              @click="toggleRecording(row.id, $event)"
              @keydown="onRecordKeydown(row.id, $event)"
              @keyup="onRecordKeyup"
              @blur="onRecordBlur(row.id)"
            >
              <template v-if="recording === row.id">
                <span v-if="recordedLabels.length > 0" class="keymap-recorded">
                  <kbd v-for="(chord, i) in recordedLabels" :key="i">{{ chord }}</kbd>
                </span>
                <span v-else>{{ t("options_keymap_pressKeys") }}</span>
              </template>
              <template v-else>
                <Plus :size="14" :stroke-width="1.75" />
                <span>{{ t("options_keymap_add") }}</span>
              </template>
            </button>
            <button
              v-if="row.overridden"
              type="button"
              class="keymap-reset"
              :aria-label="t('options_keymap_resetRow', row.label)"
              :title="t('options_keymap_resetDefault')"
              @click="prefs.resetKeys(row.id)"
            >
              <RotateCcw :size="14" :stroke-width="1.75" />
            </button>
          </div>
          <p v-for="note in row.notes" :key="note" class="keymap-conflict">
            <TriangleAlert :size="14" :stroke-width="1.75" />
            <span>{{ note }}</span>
          </p>
        </div>
      </section>

      <section class="keyboard-group keymap-browser">
        <h3 class="keyboard-group-title">{{ t("options_keymap_browserGroup") }}</h3>
        <div
          v-for="row in browserRows"
          :key="row.id"
          class="keymap-row"
          :data-command="row.id"
        >
          <span class="keyboard-label">{{ row.title }}</span>
          <div class="keymap-keys">
            <span v-if="row.shortcut" class="keymap-chip is-fixed">
              <KbdHint :shortcut="row.shortcut" />
            </span>
            <span v-else class="keymap-unset">{{ t("options_shortcuts_notSet") }}</span>
            <button
              type="button"
              class="keymap-browser-link"
              :aria-label="t('options_keymap_changeFor', row.title)"
              @click="openShortcutSettings()"
            >
              <ExternalLink :size="14" :stroke-width="1.75" />
              <span>{{ t("options_keymap_changeInBrowser") }}</span>
            </button>
          </div>
        </div>
      </section>
    </div>

    <div v-if="hasOverrides" class="action-footer">
      <button type="button" class="btn-action keymap-reset-all" @click="prefs.resetAllKeys()">
        <RotateCcw :size="14" :stroke-width="1.75" />
        <span>{{ t("options_keymap_resetAll") }}</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.keymap-editor {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.keymap-settings {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.leader-select {
  max-width: 220px;
}

.leader-hint {
  font-size: var(--text-xs);
  color: var(--text-muted);
  line-height: 1.5;
}

.keymap-conflict-summary {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: var(--text-sm);
  color: var(--warning);
}

.keyboard-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.keyboard-table.is-off .keyboard-group:not(.keymap-browser) {
  opacity: 0.55;
}

.keyboard-group + .keyboard-group {
  border-top: 1px solid var(--border-color);
}

.keyboard-group-title {
  margin: 0;
  padding: 8px 16px 4px;
  font-size: calc(var(--text-2xs) * var(--caps-scale));
  font-weight: var(--caps-weight);
  letter-spacing: var(--caps-tracking);
  text-transform: uppercase;
  color: var(--caps-color);
  background: var(--bg-surface);
}

.keymap-row {
  display: grid;
  grid-template-columns: 200px 1fr;
  align-items: center;
  gap: 4px 16px;
  padding: 6px 16px;
  background: var(--bg-surface);
}

.keyboard-label {
  font-size: var(--text-md);
  color: var(--text-primary);
}

.keymap-keys {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}

.keymap-chip {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}

.keymap-chip kbd,
.keymap-recorded kbd {
  min-width: 18px;
  padding: 2px 6px;
  font-family: inherit;
  font-size: var(--text-xs);
  font-weight: 600;
  text-align: center;
  color: var(--text-primary);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
}

.keymap-chip.is-fixed kbd {
  color: var(--text-secondary);
  border-style: dashed;
}

.keymap-remove,
.keymap-reset,
.keymap-add,
.keymap-browser-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 4px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-sm);
  font: inherit;
  font-size: var(--text-xs);
  color: var(--text-muted);
  cursor: pointer;
}

.keymap-remove:hover,
.keymap-reset:hover,
.keymap-add:hover,
.keymap-browser-link:hover,
.keymap-remove:focus-visible,
.keymap-reset:focus-visible,
.keymap-add:focus-visible,
.keymap-browser-link:focus-visible {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.keymap-add {
  padding: 2px 8px;
  border-color: var(--border-subtle);
}

.keymap-add.is-recording {
  border-color: var(--accent-text);
  color: var(--accent-text);
}

.keymap-add:disabled {
  cursor: default;
  opacity: 0.6;
}

.keymap-recorded {
  display: inline-flex;
  gap: 2px;
}

.keymap-unset {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.keymap-conflict {
  grid-column: 2;
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  font-size: var(--text-xs);
  color: var(--warning);
}

.keymap-row.has-conflict .keyboard-label {
  color: var(--warning);
}

@media (max-width: 560px) {
  .keymap-row {
    grid-template-columns: 1fr;
  }

  .keymap-conflict {
    grid-column: 1;
  }
}
</style>
