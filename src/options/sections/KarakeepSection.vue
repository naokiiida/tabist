<script setup lang="ts">
import { FolderSync } from "@lucide/vue";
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
      Optionally sync session tabs directly to your self-hosted Karakeep (Hoarder) instance via its REST API.
    </p>

    <div class="form-group">
      <SwitchRow
        :model-value="draft.karakeepEnabled"
        title="Enable Karakeep Sync"
        hint="Allows one-click or automatic push of session tabs to your self-hosted instance"
        @update:model-value="update('karakeepEnabled', $event)"
      />
    </div>

    <div v-if="draft.karakeepEnabled" class="settings-subgroup">
      <div class="field-row">
        <SwitchRow
          :model-value="draft.karakeepAutoSync"
          title="Auto-sync sessions"
          hint="When off, sessions only sync manually via Sync to Karakeep or Sync All Sessions Now"
          @update:model-value="update('karakeepAutoSync', $event)"
        >
          <template #title-extra>
            <InfoTip
              label="When auto-sync triggers"
              tip="Automatically pushes to Karakeep on Save Window, Sleep Window, and Daily Scheduled Sleep. Turn off for manual-only sync."
            />
          </template>
        </SwitchRow>
      </div>

      <div class="field-row">
        <label for="karakeep-url-input">Karakeep Instance URL:</label>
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
        <label for="karakeep-key-input">API Key / Token:</label>
        <input
          id="karakeep-key-input"
          v-model="draft.karakeepApiKey"
          type="password"
          placeholder="Bearer token or API key"
          class="text-input"
          @change="save('karakeepApiKey')"
        >
      </div>

      <div class="field-row">
        <label for="karakeep-list-input">Root List (Icon & Name):</label>
        <div class="list-input-group">
          <input
            id="karakeep-icon-input"
            v-model="draft.karakeepListIcon"
            type="text"
            placeholder="📁"
            class="icon-input"
            maxlength="4"
            title="List emoji icon"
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
          title="Nest explicitly named sessions as sub-lists"
          @update:model-value="update('karakeepNestExplicitlyNamed', $event)"
        />
      </div>

      <div class="field-row">
        <SwitchRow
          :model-value="draft.karakeepNestPinned"
          title="Nest pinned sessions or tabs as sub-lists"
          @update:model-value="update('karakeepNestPinned', $event)"
        />
      </div>

      <div class="field-row">
        <label for="karakeep-tag-input">Additional Tag(s) (Optional):</label>
        <input
          id="karakeep-tag-input"
          v-model="draft.karakeepTag"
          type="text"
          placeholder="e.g. tabist, reading"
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
          <span>{{ isTesting ? "Connecting..." : "Test Karakeep Connection & List" }}</span>
        </button>
        <button
          type="button"
          class="btn-action btn-sync-karakeep-now"
          :disabled="isSyncing || isTesting"
          @click="syncAll"
        >
          <FolderSync :size="14" />
          <span>{{ isSyncing ? "Syncing..." : "Sync All Sessions Now" }}</span>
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
  border-radius: 6px;
  font-size: 14px;
}

.flex-1 {
  flex: 1;
}
</style>
