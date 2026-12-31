<script setup lang="ts">
import { Download, Upload } from "@lucide/vue";
import { useTemplateRef } from "vue";
import { useThemeState } from "../../composables/useTheme";
import { t, tn } from "../../i18n";
import {
	getSessions,
	getSettings,
	saveSessions,
	saveSettings,
} from "../../storage/db";
import type { Session } from "../../types/session";
import { toLocalDateKey } from "../../utils/date";
import { triggerJsonDownload } from "../../utils/download";
import { parseImportData } from "../../utils/importer";

/** Export every session as a JSON file; import a Tabist or Tablerone backup. */
const { setTheme } = useThemeState();
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");

async function handleExportJson() {
	let sessions: Session[];
	try {
		sessions = await getSessions();
	} catch (err) {
		// Never hand out an empty file that looks like a valid backup
		alert(
			t(
				"options_export_failed",
				err instanceof Error ? err.message : String(err),
			),
		);
		return;
	}
	triggerJsonDownload(
		`tabist-backup-${toLocalDateKey(Date.now())}.json`,
		JSON.stringify(sessions, null, 2),
	);
}

function triggerImport() {
	fileInput.value?.click();
}

async function handleFileImport(e: Event) {
	const target = e.target as HTMLInputElement;
	const file = target.files?.[0];
	if (!file) return;

	try {
		const text = await file.text();
		const result = parseImportData(text);
		await saveSessions(result.sessions);
		if (result.settings) {
			await saveSettings(result.settings);
			// The settings store follows the imported settings through
			// storage.onChanged; the theme is applied here
			const imported = await getSettings();
			await setTheme(imported.theme || "system");
		}
		const formatLabel =
			result.format === "tablerone"
				? t("options_import_formatTablerone")
				: result.format === "tabist-single"
					? t("options_import_formatTabistSession")
					: t("options_import_formatTabistBackup");
		alert(
			result.settings
				? tn("options_import_doneSettings", result.sessions.length, formatLabel)
				: tn("options_import_done", result.sessions.length, formatLabel),
		);
	} catch (err) {
		alert(
			t(
				"options_import_failed",
				err instanceof Error ? err.message : String(err),
			),
		);
	} finally {
		target.value = "";
	}
}
</script>

<template>
  <div class="backup-grid">
    <div class="backup-card">
      <h3><Download :size="15" /> {{ t("options_export_title") }}</h3>
      <p>{{ t("options_export_desc") }}</p>
      <button type="button" class="btn-action btn-backup" @click="handleExportJson">
        {{ t("options_export_button") }}
      </button>
    </div>

    <div class="backup-card">
      <h3><Upload :size="15" /> {{ t("options_import_title") }}</h3>
      <p>{{ t("options_import_desc") }}</p>
      <button type="button" class="btn-action btn-backup" @click="triggerImport">
        {{ t("options_import_button") }}
      </button>
    </div>

    <!-- Hidden file input behind "Import JSON file" -->
    <input
      ref="fileInput"
      type="file"
      accept=".json"
      style="display: none"
      @change="handleFileImport"
    >
  </div>
</template>

<style scoped>
.backup-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}
</style>
