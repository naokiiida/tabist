<script setup lang="ts">
/**
 * Bottom of the rail: the `?perf=1` metrics box, "Pin as index tab", and
 * the Settings / JSON backup / import / theme buttons with the tab total.
 */
import { Download, Moon, Pin, Settings, Sun, Upload } from "@lucide/vue";
import { computed, useTemplateRef } from "vue";
import { useThemeState } from "../../../composables/useTheme";
import { t, tn } from "../../../i18n";
import { saveSessions } from "../../../storage/db";
import type { Session } from "../../../types/session";
import { toLocalDateKey } from "../../../utils/date";
import { triggerJsonDownload } from "../../../utils/download";
import { parseImportData } from "../../../utils/importer";
import { PERF_ENABLED } from "../../../utils/perf";
import { openSettings } from "../../../utils/runtime";
import { countTabs } from "../../../utils/sessions";
import { useToastContext } from "../../context/toast";

const { sessions, indexTabPinned } = defineProps<{
	sessions: readonly Session[];
	/** The index tab is pinned already (the pin button hides) */
	indexTabPinned: boolean;
}>();

const emit = defineEmits<{
	/** "Pin as index tab" was clicked */
	pin: [];
}>();

const { resolved: resolvedTheme, toggle: toggleTheme } = useThemeState();
const toast = useToastContext();
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");

const totalTabs = computed(() => countTabs(sessions));
const themeLabel = computed(() =>
	t(
		resolvedTheme.value === "dark"
			? "timeline_themeLight"
			: "timeline_themeDark",
	),
);

function downloadBackup() {
	triggerJsonDownload(
		`tabist-backup-${toLocalDateKey(Date.now())}.json`,
		JSON.stringify(sessions, null, 2),
	);
}

async function importBackup(e: Event) {
	const target = e.target as HTMLInputElement;
	const file = target.files?.[0];
	if (!file) return;

	try {
		const text = await file.text();
		const result = parseImportData(text);
		await saveSessions(result.sessions);
		toast.trigger(tn("timeline_imported", result.sessions.length));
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
  <footer class="rail-footer">
    <!-- Hidden file input for backup import -->
    <input
      ref="fileInput"
      type="file"
      accept=".json"
      style="display: none"
      @change="importBackup"
    >

    <!-- ?perf=1 metrics; perfHud.ts writes into it -->
    <div
      v-if="PERF_ENABLED"
      id="perf-hud"
      class="perf-hud"
      role="status"
      :aria-label="t('timeline_perfMetrics')"
    />
    <button
      v-if="!indexTabPinned"
      type="button"
      class="footer-btn btn-pin-tab"
      :data-tip="t('timeline_pinIndexTabTip')"
      data-tip-pos="top"
      data-tip-align="start"
      @click="emit('pin')"
    >
      <Pin :size="14" :stroke-width="1.75" />
      <span>{{ t("timeline_pinIndexTab") }}</span>
    </button>

    <div class="footer-icon-row">
      <button
        type="button"
        class="footer-icon-btn btn-settings"
        :data-tip="t('common_settings')"
        data-tip-pos="top"
        data-tip-align="start"
        :aria-label="t('common_settings')"
        @click="openSettings()"
      >
        <Settings :size="15" :stroke-width="1.75" />
      </button>
      <button
        type="button"
        class="footer-icon-btn btn-backup"
        :data-tip="t('timeline_downloadBackup')"
        data-tip-pos="top"
        :aria-label="t('timeline_downloadBackup')"
        @click="downloadBackup"
      >
        <Download :size="15" :stroke-width="1.75" />
      </button>
      <button
        type="button"
        class="footer-icon-btn btn-import"
        :data-tip="t('timeline_importBackup')"
        data-tip-pos="top"
        :aria-label="t('timeline_importBackup')"
        @click="fileInput?.click()"
      >
        <Upload :size="15" :stroke-width="1.75" />
      </button>
      <button
        type="button"
        class="footer-icon-btn theme-toggle-btn"
        :data-tip="themeLabel"
        data-tip-pos="top"
        :aria-label="themeLabel"
        @click="toggleTheme"
      >
        <Sun v-if="resolvedTheme === 'dark'" :size="15" :stroke-width="1.75" />
        <Moon v-else :size="15" :stroke-width="1.75" />
      </button>
      <span class="footer-stats">{{ tn("common_tabs", totalTabs) }}</span>
    </div>
  </footer>
</template>

<style scoped>
.rail-footer {
  padding: 8px 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  background: var(--bg-sidebar);
}

.perf-hud {
  padding: 6px 10px;
  margin-bottom: 2px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  font: var(--text-2xs)/1.5 var(--font-mono);
  font-variant-numeric: tabular-nums;
  white-space: pre;
  overflow: hidden;
  text-overflow: ellipsis;
}

.footer-btn {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  background: transparent;
  border: none;
  color: var(--text-secondary);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  width: 100%;
}

/* Ghost, like the rail's other footer controls; only the icon is accented */
.btn-pin-tab svg {
  flex-shrink: 0;
  color: var(--accent-text);
}

.btn-pin-tab:hover {
  background: var(--bg-surface-hover);
}

.footer-icon-row {
  display: flex;
  align-items: center;
  gap: 2px;
}

.footer-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 30px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: var(--radius-md);
  cursor: pointer;
}

.footer-icon-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.footer-stats {
  margin-left: auto;
  font-size: var(--text-xs);
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
