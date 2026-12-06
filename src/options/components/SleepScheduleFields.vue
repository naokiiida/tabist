<script lang="ts">
import type { Settings } from "../../types/session";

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
 * fresh-window destination and the pinned-tabs switch.
 *
 * Every edit emits `update` with just the field it changed (the time as it
 * is typed), so edits that land before the owner re-renders never put back
 * a value an earlier one replaced; `commit` says which key is finished (a
 * toggle, or the time/select `change`), so the owner stores it. `idPrefix`
 * is prepended to the input ids (`#sleep-time-input` with the default "").
 */
import { computed, type WritableComputedRef } from "vue";
import SwitchRow from "../../ui/SwitchRow.vue";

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
      title="Enable daily scheduled sleep routine"
      hint="Automatically archives active windows at the designated time"
      @update:model-value="toggle('scheduledSleepEnabled', $event)"
    />
  </div>

  <div v-if="schedule.scheduledSleepEnabled" class="settings-subgroup">
    <div class="field-row">
      <label :for="timeId">Scheduled Sleep Time:</label>
      <input
        :id="timeId"
        v-model="sleepTime"
        type="time"
        class="time-input"
        @change="emit('commit', 'scheduledSleepTime')"
      >
    </div>

    <div class="field-row">
      <label :for="urlId">Fresh Window Destination:</label>
      <select
        :id="urlId"
        v-model="freshWindowUrl"
        class="select-input"
        @change="emit('commit', 'freshWindowUrl')"
      >
        <option value="about:blank">about:blank (Minimalist Blank Tab)</option>
        <option value="timeline">Tabist Timeline (Index Tab)</option>
        <option value="chrome://newtab">Browser Default New Tab</option>
      </select>
    </div>

    <div class="field-row">
      <SwitchRow
        :model-value="schedule.includePinnedTabs"
        title="Include and close pinned tabs"
        hint="When disabled, pinned tabs remain open untouched"
        @update:model-value="toggle('includePinnedTabs', $event)"
      />
    </div>

    <slot name="actions" />
  </div>
</template>
