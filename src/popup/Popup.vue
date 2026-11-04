<script setup lang="ts">
import { onMounted, ref } from "vue";
import { getSessions } from "../storage/db";

const sessionCount = ref(0);
const tabCount = ref(0);
const statusMessage = ref("");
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

	const sessions = await getSessions();
	sessionCount.value = sessions.length;
	tabCount.value = sessions.reduce((acc, s) => acc + s.tabs.length, 0);
});

function handleSaveWindow() {
	chrome.runtime.sendMessage({ action: "save_window" }, (res) => {
		if (res?.success) {
			statusMessage.value = "Window saved!";
			setTimeout(() => window.close(), 800);
		}
	});
}

function handleSleepWindow() {
	chrome.runtime.sendMessage({ action: "sleep_window" }, (res) => {
		if (res?.success) {
			statusMessage.value = "Window archived (sleeping)!";
			setTimeout(() => window.close(), 800);
		}
	});
}

function handleDiscardTabs() {
	chrome.runtime.sendMessage({ action: "discard_tabs" }, (res) => {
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

	chrome.runtime.sendMessage(
		{ action: "open_side_panel", windowId: winId ?? undefined },
		() => {
			window.close();
		},
	);
}

function handleOpenTimeline() {
	chrome.runtime.sendMessage({ action: "open_timeline" }, () => {
		window.close();
	});
}

function handleOpenOptions() {
	if (chrome.runtime?.openOptionsPage) {
		chrome.runtime.openOptionsPage(() => window.close());
	} else {
		chrome.runtime.sendMessage({ action: "open_options" }, () =>
			window.close(),
		);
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
          {{ sessionCount }} sessions
        </div>
        <button
          type="button"
          class="btn-gear"
          title="Settings (Dedicated Tab)"
          @click="handleOpenOptions"
        >
          ⚙️
        </button>
      </div>
    </div>

    <div v-if="statusMessage" class="status-banner">
      ✓ {{ statusMessage }}
    </div>

    <div class="popup-actions">
      <button type="button" class="action-btn btn-save" @click="handleSaveWindow">
        <span class="btn-icon">💾</span>
        <div class="btn-text">
          <div class="btn-title">Save Active Window</div>
          <div class="btn-desc">Snapshot current tabs into timeline</div>
        </div>
        <span class="shortcut-badge">⌥⇧S</span>
      </button>

      <button type="button" class="action-btn btn-sleep" @click="handleSleepWindow">
        <span class="btn-icon">🌙</span>
        <div class="btn-text">
          <div class="btn-title">Sleep Window</div>
          <div class="btn-desc">Archive tabs & open fresh window</div>
        </div>
        <span class="shortcut-badge">⌥⇧Z</span>
      </button>

      <button type="button" class="action-btn btn-discard" @click="handleDiscardTabs">
        <span class="btn-icon">⚡</span>
        <div class="btn-text">
          <div class="btn-title">Discard Inactive Tabs</div>
          <div class="btn-desc">Reclaim RAM without closing tabs</div>
        </div>
      </button>

      <button type="button" class="action-btn btn-sidepanel" @click="handleOpenSidePanel">
        <span class="btn-icon">📌</span>
        <div class="btn-text">
          <div class="btn-title">Open Side Panel</div>
          <div class="btn-desc">Companion dock beside active tab</div>
        </div>
        <span class="shortcut-badge">⌥⇧P</span>
      </button>

      <button type="button" class="action-btn btn-timeline" @click="handleOpenTimeline">
        <span class="btn-icon">🗂️</span>
        <div class="btn-text">
          <div class="btn-title">Open Timeline</div>
          <div class="btn-desc">Browse, export & restore sessions</div>
        </div>
        <span class="shortcut-badge">⌥⇧O</span>
      </button>
    </div>

    <div class="popup-footer">
      <span>{{ tabCount }} total tabs stored safely</span>
    </div>
  </div>
</template>

<style>
body {
  margin: 0;
  padding: 0;
  width: 320px;
  background: #14171d;
  color: #f1f5f9;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
}
</style>

<style scoped>
.popup-container {
  padding: 14px;
}

.popup-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12px;
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
}

.brand-logo {
  width: 22px;
  height: 22px;
  border-radius: 4px;
}

.brand-name {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: -0.2px;
  background: linear-gradient(135deg, #38bdf8 0%, #818cf8 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.header-right-tools {
  display: flex;
  align-items: center;
  gap: 6px;
}

.stats-pill {
  font-size: 11px;
  color: #8b92a5;
  background: #1d212b;
  padding: 2px 8px;
  border-radius: 10px;
  border: 1px solid #2d3342;
}

.btn-gear {
  background: none;
  border: 1px solid #2d3342;
  color: #8b92a5;
  padding: 2px 6px;
  border-radius: 6px;
  cursor: pointer;
  font-size: 11px;
}

.btn-gear:hover {
  background: #272d3a;
  color: #f1f5f9;
}

.status-banner {
  background: #10b981;
  color: #fff;
  padding: 6px 10px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 500;
  margin-bottom: 10px;
  text-align: center;
  animation: fadeIn 0.15s ease;
}

.popup-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.action-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #1e222b;
  border: 1px solid #2d3342;
  border-radius: 8px;
  padding: 10px;
  cursor: pointer;
  text-align: left;
  transition: all 0.15s ease;
}

.action-btn:hover {
  background: #272d3a;
  border-color: #3b82f6;
}

.btn-discard:hover {
  border-color: #10b981;
}

.btn-sidepanel:hover {
  border-color: #8b5cf6;
}

.btn-icon {
  font-size: 18px;
  flex-shrink: 0;
}

.btn-text {
  flex: 1;
}

.btn-title {
  font-size: 13px;
  font-weight: 600;
  color: #f1f5f9;
}

.btn-desc {
  font-size: 11px;
  color: #8b92a5;
  margin-top: 1px;
}

.shortcut-badge {
  font-size: 10px;
  background: #14171d;
  color: #94a3b8;
  border: 1px solid #2d3342;
  padding: 2px 6px;
  border-radius: 4px;
}

.popup-footer {
  margin-top: 12px;
  text-align: center;
  font-size: 11px;
  color: #64748b;
  border-top: 1px solid #242936;
  padding-top: 8px;
}
</style>
