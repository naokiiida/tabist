<script setup lang="ts">
import { CloudDownload, CloudUpload, RefreshCw } from "@lucide/vue";
import { shallowRef } from "vue";
import { disconnect, getToken } from "../../backup/auth";
import { clampGenerations, describeBackupState } from "../../backup/types";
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

/** Signing in needs a window, so it happens here, in the click, not in the SW. */
async function handleBackupToggle(enabled: boolean) {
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
	await disconnect();
	draft.backupEnabled = false;
	await save("backupEnabled");
	await clear();
	resetDriveBackups();
}
</script>

<template>
  <div class="backup-card backup-drive">
    <h3><CloudUpload :size="15" :stroke-width="1.75" /> Google Drive Backup</h3>
    <p>
      Uploads your backups once a day to a private app folder in your Google Drive (only Tabist can see it) and keeps the newest backups. You can browse, download, or restore them directly below.
    </p>
    <SwitchRow
      :model-value="draft.backupEnabled"
      title="Back up daily"
      hint="Skipped when nothing changed since the last backup"
      @update:model-value="handleBackupToggle"
    />
    <SwitchRow
      :model-value="draft.backupIncludeSettings"
      class="backup-include-settings"
      title="Include settings & configuration"
      hint="Back up your Tabist preferences (sleep schedule, theme, Karakeep config) alongside sessions"
      @update:model-value="update('backupIncludeSettings', $event)"
    />
    <div v-if="draft.backupEnabled" class="settings-subgroup">
      <div class="field-row">
        <label for="backup-generations-input">Backups to keep:</label>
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
        {{ isBackingUp ? "Backing up..." : "Back up now" }}
      </button>
      <button
        type="button"
        class="btn-action btn-backup-list"
        :disabled="isLoadingDriveBackups"
        @click="loadDriveBackups"
      >
        <RefreshCw v-if="driveBackupsLoaded" :size="14" :stroke-width="1.75" />
        <CloudDownload v-else :size="14" :stroke-width="1.75" />
        <span>{{ isLoadingDriveBackups ? "Loading..." : driveBackupsLoaded ? "Refresh backups" : "Browse Drive backups" }}</span>
      </button>
      <button
        v-if="backupState?.error === 'auth_required'"
        type="button"
        class="btn-action btn-backup-reconnect"
        @click="handleBackupNow"
      >
        Reconnect Google
      </button>
      <button
        v-if="backupState"
        type="button"
        class="btn-action btn-backup-disconnect"
        @click="handleBackupDisconnect"
      >
        Disconnect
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
