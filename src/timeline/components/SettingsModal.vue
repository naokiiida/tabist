<script setup lang="ts">
import { onMounted, ref } from "vue";
import { getSettings, saveSettings } from "../../storage/db";
import { DEFAULT_SETTINGS, type Settings } from "../../types/session";
import { testKarakeepConnection } from "../../utils/karakeep";

const props = defineProps<{
	isOpen: boolean;
}>();

const emit = defineEmits<{
	(e: "close"): void;
	(e: "settings-updated", settings: Settings): void;
	(e: "export-json"): void;
	(e: "import-json"): void;
}>();

const settings = ref<Settings>({ ...DEFAULT_SETTINGS });
const saveStatus = ref("");
const isTestingSleep = ref(false);
const isTestingKarakeep = ref(false);
const karakeepTestResult = ref<{ success: boolean; message: string } | null>(
	null,
);

onMounted(async () => {
	settings.value = await getSettings();
});

async function handleSave() {
	const updated = await saveSettings(settings.value);
	emit("settings-updated", updated);

	// Notify service worker to update alarms
	if (typeof chrome !== "undefined" && chrome.runtime?.sendMessage) {
		chrome.runtime.sendMessage({ action: "save_window" }).catch(() => {});
	}

	saveStatus.value = "Settings saved!";
	setTimeout(() => {
		saveStatus.value = "";
	}, 2000);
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
			emit("close");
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
</script>

<template>
  <div v-if="isOpen" class="modal-backdrop" @click="emit('close')">
    <div class="modal-card" @click.stop>
      <div class="modal-header">
        <h2>Tabist Settings</h2>
        <button type="button" class="btn-close" @click="emit('close')">✕</button>
      </div>

      <div class="modal-body">
        <!-- Section 1: Daily Scheduled Sleep -->
        <div class="settings-section">
          <h3>🌙 Daily Scheduled Sleep & Fresh Window</h3>
          <p class="section-desc">
            Automatically snapshots all open tabs into a dated session while you sleep and resets your browser, so you wake up to an uncluttered fresh window every morning.
          </p>

          <div class="form-row">
            <label class="switch-label">
              <input v-model="settings.scheduledSleepEnabled" type="checkbox" @change="handleSave">
              <span>Enable daily scheduled sleep</span>
            </label>
          </div>

          <div v-if="settings.scheduledSleepEnabled" class="sub-settings">
            <div class="form-row">
              <label for="sleep-time-input">Scheduled Sleep Time:</label>
              <input
                id="sleep-time-input"
                v-model="settings.scheduledSleepTime"
                type="time"
                class="time-input"
                @change="handleSave"
              >
            </div>

            <div class="form-row">
              <label for="fresh-url-select">Fresh Window Destination:</label>
              <select
                id="fresh-url-select"
                v-model="settings.freshWindowUrl"
                class="select-input"
                @change="handleSave"
              >
                <option value="about:blank">about:blank (Minimalist Blank)</option>
                <option value="timeline">Tabist Timeline (Index Tab)</option>
                <option value="chrome://newtab">Browser Default New Tab</option>
              </select>
            </div>

            <div class="form-row">
              <label class="switch-label">
                <input v-model="settings.includePinnedTabs" type="checkbox" @change="handleSave">
                <span>Include & close pinned tabs</span>
              </label>
            </div>

            <div class="form-row action-row">
              <button
                type="button"
                class="btn-test"
                :disabled="isTestingSleep"
                @click="handleTestSleep"
              >
                {{ isTestingSleep ? "Archiving..." : "⚡ Test Sleep Routine Now" }}
              </button>
            </div>
          </div>
        </div>

        <!-- Section 2: Karakeep (Hoarder) Self-Hosted Sync -->
        <div class="settings-section">
          <h3>📦 Karakeep (Hoarder) Self-Hosted Sync</h3>
          <p class="section-desc">
            Optionally sync session tabs directly to your self-hosted Karakeep instance via its REST API.
          </p>

          <div class="form-row">
            <label class="switch-label">
              <input v-model="settings.karakeepEnabled" type="checkbox" @change="handleSave">
              <span>Enable Karakeep Sync</span>
            </label>
          </div>

          <div v-if="settings.karakeepEnabled" class="sub-settings">
            <div class="form-row">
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

            <div class="form-row">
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

            <div class="form-row">
              <label for="karakeep-list-input">Root List (Icon & Name):</label>
              <div class="list-input-group">
                <input
                  id="karakeep-icon-input"
                  v-model="settings.karakeepListIcon"
                  type="text"
                  placeholder="📁"
                  class="icon-input"
                  title="List emoji icon"
                  maxlength="4"
                  @change="handleSave"
                >
                <input
                  id="karakeep-list-input"
                  v-model="settings.karakeepListName"
                  type="text"
                  placeholder="tabist"
                  class="text-input"
                  @change="handleSave"
                >
              </div>
            </div>

            <div class="form-row">
              <label class="switch-label">
                <input
                  v-model="settings.karakeepNestExplicitlyNamed"
                  type="checkbox"
                  @change="handleSave"
                >
                <span>Nest explicitly named sessions as sub-lists</span>
              </label>
            </div>

            <div class="form-row">
              <label class="switch-label">
                <input
                  v-model="settings.karakeepNestPinned"
                  type="checkbox"
                  @change="handleSave"
                >
                <span>Nest pinned sessions or pinned tabs as sub-lists</span>
              </label>
            </div>

            <div class="form-row">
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
            <p class="field-hint">
              Tags assigned within Tabist are always synced automatically. Bookmarks are organized under the "{{ settings.karakeepListName || 'tabist' }}" list.
            </p>

            <div class="action-row karakeep-action-row">
              <button
                type="button"
                class="btn-test btn-test-karakeep"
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
        </div>

        <!-- Section 3: Data & Backup -->
        <div class="settings-section">
          <h3>💾 Data & Portability</h3>
          <p class="section-desc">Export or restore all your saved sessions in clean JSON format.</p>
          <div class="data-actions">
            <button type="button" class="btn-data" @click="emit('export-json')">
              📥 Export All as JSON
            </button>
            <button type="button" class="btn-data" @click="emit('import-json')">
              📤 Import Sessions JSON
            </button>
          </div>
        </div>
      </div>

      <div class="modal-footer">
        <span v-if="saveStatus" class="save-status">✓ {{ saveStatus }}</span>
        <button type="button" class="btn-primary" @click="emit('close')">Done</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 999;
  backdrop-filter: blur(4px);
}

.modal-card {
  background: var(--bg-surface, #1e2128);
  border: 1px solid var(--border-color, #383c48);
  border-radius: 12px;
  width: 90%;
  max-width: 580px;
  max-height: 85vh;
  display: flex;
  flex-direction: column;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.5);
  animation: modalScale 0.2s cubic-bezier(0.16, 1, 0.3, 1);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-color, #2d313d);
}

.modal-header h2 {
  margin: 0;
  font-size: 18px;
  color: var(--text-primary, #f1f5f9);
}

.btn-close {
  background: none;
  border: none;
  color: var(--text-muted, #7e869b);
  font-size: 16px;
  cursor: pointer;
  padding: 4px;
}

.btn-close:hover {
  color: #fff;
}

.modal-body {
  padding: 20px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.settings-section {
  background: var(--bg-surface-sub, #181a20);
  border: 1px solid var(--border-color, #2a2e38);
  border-radius: 8px;
  padding: 16px;
}

.settings-section h3 {
  margin: 0 0 6px 0;
  font-size: 14px;
  color: var(--text-primary, #f1f5f9);
}

.section-desc {
  margin: 0 0 14px 0;
  font-size: 12px;
  color: var(--text-muted, #8b92a5);
  line-height: 1.4;
}

.form-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
  font-size: 13px;
  color: var(--text-primary, #e2e8f0);
}

.switch-label {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
}

.sub-settings {
  margin-top: 10px;
  padding-left: 8px;
  border-left: 2px solid var(--border-color, #333845);
}

.time-input,
.select-input,
.text-input {
  background: var(--bg-input, #101217);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f1f5f9);
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 13px;
  outline: none;
}

.text-input {
  width: 240px;
}

.list-input-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.icon-input {
  width: 44px;
  text-align: center;
  font-size: 16px;
  background: var(--bg-input, #101217);
  border: 1px solid var(--border-color, #383c48);
  color: var(--text-primary, #f1f5f9);
  padding: 6px 4px;
  border-radius: 6px;
  outline: none;
}

.action-row {
  margin-top: 12px;
}

.btn-test {
  background: rgba(139, 92, 246, 0.2);
  border: 1px solid #8b5cf6;
  color: #c4b5fd;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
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

.field-hint {
  font-size: 11px;
  color: var(--text-muted, #717684);
  margin-top: 4px;
  margin-bottom: 8px;
  line-height: 1.4;
}

.karakeep-action-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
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

.data-actions {
  display: flex;
  gap: 10px;
}

.btn-data {
  background: var(--bg-surface-elevated, #2a2d36);
  border: 1px solid var(--border-color, #3d424f);
  color: var(--text-primary, #f0f2f5);
  padding: 8px 14px;
  border-radius: 6px;
  font-size: 12px;
  cursor: pointer;
}

.btn-data:hover {
  background: var(--bg-surface-hover, #373b47);
}

.modal-footer {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 12px;
  padding: 12px 20px;
  border-top: 1px solid var(--border-color, #2d313d);
}

.save-status {
  color: #10b981;
  font-size: 13px;
  font-weight: 500;
}

.btn-primary {
  background: #0284c7;
  border: none;
  color: #fff;
  padding: 8px 18px;
  border-radius: 6px;
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
}

.btn-primary:hover {
  background: #0369a1;
}

@keyframes modalScale {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}
</style>
