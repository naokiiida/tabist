<script setup lang="ts">
import { CloudDownload, CloudUpload, RefreshCw } from "@lucide/vue";
import { shallowRef } from "vue";
import { disconnect, getToken } from "../../backup/auth";
import { clampGenerations, describeBackupState } from "../../backup/types";
import { t } from "../../i18n";
import SwitchRow from "../../ui/SwitchRow.vue";
import { sendAction } from "../../utils/runtime";
import { useBackupStatus } from "../composables/useBackupStatus";
import { useDriveBackupBrowser } from "../composables/useDriveBackupBrowser";
import { useSettingsContext } from "../settingsContext";
import DriveBackupList from "./DriveBackupList.vue";
import StatusText from "./StatusText.vue";

/**
 * Daily Google Drive backup: its settings, "Back up now", the last run's
 * outcome, and browsing the backups kept in Drive.
 */
const { draft, save, update } = useSettingsContext();
const { state: backupState, fail, clear } = useBackupStatus();
const {
	files: driveBackups,
	loaded: driveBackupsLoaded,
	loading: isLoadingDriveBackups,
	activeFileId,
	restoreIncludeSettings,
	status: driveActionStatus,
	load: loadDriveBackups,
	download: downloadDriveBackup,
	restore: restoreDriveBackup,
	reset: resetDriveBackups,
} = useDriveBackupBrowser({
	onAuthError: (err) => fail("auth_required", err),
});

const isBackingUp = shallowRef(false);
/** Disconnected here, but Google did not confirm it removed the access */
const accessMayRemain = shallowRef(false);

/** Signing in needs a window, so it happens here, in the click, not in the SW. */
async function handleBackupToggle(enabled: boolean) {
	accessMayRemain.value = false;
	draft.backupEnabled = enabled;
	if (enabled) {
		try {
			await getToken(true);
		} catch (err) {
			draft.backupEnabled = false;
			fail("auth_required", err);
		}
	}
	await save("backupEnabled");
}

async function handleBackupGenerations() {
	draft.backupGenerations = clampGenerations(draft.backupGenerations);
	await save("backupGenerations");
}

async function handleBackupNow() {
	accessMayRemain.value = false;
	isBackingUp.value = true;
	try {
		await getToken(true);
		const res = await sendAction({ action: "backup_now" });
		// A reply without a state means the SW itself failed
		if (res && !res.state) fail("api", res.error);
	} catch (err) {
		fail("auth_required", err);
	} finally {
		isBackingUp.value = false;
	}
}

async function handleBackupDisconnect() {
	const revoked = await disconnect();
	draft.backupEnabled = false;
	await save("backupEnabled");
	await clear();
	resetDriveBackups();
	accessMayRemain.value = !revoked;
}

function handleBrowseBackups() {
	accessMayRemain.value = false;
	return loadDriveBackups();
}
</script>

<template>
  <div class="backup-card backup-drive">
    <h3><CloudUpload :size="15" :stroke-width="1.75" /> {{ t("options_drive_title") }}</h3>
    <p>
      {{ t("options_drive_desc") }}
    </p>
    <SwitchRow
      :model-value="draft.backupEnabled"
      :title="t('options_drive_daily')"
      :hint="t('options_drive_dailyHint')"
      @update:model-value="handleBackupToggle"
    />
    <SwitchRow
      :model-value="draft.backupIncludeSettings"
      class="backup-include-settings"
      :title="t('options_drive_includeSettings')"
      :hint="t('options_drive_includeSettingsHint')"
      @update:model-value="update('backupIncludeSettings', $event)"
    />
    <div v-if="draft.backupEnabled" class="settings-subgroup">
      <div class="field-row">
        <label for="backup-generations-input">{{ t("options_drive_keep") }}</label>
        <input
          id="backup-generations-input"
          v-model.number="draft.backupGenerations"
          type="number"
          min="1"
          max="30"
          class="time-input"
          @change="handleBackupGenerations"
        >
      </div>
    </div>
    <div class="dev-tools-row">
      <button type="button" class="btn-action btn-backup-now" :disabled="isBackingUp" @click="handleBackupNow">
        {{ isBackingUp ? t("options_drive_backingUp") : t("options_drive_backUpNow") }}
      </button>
      <button
        type="button"
        class="btn-action btn-backup-list"
        :disabled="isLoadingDriveBackups"
        @click="handleBrowseBackups"
      >
        <RefreshCw v-if="driveBackupsLoaded" :size="14" :stroke-width="1.75" />
        <CloudDownload v-else :size="14" :stroke-width="1.75" />
        <span>{{ isLoadingDriveBackups ? t("options_drive_loading") : driveBackupsLoaded ? t("options_drive_refresh") : t("options_drive_browse") }}</span>
      </button>
      <button
        v-if="backupState?.error === 'auth_required'"
        type="button"
        class="btn-action btn-backup-reconnect"
        @click="handleBackupNow"
      >
        {{ t("options_drive_reconnect") }}
      </button>
      <button
        v-if="backupState"
        type="button"
        class="btn-action btn-backup-disconnect"
        @click="handleBackupDisconnect"
      >
        {{ t("options_drive_disconnect") }}
      </button>
    </div>
    <StatusText
      v-if="backupState"
      class="backup-status"
      :ok="backupState.ok"
      live
    >
      {{ describeBackupState(backupState) }}
    </StatusText>

    <StatusText
      v-if="accessMayRemain"
      class="drive-disconnect-status"
      :ok="false"
      live
    >
      {{ t("options_drive_disconnectNotRevoked") }}
    </StatusText>

    <DriveBackupList
      v-if="driveBackupsLoaded"
      v-model:include-settings="restoreIncludeSettings"
      :files="driveBackups"
      :active-file-id="activeFileId"
      @download="downloadDriveBackup"
      @restore="restoreDriveBackup"
    />

    <StatusText
      v-if="driveActionStatus"
      class="drive-action-status"
      :ok="driveActionStatus.ok"
      live
    >
      {{ driveActionStatus.message }}
    </StatusText>
  </div>
</template>

<style scoped>
.backup-drive {
  margin-top: 16px;
}
</style>
