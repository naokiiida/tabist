<script setup lang="ts">
import { Moon } from "@lucide/vue";
import { shallowRef } from "vue";
import { sendAction } from "../../utils/runtime";
import SleepScheduleFields, {
	type SleepScheduleKey,
	type SleepSchedulePatch,
} from "../components/SleepScheduleFields.vue";
import { useSettingsContext } from "../settingsContext";

const { draft, save } = useSettingsContext();

// The fields read the draft's sleep keys and send back one key per edit
function update(patch: SleepSchedulePatch) {
	Object.assign(draft, patch);
}

function commit(key: SleepScheduleKey) {
	return save(key);
}

const isTestingSleep = shallowRef(false);

function handleTestSleep() {
	if (
		!confirm(
			"This will archive current window tabs and open a fresh window. Proceed?",
		)
	) {
		return;
	}
	isTestingSleep.value = true;
	void sendAction({ action: "test_alarm_sleep" }).finally(() => {
		isTestingSleep.value = false;
	});
}
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      Automatically snapshots all open tabs into a dated session while you sleep and resets your browser, so you wake up to an uncluttered fresh window every morning.
    </p>

    <SleepScheduleFields :schedule="draft" @update="update" @commit="commit">
      <template #actions>
        <div class="action-footer">
          <button
            type="button"
            class="btn-action btn-test"
            :disabled="isTestingSleep"
            @click="handleTestSleep"
          >
            <Moon :size="14" />
            <span>{{ isTestingSleep ? "Archiving..." : "Test Sleep Routine Now" }}</span>
          </button>
        </div>
      </template>
    </SleepScheduleFields>
  </section>
</template>
