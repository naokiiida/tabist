<script setup lang="ts">
import { FolderSync } from "@lucide/vue";
import { t } from "../../i18n";
import type { Settings } from "../../types/session";
import SwitchRow from "../../ui/SwitchRow.vue";
import InfoTip from "../components/InfoTip.vue";
import StatusText from "../components/StatusText.vue";
import { useKarakeepActions } from "../composables/useKarakeepActions";
import { useSettingsContext } from "../settingsContext";

const KARAKEEP_KEYS: readonly (keyof Settings)[] = [
	"karakeepEnabled",
	"karakeepAutoSync",
	"karakeepApiUrl",
	"karakeepApiKey",
	"karakeepListIcon",
	"karakeepListName",
	"karakeepNestExplicitlyNamed",
	"karakeepNestPinned",
	"karakeepTag",
];

const { draft, save, update } = useSettingsContext();

const { isTesting, isSyncing, testResult, syncResult, test, syncAll } =
	useKarakeepActions({
		settings: () => ({ ...draft }),
		saveSettings: () => save(...KARAKEEP_KEYS),
	});
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      {{ t("options_karakeep_desc") }}
    </p>

    <div class="form-group">
      <SwitchRow
        :model-value="draft.karakeepEnabled"
        :title="t('options_karakeep_enable')"
        :hint="t('options_karakeep_enableHint')"
        @update:model-value="update('karakeepEnabled', $event)"
      />
    </div>

    <div v-if="draft.karakeepEnabled" class="settings-subgroup">
      <div class="field-row">
        <SwitchRow
          :model-value="draft.karakeepAutoSync"
          :title="t('options_karakeep_autoSync')"
          :hint="t('options_karakeep_autoSyncHint')"
          @update:model-value="update('karakeepAutoSync', $event)"
        >
          <template #title-extra>
            <InfoTip
              :label="t('options_karakeep_autoSyncTipLabel')"
              :tip="t('options_karakeep_autoSyncTip')"
            />
          </template>
        </SwitchRow>
      </div>

      <div class="field-row">
        <label for="karakeep-url-input">{{ t("options_karakeep_url") }}</label>
        <input
          id="karakeep-url-input"
          v-model="draft.karakeepApiUrl"
          type="url"
          placeholder="http://localhost:8080"
          class="text-input"
          @change="save('karakeepApiUrl')"
        >
      </div>

      <div class="field-row">
        <label for="karakeep-key-input">{{ t("options_karakeep_key") }}</label>
        <input
          id="karakeep-key-input"
          v-model="draft.karakeepApiKey"
          type="password"
          :placeholder="t('options_karakeep_keyPlaceholder')"
          class="text-input"
          @change="save('karakeepApiKey')"
        >
      </div>

      <div class="field-row">
        <label for="karakeep-list-input">{{ t("options_karakeep_list") }}</label>
        <div class="list-input-group">
          <input
            id="karakeep-icon-input"
            v-model="draft.karakeepListIcon"
            type="text"
            placeholder="📁"
            class="icon-input"
            maxlength="4"
            :title="t('options_karakeep_iconTitle')"
            @change="save('karakeepListIcon')"
          >
          <input
            id="karakeep-list-input"
            v-model="draft.karakeepListName"
            type="text"
            placeholder="tabist"
            class="text-input flex-1"
            @change="save('karakeepListName')"
          >
        </div>
      </div>

      <div class="field-row">
        <SwitchRow
          :model-value="draft.karakeepNestExplicitlyNamed"
          :title="t('options_karakeep_nestNamed')"
          @update:model-value="update('karakeepNestExplicitlyNamed', $event)"
        />
      </div>

      <div class="field-row">
        <SwitchRow
          :model-value="draft.karakeepNestPinned"
          :title="t('options_karakeep_nestPinned')"
          @update:model-value="update('karakeepNestPinned', $event)"
        />
      </div>

      <div class="field-row">
        <label for="karakeep-tag-input">{{ t("options_karakeep_tag") }}</label>
        <input
          id="karakeep-tag-input"
          v-model="draft.karakeepTag"
          type="text"
          :placeholder="t('options_karakeep_tagPlaceholder')"
          class="text-input"
          @change="save('karakeepTag')"
        >
      </div>

      <div class="action-footer">
        <button
          type="button"
          class="btn-action btn-test-karakeep"
          :disabled="isTesting || isSyncing"
          @click="test"
        >
          <FolderSync :size="14" />
          <span>{{ isTesting ? t("options_karakeep_connecting") : t("options_karakeep_test") }}</span>
        </button>
        <button
          type="button"
          class="btn-action btn-sync-karakeep-now"
          :disabled="isSyncing || isTesting"
          @click="syncAll"
        >
          <FolderSync :size="14" />
          <span>{{ isSyncing ? t("options_karakeep_syncing") : t("options_karakeep_syncAll") }}</span>
        </button>
        <StatusText v-if="testResult" :ok="testResult.success">
          {{ testResult.message }}
        </StatusText>
        <StatusText v-if="syncResult" :ok="syncResult.success">
          {{ syncResult.message }}
        </StatusText>
      </div>
    </div>
  </section>
</template>

<style scoped>
.list-input-group {
  display: flex;
  gap: 8px;
  max-width: 400px;
}

.icon-input {
  width: 48px;
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  text-align: center;
  border-radius: var(--radius-md);
  font-size: var(--text-lg);
}

.flex-1 {
  flex: 1;
}
</style>
