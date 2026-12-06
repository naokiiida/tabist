<script setup lang="ts">
import {
	CalendarDays,
	Check,
	CloudDownload,
	CloudUpload,
	Database,
	Download,
	ExternalLink,
	FolderSync,
	History,
	Info,
	Keyboard,
	Layers,
	Moon,
	Pin,
	RefreshCw,
	RotateCcw,
	Sun,
	Upload,
	Zap,
} from "@lucide/vue";
import { onMounted, onUnmounted, ref, useTemplateRef } from "vue";
import { disconnect, getToken } from "../backup/auth";
import type { BackupFile } from "../backup/drive";
import {
	BACKUP_STATE_KEY,
	type BackupErrorKind,
	type BackupState,
	clampGenerations,
	describeBackupFailure,
} from "../backup/types";
import { useTheme } from "../composables/useTheme";
import {
	exportLegacySnapshot,
	getSessions,
	getSettings,
	saveSessions,
	saveSettings,
} from "../storage/db";
import type { Session, Settings } from "../types/session";
import { parseImportData } from "../utils/importer";
import { testKarakeepConnection } from "../utils/karakeep";
import { provideSettings } from "./settingsContext";

const { setTheme } = useTheme();
const { draft, loaded, save, saveStatus, confirmSaved } = provideSettings();

const KARAKEEP_KEYS: (keyof Settings)[] = [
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

const activeTab = ref<
	"sleep" | "karakeep" | "shortcuts" | "backup" | "performance" | "appearance"
>("sleep");
const isTestingSleep = ref(false);
const isTestingKarakeep = ref(false);
const isSyncingKarakeep = ref(false);
const isDiscarding = ref(false);
const discardResult = ref<string | null>(null);
const pinStatus = ref("");
const fileInput = useTemplateRef<HTMLInputElement>("fileInput");
const karakeepTestResult = ref<{ success: boolean; message: string } | null>(
	null,
);
const karakeepSyncResult = ref<{ success: boolean; message: string } | null>(
	null,
);

const backupState = ref<BackupState | null>(null);
const isBackingUp = ref(false);
const driveBackups = ref<BackupFile[]>([]);
const driveBackupsLoaded = ref(false);
const isLoadingDriveBackups = ref(false);
const activeDriveFileId = ref<string | null>(null);
const restoreIncludeSettings = ref(true);
const driveActionStatus = ref<{ ok: boolean; message: string } | null>(null);

function handleBackupStateChanged(
	changes: Record<string, chrome.storage.StorageChange>,
	area: string,
) {
	if (area === "local" && changes[BACKUP_STATE_KEY]) {
		backupState.value =
			(changes[BACKUP_STATE_KEY].newValue as BackupState | undefined) ?? null;
	}
}

onMounted(async () => {
	const stored = await chrome.storage.local.get(BACKUP_STATE_KEY);
	backupState.value = (stored[BACKUP_STATE_KEY] as BackupState) ?? null;
	chrome.storage.onChanged.addListener(handleBackupStateChanged);
});

onUnmounted(() => {
	chrome.storage.onChanged.removeListener(handleBackupStateChanged);
});

async function handleBackupGenerations() {
	draft.backupGenerations = clampGenerations(draft.backupGenerations);
	await save("backupGenerations");
}

function failBackup(error: "auth_required" | "api", err: unknown) {
	backupState.value = {
		lastRunAt: Date.now(),
		ok: false,
		error,
		message: err instanceof Error ? err.message : String(err),
	};
}

/** Signing in needs a window, so it happens here, in the click, not in the SW. */
async function handleBackupToggle() {
	if (draft.backupEnabled) {
		try {
			await getToken(true);
		} catch (err) {
			draft.backupEnabled = false;
			failBackup("auth_required", err);
		}
	}
	await save("backupEnabled");
}

async function handleBackupNow() {
	isBackingUp.value = true;
	try {
		await getToken(true);
		const res = await chrome.runtime.sendMessage({ action: "backup_now" });
		// A reply without a state means the SW itself failed
		if (res && !res.state) failBackup("api", res.error);
	} catch (err) {
		failBackup("auth_required", err);
	} finally {
		isBackingUp.value = false;
	}
}

async function handleBackupDisconnect() {
	await disconnect();
	draft.backupEnabled = false;
	await save("backupEnabled");
	await chrome.storage.local.remove(BACKUP_STATE_KEY);
	backupState.value = null;
	driveBackups.value = [];
	driveBackupsLoaded.value = false;
	driveActionStatus.value = null;
}

function formatFileSize(size?: string): string {
	const bytes = Number(size);
	if (!Number.isFinite(bytes) || bytes <= 0) return "";
	if (bytes < 1024) return `${bytes} B`;
	if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function triggerJsonDownload(filename: string, dataStr: string) {
	const blob = new Blob([dataStr], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	a.click();
	URL.revokeObjectURL(url);
}

function handleDriveError(
	res: { error?: string; errorKind?: BackupErrorKind } | undefined,
	fallback: string,
) {
	const message = res?.error || fallback;
	if (res?.errorKind === "auth_required") {
		failBackup("auth_required", message);
	}
	driveActionStatus.value = { ok: false, message };
}

async function handleLoadDriveBackups() {
	isLoadingDriveBackups.value = true;
	driveActionStatus.value = null;
	try {
		await getToken(true);
		const res = (await chrome.runtime.sendMessage({
			action: "list_backups",
		})) as
			| {
					success?: boolean;
					files?: BackupFile[];
					error?: string;
					errorKind?: BackupErrorKind;
			  }
			| undefined;
		if (res?.success) {
			driveBackups.value = res.files ?? [];
			driveBackupsLoaded.value = true;
		} else {
			handleDriveError(res, "Failed to load backups from Google Drive.");
		}
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		failBackup("auth_required", message);
		driveActionStatus.value = { ok: false, message };
	} finally {
		isLoadingDriveBackups.value = false;
	}
}

async function handleDriveDownload(file: BackupFile) {
	activeDriveFileId.value = file.id;
	driveActionStatus.value = null;
	try {
		await getToken(true);
		const res = (await chrome.runtime.sendMessage({
			action: "download_backup",
			fileId: file.id,
		})) as
			| {
					success?: boolean;
					json?: string;
					error?: string;
					errorKind?: BackupErrorKind;
			  }
			| undefined;
		if (res?.success && typeof res.json === "string") {
			triggerJsonDownload(file.name, res.json);
			driveActionStatus.value = {
				ok: true,
				message: `Downloaded ${file.name}.`,
			};
		} else {
			handleDriveError(res, `Failed to download ${file.name}.`);
		}
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		failBackup("auth_required", message);
		driveActionStatus.value = { ok: false, message };
	} finally {
		activeDriveFileId.value = null;
	}
}

async function handleDriveRestore(file: BackupFile) {
	const promptText = restoreIncludeSettings.value
		? `Restore sessions (and settings if included) from ${file.name}? Matching session IDs will be overwritten.`
		: `Restore sessions from ${file.name}? Matching session IDs will be overwritten.`;
	if (!confirm(promptText)) return;

	activeDriveFileId.value = file.id;
	driveActionStatus.value = null;
	try {
		await getToken(true);
		const res = (await chrome.runtime.sendMessage({
			action: "restore_backup",
			fileId: file.id,
			restoreSettings: restoreIncludeSettings.value,
		})) as
			| {
					success?: boolean;
					sessionCount?: number;
					settingsRestored?: boolean;
					error?: string;
					errorKind?: BackupErrorKind;
			  }
			| undefined;
		if (res?.success) {
			if (res.settingsRestored) {
				// The store follows the restored settings through storage.onChanged
				const restored = await getSettings();
				await setTheme(restored.theme || "system");
			}
			const count = res.sessionCount ?? 0;
			driveActionStatus.value = {
				ok: true,
				message: res.settingsRestored
					? `Restored ${count} session(s) and settings from ${file.name}.`
					: `Restored ${count} session(s) from ${file.name}.`,
			};
		} else {
			handleDriveError(res, `Failed to restore ${file.name}.`);
		}
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		failBackup("auth_required", message);
		driveActionStatus.value = { ok: false, message };
	} finally {
		activeDriveFileId.value = null;
	}
}

function describeBackupState(state: BackupState): string {
	if (!state.ok) return describeBackupFailure(state);
	const last = state.lastSuccessAt
		? `last backup ${new Date(state.lastSuccessAt).toLocaleString()}`
		: "no backup yet";
	return state.skipped
		? `No changes since the last backup (${last}).`
		: `Backed up ${new Date(state.lastRunAt).toLocaleString()}, ${state.files ?? 1} kept in Drive.`;
}

async function handleThemeChange(newTheme: "system" | "light" | "dark") {
	draft.theme = newTheme;
	// setTheme stores the `{ theme }` patch: the only write
	await setTheme(newTheme);
	confirmSaved();
}

async function handleTestSleep() {
	if (
		!confirm(
			"This will archive current window tabs and open a fresh window. Proceed?",
		)
	) {
		return;
	}
	isTestingSleep.value = true;
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "test_alarm_sleep" }).finally(() => {
			isTestingSleep.value = false;
		});
	} else {
		isTestingSleep.value = false;
	}
}

async function handleTestKarakeep() {
	isTestingKarakeep.value = true;
	karakeepTestResult.value = null;
	try {
		const res = await testKarakeepConnection({ ...draft });
		karakeepTestResult.value = res;
	} catch (err) {
		karakeepTestResult.value = {
			success: false,
			message: err instanceof Error ? err.message : String(err),
		};
	} finally {
		isTestingKarakeep.value = false;
	}
}

async function handleSyncAllKarakeep() {
	isSyncingKarakeep.value = true;
	karakeepSyncResult.value = null;
	try {
		await save(...KARAKEEP_KEYS);
		if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
			const res = (await chrome.runtime.sendMessage({
				action: "sync_all_karakeep",
			})) as {
				success?: boolean;
				syncedSessionsCount?: number;
				syncedTabsCount?: number;
				error?: string;
			};
			if (res?.success) {
				karakeepSyncResult.value = {
					success: true,
					message: res.error
						? `Synced ${res.syncedTabsCount} tab(s) across ${res.syncedSessionsCount} session(s) with warnings: ${res.error}`
						: `Synced ${res.syncedTabsCount} tab(s) across ${res.syncedSessionsCount} session(s).`,
				};
			} else {
				karakeepSyncResult.value = {
					success: false,
					message: res?.error || "Karakeep sync failed.",
				};
			}
		} else {
			karakeepSyncResult.value = {
				success: false,
				message: "Extension runtime is unavailable.",
			};
		}
	} catch (err) {
		karakeepSyncResult.value = {
			success: false,
			message: err instanceof Error ? err.message : String(err),
		};
	} finally {
		isSyncingKarakeep.value = false;
	}
}

async function handleDiscardInactiveTabs() {
	isDiscarding.value = true;
	discardResult.value = null;
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage(
			{ action: "discard_tabs" },
			(res: { count?: number }) => {
				isDiscarding.value = false;
				discardResult.value = `Reclaimed memory from ${res?.count ?? 0} inactive tab(s)!`;
				setTimeout(() => {
					discardResult.value = null;
				}, 3000);
			},
		);
	} else {
		isDiscarding.value = false;
	}
}

async function handlePinIndexTab() {
	if (typeof chrome === "undefined" || !chrome.tabs) return;

	const timelineUrl = chrome.runtime.getURL("src/timeline/index.html");

	try {
		const tabs = await chrome.tabs.query({ url: timelineUrl });
		let targetTab: chrome.tabs.Tab | undefined = tabs[0];

		if (!targetTab) {
			const allTabs = await chrome.tabs.query({});
			targetTab = allTabs.find((t) => t.url?.startsWith(timelineUrl));
		}

		if (targetTab?.id) {
			await chrome.tabs.update(targetTab.id, { pinned: true, active: true });
			if (targetTab.windowId && chrome.windows?.update) {
				await chrome.windows.update(targetTab.windowId, { focused: true });
			}
		} else {
			await chrome.tabs.create({
				url: timelineUrl,
				pinned: true,
				active: true,
			});
		}

		pinStatus.value = "Tabist Timeline pinned as your permanent index tab!";
		setTimeout(() => {
			pinStatus.value = "";
		}, 3500);
	} catch (err) {
		console.error("Failed to pin index tab:", err);
	}
}

function openShortcutsSettings() {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
	}
}

async function handleExportJson() {
	let sessions: Session[];
	try {
		sessions = await getSessions();
	} catch (err) {
		// Never hand out an empty file that looks like a valid backup
		alert(`Export failed: ${err instanceof Error ? err.message : String(err)}`);
		return;
	}
	const dataStr = JSON.stringify(sessions, null, 2);
	triggerJsonDownload(
		`tabist-backup-${new Date().toISOString().split("T")[0]}.json`,
		dataStr,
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
			// The store follows the imported settings through storage.onChanged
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

const legacySnapshotStatus = ref<{ ok: boolean; message: string } | null>(null);

/**
 * Developer action: copies today's sessions into the old single-key format
 * so a v0.2.x build loaded afterwards shows them (docs/plans/2026-11-19-
 * per-session-storage.md §7.3).
 */
async function handleLegacySnapshot() {
	if (
		!confirm(
			"Overwrite the v0.2 storage backup with your current sessions? Only needed before loading an older Tabist build.",
		)
	) {
		return;
	}
	try {
		const count = await exportLegacySnapshot();
		legacySnapshotStatus.value = {
			ok: true,
			message: `Wrote ${count} sessions in the v0.2 format.`,
		};
	} catch (err) {
		legacySnapshotStatus.value = {
			ok: false,
			message: err instanceof Error ? err.message : String(err),
		};
	}
}

function openTimeline() {
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "open_timeline" });
	}
}
</script>

<template>
  <div class="options-layout">
    <!-- Hidden file input for backup import -->
    <input
      ref="fileInput"
      type="file"
      accept=".json"
      style="display: none"
      @change="handleFileImport"
    >

    <!-- Sidebar Navigation -->
    <aside class="options-sidebar">
      <div class="sidebar-brand">
        <img src="/icons/icon-48.png" class="brand-logo" alt="Tabist">
        <div class="brand-info">
          <h1 class="brand-name">Tabist</h1>
          <span class="brand-subtitle">Settings & Preferences</span>
        </div>
      </div>

      <nav class="sidebar-nav">
        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'sleep' }"
          @click="activeTab = 'sleep'"
        >
          <Moon :size="15" class="nav-icon" />
          <span class="nav-label">Scheduled Sleep</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'karakeep' }"
          @click="activeTab = 'karakeep'"
        >
          <FolderSync :size="15" class="nav-icon" />
          <span class="nav-label">Karakeep Sync</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'shortcuts' }"
          @click="activeTab = 'shortcuts'"
        >
          <Keyboard :size="15" class="nav-icon" />
          <span class="nav-label">Shortcuts & Omnibox</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'backup' }"
          @click="activeTab = 'backup'"
        >
          <Database :size="15" class="nav-icon" />
          <span class="nav-label">Backup & Portability</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'performance' }"
          @click="activeTab = 'performance'"
        >
          <Zap :size="15" class="nav-icon" />
          <span class="nav-label">Performance & Tabs</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'appearance' }"
          @click="activeTab = 'appearance'"
        >
          <Sun :size="15" class="nav-icon" />
          <span class="nav-label">Appearance & Theme</span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <button type="button" class="btn-sidebar-link" @click="openTimeline">
          <CalendarDays :size="14" />
          <span>Open Timeline Tab</span>
        </button>
        <span v-if="saveStatus" class="save-status">{{ saveStatus }}</span>
      </div>
    </aside>

    <!-- Main Content Panel -->
    <main class="options-main">
      <header class="options-header">
        <h2 class="section-title">
          {{
            activeTab === 'sleep' ? 'Daily Scheduled Sleep & Fresh Window' :
            activeTab === 'karakeep' ? 'Karakeep (Hoarder) Self-Hosted Sync' :
            activeTab === 'shortcuts' ? 'Keyboard Shortcuts & Omnibox Search' :
            activeTab === 'backup' ? 'Data Backup & Import / Export' :
            activeTab === 'appearance' ? 'Appearance & Visual Theme' :
            'Performance & Memory Discarding'
          }}
        </h2>
        <span v-if="saveStatus" class="header-status">
          <Check :size="13" /> {{ saveStatus }}
        </span>
      </header>

      <div class="options-content">
        <!-- Forms appear once the stored settings are read, so an early edit
             is never made on (or saved over) the defaults -->
        <template v-if="loaded">
        <!-- 1. Scheduled Sleep Section -->
        <section v-if="activeTab === 'sleep'" class="card-section">
          <p class="section-desc">
            Automatically snapshots all open tabs into a dated session while you sleep and resets your browser, so you wake up to an uncluttered fresh window every morning.
          </p>

          <div class="form-group">
            <label class="switch-row">
              <input v-model="draft.scheduledSleepEnabled" type="checkbox" @change="save('scheduledSleepEnabled')">
              <span class="switch-text">
                <strong>Enable daily scheduled sleep routine</strong>
                <small>Automatically archives active windows at the designated time</small>
              </span>
            </label>
          </div>

          <div v-if="draft.scheduledSleepEnabled" class="settings-subgroup">
            <div class="field-row">
              <label for="sleep-time-input">Scheduled Sleep Time:</label>
              <input
                id="sleep-time-input"
                v-model="draft.scheduledSleepTime"
                type="time"
                class="time-input"
                @change="save('scheduledSleepTime')"
              >
            </div>

            <div class="field-row">
              <label for="fresh-url-select">Fresh Window Destination:</label>
              <select
                id="fresh-url-select"
                v-model="draft.freshWindowUrl"
                class="select-input"
                @change="save('freshWindowUrl')"
              >
                <option value="about:blank">about:blank (Minimalist Blank Tab)</option>
                <option value="timeline">Tabist Timeline (Index Tab)</option>
                <option value="chrome://newtab">Browser Default New Tab</option>
              </select>
            </div>

            <div class="field-row">
              <label class="switch-row">
                <input v-model="draft.includePinnedTabs" type="checkbox" @change="save('includePinnedTabs')">
                <span class="switch-text">
                  <strong>Include and close pinned tabs</strong>
                  <small>When disabled, pinned tabs remain open untouched</small>
                </span>
              </label>
            </div>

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
          </div>
        </section>

        <!-- 2. Karakeep Sync Section -->
        <section v-if="activeTab === 'karakeep'" class="card-section">
          <p class="section-desc">
            Optionally sync session tabs directly to your self-hosted Karakeep (Hoarder) instance via its REST API.
          </p>

          <div class="form-group">
            <label class="switch-row">
              <input v-model="draft.karakeepEnabled" type="checkbox" @change="save('karakeepEnabled')">
              <span class="switch-text">
                <strong>Enable Karakeep Sync</strong>
                <small>Allows one-click or automatic push of session tabs to your self-hosted instance</small>
              </span>
            </label>
          </div>

          <div v-if="draft.karakeepEnabled" class="settings-subgroup">
            <div class="field-row">
              <label class="switch-row">
                <input v-model="draft.karakeepAutoSync" type="checkbox" @change="save('karakeepAutoSync')">
                <span class="switch-text">
                  <span class="switch-title-row">
                    <strong>Auto-sync sessions</strong>
                    <span
                      class="info-tip-trigger"
                      tabindex="0"
                      role="img"
                      aria-label="When auto-sync triggers"
                      data-tip="Automatically pushes to Karakeep on Save Window, Sleep Window, and Daily Scheduled Sleep. Turn off for manual-only sync."
                      data-tip-align="start"
                      @click.prevent
                    >
                      <Info :size="14" :stroke-width="1.75" />
                    </span>
                  </span>
                  <small>When off, sessions only sync manually via Sync to Karakeep or Sync All Sessions Now</small>
                </span>
              </label>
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
              <label class="switch-row">
                <input v-model="draft.karakeepNestExplicitlyNamed" type="checkbox" @change="save('karakeepNestExplicitlyNamed')">
                <span class="switch-text">
                  <strong>Nest explicitly named sessions as sub-lists</strong>
                </span>
              </label>
            </div>

            <div class="field-row">
              <label class="switch-row">
                <input v-model="draft.karakeepNestPinned" type="checkbox" @change="save('karakeepNestPinned')">
                <span class="switch-text">
                  <strong>Nest pinned sessions or tabs as sub-lists</strong>
                </span>
              </label>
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
                :disabled="isTestingKarakeep || isSyncingKarakeep"
                @click="handleTestKarakeep"
              >
                <FolderSync :size="14" />
                <span>{{ isTestingKarakeep ? "Connecting..." : "Test Karakeep Connection & List" }}</span>
              </button>
              <button
                type="button"
                class="btn-action btn-sync-karakeep-now"
                :disabled="isSyncingKarakeep || isTestingKarakeep"
                @click="handleSyncAllKarakeep"
              >
                <FolderSync :size="14" />
                <span>{{ isSyncingKarakeep ? "Syncing..." : "Sync All Sessions Now" }}</span>
              </button>
              <span
                v-if="karakeepTestResult"
                :class="['test-status', karakeepTestResult.success ? 'status-success' : 'status-error']"
              >
                {{ karakeepTestResult.message }}
              </span>
              <span
                v-if="karakeepSyncResult"
                :class="['test-status', karakeepSyncResult.success ? 'status-success' : 'status-error']"
              >
                {{ karakeepSyncResult.message }}
              </span>
            </div>
          </div>
        </section>

        <!-- 3. Shortcuts & Omnibox Section -->
        <section v-if="activeTab === 'shortcuts'" class="card-section">
          <p class="section-desc">
            Tabist integrates directly with Chromium native keyboard shortcuts and the address bar command line.
          </p>

          <div class="shortcuts-table">
            <div class="shortcut-row">
              <div class="shortcut-keys"><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>S</kbd></div>
              <div class="shortcut-desc">
                <strong>Save Window</strong>
                <span>Snapshots all open tabs of current window into a session</span>
              </div>
            </div>

            <div class="shortcut-row">
              <div class="shortcut-keys"><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd></div>
              <div class="shortcut-desc">
                <strong>Sleep Window</strong>
                <span>Archives current window tabs and leaves a fresh clean tab</span>
              </div>
            </div>

            <div class="shortcut-row">
              <div class="shortcut-keys"><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>O</kbd></div>
              <div class="shortcut-desc">
                <strong>Open Timeline</strong>
                <span>Opens or switches to the full visual Timeline index tab</span>
              </div>
            </div>

            <div class="shortcut-row">
              <div class="shortcut-keys"><kbd>Alt</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd></div>
              <div class="shortcut-desc">
                <strong>Toggle Side Panel</strong>
                <span>Opens the Tabist companion side panel docked beside your active tab</span>
              </div>
            </div>

            <div class="shortcut-row">
              <div class="shortcut-keys"><kbd>t</kbd> + <kbd>Space</kbd> + <kbd>&lt;query&gt;</kbd></div>
              <div class="shortcut-desc">
                <strong>Omnibox Address Bar Search</strong>
                <span>Type in URL bar to instantly find and restore saved tabs</span>
              </div>
            </div>
          </div>

          <div class="action-footer">
            <button type="button" class="btn-action" @click="openShortcutsSettings">
              <Keyboard :size="14" />
              <span>Customize Shortcuts in Chrome Settings</span>
            </button>
          </div>
        </section>

        <!-- 4. Backup & Portability Section -->
        <section v-if="activeTab === 'backup'" class="card-section">
          <p class="section-desc">
            Export all your session history into standard JSON or import backups from Tabist or Tablerone.
          </p>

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
          </div>

          <div class="backup-card backup-drive">
            <h3><CloudUpload :size="15" :stroke-width="1.75" /> Google Drive Backup</h3>
            <p>
              Uploads your backups once a day to a private app folder in your Google Drive (only Tabist can see it) and keeps the newest backups. You can browse, download, or restore them directly below.
            </p>
            <label class="switch-row">
              <input v-model="draft.backupEnabled" type="checkbox" @change="handleBackupToggle">
              <span class="switch-text">
                <strong>Back up daily</strong>
                <small>Skipped when nothing changed since the last backup</small>
              </span>
            </label>
            <label class="switch-row">
              <input
                v-model="draft.backupIncludeSettings"
                type="checkbox"
                class="backup-include-settings"
                @change="save('backupIncludeSettings')"
              >
              <span class="switch-text">
                <strong>Include settings &amp; configuration</strong>
                <small>Back up your Tabist preferences (sleep schedule, theme, Karakeep config) alongside sessions</small>
              </span>
            </label>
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
                @click="handleLoadDriveBackups"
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
            <span
              v-if="backupState"
              class="test-status backup-status"
              :class="backupState.ok ? 'status-success' : 'status-error'"
              :role="backupState.ok ? 'status' : 'alert'"
            >
              {{ describeBackupState(backupState) }}
            </span>

            <div v-if="driveBackupsLoaded" class="drive-backups-panel">
              <p v-if="driveBackups.length === 0" class="drive-backups-empty">
                No backups found in Google Drive.
              </p>
              <template v-else>
                <label class="switch-row drive-restore-option">
                  <input
                    v-model="restoreIncludeSettings"
                    type="checkbox"
                    class="restore-include-settings"
                  >
                  <span class="switch-text">
                    <strong>Also restore settings if included in backup</strong>
                    <small>Older session-only backups always restore sessions without changing settings</small>
                  </span>
                </label>
                <div class="drive-backups-list">
                  <div
                    v-for="file in driveBackups"
                    :key="file.id"
                    class="drive-backup-item"
                  >
                    <div class="drive-backup-meta">
                      <strong>{{ new Date(file.createdTime).toLocaleString() }}</strong>
                      <small>
                        {{ file.name }}<template v-if="formatFileSize(file.size)"> · {{ formatFileSize(file.size) }}</template>
                      </small>
                    </div>
                    <div class="drive-backup-actions">
                      <button
                        type="button"
                        class="btn-action btn-drive-download"
                        :disabled="activeDriveFileId !== null"
                        @click="handleDriveDownload(file)"
                      >
                        <Download :size="13" :stroke-width="1.75" />
                        <span>Download</span>
                      </button>
                      <button
                        type="button"
                        class="btn-action btn-drive-restore"
                        :disabled="activeDriveFileId !== null"
                        @click="handleDriveRestore(file)"
                      >
                        <RotateCcw :size="13" :stroke-width="1.75" />
                        <span>{{ activeDriveFileId === file.id ? "Restoring..." : "Restore" }}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </template>
            </div>

            <span
              v-if="driveActionStatus"
              class="test-status drive-action-status"
              :class="driveActionStatus.ok ? 'status-success' : 'status-error'"
              :role="driveActionStatus.ok ? 'status' : 'alert'"
            >
              {{ driveActionStatus.message }}
            </span>
          </div>

          <details class="dev-tools">
            <summary>Developer</summary>
            <div class="dev-tools-row">
              <p>
                Write current sessions to the v0.2 storage format, so an older Tabist build loaded later shows them.
              </p>
              <button type="button" class="btn-action btn-legacy-snapshot" @click="handleLegacySnapshot">
                <History :size="14" :stroke-width="1.75" /> Write v0.2 Backup
              </button>
            </div>
            <span
              v-if="legacySnapshotStatus"
              class="test-status legacy-snapshot-status"
              :class="legacySnapshotStatus.ok ? 'status-success' : 'status-error'"
            >
              {{ legacySnapshotStatus.message }}
            </span>
          </details>
        </section>

        <!-- 5. Performance & Memory Discarding -->
        <section v-if="activeTab === 'performance'" class="card-section">
          <p class="section-desc">
            Tabist uses native Chromium memory reclamation (<code>chrome.tabs.discard</code>) and native Tab Groups (<code>chrome.tabGroups</code>) for extreme performance without URL hijacking.
          </p>

          <div class="performance-card">
            <h3><Pin :size="15" /> General / Tabs & Window Management</h3>
            <p>
              Keep Tabist permanently accessible as a pinned index tab in your browser window.
            </p>
            <div class="tab-action-row">
              <button
                type="button"
                class="btn-action btn-pin-index"
                @click="handlePinIndexTab"
              >
                <Pin :size="14" />
                <span>Pin Tabist as Index Tab</span>
              </button>
              <span v-if="pinStatus" class="test-status status-success">
                {{ pinStatus }}
              </span>
            </div>
            <div class="info-callout">
              <Pin :size="14" class="callout-icon" />
              <span>Pinning Tabist gives you 1-click muscle-memory access to your full browsing scrollback, session organizer, and memory discarder.</span>
            </div>
          </div>

          <div class="performance-card">
            <h3><Zap :size="15" /> Reclaim Tab Memory (Tab Discarding)</h3>
            <p>
              Free up 95% of background tab RAM instantly without closing tabs or tampering with URLs and history. When you click a discarded tab, Chromium cleanly restores it natively.
            </p>
            <div class="discard-actions">
              <button
                type="button"
                class="btn-action btn-discard"
                :disabled="isDiscarding"
                @click="handleDiscardInactiveTabs"
              >
                <Zap :size="14" />
                <span>{{ isDiscarding ? "Reclaiming..." : "Discard Inactive Tabs Now" }}</span>
              </button>
              <span v-if="discardResult" class="test-status status-success">
                {{ discardResult }}
              </span>
            </div>
          </div>

          <div class="performance-card">
            <h3><Layers :size="15" /> Native Tab Groups Support</h3>
            <p>
              Tabist automatically detects colored, titled tab groups when saving your window. When you restore a session, Chromium tab groups are reconstructed with their native colors, titles, and collapsed states.
            </p>
          </div>
        </section>

        <!-- 6. Appearance & Theme -->
        <section v-if="activeTab === 'appearance'" class="card-section">
          <p class="section-desc">
            Customize the look and feel of Tabist across Timeline, Side Panel, and Popup surfaces.
          </p>

          <div class="theme-selection-grid">
            <button
              type="button"
              class="theme-card"
              :class="{ active: (draft.theme || 'system') === 'system' }"
              @click="handleThemeChange('system')"
            >
              <div class="theme-icon-box">
                <Sun :size="16" />
                <Moon :size="16" />
              </div>
              <div class="theme-title">System Default</div>
              <div class="theme-desc">Automatically matches your OS dark/light mode preference</div>
            </button>

            <button
              type="button"
              class="theme-card"
              :class="{ active: draft.theme === 'light' }"
              @click="handleThemeChange('light')"
            >
              <div class="theme-icon-box">
                <Sun :size="20" />
              </div>
              <div class="theme-title">Light Mode</div>
              <div class="theme-desc">Clean white and high-contrast gray palette</div>
            </button>

            <button
              type="button"
              class="theme-card"
              :class="{ active: draft.theme === 'dark' }"
              @click="handleThemeChange('dark')"
            >
              <div class="theme-icon-box">
                <Moon :size="20" />
              </div>
              <div class="theme-title">Dark Mode</div>
              <div class="theme-desc">Deep charcoal slate palette for reduced eye strain</div>
            </button>
          </div>
        </section>
        </template>
      </div>
    </main>
  </div>
</template>

<style>
@import "../styles/theme.css";

.options-layout {
  display: flex;
  min-height: 100vh;
  background-color: var(--bg-app);
  color: var(--text-primary);
}

.options-sidebar {
  width: 250px;
  background-color: var(--bg-sidebar);
  border-right: 1px solid var(--border-color);
  display: flex;
  flex-direction: column;
  padding: 24px 16px;
  flex-shrink: 0;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border-subtle);
}

.brand-logo {
  width: 32px;
  height: 32px;
}

.brand-name {
  font-size: 18px;
  font-weight: 700;
  margin: 0;
  color: var(--text-primary);
  line-height: 1.2;
}

.brand-subtitle {
  font-size: 11px;
  color: var(--text-muted);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
  flex: 1;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 12px;
  background: transparent;
  border: none;
  border-radius: 6px;
  color: var(--text-secondary);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
}

.nav-item:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.nav-item.active {
  background: var(--bg-active-pill);
  color: var(--accent);
  font-weight: 600;
}

.nav-icon {
  flex-shrink: 0;
}

.sidebar-footer {
  margin-top: auto;
  padding-top: 16px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.btn-sidebar-link {
  display: flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  color: var(--text-primary);
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-sidebar-link:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
  color: var(--accent);
}

.save-status {
  font-size: 11px;
  color: var(--success);
  text-align: center;
}

.options-main {
  flex: 1;
  padding: 32px 48px;
  max-width: 900px;
}

.options-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid var(--border-color);
}

.section-title {
  font-size: 20px;
  font-weight: 700;
  margin: 0;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.header-status {
  font-size: 12px;
  color: var(--success);
  display: flex;
  align-items: center;
  gap: 4px;
  font-weight: 500;
}

.section-desc {
  font-size: 13px;
  color: var(--text-muted);
  line-height: 1.6;
  margin: 0 0 20px;
}

.card-section {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-group {
  margin-bottom: 8px;
}

.switch-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  cursor: pointer;
}

.switch-row input[type="checkbox"] {
  width: 16px;
  height: 16px;
  margin-top: 3px;
  accent-color: var(--accent);
  cursor: pointer;
}

.switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.switch-text strong {
  font-size: 13px;
  color: var(--text-primary);
}

.switch-text small {
  font-size: 11px;
  color: var(--text-muted);
}

.switch-title-row {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.info-tip-trigger {
  display: inline-flex;
  align-items: center;
  color: var(--text-muted);
  cursor: help;
}

.info-tip-trigger:hover,
.info-tip-trigger:focus-visible {
  color: var(--accent);
  outline: none;
}

.info-tip-trigger[data-tip]::after {
  white-space: normal;
  width: 260px;
  line-height: 1.4;
}

.settings-subgroup {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-left: 28px;
  border-left: 2px solid var(--border-subtle);
  margin-top: 8px;
}

.field-row {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field-row label {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
}

.time-input,
.select-input,
.text-input {
  background: var(--bg-input);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  outline: none;
  max-width: 400px;
}

.time-input:focus,
.select-input:focus,
.text-input:focus {
  border-color: var(--accent);
}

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

.action-footer {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 10px;
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  color: var(--text-primary);
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-action:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
  color: var(--accent);
}

.test-status {
  font-size: 12px;
  font-weight: 500;
}

.status-success {
  color: var(--success);
}

.status-error {
  color: var(--danger);
}

/* Shortcuts Table */
.shortcuts-table {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: 6px;
  overflow: hidden;
}

.shortcut-row {
  display: flex;
  align-items: center;
  padding: 10px 16px;
  border-bottom: 1px solid var(--border-subtle);
  background: var(--bg-surface);
}

.shortcut-row:last-child {
  border-bottom: none;
}

.shortcut-keys {
  width: 220px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--text-secondary);
}

.shortcut-keys kbd {
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 600;
  color: var(--text-primary);
}

.shortcut-desc {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shortcut-desc strong {
  font-size: 13px;
  color: var(--text-primary);
}

.shortcut-desc span {
  font-size: 11px;
  color: var(--text-muted);
}

/* Backup Cards */
.backup-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.backup-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.backup-card h3 {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  margin: 0;
  color: var(--text-primary);
}

.backup-card p {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0;
  flex: 1;
}

.backup-drive {
  margin-top: 16px;
}

.drive-backups-panel {
  margin-top: 8px;
  padding-top: 12px;
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.drive-backups-empty {
  font-size: 12px;
  color: var(--text-muted);
  margin: 0;
}

.drive-backups-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border-color);
  border-radius: 6px;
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
  font-size: 12px;
  color: var(--text-primary);
}

.drive-backup-meta small {
  font-size: 11px;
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

.dev-tools {
  margin-top: 16px;
  font-size: 12px;
  color: var(--text-muted);
}

.dev-tools summary {
  cursor: pointer;
  width: fit-content;
  color: var(--text-secondary);
}

.dev-tools-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 8px 0;
}

.dev-tools-row p {
  flex: 1;
  margin: 0;
  line-height: 1.5;
}

/* Performance Cards */
.performance-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 6px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.performance-card h3 {
  font-size: 14px;
  margin: 0;
  color: var(--text-primary);
}

.performance-card p {
  font-size: 12px;
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0;
}

.performance-card code {
  background: var(--bg-surface-elevated);
  padding: 2px 5px;
  border-radius: 3px;
  font-size: 11px;
  color: var(--accent);
}

.discard-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 6px;
}

.tab-action-row {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}

.btn-pin-index {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  background: var(--bg-active-pill);
  border-color: var(--accent);
  color: var(--accent);
}

.btn-pin-index:hover:not(:disabled) {
  background: var(--accent);
  color: #fff;
}

.info-callout {
  margin-top: 12px;
  padding: 10px 14px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-left: 3px solid var(--accent);
  border-radius: 6px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-secondary);
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.callout-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--accent);
}

/* Theme Selection */
.theme-selection-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.theme-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 16px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 8px;
  transition: all 0.15s ease;
  color: var(--text-primary);
}

.theme-card:hover {
  border-color: var(--border-hover);
  background: var(--bg-surface-hover);
}

.theme-card.active {
  border-color: var(--accent);
  background: var(--bg-active-pill);
}

.theme-icon-box {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--accent);
  margin-bottom: 4px;
}

.theme-title {
  font-size: 13px;
  font-weight: 600;
}

.theme-desc {
  font-size: 11px;
  color: var(--text-muted);
  line-height: 1.3;
}
</style>
