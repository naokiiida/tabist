<script setup lang="ts">
import { Check, Settings as SettingsIcon, TriangleAlert } from "@lucide/vue";
import { computed, onMounted, ref, shallowRef } from "vue";
import { POPUP_ACTIONS } from "../commands/meta";
import {
	openShortcutSettings,
	useCommandShortcuts,
} from "../composables/useCommandShortcuts";
import { initTheme } from "../composables/useTheme";
import { t, tn } from "../i18n";
import { getSessions } from "../storage/db";
import KbdHint from "../ui/KbdHint.vue";
import TabistWordmark from "../ui/TabistWordmark.vue";
import { describeWriteError } from "../utils/errors";
import { openSettings, type ResponseFor, sendAction } from "../utils/runtime";

initTheme();

// The user's own shortcuts; no badge until they are read, so a manifest
// default never flashes in place of a changed or removed one
const { command } = useCommandShortcuts();

// Commands that run the same action. The browser may not list
// `_execute_side_panel` (Chromium 157 doesn't); Tabist's own
// `toggle_side_panel` opens the panel too
const ALTERNATES: Readonly<Record<string, readonly string[]>> = {
	_execute_side_panel: ["toggle_side_panel"],
};

/**
 * Per action id, the shortcut its badge shows: the first of its commands
 * with one, else "" (unassigned: a "Set shortcut" link), or undefined when
 * the browser lists none of its commands (nothing shown).
 */
const badges = computed(() => {
	const out = new Map<string, string | undefined>();
	for (const a of POPUP_ACTIONS) {
		if (!a.chromeCommand) continue;
		const listed = [a.chromeCommand, ...(ALTERNATES[a.chromeCommand] ?? [])]
			.map(command)
			.filter((c) => c !== undefined);
		out.set(
			a.id,
			listed.length
				? (listed.find((c) => c.shortcut) ?? listed[0]).shortcut
				: undefined,
		);
	}
	return out;
});

const sessionCount = ref<number | null>(null);
const tabCount = ref(0);
const statusMessage = ref("");
const statusFailed = shallowRef(false);
const currentWindowId = ref<number | null>(null);

// The footer shows the hovered / focused action's description. A load error
// shows there until the first hover or focus leaves an action, then the tab
// count.
const hoveredId = shallowRef<string | null>(null);
const loadHint = shallowRef("");

const hint = computed(() => {
	const id = hoveredId.value;
	if (id) return POPUP_ACTIONS.find((a) => a.id === id)?.description ?? "";
	return loadHint.value;
});

function showHint(id: string) {
	hoveredId.value = id;
}

function hideHint() {
	hoveredId.value = null;
	loadHint.value = "";
}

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
		loadHint.value = t("popup_loadError");
	}
});

/** Shows why a window was not saved; the popup stays open to be read */
function showFailure(err: unknown) {
	statusFailed.value = true;
	statusMessage.value = describeWriteError(err);
}

/** Reports a save or sleep reply; the popup closes once it worked. */
function reportSaved(
	res: ResponseFor<"save_window" | "sleep_window"> | undefined,
	done: string,
) {
	if (res?.success) {
		statusFailed.value = false;
		statusMessage.value = done;
		setTimeout(() => window.close(), 800);
	} else if (res?.error) {
		showFailure(res.error);
	}
}

function handleSaveWindow() {
	sendAction({ action: "save_window" }).then(
		(res) => reportSaved(res, t("popup_windowSaved")),
		showFailure,
	);
}

function handleSleepWindow() {
	sendAction({ action: "sleep_window" }).then(
		(res) => reportSaved(res, t("common_windowArchived")),
		showFailure,
	);
}

function handleDiscardTabs() {
	sendAction({ action: "discard_tabs" }).then((res) => {
		statusFailed.value = false;
		statusMessage.value = tn("popup_reclaimed", res?.count ?? 0);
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

	sendAction({
		action: "open_side_panel",
		windowId: winId ?? undefined,
	}).finally(() => window.close());
}

function handleOpenTimeline() {
	sendAction({ action: "open_timeline" }).finally(() => window.close());
}

function handleOpenOptions() {
	openSettings().finally(() => window.close());
}

function handleSetShortcut() {
	openShortcutSettings().finally(() => window.close());
}

// What each POPUP_ACTIONS button does, by command id
const ACTION_HANDLERS: Readonly<Record<string, () => void>> = {
	save_window: handleSaveWindow,
	sleep_window: handleSleepWindow,
	discard_tabs: handleDiscardTabs,
	open_side_panel: handleOpenSidePanel,
	open_timeline: handleOpenTimeline,
};

function runAction(id: string) {
	ACTION_HANDLERS[id]?.();
}
</script>

<template>
  <div class="popup-container">
    <div class="popup-header">
      <div class="brand">
        <img src="/icons/tabist-mark.svg" class="brand-logo" alt="">
        <span class="brand-name"><TabistWordmark /></span>
      </div>
      <div class="header-right-tools">
        <div class="stats-pill">
          {{
            sessionCount === null
              ? t("popup_sessionsUnknown")
              : tn("common_sessions", sessionCount)
          }}
        </div>
        <button
          type="button"
          class="btn-gear"
          :title="t('popup_settingsTitle')"
          @click="handleOpenOptions"
        >
          <SettingsIcon :size="14" />
        </button>
      </div>
    </div>

    <div
      v-if="statusMessage"
      class="status-banner"
      :class="{ 'is-error': statusFailed }"
      :role="statusFailed ? 'alert' : undefined"
    >
      <TriangleAlert v-if="statusFailed" :size="13" class="status-icon" />
      <Check v-else :size="13" class="status-icon" />
      <span>{{ statusMessage }}</span>
    </div>

    <div class="popup-actions">
      <div v-for="a in POPUP_ACTIONS" :key="a.id" class="action-row">
        <button
          type="button"
          class="action-btn"
          :class="a.className"
          @mouseenter="showHint(a.id)"
          @mouseleave="hideHint"
          @focus="showHint(a.id)"
          @blur="hideHint"
          @click="runAction(a.id)"
        >
          <span class="btn-icon">
            <component :is="a.icon" :size="16" />
          </span>
          <div class="btn-text">
            <div class="btn-title">{{ a.title }}</div>
            <div class="btn-desc sr-only">{{ a.description }}</div>
          </div>
          <KbdHint
            v-if="badges.get(a.id)"
            as="span"
            class="shortcut-badge"
            :shortcut="badges.get(a.id) ?? ''"
          />
        </button>
        <!-- Beside the action button, not inside it: no nested controls -->
        <button
          v-if="badges.get(a.id) === ''"
          type="button"
          class="shortcut-set-link"
          :aria-label="t('popup_setShortcutFor', a.title)"
          @click="handleSetShortcut"
        >
          {{ t("popup_setShortcut") }}
        </button>
      </div>
    </div>

    <!-- Descriptions of the hovered / focused action, without moving the list -->
    <div class="popup-footer" :class="{ 'is-hint': hint }" aria-hidden="true">
      <span>{{ hint || tn("popup_tabsSaved", tabCount) }}</span>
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
  font-family: var(--font-sans);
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
  /* Holds the wordmark; its font sets the wordmark's height (ex) */
  display: flex;
  font-weight: 700;
  font-size: var(--text-lg);
  color: var(--text-primary);
  letter-spacing: -0.01em;
}

.header-right-tools {
  display: flex;
  align-items: center;
  gap: 8px;
}

.stats-pill {
  font-size: var(--text-xs);
  color: var(--text-muted);
  background: var(--bg-surface-elevated);
  padding: 2px 7px;
  border-radius: var(--radius-lg);
  font-weight: 500;
  border: 1px solid var(--border-subtle);
}

.btn-gear {
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  border-radius: var(--radius-sm);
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
  color: var(--accent-text);
  padding: 6px 14px;
  font-size: var(--text-xs);
  font-weight: 500;
  border-bottom: 1px solid var(--border-subtle);
  display: flex;
  align-items: center;
  gap: 6px;
}

.status-banner.is-error {
  background: var(--danger-bg);
  color: var(--danger);
}

.popup-actions {
  display: flex;
  flex-direction: column;
  padding: 8px;
  gap: 4px;
}

/* Places the "Set shortcut" link where the action's badge would be */
.action-row {
  position: relative;
  display: flex;
  flex-direction: column;
}

.action-btn {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  background: transparent;
  border: 1px solid transparent;
  border-radius: var(--radius-md);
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
  border-radius: var(--radius-md);
  background: var(--bg-surface-elevated);
  color: var(--text-secondary);
  flex-shrink: 0;
}

.action-btn:hover .btn-icon {
  background: var(--bg-active-pill);
  color: var(--accent-text);
}

.btn-save:hover .btn-icon { color: var(--accent-text); }
.btn-sleep:hover .btn-icon { color: var(--action-sleep); }
.btn-discard:hover .btn-icon { color: var(--action-discard); }

.btn-text {
  flex: 1;
  min-width: 0;
}

.btn-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-primary);
  line-height: 1.2;
}


.shortcut-badge {
  font-size: var(--text-2xs);
  color: var(--text-muted);
  background: transparent;
  border: none;
  padding: 2px 0;
  border-radius: var(--radius-sm);
  font-family: inherit;
}

.shortcut-set-link {
  position: absolute;
  top: 50%;
  right: 10px;
  transform: translateY(-50%);
  background: transparent;
  border: none;
  padding: 2px 0;
  font: inherit;
  font-size: var(--text-2xs);
  color: var(--accent-text);
  cursor: pointer;
  text-decoration: underline;
}

.popup-footer {
  min-height: 32px;
  padding: 8px 14px;
  background: var(--bg-sidebar);
  font-size: var(--text-xs);
  color: var(--text-muted);
  text-align: center;
}

.popup-footer.is-hint {
  color: var(--text-secondary);
}
</style>
