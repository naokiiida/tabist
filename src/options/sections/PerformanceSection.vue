<script setup lang="ts">
import { Layers, Pin, Zap } from "@lucide/vue";
import { shallowRef } from "vue";
import { useFlashMessage } from "../../composables/useFlashMessage";
import { sendAction } from "../../utils/runtime";
import StatusText from "../components/StatusText.vue";

const { message: pinStatus, show: showPinStatus } = useFlashMessage(3500);
const {
	message: discardResult,
	show: showDiscardResult,
	clear: clearDiscardResult,
} = useFlashMessage(3000);
const isDiscarding = shallowRef(false);

function handleDiscardInactiveTabs() {
	isDiscarding.value = true;
	clearDiscardResult();
	if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage) {
		isDiscarding.value = false;
		return;
	}
	// A failed request reports 0 tabs, as the callback form did
	void sendAction({ action: "discard_tabs" })
		.catch(() => undefined)
		.then((res) => {
			isDiscarding.value = false;
			showDiscardResult(
				`Reclaimed memory from ${res?.count ?? 0} inactive tab(s)!`,
			);
		});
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

		showPinStatus("Tabist Timeline pinned as your permanent index tab!");
	} catch (err) {
		console.error("Failed to pin index tab:", err);
	}
}
</script>

<template>
  <section class="card-section">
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
        <StatusText v-if="pinStatus" ok>
          {{ pinStatus }}
        </StatusText>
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
        <StatusText v-if="discardResult" ok>
          {{ discardResult }}
        </StatusText>
      </div>
    </div>

    <div class="performance-card">
      <h3><Layers :size="15" /> Native Tab Groups Support</h3>
      <p>
        Tabist automatically detects colored, titled tab groups when saving your window. When you restore a session, Chromium tab groups are reconstructed with their native colors, titles, and collapsed states.
      </p>
    </div>
  </section>
</template>

<style scoped>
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

/*
 * Scoping raises these rules to the specificity of the page-wide
 * `.btn-action:hover`; the hover border keeps the colour that rule gave it.
 */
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
  border-color: var(--border-hover);
  color: var(--on-accent);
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
</style>
