<script setup lang="ts">
import { Download, Upload } from "@lucide/vue";
import { useTemplateRef } from "vue";
import { useThemeState } from "../../composables/useTheme";
import {
	getSessions,
	getSettings,
	saveSessions,
	saveSettings,
} from "../../storage/db";
import type { Session } from "../../types/session";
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
		alert(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
		return;
	}
	triggerJsonDownload(
		`tabist-backup-${new Date().toISOString().split("T")[0]}.json`,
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
				? "Tablerone backup"
				: result.format === "tabist-single"
					? "Tabist session"
					: "Tabist backup";
		alert(
			result.settings
				? `Successfully imported ${result.sessions.length} sessions and settings from ${formatLabel}.`
				: `Successfully imported ${result.sessions.length} sessions from ${formatLabel}.`,
		);
	} catch (err) {
		alert(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
	} finally {
		target.value = "";
	}
}
</script>

<template>
  <div class="backup-grid">
    <div class="backup-card">
      <h3><Download :size="15" /> Export Sessions Backup</h3>
      <p>Download a complete JSON snapshot containing all your sessions, tabs, and tags.</p>
      <button type="button" class="btn-action btn-backup" @click="handleExportJson">
        Export All Sessions (JSON)
      </button>
    </div>

    <div class="backup-card">
      <h3><Upload :size="15" /> Import Sessions Backup</h3>
      <p>Import backup JSON files from Tabist or your legacy Tablerone archives.</p>
      <button type="button" class="btn-action btn-backup" @click="triggerImport">
        Import JSON File
      </button>
    </div>

    <!-- Hidden file input behind "Import JSON File" -->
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
