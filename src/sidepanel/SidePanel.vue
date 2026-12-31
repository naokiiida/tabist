<script lang="ts">
import { uiLocale } from "../i18n";

// One formatter per module, not per panel instance, for every card's date
// ("Dec 6" in en-US)
const CARD_DATE = new Intl.DateTimeFormat(uiLocale(), {
	month: "short",
	day: "numeric",
});
</script>

<script setup lang="ts">
import {
	CalendarDays,
	Check,
	ChevronDown,
	ChevronRight,
	ExternalLink,
	Globe,
	Moon,
	Pin,
	Trash2,
	TriangleAlert,
} from "@lucide/vue";
import { computed, onMounted, onUnmounted, ref, shallowRef } from "vue";
import { useFlashMessage } from "../composables/useFlashMessage";
import { initTheme } from "../composables/useTheme";
import { t, tn } from "../i18n";
import { deleteSession, followSessions } from "../storage/db";
import type { Session } from "../types/session";
import { describeWriteError } from "../utils/errors";
import { getFaviconUrl } from "../utils/favicon";
import {
	openSettings,
	type ResponseFor,
	sendAction,
} from "../utils/runtime";
import { getMatcher, rankMatches } from "../utils/search";
import PanelHeader, { type PanelAction } from "./components/PanelHeader.vue";

/** How many pages the "Top matches" list shows */
const TOP_MATCHES = 5;

initTheme();

// Replaced, never mutated: storage changes arrive per session and keep the
// identity of the sessions they don't touch
const sessions = shallowRef<Session[]>([]);
const loadError = ref("");
const searchQuery = ref("");
const { message: statusToast, show: flash } = useFlashMessage(2000);
const statusFailed = shallowRef(false);

function showToast(msg: string) {
	statusFailed.value = false;
	flash(msg);
}

/** Shows why a window was not saved, for longer than a confirmation */
function showFailure(err: unknown) {
	statusFailed.value = true;
	flash(describeWriteError(err), 6000);
}
const expandedSessionIds = ref<Set<string>>(new Set());
// Page URLs whose favicon failed to load: their rows show the Globe instead
const failedFavicons = ref<Set<string>>(new Set());

function showLoadError(err: unknown) {
	loadError.value = t(
		"shared_loadError",
		err instanceof Error ? err.message : String(err),
	);
}

const follower = followSessions({
	get: () => sessions.value,
	set: (next) => {
		sessions.value = next;
		loadError.value = "";
	},
	onError: showLoadError,
});

onMounted(() => {
	// A failure is shown through loadError
	follower.refresh().catch(() => {});
});

onUnmounted(follower.stop);

function toggleExpand(id: string) {
	if (expandedSessionIds.value.has(id)) {
		expandedSessionIds.value.delete(id);
	} else {
		expandedSessionIds.value.add(id);
	}
}

// The timeline's search syntax (words in any order, "phrases", -exclusions,
// site:, tag:, is:, on:/after:/before:); in:open is ignored here
const filteredSessions = computed(() => {
	const matcher = getMatcher(searchQuery.value);
	if (matcher.isEmpty) return sessions.value;
	return sessions.value.filter((session) => matcher.sessionMatches(session));
});

/** The best pages for the query, one per URL, as the omnibox ranks them */
const topMatches = computed(() =>
	rankMatches(sessions.value, searchQuery.value, {
		limit: TOP_MATCHES,
		fuzzy: true,
	}),
);

const totalTabs = computed(() => {
	return sessions.value.reduce((acc, s) => acc + s.tabs.length, 0);
});

// A failed send (e.g. the worker not answering) replies `undefined`, as the
// callback form of sendMessage did, so the handlers below run unchanged
function quietly<T>(reply: Promise<T>): Promise<T | undefined> {
	return reply.catch(() => undefined);
}

// The banner draws its own check icon, so the messages carry no emoji
function reportSaved(
	res: ResponseFor<"save_window" | "sleep_window"> | undefined,
	done: string,
) {
	if (res?.success) showToast(done);
	else if (res?.error) showFailure(res.error);
}

function handleSaveWindow() {
	sendAction({ action: "save_window" }).then(
		(res) => reportSaved(res, t("sidepanel_windowSaved")),
		showFailure,
	);
}

function handleSleepWindow() {
	sendAction({ action: "sleep_window" }).then(
		(res) => reportSaved(res, t("sidepanel_windowSleeping")),
		showFailure,
	);
}

function handleDiscardTabs() {
	quietly(sendAction({ action: "discard_tabs" })).then((res) => {
		showToast(tn("sidepanel_reclaimed", res?.count ?? 0));
	});
}

function handleOpenTimeline() {
	void quietly(sendAction({ action: "open_timeline" }));
}

function handleOpenOptions() {
	void quietly(openSettings());
}

const HEADER_ACTIONS: Readonly<Record<PanelAction, () => void>> = {
	save_window: handleSaveWindow,
	sleep_window: handleSleepWindow,
	discard_tabs: handleDiscardTabs,
	open_timeline: handleOpenTimeline,
	open_options: handleOpenOptions,
};

function handleHeaderAction(action: PanelAction) {
	HEADER_ACTIONS[action]();
}

function handleRestoreSession(sessionId: string) {
	void quietly(sendAction({ action: "restore_session", sessionId }));
}

async function handleDeleteSession(sessionId: string) {
	if (confirm(t("sidepanel_confirmDelete"))) {
		await deleteSession(sessionId);
		showToast(t("common_sessionDeleted"));
	}
}

function handleOpenTab(url: string) {
	if (typeof chrome !== "undefined" && chrome.tabs?.create) {
		chrome.tabs.create({ url, active: true });
	} else {
		window.open(url, "_blank");
	}
}
</script>

<template>
  <div class="sidepanel-container">
    <!-- Header -->
    <PanelHeader v-model:query="searchQuery" @action="handleHeaderAction">
      <!-- Toast Feedback -->
      <transition name="fade">
        <div
          v-if="statusToast"
          class="status-banner"
          :class="{ 'is-error': statusFailed }"
          :role="statusFailed ? 'alert' : undefined"
        >
          <TriangleAlert v-if="statusFailed" :size="12" />
          <Check v-else :size="12" />
          <span>{{ statusToast }}</span>
        </div>
      </transition>
    </PanelHeader>

    <!-- Sessions Stream -->
    <main class="sidepanel-content">
      <section v-if="topMatches.length > 0" class="top-matches" :aria-label="t('common_topMatches')">
        <div class="top-matches-heading">{{ t("common_topMatches") }}</div>
        <button
          v-for="m in topMatches"
          :key="m.key"
          type="button"
          class="top-match"
          :class="{ fuzzy: m.fuzzy }"
          :title="m.url"
          @click="handleOpenTab(m.url)"
        >
          <Globe v-if="failedFavicons.has(m.url)" :size="13" class="tab-fallback" />
          <img
            v-else
            :src="getFaviconUrl(m.url)"
            class="tab-fav"
            alt=""
            @error="failedFavicons.add(m.url)"
          >
          <span class="top-match-text">
            <span class="top-match-title"><template
              v-for="(part, i) in m.titleParts"
              :key="i"
            ><mark v-if="part.match">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></span>
            <span class="top-match-meta">{{ m.host || m.url }} · {{ CARD_DATE.format(m.createdAt) }}</span>
          </span>
        </button>
      </section>

      <div class="stats-bar">
        <span>{{ tn("common_sessions", filteredSessions.length) }}</span>
        <span>{{ tn("common_tabs", totalTabs) }}</span>
      </div>

      <div v-if="loadError && sessions.length === 0" class="empty-panel load-error" role="alert">
        <TriangleAlert :size="32" class="empty-icon" />
        <p>{{ loadError }}</p>
      </div>
      <div v-else-if="filteredSessions.length === 0" class="empty-panel">
        <CalendarDays :size="32" class="empty-icon" />
        <p>{{ t("sidepanel_noMatches") }}</p>
      </div>

      <div
        v-for="session in filteredSessions"
        :key="session.id"
        class="compact-card"
        :class="{ 'is-pinned': session.pinned, 'is-nightly': session.isNightly }"
      >
        <div class="card-top" @click="toggleExpand(session.id)">
          <div class="card-info">
            <span class="expand-icon">
              <ChevronDown v-if="expandedSessionIds.has(session.id)" :size="13" />
              <ChevronRight v-else :size="13" />
            </span>
            <div class="card-title-col">
              <span class="card-title" :title="session.title">{{ session.title }}</span>
              <span class="card-meta">
                {{ CARD_DATE.format(session.createdAt) }}
                • {{ tn("common_tabs", session.tabs.length) }}
                <span v-if="session.pinned" class="pinned-tag"><Pin :size="10" /></span>
                <span v-if="session.isNightly" class="nightly-tag"><Moon :size="10" /></span>
              </span>
            </div>
          </div>

          <div class="card-btns" @click.stop>
            <button
              type="button"
              class="btn-restore"
              :title="t('sidepanel_restoreWindow')"
              @click="handleRestoreSession(session.id)"
            >
              <ExternalLink :size="11" />
              <span>{{ t("common_restore") }}</span>
            </button>
            <button
              type="button"
              class="btn-delete"
              :title="t('commands_deleteSession')"
              @click="handleDeleteSession(session.id)"
            >
              <Trash2 :size="11" />
            </button>
          </div>
        </div>

        <!-- Expanded Tabs List -->
        <div v-if="expandedSessionIds.has(session.id)" class="tab-list">
          <div
            v-for="tab in session.tabs"
            :key="tab.id"
            class="tab-row"
            @click="handleOpenTab(tab.url)"
          >
            <Globe v-if="failedFavicons.has(tab.url)" :size="13" class="tab-fallback" />
            <img
              v-else
              :src="getFaviconUrl(tab.url)"
              class="tab-fav"
              alt=""
              loading="lazy"
              @error="failedFavicons.add(tab.url)"
            >
            <span class="tab-name" :title="tab.title || tab.url">{{ tab.title || tab.url }}</span>
          </div>
        </div>
      </div>
    </main>
  </div>
</template>

<style>
@import "../styles/theme.css";

body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100vh;
  background: var(--bg-app);
  color: var(--text-primary);
  font-family: var(--font-sans);
}
</style>

<style scoped>
.sidepanel-container {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: var(--bg-app);
}

.status-banner {
  background: var(--bg-active-pill);
  color: var(--accent-text);
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  font-size: var(--text-xs);
  display: flex;
  align-items: center;
  gap: 5px;
}

.status-banner.is-error {
  background: var(--danger-bg);
  color: var(--danger);
}

.sidepanel-content {
  flex: 1;
  overflow-y: auto;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.stats-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  padding: 2px 4px 4px;
  font-size: var(--text-2xs);
  color: var(--text-muted);
}

.empty-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 10px;
  text-align: center;
  color: var(--text-muted);
  font-size: var(--text-sm);
}

.empty-icon {
  opacity: 0.4;
  margin-bottom: 8px;
}

.compact-card {
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  overflow: hidden;
  flex-shrink: 0;
  transition: border-color 0.12s ease;
}

.compact-card:hover {
  border-color: var(--border-hover);
}

.card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 8px;
  cursor: pointer;
  gap: 6px;
}

.card-info {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  flex: 1;
}

.expand-icon {
  color: var(--text-muted);
  display: flex;
}

.card-title-col {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
}

.card-title {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card-meta {
  font-size: var(--text-2xs);
  color: var(--text-muted);
}

.card-btns {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.btn-restore,
.btn-delete {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: transparent;
  border: 1px solid var(--border-subtle);
  color: var(--text-secondary);
  border-radius: var(--radius-sm);
  padding: 3px 6px;
  font-size: var(--text-2xs);
  cursor: pointer;
}

.btn-restore:hover {
  background: var(--bg-surface-hover);
  color: var(--accent-text);
}

.btn-delete:hover {
  background: var(--danger-bg);
  color: var(--danger);
  border-color: var(--danger);
}

.tab-list {
  border-top: 1px solid var(--border-subtle);
  display: flex;
  flex-direction: column;
}

.tab-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 5px 8px 5px 22px;
  cursor: pointer;
  transition: background 0.1s;
}

.tab-row:hover {
  background: var(--bg-surface-hover);
}

.tab-fav {
  width: 13px;
  height: 13px;
  flex-shrink: 0;
}

.tab-fallback {
  color: var(--text-muted);
  flex-shrink: 0;
}

.tab-name {
  font-size: var(--text-xs);
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pinned-tag,
.nightly-tag {
  display: inline-flex;
  vertical-align: middle;
  margin-left: 2px;
}

/* Top matches: the best pages for the query, above the sessions */
.top-matches {
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  background: var(--bg-surface);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 4px;
}

.top-matches-heading {
  padding: 2px 4px 4px;
  font-size: calc(var(--text-2xs) * var(--caps-scale));
  font-weight: var(--caps-weight);
  letter-spacing: var(--caps-tracking);
  text-transform: uppercase;
  color: var(--caps-color);
}

.top-match {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 4px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  font: inherit;
  text-align: left;
  color: var(--text-primary);
  cursor: pointer;
}

.top-match:hover,
.top-match:focus-visible {
  background: var(--bg-surface-hover);
}

.top-match-text {
  display: flex;
  flex-direction: column;
  min-width: 0;
}

.top-match-title,
.top-match-meta {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.top-match-title {
  font-size: var(--text-xs);
}

.top-match.fuzzy .top-match-title {
  color: var(--text-secondary);
}

.top-match-meta {
  font-size: var(--text-2xs);
  color: var(--text-muted);
}

mark {
  background: var(--match-highlight);
  color: inherit;
  border-radius: var(--radius-xs);
  padding: 0 1px;
}
</style>
