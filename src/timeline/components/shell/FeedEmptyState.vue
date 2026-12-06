<script lang="ts">
/** Why the feed shows no sessions. */
export type FeedEmptyKind = "filtered" | "nightly" | "none" | "error";
</script>

<script setup lang="ts">
/**
 * What the feed shows instead of sessions: a failed read (with a retry),
 * filters that match nothing, no nightly sessions yet (with the sleep time,
 * editable in place), or no sessions at all (with how to save some).
 */
import { Compass, TriangleAlert } from "@lucide/vue";
import { computed } from "vue";
import { useCommandShortcuts } from "../../../composables/useCommandShortcuts";
import KbdHint from "../../../ui/KbdHint.vue";
import { openSettings } from "../../../utils/runtime";
import SleepSchedulePopover from "../SleepSchedulePopover.vue";

const { kind, message = "" } = defineProps<{
	kind: FeedEmptyKind;
	/** The read error, worded (kind `error`) */
	message?: string;
}>();

const emit = defineEmits<{
	/** "Try again" after a failed read */
	retry: [];
}>();

// The user's own Save / Sleep shortcuts; a hint is left out while they are
// read and when the command has none
const { loaded, shortcutFor } = useCommandShortcuts();
const saveKeys = computed(() =>
	loaded.value ? shortcutFor("save_window") : "",
);
const sleepKeys = computed(() =>
	loaded.value ? shortcutFor("sleep_window") : "",
);
</script>

<template>
  <div v-if="kind === 'error'" class="empty-state load-error" role="alert">
    <TriangleAlert :size="40" :stroke-width="1.5" class="empty-icon" />
    <h2>Couldn't load sessions</h2>
    <p>{{ message }}</p>
    <button type="button" class="link-btn" @click="emit('retry')">Try again</button>
  </div>
  <div v-else class="empty-state">
    <Compass :size="40" :stroke-width="1.5" class="empty-icon" />
    <h2 v-if="kind === 'filtered'">No matches</h2>
    <h2 v-else-if="kind === 'nightly'">No nightly sessions yet</h2>
    <h2 v-else>No saved sessions yet</h2>
    <p v-if="kind === 'filtered'">
      Try a different search, tag or date range.
    </p>
    <template v-else-if="kind === 'nightly'">
      <p>Tabist can archive your window every night and give you a fresh start.</p>
      <p class="sleep-line">
        Nightly sleep <SleepSchedulePopover class="empty-sleep-chip" /> · more options in
        <button type="button" class="link-btn" @click="openSettings()">Settings</button>.
      </p>
    </template>
    <p v-else>
      Use <strong>Save</strong> in the Active Window above<template v-if="saveKeys"> (or <KbdHint :shortcut="saveKeys" />)</template> to keep your current tabs as a session.
      <strong>Sleep</strong><template v-if="sleepKeys"> (<KbdHint :shortcut="sleepKeys" />)</template> saves them and closes the window for a fresh start.
    </p>
  </div>
</template>

<style scoped>
.empty-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 72px 24px;
  text-align: center;
  color: var(--text-muted);
}

.empty-state h2 {
  font-size: 16px;
  color: var(--text-primary);
  margin: 0 0 8px;
}

.empty-state p {
  font-size: 13px;
  max-width: 420px;
  line-height: 1.6;
  margin: 0;
}

.empty-state .sleep-line {
  margin-top: 10px;
}

.empty-sleep-chip {
  margin: 0 2px;
  vertical-align: baseline;
}

.link-btn {
  background: none;
  border: none;
  padding: 0;
  color: var(--accent-text);
  font: inherit;
  cursor: pointer;
  text-decoration: underline;
}

.empty-state kbd {
  font-family: inherit;
  font-size: 11px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: 3px;
  padding: 0 4px;
}
</style>
