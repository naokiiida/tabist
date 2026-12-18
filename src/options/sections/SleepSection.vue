<script setup lang="ts">
import { Moon } from "@lucide/vue";
import { shallowRef } from "vue";
import { t } from "../../i18n";
import SleepScheduleFields, {
	type SleepScheduleKey,
	type SleepSchedulePatch,
} from "../../ui/SleepScheduleFields.vue";
import { sendAction } from "../../utils/runtime";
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
	if (!confirm(t("options_sleep_testConfirm"))) {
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
      {{ t("options_sleep_desc") }}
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
            <span>{{ isTestingSleep ? t("options_sleep_archiving") : t("options_sleep_testNow") }}</span>
          </button>
        </div>
      </template>
    </SleepScheduleFields>
  </section>
</template>
