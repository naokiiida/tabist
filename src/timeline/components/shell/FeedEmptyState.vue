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
import asagaoSymbol from "../../../assets/asagao-symbol.svg";
import { useCommandShortcuts } from "../../../composables/useCommandShortcuts";
import { t, tParts } from "../../../i18n";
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

// Sentences with markup in them, split where it goes: the slot numbers
// stand for the bold command, its shortcut hint and the chip or link
const NIGHTLY_SETTINGS = tParts("timeline_emptyNightlySettings", 2);
const NONE_HINT = tParts("timeline_emptyNoneHint", 3);
const OR_KEYS = tParts("timeline_orShortcut", 1);
const KEYS_PAREN = tParts("timeline_shortcutParen", 1);
const TAGLINE = t("timeline_tagline");
// The asagao is drawn as a mask over an accent fill (see .asagao below)
const ASAGAO_MASK = `url("${asagaoSymbol}")`;
</script>

<template>
  <div v-if="kind === 'error'" class="empty-state load-error" role="alert">
    <TriangleAlert :size="40" :stroke-width="1.5" class="empty-icon" />
    <h2>{{ t("timeline_loadFailed") }}</h2>
    <p>{{ message }}</p>
    <button type="button" class="link-btn" @click="emit('retry')">{{ t("timeline_tryAgain") }}</button>
  </div>
  <div v-else class="empty-state">
    <!-- The asagao and the tagline belong to "nothing saved yet" (all, or
         nightly), not to a search or filter that matched nothing -->
    <Compass v-if="kind === 'filtered'" :size="40" :stroke-width="1.5" class="empty-icon" />
    <template v-else>
      <span class="asagao" :style="{ '--asagao-mask': ASAGAO_MASK }" aria-hidden="true" />
      <p class="tagline">{{ TAGLINE }}</p>
    </template>
    <h2 v-if="kind === 'filtered'">{{ t("timeline_emptyFiltered") }}</h2>
    <h2 v-else-if="kind === 'nightly'">{{ t("timeline_emptyNightly") }}</h2>
    <h2 v-else>{{ t("timeline_emptyNone") }}</h2>
    <p v-if="kind === 'filtered'">
      {{ t("timeline_emptyFilteredHint") }}
    </p>
    <template v-else-if="kind === 'nightly'">
      <p>{{ t("timeline_emptyNightlyHint") }}</p>
      <p class="sleep-line">
        <template v-for="(part, i) in NIGHTLY_SETTINGS" :key="i">
          <SleepSchedulePopover v-if="part === 1" class="empty-sleep-chip" />
          <button
            v-else-if="part === 2"
            type="button"
            class="link-btn"
            @click="openSettings()"
          >{{ t("common_settings") }}</button>
          <template v-else>{{ part }}</template>
        </template>
      </p>
    </template>
    <p v-else>
      <template v-for="(part, i) in NONE_HINT" :key="i">
        <strong v-if="part === 1">{{ t("common_save") }}</strong>
        <template v-else-if="part === 2">
          <template v-for="(p, j) in saveKeys ? OR_KEYS : []" :key="j">
            <KbdHint v-if="p === 1" :shortcut="saveKeys" />
            <template v-else>{{ p }}</template>
          </template>
        </template>
        <template v-else-if="part === 3">
          <strong>{{ t("timeline_sleep") }}</strong>
          <template v-for="(p, j) in sleepKeys ? KEYS_PAREN : []" :key="j">
            <KbdHint v-if="p === 1" :shortcut="sleepKeys" />
            <template v-else>{{ p }}</template>
          </template>
        </template>
        <template v-else>{{ part }}</template>
      </template>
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

.asagao {
  position: relative;
  width: 56px;
  height: 56px;
  margin-bottom: 12px;
}

/* The star is a hole in the symbol: a paper-light disc behind it shows
   through, so dark palettes get a light star as in the logo. The disc
   is centred on the star (x 69.5-190.9, y 64.2-186.6 in the 256-unit
   drawing) with a radius that reaches its outer points, and stays inside
   the flower */
.asagao::before {
  content: "";
  position: absolute;
  left: 24.2%;
  top: 22.5%;
  width: 53.1%;
  height: 53.1%;
  border-radius: 50%;
  background: var(--on-mark);
}

.asagao::after {
  content: "";
  position: absolute;
  inset: 0;
  background: var(--accent);
  mask: var(--asagao-mask) center / contain no-repeat;
}

.empty-state .tagline {
  margin: 0 0 20px;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--accent-text);
}

.empty-state h2 {
  font-size: var(--text-xl);
  color: var(--text-primary);
  margin: 0 0 8px;
}

.empty-state p {
  font-size: var(--text-md);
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
  font-size: var(--text-xs);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  padding: 0 4px;
}
</style>
