<script setup lang="ts">
import {
	CalendarDays,
	Check,
	Moon,
	PanelRight,
	Save,
	Settings as SettingsIcon,
	Zap,
} from "@lucide/vue";
import { onMounted, ref } from "vue";
import { useTheme } from "../composables/useTheme";
import { getSessions } from "../storage/db";

useTheme();

const sessionCount = ref<number | null>(null);
const tabCount = ref(0);
const statusMessage = ref("");
const hint = ref("");
const currentWindowId = ref<number | null>(null);

onMounted(async () => {
	try {
		const win = await chrome.windows.getCurrent();
		if (win?.id) {
			currentWindowId.value = win.id;
		}
	} catch {
		// Ignore if getCurrent window unavailable in context
	}

	try {
		const sessions = await getSessions();
		sessionCount.value = sessions.length;
		tabCount.value = sessions.reduce((acc, s) => acc + s.tabs.length, 0);
	} catch (err) {
		console.error("Failed to load sessions:", err);
		hint.value = "Couldn't load saved sessions";
	}
});

function handleSaveWindow() {
	chrome.runtime.sendMessage({ action: "save_window" }).then((res) => {
		if (res?.success) {
			statusMessage.value = "Window saved!";
			setTimeout(() => window.close(), 800);
		}
	});
}

function handleSleepWindow() {
	chrome.runtime.sendMessage({ action: "sleep_window" }).then((res) => {
		if (res?.success) {
			statusMessage.value = "Window archived (sleeping)!";
			setTimeout(() => window.close(), 800);
		}
	});
}

function handleDiscardTabs() {
	chrome.runtime.sendMessage({ action: "discard_tabs" }).then((res) => {
		statusMessage.value = `Reclaimed ${res?.count ?? 0} inactive tab(s)!`;
		setTimeout(() => window.close(), 1000);
	});
}

async function handleOpenSidePanel() {
	const winId =
		currentWindowId.value ??
		(await chrome.windows.getCurrent().catch(() => null))?.id;

	if (chrome.sidePanel?.open && typeof winId === "number") {
		try {
			await chrome.sidePanel.open({ windowId: winId });
			window.close();
			return;
		} catch (err) {
			console.warn("[Tabist] Direct sidePanel.open from popup failed:", err);
		}
	}

	chrome.runtime
		.sendMessage({ action: "open_side_panel", windowId: winId ?? undefined })
		.finally(() => window.close());
}

function handleOpenTimeline() {
	chrome.runtime
		.sendMessage({ action: "open_timeline" })
		.finally(() => window.close());
}

function handleOpenOptions() {
	if (chrome.runtime?.openOptionsPage) {
		chrome.runtime.openOptionsPage().finally(() => window.close());
	} else {
		chrome.runtime
			.sendMessage({ action: "open_options" })
			.finally(() => window.close());
	}
}
</script>

<template>
  <div class="popup-container">
    <div class="popup-header">
      <div class="brand">
        <img src="/icons/icon-48.png" class="brand-logo" alt="">
        <span class="brand-name">Tabist</span>
      </div>
      <div class="header-right-tools">
        <div class="stats-pill">
          {{ sessionCount ?? "–" }} sessions
        </div>
        <button
          type="button"
          class="btn-gear"
          title="Settings (Dedicated Tab)"
          @click="handleOpenOptions"
        >
          <SettingsIcon :size="14" />
        </button>
      </div>
    </div>

    <div v-if="statusMessage" class="status-banner">
      <Check :size="13" class="status-icon" />
      <span>{{ statusMessage }}</span>
    </div>

    <div class="popup-actions">
      <button type="button" class="action-btn btn-save" @mouseenter="hint = 'Keep these tabs as a session'" @mouseleave="hint = ''" @focus="hint = 'Keep these tabs as a session'" @blur="hint = ''" @click="handleSaveWindow">
        <span class="btn-icon">
          <Save :size="16" />
        </span>
        <div class="btn-text">
          <div class="btn-title">Save window</div>
          <div class="btn-desc sr-only">Keep these tabs as a session</div>
        </div>
        <span class="shortcut-badge">⌥⇧S</span>
      </button>

      <button type="button" class="action-btn btn-sleep" @mouseenter="hint = 'Save, close these tabs, start fresh'" @mouseleave="hint = ''" @focus="hint = 'Save, close these tabs, start fresh'" @blur="hint = ''" @click="handleSleepWindow">
        <span class="btn-icon">
          <Moon :size="16" />
        </span>
        <div class="btn-text">
          <div class="btn-title">Sleep window</div>
          <div class="btn-desc sr-only">Save, close these tabs, start fresh</div>
        </div>
        <span class="shortcut-badge">⌥⇧Z</span>
      </button>

      <button type="button" class="action-btn btn-discard" @mouseenter="hint = 'Unload background tabs without closing them'" @mouseleave="hint = ''" @focus="hint = 'Unload background tabs without closing them'" @blur="hint = ''" @click="handleDiscardTabs">
        <span class="btn-icon">
          <Zap :size="16" />
        </span>
        <div class="btn-text">
          <div class="btn-title">Free memory</div>
          <div class="btn-desc sr-only">Unload background tabs without closing them</div>
        </div>
      </button>

      <button type="button" class="action-btn btn-sidepanel" @mouseenter="hint = 'Your sessions beside the page'" @mouseleave="hint = ''" @focus="hint = 'Your sessions beside the page'" @blur="hint = ''" @click="handleOpenSidePanel">
        <span class="btn-icon">
          <PanelRight :size="16" />
        </span>
        <div class="btn-text">
          <div class="btn-title">Side panel</div>
          <div class="btn-desc sr-only">Your sessions beside the page</div>
        </div>
        <span class="shortcut-badge">⌥⇧P</span>
      </button>

      <button type="button" class="action-btn btn-timeline" @mouseenter="hint = 'Browse, search and restore sessions'" @mouseleave="hint = ''" @focus="hint = 'Browse, search and restore sessions'" @blur="hint = ''" @click="handleOpenTimeline">
        <span class="btn-icon">
          <CalendarDays :size="16" />
        </span>
        <div class="btn-text">
          <div class="btn-title">Timeline</div>
          <div class="btn-desc sr-only">Browse, search and restore sessions</div>
        </div>
        <span class="shortcut-badge">⌥⇧O</span>
      </button>
    </div>

    <!-- Descriptions of the hovered / focused action, without moving the list -->
    <div class="popup-footer" :class="{ 'is-hint': hint }" aria-hidden="true">
      <span>{{ hint || `${tabCount} tabs saved` }}</span>
    </div>
  </div>
</template>

<style>
@import "../styles/theme.css";

body {
  margin: 0;
  padding: 0;
  width: 320px;
  background: var(--bg-app);
  color: var(--text-primary);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
</style>

<style scoped>
.popup-container {
  display: flex;
  flex-direction: column;
  background: var(--bg-app);
  overflow: hidden;
}

.popup-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px;
  background: var(--bg-sidebar);
  border-bottom: 1px solid var(--border-color);
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.brand-logo {
  width: 20px;
  height: 20px;
}

.brand-name {
  font-weight: 700;
  font-size: 14px;
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.header-right-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stats-pill {
  font-size: 11px;
  color: var(--text-muted);
  background: var(--bg-surface-elevated);
  padding: 2px 7px;
  border-radius: 10px;
  font-weight: 500;
  border: 1px solid var(--border-subtle);
}

.btn-gear {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  border-radius: 4px;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.15s ease;
}

.btn-gear:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.status-banner {
  background: var(--bg-active-pill);
  color: var(--accent);
  padding: 6px 14px;
  font-size: 11px;
  font-weight: 500;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  gap: 6px;
}

.popup-actions {
  display: flex;
  flex-direction: column;
  padding: 8px;
  gap: 4px;
}

.action-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 6px;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
  color: var(--text-primary);
  position: relative;
}

.action-btn:hover {
  background: var(--bg-surface-hover);
}

.btn-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 6px;
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  flex-shrink: 0;
}

.action-btn:hover .btn-icon {
  background: var(--bg-active-pill);
  color: var(--accent);
}

.btn-save:hover .btn-icon { color: var(--accent); }
.btn-sleep:hover .btn-icon { color: #c084fc; }
.btn-discard:hover .btn-icon { color: #34d399; }

.btn-text {
  flex: 1;
  min-width: 0;
}

.btn-title {
  font-size: 12px;
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.2;
}


.shortcut-badge {
  font-size: 10px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  padding: 2px 0;
  border-radius: 3px;
  font-family: inherit;
}

.popup-footer {
  min-height: 32px;
  padding: 8px 14px;
  background: var(--bg-sidebar);
  font-size: 11px;
  color: var(--text-muted);
  text-align: center;
}

.popup-footer.is-hint {
  color: var(--text-secondary);
}
</style>
