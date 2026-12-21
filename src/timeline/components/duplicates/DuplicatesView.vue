<script setup lang="ts">
/**
 * The Duplicates view, in the feed's place: every link that appears more
 * than once across the open windows and the saved sessions (one group per
 * duplicate key, `normalizeUrl`), with "Keep one" per link and the bulk
 * cleanups on top. Every removal shows the page's toast with an Undo; no
 * confirmation is asked.
 *
 * Mounted only while on show, so the scan of every saved tab runs only then
 * (and again when sessions, open tabs or the duplicate keys change). Esc
 * and the Back button go back to the view underneath (`close`).
 */
import { ArrowLeft, Check, CopyMinus, Layers, Zap } from "@lucide/vue";
import {
	computed,
	inject,
	nextTick,
	onMounted,
	shallowRef,
	useTemplateRef,
} from "vue";
import { KEY_LAYER, useKeyLayer } from "../../../composables/useKeyLayer";
import { t, tn } from "../../../i18n";
import type { Session } from "../../../types/session";
import {
	computeDuplicateGroups,
	type DuplicateGroup,
	type DuplicateOccurrence,
	describeKeptAnnotated,
	keptAnnotatedCopies,
	type OpenTabLike,
	planKeepOne,
	planSessionDedup,
	type WindowTitleOf,
} from "../../../utils/duplicates";
import { useDuplicateActions } from "../../composables/useDuplicateActions";
import { SESSION_COMMANDS } from "../../context/sessionCommands";
import { useToastContext } from "../../context/toast";
import DuplicateGroupSection from "./DuplicateGroupSection.vue";

const { openTabs, sessions, windowTitle, refreshOpenTabs } = defineProps<{
	/** Tabs open across every window */
	openTabs: readonly OpenTabLike[];
	sessions: readonly Session[];
	/** Names an open tab's window */
	windowTitle?: WindowTitleOf;
	/**
	 * Re-reads the windows after tabs were closed or reopened; resolves once
	 * `openTabs` lists what is open now (so focus can move on after a close)
	 */
	refreshOpenTabs: () => Promise<void>;
}>();

const emit = defineEmits<{
	/** Back to the view underneath */
	close: [];
	/** Switch to an open tab (and its window) */
	activate: [tabId: number, windowId: number | undefined];
}>();

const toast = useToastContext();
const sessionCommands = inject(SESSION_COMMANDS);
const root = useTemplateRef<HTMLElement>("root");
const heading = useTemplateRef<HTMLElement>("heading");

/**
 * Where each link was first listed. The first scan lists the links with the
 * most copies first; after that a link keeps its place as copies go, so
 * the list does not reshuffle under the pointer.
 */
const order = new Map<string, number>();

const groups = computed<DuplicateGroup[]>(() => {
	const list = computeDuplicateGroups(openTabs, sessions, windowTitle);
	for (const g of list) {
		if (!order.has(g.normalizedUrl)) order.set(g.normalizedUrl, order.size);
	}
	const rank = (g: DuplicateGroup) => order.get(g.normalizedUrl) ?? 0;
	return list.sort((a, b) => rank(a) - rank(b));
});

/** Copies "Keep one of every link" removes: open tabs and saved */
const keepAll = computed(() => {
	const plan = planKeepOne(groups.value);
	return {
		open: plan.closeTabIds.length,
		saved: plan.savedCount,
		total: plan.closeTabIds.length + plan.savedCount,
	};
});

/** Extra open tabs of the same link */
const extraOpenTabs = computed(() =>
	groups.value.reduce((n, g) => n + Math.max(0, g.activeCount - 1), 0),
);

/** Repeats of a link inside one session */
const repeatsInSessions = computed(
	() => planSessionDedup(sessions).removedCount,
);

const actions = useDuplicateActions({
	groups: () => groups.value,
	sessions: () => sessions,
	toast,
	removeSavedTab: (sessionId, tabId) =>
		sessionCommands?.removeTab(sessionId, tabId) ?? Promise.resolve(),
	refreshOpenTabs: () => refreshOpenTabs(),
});
const busy = actions.isProcessing;

/** Some bulk cleanup has something to do */
const hasBulkActions = computed(
	() =>
		keepAll.value.total > 0 ||
		extraOpenTabs.value > 0 ||
		repeatsInSessions.value > 0,
);

const BACK_TIP = t("common_withShortcut", t("duplicates_back"), "Esc");

const summary = computed(() => {
	const n = groups.value.length;
	if (n === 0) return "";
	const { open, saved } = keepAll.value;
	const openTabs = open > 0 ? tn("duplicates_openTabs", open) : "";
	const savedCopies = saved > 0 ? tn("duplicates_savedCopies", saved) : "";
	const spare =
		openTabs && savedCopies
			? t("duplicates_and", openTabs, savedCopies)
			: openTabs || savedCopies;
	return tn("duplicates_summary", n, spare);
});

function open(occ: DuplicateOccurrence, background: boolean) {
	if (occ.type === "active") {
		if (typeof occ.tabId === "number")
			emit("activate", occ.tabId, occ.windowId);
		return;
	}
	sessionCommands?.openTab(
		occ.url,
		background,
		occ.sessionId,
		occ.sessionTabId,
	);
}

const STOP = ".dup-occ a.tab-title";

/**
 * The row stop to move to once `scope` (a copy's row or a whole link) is
 * gone: the next one after it, else the last before it. A row whose link has
 * only two copies takes its link with it (the other copy is no longer a
 * duplicate), so the neighbour is looked for outside that link.
 */
function neighbourOf(scope: Element): HTMLElement | null {
	const group = scope.closest(".dup-group");
	const gone =
		group && group.querySelectorAll(".dup-occ").length <= 2 ? group : scope;
	const stops = [
		...(root.value?.querySelectorAll<HTMLElement>(STOP) ?? []),
	].filter((s) => !gone.contains(s));
	const follows = (s: Element) =>
		!!(gone.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING);
	return stops.find(follows) ?? stops.filter((s) => !follows(s)).at(-1) ?? null;
}

/** Whether the focus is somewhere it can stay (not dropped, not disabled) */
function focusHolds(): boolean {
	const active = document.activeElement;
	if (!(active instanceof HTMLElement) || active === document.body) {
		return false;
	}
	return (
		active.isConnected &&
		!(active instanceof HTMLButtonElement && active.disabled)
	);
}

/**
 * Runs a removal without losing the keyboard's place. When the focus was in
 * the view and the removal took (or disabled) what held it, it goes back to
 * that control if it is usable again, else to the first stop still in
 * `scope`, else to the neighbour outside it, else to the view's heading.
 */
async function keepingFocus(
	scope: Element | null,
	action: () => Promise<void>,
) {
	const active = document.activeElement;
	const inView = !!active && !!root.value?.contains(active);
	const neighbour = inView && scope ? neighbourOf(scope) : null;
	const held = active instanceof HTMLElement ? active : null;
	await action();
	await nextTick();
	if (!inView || focusHolds()) return;
	if (
		held?.isConnected &&
		!(held instanceof HTMLButtonElement && held.disabled)
	) {
		held.focus();
		return;
	}
	const inScope = scope?.isConnected
		? scope.querySelector<HTMLElement>(STOP)
		: null;
	const target =
		inScope ?? (neighbour?.isConnected ? neighbour : null) ?? heading.value;
	target?.focus();
}

/**
 * Removes one copy; with the focus on its row (its link or button), it then
 * moves to the next copy, as `d d` does in the feed.
 */
function remove(occ: DuplicateOccurrence) {
	const row = document.activeElement?.closest(".dup-occ") ?? null;
	return keepingFocus(row, () => actions.removeOccurrence(occ));
}

/**
 * What the last "Keep one" of a link left on purpose (its annotated copies),
 * by link: shown in the link's section while it still lists just those
 * copies (an Undo or a removal since then hides it)
 */
const keptNotes = shallowRef<
	ReadonlyMap<string, { text: string; copies: number }>
>(new Map());

function keptNote(group: DuplicateGroup): string | undefined {
	const note = keptNotes.value.get(group.normalizedUrl);
	return note && note.copies === group.occurrences.length
		? note.text
		: undefined;
}

/** Keeps one copy of a link; the focus moves on to the next link */
function keepOne(group: DuplicateGroup) {
	const section = document.activeElement?.closest(".dup-group") ?? null;
	const annotated = keptAnnotatedCopies(group);
	return keepingFocus(section, async () => {
		const applied = await actions.keepOne(group);
		if (!applied || annotated.count === 0) return;
		const next = new Map(keptNotes.value);
		next.set(group.normalizedUrl, {
			text: describeKeptAnnotated(annotated),
			// The kept copy and the annotated ones
			copies: annotated.count + 1,
		});
		keptNotes.value = next;
	});
}

/** A bulk cleanup; the focus stays on its button, or the heading once gone */
function bulk(action: () => Promise<void>) {
	return keepingFocus(null, action);
}

// Esc goes back, before it clears a selection (the same layer, asked first
// as the newer one); a menu or popover open over the view closes first
useKeyLayer(KEY_LAYER.SELECTION, (event) => {
	if (event.key !== "Escape") return;
	if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
	if (document.querySelector(":popover-open")) return;
	emit("close");
	return true;
});

onMounted(() => heading.value?.focus({ preventScroll: true }));
</script>

<template>
  <section ref="root" class="duplicates-view" aria-labelledby="duplicates-heading">
    <header class="dup-view-header">
      <button
        type="button"
        class="btn-dup-back"
        :data-tip="BACK_TIP"
        :aria-label="t('duplicates_back')"
        @click="emit('close')"
      >
        <ArrowLeft :size="16" :stroke-width="1.75" />
      </button>
      <div class="dup-view-titles">
        <h2 id="duplicates-heading" ref="heading" class="dup-view-heading" tabindex="-1">
          {{ t("timeline_duplicates") }}
        </h2>
        <p v-if="summary" class="dup-view-summary">{{ summary }}</p>
      </div>
    </header>

    <div v-if="hasBulkActions" class="dup-bulk-actions">
      <button
        v-if="keepAll.total > 0"
        type="button"
        class="btn-bulk btn-keep-all"
        :disabled="busy"
        :data-tip="t('duplicates_keepAllTip')"
        @click="bulk(actions.keepOneOfEach)"
      >
        <CopyMinus :size="13" :stroke-width="1.75" />
        <span>{{ t("duplicates_keepAll") }}</span>
        <span class="bulk-count">{{ keepAll.total }}</span>
      </button>
      <button
        v-if="extraOpenTabs > 0"
        type="button"
        class="btn-bulk btn-close-tabs"
        :disabled="busy"
        :data-tip="t('duplicates_closeTabsTip')"
        @click="bulk(actions.closeDuplicateOpenTabs)"
      >
        <Zap :size="13" :stroke-width="1.75" />
        <span>{{ t("duplicates_closeTabs") }}</span>
        <span class="bulk-count">{{ extraOpenTabs }}</span>
      </button>
      <button
        v-if="repeatsInSessions > 0"
        type="button"
        class="btn-bulk btn-clean-sessions"
        :disabled="busy"
        :data-tip="t('duplicates_dedupeSessionsTip')"
        @click="bulk(actions.dedupeWithinSessions)"
      >
        <Layers :size="13" :stroke-width="1.75" />
        <span>{{ t("duplicates_dedupeSessions") }}</span>
        <span class="bulk-count">{{ repeatsInSessions }}</span>
      </button>
    </div>

    <div v-if="groups.length === 0" class="dup-empty">
      <Check :size="40" :stroke-width="1.5" class="dup-empty-icon" />
      <h3>{{ t("duplicates_none") }}</h3>
      <p>{{ t("duplicates_noneHint") }}</p>
    </div>

    <DuplicateGroupSection
      v-for="group in groups"
      :key="group.normalizedUrl"
      :group="group"
      :busy="busy"
      :kept-note="keptNote(group)"
      @keep-one="keepOne(group)"
      @remove="remove"
      @open="open"
    />
  </section>
</template>

<style scoped>
.duplicates-view {
  display: flex;
  flex-direction: column;
}

.dup-view-header {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 16px 8px 20px;
}

.btn-dup-back {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  margin-top: 1px;
  flex-shrink: 0;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  cursor: pointer;
}

.btn-dup-back:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.dup-view-titles {
  min-width: 0;
}

.dup-view-heading {
  margin: 0;
  font-size: var(--text-2xl);
  font-weight: 650;
  letter-spacing: -0.01em;
  color: var(--text-primary);
  line-height: 30px;
}

.dup-view-heading:focus {
  outline: none;
}

.dup-view-summary {
  margin: 0;
  font-size: calc(var(--text-sm) + 0.5px);
  color: var(--text-muted);
}

.dup-bulk-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px 16px 16px 58px;
}

.btn-bulk {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: transparent;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: var(--text-sm);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.btn-bulk:hover:not(:disabled) {
  background: var(--bg-surface-hover);
  border-color: var(--border-hover);
  color: var(--text-primary);
}

.btn-bulk.btn-keep-all:not(:disabled) {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
  color: var(--on-accent);
}

.btn-bulk.btn-keep-all:hover:not(:disabled) {
  filter: brightness(1.1);
}

.btn-bulk:disabled {
  opacity: 0.5;
  cursor: default;
}

.bulk-count {
  font-variant-numeric: tabular-nums;
  opacity: 0.8;
}

.dup-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 72px 24px;
  text-align: center;
  color: var(--text-muted);
}

.dup-empty-icon {
  margin-bottom: 14px;
  color: var(--success);
}

.dup-empty h3 {
  margin: 0 0 6px;
  font-size: calc(var(--text-lg) + 1px);
  font-weight: 600;
  color: var(--text-primary);
}

.dup-empty p {
  margin: 0;
  font-size: var(--text-md);
  max-width: 380px;
  line-height: 1.45;
}
</style>
