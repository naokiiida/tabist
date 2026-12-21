<script setup lang="ts">
import { Layers, Pin, Zap } from "@lucide/vue";
import { shallowRef } from "vue";
import { useFlashMessage } from "../../composables/useFlashMessage";
import { t, tn } from "../../i18n";
import { sendAction } from "../../utils/runtime";
import StatusText from "../components/StatusText.vue";

// The description with its API names in <code>: odd parts are the names
const CODE = "\u001f";
const DESC_PARTS = t(
	"options_perf_desc",
	`${CODE}chrome.tabs.discard${CODE}`,
	`${CODE}chrome.tabGroups${CODE}`,
).split(CODE);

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
			showDiscardResult(tn("options_perf_reclaimed", res?.count ?? 0));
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

		showPinStatus(t("options_perf_pinned"));
	} catch (err) {
		console.error("Failed to pin index tab:", err);
	}
}
</script>

<template>
  <section class="card-section">
    <p class="section-desc">
      <template v-for="(part, i) in DESC_PARTS" :key="i">
        <code v-if="i % 2">{{ part }}</code><template v-else>{{ part }}</template>
      </template>
    </p>

    <div class="performance-card">
      <h3><Pin :size="15" /> {{ t("options_perf_pinTitle") }}</h3>
      <p>
        {{ t("options_perf_pinDesc") }}
      </p>
      <div class="tab-action-row">
        <button
          type="button"
          class="btn-action btn-pin-index"
          @click="handlePinIndexTab"
        >
          <Pin :size="14" />
          <span>{{ t("options_perf_pinButton") }}</span>
        </button>
        <StatusText v-if="pinStatus" ok>
          {{ pinStatus }}
        </StatusText>
      </div>
      <div class="info-callout">
        <Pin :size="14" class="callout-icon" />
        <span>{{ t("options_perf_pinCallout") }}</span>
      </div>
    </div>

    <div class="performance-card">
      <h3><Zap :size="15" /> {{ t("options_perf_discardTitle") }}</h3>
      <p>
        {{ t("options_perf_discardDesc") }}
      </p>
      <div class="discard-actions">
        <button
          type="button"
          class="btn-action btn-discard"
          :disabled="isDiscarding"
          @click="handleDiscardInactiveTabs"
        >
          <Zap :size="14" />
          <span>{{ isDiscarding ? t("options_perf_reclaiming") : t("options_perf_discardNow") }}</span>
        </button>
        <StatusText v-if="discardResult" ok>
          {{ discardResult }}
        </StatusText>
      </div>
    </div>

    <div class="performance-card">
      <h3><Layers :size="15" /> {{ t("options_perf_groupsTitle") }}</h3>
      <p>
        {{ t("options_perf_groupsDesc") }}
      </p>
    </div>
  </section>
</template>

<style scoped>
.performance-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.performance-card h3 {
  font-size: var(--text-lg);
  margin: 0;
  color: var(--text-primary);
}

.performance-card p {
  font-size: var(--text-sm);
  color: var(--text-muted);
  line-height: 1.5;
  margin: 0;
}

.performance-card code {
  background: var(--bg-surface-elevated);
  padding: 2px 5px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  color: var(--accent-text);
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
  border-color: var(--accent-text);
  color: var(--accent-text);
}

.btn-pin-index:hover:not(:disabled) {
  background: var(--accent-strong);
  border-color: var(--border-hover);
  color: var(--on-accent);
}

.info-callout {
  margin-top: 12px;
  padding: 10px 14px;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-subtle);
  border-left: 3px solid var(--accent);
  border-radius: var(--radius-md);
  font-size: var(--text-sm);
  line-height: 1.5;
  color: var(--text-secondary);
  display: flex;
  align-items: flex-start;
  gap: 8px;
}

.callout-icon {
  flex-shrink: 0;
  margin-top: 2px;
  color: var(--accent-text);
}
</style>
