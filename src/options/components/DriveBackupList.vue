<script setup lang="ts">
import { Download, RotateCcw } from "@lucide/vue";
import { computed } from "vue";
import type { BackupFile } from "../../backup/drive";
import { t, uiLocale } from "../../i18n";
import SwitchRow from "../../ui/SwitchRow.vue";
import { formatFileSize } from "../../utils/download";

/**
 * The loaded list of Drive backups, each with Download and Restore, and
 * the "also restore settings" switch.
 */
const { files, activeFileId } = defineProps<{
	files: readonly BackupFile[];
	/** The file being downloaded or restored; disables every action */
	activeFileId: string | null;
}>();

/** Restore also applies the settings a backup carries */
const includeSettings = defineModel<boolean>("includeSettings", {
	required: true,
});

const emit = defineEmits<{
	download: [file: BackupFile];
	restore: [file: BackupFile];
}>();

const rows = computed(() =>
	files.map((file) => ({
		file,
		created: new Date(file.createdTime).toLocaleString(uiLocale()),
		size: formatFileSize(file.size),
	})),
);
</script>

<template>
  <div class="drive-backups-panel">
    <p v-if="files.length === 0" class="drive-backups-empty">
      {{ t("options_drive_empty") }}
    </p>
    <template v-else>
      <div class="drive-restore-option">
        <SwitchRow
          v-model="includeSettings"
          class="restore-include-settings"
          :title="t('options_drive_restoreSettings')"
          :hint="t('options_drive_restoreSettingsHint')"
        />
      </div>
      <div class="drive-backups-list">
        <div
          v-for="row in rows"
          :key="row.file.id"
          class="drive-backup-item"
        >
          <div class="drive-backup-meta">
            <strong>{{ row.created }}</strong>
            <small>
              {{ row.file.name }}<template v-if="row.size"> · {{ row.size }}</template>
            </small>
          </div>
          <div class="drive-backup-actions">
            <button
              type="button"
              class="btn-action btn-drive-download"
              :disabled="activeFileId !== null"
              @click="emit('download', row.file)"
            >
              <Download :size="13" :stroke-width="1.75" />
              <span>{{ t("options_drive_download") }}</span>
            </button>
            <button
              type="button"
              class="btn-action btn-drive-restore"
              :disabled="activeFileId !== null"
              @click="emit('restore', row.file)"
            >
              <RotateCcw :size="13" :stroke-width="1.75" />
              <span>{{ activeFileId === row.file.id ? t("options_drive_restoring") : t("common_restore") }}</span>
            </button>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.drive-backups-panel {
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.drive-backups-empty {
  font-size: var(--text-sm);
  color: var(--text-muted);
  margin: 0;
}

.drive-backups-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  overflow: hidden;
}

.drive-backup-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  background: var(--bg-surface-elevated);
  border-bottom: 1px solid var(--border-subtle);
}

.drive-backup-item:last-child {
  border-bottom: none;
}

.drive-backup-meta {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.drive-backup-meta strong {
  font-size: var(--text-sm);
  color: var(--text-primary);
}

.drive-backup-meta small {
  font-size: var(--text-xs);
  color: var(--text-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.drive-backup-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
</style>
