<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
	getSessions,
	getSettings,
	saveSessions,
	saveSettings,
} from "../storage/db";
import type { Session, Settings } from "../types/session";
import { DEFAULT_SETTINGS } from "../types/session";
import { parseImportData } from "../utils/importer";
import { testKarakeepConnection } from "../utils/karakeep";

const activeTab = ref<
	"sleep" | "karakeep" | "shortcuts" | "backup" | "performance"
>("sleep");
const settings = ref<Settings>({ ...DEFAULT_SETTINGS });
const saveStatus = ref("");
const isTestingSleep = ref(false);
const isTestingKarakeep = ref(false);
const isDiscarding = ref(false);
const discardResult = ref<string | null>(null);
const fileInput = ref<HTMLInputElement | null>(null);
const karakeepTestResult = ref<{ success: boolean; message: string } | null>(
	null,
);

onMounted(async () => {
	settings.value = await getSettings();
});

async function handleSave() {
	await saveSettings(settings.value);

	// Notify service worker to update alarms
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime
			.sendMessage({ action: "save_window", closeTabs: false })
			.catch(() => {});
	}

	saveStatus.value = "Settings saved automatically!";
	setTimeout(() => {
		saveStatus.value = "";
	}, 2500);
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
		chrome.runtime.sendMessage({ action: "test_alarm_sleep" }, () => {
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
		const res = await testKarakeepConnection(settings.value);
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

function openShortcutsSettings() {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
	}
}

async function handleExportJson() {
	const sessions = await getSessions();
	const dataStr = JSON.stringify(sessions, null, 2);
	const blob = new Blob([dataStr], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = `tabist-backup-${new Date().toISOString().split("T")[0]}.json`;
	a.click();
	URL.revokeObjectURL(url);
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
		const formatLabel =
			result.format === "tablerone"
				? "Tablerone backup"
				: result.format === "tabist-single"
					? "Tabist session"
					: "Tabist backup";
		alert(
			`Successfully imported ${result.sessions.length} sessions from ${formatLabel}.`,
		);
	} catch (err) {
		alert(`Import failed: ${err instanceof Error ? err.message : String(err)}`);
	} finally {
		target.value = "";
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
          <span class="nav-icon">🌙</span>
          <span class="nav-label">Scheduled Sleep</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'karakeep' }"
          @click="activeTab = 'karakeep'"
        >
          <span class="nav-icon">📦</span>
          <span class="nav-label">Karakeep Sync</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'shortcuts' }"
          @click="activeTab = 'shortcuts'"
        >
          <span class="nav-icon">⌨️</span>
          <span class="nav-label">Shortcuts & Omnibox</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'backup' }"
          @click="activeTab = 'backup'"
        >
          <span class="nav-icon">💾</span>
          <span class="nav-label">Backup & Portability</span>
        </button>

        <button
          type="button"
          class="nav-item"
          :class="{ active: activeTab === 'performance' }"
          @click="activeTab = 'performance'"
        >
          <span class="nav-icon">⚡</span>
          <span class="nav-label">Performance & Tabs</span>
        </button>
      </nav>

      <div class="sidebar-footer">
        <button type="button" class="btn-sidebar-link" @click="openTimeline">
          🗂️ Open Timeline Tab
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
            'Performance & Memory Discarding'
          }}
        </h2>
        <span v-if="saveStatus" class="header-status">✓ {{ saveStatus }}</span>
      </header>

      <div class="options-content">
        <!-- 1. Scheduled Sleep Section -->
        <section v-if="activeTab === 'sleep'" class="card-section">
          <p class="section-desc">
            Automatically snapshots all open tabs into a dated session while you sleep and resets your browser, so you wake up to an uncluttered fresh window every morning.
          </p>

          <div class="form-group">
            <label class="switch-row">
              <input v-model="settings.scheduledSleepEnabled" type="checkbox" @change="handleSave">
              <span class="switch-text">
                <strong>Enable daily scheduled sleep routine</strong>
                <small>Automatically archives active windows at the designated time</small>
              </span>
            </label>
          </div>

          <div v-if="settings.scheduledSleepEnabled" class="settings-subgroup">
            <div class="field-row">
              <label for="sleep-time-input">Scheduled Sleep Time:</label>
              <input
                id="sleep-time-input"
                v-model="settings.scheduledSleepTime"
                type="time"
                class="time-input"
                @change="handleSave"
              >
            </div>

            <div class="field-row">
              <label for="fresh-url-select">Fresh Window Destination:</label>
              <select
                id="fresh-url-select"
                v-model="settings.freshWindowUrl"
                class="select-input"
                @change="handleSave"
              >
                <option value="about:blank">about:blank (Minimalist Blank Tab)</option>
                <option value="timeline">Tabist Timeline (Index Tab)</option>
                <option value="chrome://newtab">Browser Default New Tab</option>
              </select>
            </div>

            <div class="field-row">
              <label class="switch-row">
                <input v-model="settings.includePinnedTabs" type="checkbox" @change="handleSave">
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
                {{ isTestingSleep ? "Archiving..." : "⚡ Test Sleep Routine Now" }}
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
              <input v-model="settings.karakeepEnabled" type="checkbox" @change="handleSave">
              <span class="switch-text">
                <strong>Enable Karakeep Sync</strong>
                <small>Allows one-click or automatic push of session tabs to your self-hosted instance</small>
              </span>
            </label>
          </div>

          <div v-if="settings.karakeepEnabled" class="settings-subgroup">
            <div class="field-row">
              <label for="karakeep-url-input">Karakeep Instance URL:</label>
              <input
                id="karakeep-url-input"
                v-model="settings.karakeepApiUrl"
                type="url"
                placeholder="http://localhost:8080"
                class="text-input"
                @change="handleSave"
              >
            </div>

            <div class="field-row">
              <label for="karakeep-key-input">API Key / Token:</label>
              <input
                id="karakeep-key-input"
                v-model="settings.karakeepApiKey"
                type="password"
                placeholder="Bearer token or API key"
                class="text-input"
                @change="handleSave"
              >
            </div>

            <div class="field-row">
              <label for="karakeep-list-input">Root List (Icon & Name):</label>
              <div class="list-input-group">
                <input
                  id="karakeep-icon-input"
                  v-model="settings.karakeepListIcon"
                  type="text"
                  placeholder="📁"
                  class="icon-input"
                  maxlength="4"
                  title="List emoji icon"
                  @change="handleSave"
                >
                <input
                  id="karakeep-list-input"
                  v-model="settings.karakeepListName"
                  type="text"
                  placeholder="tabist"
                  class="text-input flex-1"
                  @change="handleSave"
                >
              </div>
            </div>

            <div class="field-row">
              <label class="switch-row">
                <input v-model="settings.karakeepNestExplicitlyNamed" type="checkbox" @change="handleSave">
                <span class="switch-text">
                  <strong>Nest explicitly named sessions as sub-lists</strong>
                </span>
              </label>
            </div>

            <div class="field-row">
              <label class="switch-row">
                <input v-model="settings.karakeepNestPinned" type="checkbox" @change="handleSave">
                <span class="switch-text">
                  <strong>Nest pinned sessions or tabs as sub-lists</strong>
                </span>
              </label>
            </div>

            <div class="field-row">
              <label for="karakeep-tag-input">Additional Tag (Optional):</label>
              <input
                id="karakeep-tag-input"
                v-model="settings.karakeepTag"
                type="text"
                placeholder="Optional extra tag"
                class="text-input"
                @change="handleSave"
              >
            </div>

            <div class="action-footer">
              <button
                type="button"
                class="btn-action btn-test-karakeep"
                :disabled="isTestingKarakeep"
                @click="handleTestKarakeep"
              >
                {{ isTestingKarakeep ? "Connecting..." : "🔗 Test Karakeep Connection & List" }}
              </button>
              <span
                v-if="karakeepTestResult"
                :class="['test-status', karakeepTestResult.success ? 'status-success' : 'status-error']"
              >
                {{ karakeepTestResult.message }}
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
              ⚙️ Customize Shortcuts in Chrome Settings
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
              <h3>📥 Export Sessions Backup</h3>
              <p>Download a complete JSON snapshot containing all your sessions, tabs, and tags.</p>
              <button type="button" class="btn-action btn-backup" @click="handleExportJson">
                Export All Sessions (JSON)
              </button>
            </div>

            <div class="backup-card">
              <h3>📤 Import Sessions Backup</h3>
              <p>Import backup JSON files from Tabist or your legacy Tablerone archives.</p>
              <button type="button" class="btn-action btn-backup" @click="triggerImport">
                Import JSON File
              </button>
            </div>
          </div>
        </section>

        <!-- 5. Performance & Memory Discarding -->
        <section v-if="activeTab === 'performance'" class="card-section">
          <p class="section-desc">
            Tabist uses native Chromium memory reclamation (<code>chrome.tabs.discard</code>) and native Tab Groups (<code>chrome.tabGroups</code>) for extreme performance without URL hijacking.
          </p>

          <div class="performance-card">
            <h3>⚡ Reclaim Tab Memory (Tab Discarding)</h3>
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
                {{ isDiscarding ? "Reclaiming..." : "⚡ Discard Inactive Tabs Now" }}
              </button>
              <span v-if="discardResult" class="test-status status-success">
                {{ discardResult }}
              </span>
            </div>
          </div>

          <div class="performance-card">
            <h3>🏷️ Native Tab Groups Support</h3>
            <p>
              Tabist automatically detects colored, titled tab groups when saving your window. When you restore a session, Chromium tab groups are reconstructed with their native colors, titles, and collapsed states.
            </p>
          </div>
        </section>
      </div>
    </main>
  </div>
</template>

<style>
:root {
  --bg-app: #12141a;
  --bg-surface: #1a1d24;
  --bg-surface-header: #20242d;
  --bg-surface-sub: #16181f;
  --bg-surface-elevated: #262a34;
  --bg-surface-hover: #2f3442;
  --bg-input: #0e1014;
  --border-color: #2c303c;
  --border-hover: #3d4354;
  --text-primary: #f1f5f9;
  --text-muted: #8b92a5;
  --accent-color: #0284c7;
  --accent-hover: #0369a1;
}

html, body {
  margin: 0;
  padding: 0;
  background-color: var(--bg-app);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  -webkit-font-smoothing: antialiased;
  min-height: 100vh;
}

* {
  box-sizing: border-box;
}
</style>

<style scoped>
.options-layout {
  display: flex;
  min-height: 100vh;
}

.options-sidebar {
  width: 260px;
  background: var(--bg-surface-sub, #16181f);
  border-right: 1px solid var(--border-color, #2c303c);
  padding: 24px 16px;
  display: flex;
  flex-direction: column;
}

.sidebar-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 28px;
  padding-left: 8px;
}

.brand-logo {
  width: 32px;
  height: 32px;
  border-radius: 6px;
}

.brand-name {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  background: linear-gradient(135deg, #38bdf8 0%, #818cf8 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.brand-subtitle {
  font-size: 11px;
  color: var(--text-muted, #8b92a5);
}

.sidebar-nav {
  display: flex;
  flex-direction: column;
  gap: 6px;
  flex: 1;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  background: none;
  border: 1px solid transparent;
  color: var(--text-muted, #8b92a5);
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
}

.nav-item:hover {
  background: var(--bg-surface-elevated, #262a34);
  color: var(--text-primary, #f1f5f9);
}

.nav-item.active {
  background: rgba(2, 132, 199, 0.15);
  border-color: rgba(2, 132, 199, 0.3);
  color: #38bdf8;
}

.nav-icon {
  font-size: 16px;
}

.sidebar-footer {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 16px;
  border-top: 1px solid var(--border-color, #2c303c);
}

.btn-sidebar-link {
  background: var(--bg-surface-elevated, #262a34);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f1f5f9);
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
  text-align: center;
  transition: all 0.15s ease;
}

.btn-sidebar-link:hover {
  background: var(--accent-color, #0284c7);
  border-color: var(--accent-color, #0284c7);
}

.save-status {
  font-size: 11px;
  color: #10b981;
  text-align: center;
}

.options-main {
  flex: 1;
  padding: 32px 48px;
  max-width: 860px;
}

.options-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--border-color, #2c303c);
}

.section-title {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: var(--text-primary, #f1f5f9);
}

.header-status {
  font-size: 13px;
  color: #10b981;
  font-weight: 500;
}

.card-section {
  background: var(--bg-surface, #1a1d24);
  border: 1px solid var(--border-color, #2c303c);
  border-radius: 10px;
  padding: 24px;
}

.section-desc {
  margin: 0 0 20px 0;
  font-size: 13px;
  color: var(--text-muted, #8b92a5);
  line-height: 1.5;
}

.form-group {
  margin-bottom: 20px;
}

.switch-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  cursor: pointer;
}

.switch-row input[type="checkbox"] {
  margin-top: 3px;
  width: 16px;
  height: 16px;
  cursor: pointer;
}

.switch-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.switch-text strong {
  font-size: 14px;
  color: var(--text-primary, #f1f5f9);
}

.switch-text small {
  font-size: 12px;
  color: var(--text-muted, #8b92a5);
}

.settings-subgroup {
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid var(--border-color, #2c303c);
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.field-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.field-row label {
  font-size: 13px;
  color: var(--text-primary, #e2e8f0);
}

.time-input,
.select-input,
.text-input {
  background: var(--bg-input, #0e1014);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f1f5f9);
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
  outline: none;
}

.text-input {
  width: 280px;
}

.flex-1 {
  flex: 1;
}

.list-input-group {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 280px;
}

.icon-input {
  width: 44px;
  text-align: center;
  font-size: 16px;
  background: var(--bg-input, #0e1014);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f1f5f9);
  padding: 8px 4px;
  border-radius: 6px;
  outline: none;
}

.action-footer {
  margin-top: 20px;
  padding-top: 16px;
  border-top: 1px solid var(--border-color, #2c303c);
  display: flex;
  align-items: center;
  gap: 12px;
}

.btn-action {
  background: var(--bg-surface-elevated, #262a34);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f1f5f9);
  padding: 8px 16px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-action:hover:not(:disabled) {
  background: var(--accent-color, #0284c7);
  border-color: var(--accent-color, #0284c7);
}

.btn-test {
  background: rgba(139, 92, 246, 0.2);
  border-color: #8b5cf6;
  color: #c4b5fd;
}

.btn-test:hover:not(:disabled) {
  background: #8b5cf6;
  color: #fff;
}

.btn-test-karakeep {
  background: rgba(2, 132, 199, 0.2);
  border-color: #0284c7;
  color: #38bdf8;
}

.btn-test-karakeep:hover:not(:disabled) {
  background: #0284c7;
  color: #fff;
}

.test-status {
  font-size: 12px;
  font-weight: 500;
}

.status-success {
  color: #10b981;
}

.status-error {
  color: #ef4444;
}

.shortcuts-table {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.shortcut-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 14px;
  background: var(--bg-surface-sub, #16181f);
  border: 1px solid var(--border-color, #2c303c);
  border-radius: 8px;
}

.shortcut-keys kbd {
  background: var(--bg-surface-elevated, #262a34);
  border: 1px solid var(--border-color, #383c48);
  color: #f1f5f9;
  padding: 3px 7px;
  border-radius: 4px;
  font-size: 12px;
  font-family: monospace;
}

.shortcut-desc {
  display: flex;
  flex-direction: column;
  text-align: right;
  gap: 2px;
}

.shortcut-desc strong {
  font-size: 13px;
  color: var(--text-primary, #f1f5f9);
}

.shortcut-desc span {
  font-size: 11px;
  color: var(--text-muted, #8b92a5);
}

.backup-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 16px;
}

.backup-card {
  background: var(--bg-surface-sub, #16181f);
  border: 1px solid var(--border-color, #2c303c);
  border-radius: 8px;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.backup-card h3 {
  margin: 0;
  font-size: 15px;
  color: var(--text-primary, #f1f5f9);
}

.backup-card p {
  margin: 0;
  font-size: 12px;
  color: var(--text-muted, #8b92a5);
  line-height: 1.4;
  flex: 1;
}

.btn-backup {
  align-self: flex-start;
  margin-top: 8px;
}

.performance-card {
  background: var(--bg-surface-sub, #16181f);
  border: 1px solid var(--border-color, #2c303c);
  border-radius: 8px;
  padding: 18px;
  margin-bottom: 16px;
}

.performance-card h3 {
  margin: 0 0 8px 0;
  font-size: 15px;
  color: var(--text-primary, #f1f5f9);
}

.performance-card p {
  margin: 0;
  font-size: 13px;
  color: var(--text-muted, #8b92a5);
  line-height: 1.5;
}

.performance-card code {
  color: #38bdf8;
  background: rgba(56, 189, 248, 0.1);
  padding: 2px 5px;
  border-radius: 4px;
}

.discard-actions {
  margin-top: 14px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.btn-discard {
  background: rgba(16, 185, 129, 0.2);
  border-color: #10b981;
  color: #34d399;
}

.btn-discard:hover:not(:disabled) {
  background: #10b981;
  color: #fff;
}
</style>
