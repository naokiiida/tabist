<script lang="ts">
import type { Settings } from "../types/session";

export type SleepScheduleKey =
	| "scheduledSleepEnabled"
	| "scheduledSleepTime"
	| "freshWindowOnSleep"
	| "freshWindowUrl"
	| "includePinnedTabs";

/** The settings of the daily sleep routine */
export type SleepSchedule = Pick<Settings, SleepScheduleKey>;

/** An edit of the routine: the one field that changed */
export type SleepSchedulePatch = Partial<SleepSchedule>;
</script>

<script setup lang="ts">
/**
 * The daily sleep fields: the on/off switch and, while on, the time, the
 * fresh-window destination and the pinned-tabs switch. Chrome-free: it
 * neither reads nor stores settings, and draws no frame of its own, so the
 * Options section and the timeline's schedule popover both host it.
 *
 * Every edit emits `update` with just the field it changed (the time as it
 * is typed), so edits that land before the owner re-renders never put back
 * a value an earlier one replaced; `commit` says which key is finished (a
 * toggle, or the time/select `change`), so the owner stores it. `idPrefix`
 * is prepended to the input ids (`#sleep-time-input` with the default "").
 *
 * The form controls carry the same rules as Options' shared `options.css`,
 * so they look alike on pages without it; a host restyles them with
 * `:deep(...)`.
 */
import { computed, type WritableComputedRef } from "vue";
import { t } from "../i18n";
import SwitchRow from "./SwitchRow.vue";

const { schedule, idPrefix = "" } = defineProps<{
	schedule: SleepSchedule;
	idPrefix?: string;
}>();

const emit = defineEmits<{
	update: [patch: SleepSchedulePatch];
	commit: [key: SleepScheduleKey];
}>();

defineSlots<{
	/** Rendered last inside the fields shown while the routine is on */
	actions?(): unknown;
}>();

function set<K extends SleepScheduleKey>(key: K, value: SleepSchedule[K]) {
	emit("update", { [key]: value } as SleepSchedulePatch);
}

function field<K extends SleepScheduleKey>(
	key: K,
): WritableComputedRef<SleepSchedule[K]> {
	return computed({
		get: () => schedule[key],
		set: (value) => set(key, value),
	});
}

/** Toggles commit at once */
function toggle(key: "scheduledSleepEnabled" | "includePinnedTabs", on: boolean) {
	set(key, on);
	emit("commit", key);
}

const sleepTime = field("scheduledSleepTime");
const freshWindowUrl = field("freshWindowUrl");
const timeId = computed(() => `${idPrefix}sleep-time-input`);
const urlId = computed(() => `${idPrefix}fresh-url-select`);
</script>

<template>
  <div class="form-group">
    <SwitchRow
      :model-value="schedule.scheduledSleepEnabled"
      :title="t('ui_sleep_enable')"
      :hint="t('ui_sleep_enableHint')"
      @update:model-value="toggle('scheduledSleepEnabled', $event)"
    />
  </div>

  <div v-if="schedule.scheduledSleepEnabled" class="settings-subgroup">
    <div class="field-row">
      <label :for="timeId">{{ t("ui_sleep_time") }}</label>
      <input
        :id="timeId"
        v-model="sleepTime"
        type="time"
        class="time-input"
        @change="emit('commit', 'scheduledSleepTime')"
      >
    </div>

    <div class="field-row">
      <label :for="urlId">{{ t("ui_sleep_freshDestination") }}</label>
      <select
        :id="urlId"
        v-model="freshWindowUrl"
        class="select-input"
        @change="emit('commit', 'freshWindowUrl')"
      >
        <option value="about:blank">{{ t("ui_sleep_destBlank") }}</option>
        <option value="timeline">{{ t("ui_sleep_destTimeline") }}</option>
        <option value="chrome://newtab">{{ t("ui_sleep_destNewTab") }}</option>
      </select>
    </div>

    <div class="field-row">
      <SwitchRow
        :model-value="schedule.includePinnedTabs"
        :title="t('ui_sleep_includePinned')"
        :hint="t('ui_sleep_includePinnedHint')"
        @update:model-value="toggle('includePinnedTabs', $event)"
      />
    </div>

    <slot name="actions" />
  </div>
</template>

<style scoped>
.form-group {
  margin-bottom: 8px;
}

.settings-subgroup {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-left: 28px;
  border-left: 2px solid var(--border-subtle);
  margin-top: 8px;
}

.field-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-row label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-secondary);
}

.time-input,
.select-input {
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 8px 12px;
  border-radius: var(--radius-md);
  font-size: var(--text-md);
  outline: none;
  max-width: 400px;
}

.time-input:focus,
.select-input:focus {
  border-color: var(--accent-text);
}
</style>
