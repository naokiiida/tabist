<script lang="ts">
import { t, tFormat, tn, uiLocale } from "../../../i18n";

// Per row: looked up once for the page
const L = {
	keepOne: t("duplicates_keepOne"),
	onlyProtected: t("duplicates_keepOneOnlyProtected"),
	keepOpenTab: t("duplicates_keepOneOpenTab"),
	keepNewest: t("duplicates_keepOneNewest"),
	openTab: t("duplicates_openTab"),
	savedCopy: t("duplicates_savedCopy"),
	goToTab: t("duplicates_goToTab"),
	openCopy: t("duplicates_openCopy"),
	current: t("timeline_current"),
	starred: t("timeline_starred"),
	hasNote: t("duplicates_hasNote"),
	pinnedSession: t("duplicates_pinnedSession"),
	starredSession: t("duplicates_starredSession"),
	keptTip: t("duplicates_keptTip"),
	kept: t("duplicates_kept"),
	keptSr: t("duplicates_keptSr"),
	close: t("common_close"),
	remove: t("duplicates_remove"),
};
const keepOneNamed = tFormat("duplicates_keepOneNamed");
const closeIn = tFormat("duplicates_closeIn");
const removeFrom = tFormat("duplicates_removeFrom");

// A saved copy's session date ("Dec 6, 09:30")
const SAVED_DATE = new Intl.DateTimeFormat(uiLocale(), {
	month: "short",
	day: "numeric",
	hour: "2-digit",
	minute: "2-digit",
});
</script>

<script setup lang="ts">
/**
 * One duplicated link in the Duplicates view: its title, icon and cleaned
 * URL with "Keep one", then every copy: open tabs (with their window) and
 * saved copies (with their session and date), each closable or removable.
 * The copy "Keep one" would keep is marked, and so are the starred, noted
 * and pinned-session copies it leaves alone; once it ran, a note says which
 * of those it kept (`keptNote`).
 *
 * Rows carry the feed's row hooks (`a.tab-title` stops, `data-*` targets),
 * so the vim keys move over them and act on them as on the feed's rows:
 * `j`/`k` rows, `J`/`K` links, `o` opens, `d d` removes a saved copy.
 */
import {
	AppWindow,
	Check,
	CopyMinus,
	FileText,
	Globe,
	History,
	Info,
	Pin,
	Star,
	Trash2,
	X,
} from "@lucide/vue";
import { computed, shallowRef, useId } from "vue";
import {
	type DuplicateGroup,
	type DuplicateOccurrence,
	keepOneRemovals,
	keptOccurrence,
} from "../../../utils/duplicates";
import { getFaviconUrl } from "../../../utils/favicon";
import { shortenUrl } from "../../../utils/url";

const URL_LABEL_LENGTH = 80;

const {
	group,
	busy = false,
	keptNote,
} = defineProps<{
	group: DuplicateGroup;
	/** An action is running: "Keep one" waits */
	busy?: boolean;
	/** What "Keep one" left on purpose: "Kept 2 annotated copies (…)" */
	keptNote?: string;
}>();

const emit = defineEmits<{
	/** Keep one copy of this link */
	"keep-one": [];
	/** Close (open tab) or remove (saved copy) one copy */
	remove: [occ: DuplicateOccurrence];
	/** Go to an open tab, or open a saved copy (in the background unless not) */
	open: [occ: DuplicateOccurrence, background: boolean];
}>();

const iconBroken = shallowRef(false);
const iconSrc = computed(
	() => group.favIconUrl || getFaviconUrl(group.displayUrl),
);
const urlLabel = computed(() =>
	shortenUrl(group.displayUrl, {
		title: group.title,
		maxLength: URL_LABEL_LENGTH,
	}),
);
const kept = computed(() => keptOccurrence(group));
const copies = computed(() => group.occurrences.length);
/** Copies "Keep one" would close or remove (protected ones stay) */
const removals = computed(() => keepOneRemovals(group));
const titleId = useId();

const keepOneTip = computed(() => {
	if (removals.value === 0) return L.onlyProtected;
	return kept.value?.type === "active" ? L.keepOpenTab : L.keepNewest;
});

// Stable per occurrence: the open tab's id, or the saved tab's session and id
function occurrenceKey(occ: DuplicateOccurrence): string {
	return occ.type === "active"
		? `active:${occ.tabId ?? occ.url}`
		: `session:${occ.sessionId}:${occ.sessionTabId}`;
}

function savedDate(occ: DuplicateOccurrence): string {
	if (!occ.sessionCreatedAt) return "";
	return SAVED_DATE.format(occ.sessionCreatedAt);
}

/** The copy's own title, when it differs from the link's */
function ownTitle(occ: DuplicateOccurrence): string {
	return occ.title && occ.title !== group.title ? occ.title : "";
}

function removeLabel(occ: DuplicateOccurrence): string {
	return occ.type === "active"
		? closeIn(occ.sourceTitle)
		: removeFrom(occ.sourceTitle);
}

function onKeydown(occ: DuplicateOccurrence, event: KeyboardEvent) {
	if (event.key === "Enter") {
		event.preventDefault();
		event.stopPropagation();
		emit("open", occ, !event.shiftKey);
	} else if (
		(event.key === "Delete" || event.key === "Backspace") &&
		!event.ctrlKey &&
		!event.metaKey &&
		!event.altKey
	) {
		event.preventDefault();
		// The row's own key: a keymap binding of the same key must not run too
		event.stopPropagation();
		emit("remove", occ);
	}
}
</script>

<template>
  <div class="dup-group" role="group" :aria-labelledby="titleId">
    <header class="dup-group-header">
      <span class="dup-group-icon">
        <img
          v-if="!iconBroken"
          :src="iconSrc"
          class="dup-favicon"
          alt=""
          @error="iconBroken = true"
        >
        <Globe v-else :size="14" :stroke-width="1.75" class="dup-favicon-fallback" />
      </span>
      <div class="dup-group-main">
        <h3 :id="titleId" class="dup-group-title" :title="group.title">{{ group.title }}</h3>
        <span class="dup-group-url" :title="group.normalizedUrl">{{ urlLabel }}</span>
      </div>
      <span class="dup-copies">{{ tn("duplicates_copies", copies) }}</span>
      <button
        type="button"
        class="btn-keep-one"
        :disabled="busy || removals === 0"
        :data-tip="keepOneTip"
        data-tip-align="end"
        :aria-label="keepOneNamed(group.title)"
        @click="emit('keep-one')"
      >
        <CopyMinus :size="13" :stroke-width="1.75" />
        <span>{{ L.keepOne }}</span>
      </button>
    </header>
    <p v-if="keptNote" class="dup-kept-note" role="status">
      <Info :size="12" :stroke-width="1.75" class="dup-kept-note-icon" />
      {{ keptNote }}
    </p>

    <ul class="dup-occs">
      <li
        v-for="occ in group.occurrences"
        :key="occurrenceKey(occ)"
        class="dup-occ"
        :class="{ 'is-open': occ.type === 'active', 'is-kept': occ === kept }"
        :data-session-id="occ.type === 'session' ? occ.sessionId : undefined"
        :data-tab-id="occ.type === 'session' ? occ.sessionTabId : undefined"
        :data-live-tab-id="occ.type === 'active' ? occ.tabId : undefined"
        :data-window-id="occ.type === 'active' ? occ.windowId : undefined"
      >
        <AppWindow
          v-if="occ.type === 'active'"
          :size="14"
          :stroke-width="1.75"
          class="dup-occ-icon"
          :aria-label="L.openTab"
        />
        <History
          v-else
          :size="14"
          :stroke-width="1.75"
          class="dup-occ-icon"
          :aria-label="L.savedCopy"
        />
        <div class="dup-occ-body">
          <a
            class="tab-title dup-occ-source"
            :href="occ.url"
            :title="occ.type === 'active' ? L.goToTab : L.openCopy"
            draggable="false"
            @click.prevent="emit('open', occ, true)"
            @keydown="onKeydown(occ, $event)"
          >{{ occ.sourceTitle }}</a>
          <span v-if="occ.type === 'session'" class="dup-occ-date">{{ savedDate(occ) }}</span>
          <span v-if="occ.active" class="dup-occ-tag">{{ L.current }}</span>
          <span
            v-if="occ.starred || occ.hasNote || occ.sessionPinned || occ.sessionStarred"
            class="dup-occ-marks"
          >
            <Star v-if="occ.starred" :size="11" :stroke-width="1.75" :aria-label="L.starred" />
            <FileText v-if="occ.hasNote" :size="11" :stroke-width="1.75" :aria-label="L.hasNote" />
            <Pin v-if="occ.sessionPinned" :size="11" :stroke-width="1.75" :aria-label="L.pinnedSession" />
            <Star
              v-if="occ.sessionStarred && !occ.starred"
              :size="11"
              :stroke-width="1.75"
              :aria-label="L.starredSession"
            />
          </span>
          <span v-if="ownTitle(occ)" class="dup-occ-title" :title="ownTitle(occ)">{{ ownTitle(occ) }}</span>
        </div>
        <span
          v-if="occ === kept"
          class="dup-keep-tag"
          :data-tip="L.keptTip"
          data-tip-align="end"
        >
          <Check :size="11" :stroke-width="2" class="dup-keep-icon" />
          {{ L.kept }}<span class="sr-only">{{ L.keptSr }}</span>
        </span>
        <button
          type="button"
          class="btn-occ-remove"
          :data-tip="removeLabel(occ)"
          data-tip-align="end"
          :aria-label="removeLabel(occ)"
          @click="emit('remove', occ)"
        >
          <X v-if="occ.type === 'active'" :size="12" :stroke-width="1.75" />
          <Trash2 v-else :size="12" :stroke-width="1.75" />
          <span>{{ occ.type === 'active' ? L.close : L.remove }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.dup-group {
  display: flex;
  flex-direction: column;
  margin: 0 16px 16px;
  padding-bottom: 6px;
  background: var(--bg-sidebar);
  border-radius: var(--radius-lg);
  /* Hundreds of links: off-screen ones skip layout and paint */
  content-visibility: auto;
  contain-intrinsic-size: auto 120px;
}

.dup-group-header {
  position: sticky;
  top: var(--header-height);
  z-index: 15;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  background: var(--bg-sidebar);
  border-radius: var(--radius-lg);
}

.dup-group-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.dup-favicon {
  width: 16px;
  height: 16px;
  border-radius: var(--radius-xs);
  object-fit: contain;
}

.dup-favicon-fallback {
  color: var(--text-muted);
}

.dup-group-main {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.dup-group-title {
  margin: 0;
  font-size: var(--text-lg);
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 0 1 auto;
}

.dup-group-url {
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 80px;
  flex: 0 1 auto;
}

.dup-copies {
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.btn-keep-one {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
  padding: 5px 10px;
  background: transparent;
  border: 1px solid var(--border-color);
  border-radius: var(--radius-md);
  color: var(--text-secondary);
  font-size: var(--text-sm);
  font-weight: 500;
  cursor: pointer;
}

.btn-keep-one:hover:not(:disabled) {
  border-color: var(--accent-text);
  color: var(--accent-text);
  background: var(--bg-active-pill);
}

.btn-keep-one:disabled {
  opacity: 0.5;
  cursor: default;
}

.dup-kept-note {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: -4px 0 4px;
  padding: 0 12px 0 38px;
  font-size: var(--text-sm);
  color: var(--text-muted);
}

.dup-kept-note-icon {
  flex-shrink: 0;
  color: var(--accent-text);
}

.dup-occs {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}

.dup-occ {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: var(--row-h);
  padding: 3px 8px 3px 14px;
  margin: 0 6px;
  border-radius: var(--radius-md);
}

.dup-occ:hover,
.dup-occ:focus-within {
  background: var(--bg-surface-hover);
}

.dup-occ-icon {
  flex-shrink: 0;
  color: var(--text-muted);
}

.dup-occ.is-open .dup-occ-icon {
  color: var(--accent-text);
}

.dup-occ-body {
  display: flex;
  align-items: baseline;
  gap: 10px;
  flex: 1;
  min-width: 0;
}

.dup-occ-source {
  font-size: var(--text-md);
  color: var(--text-primary);
  text-decoration: none;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 0 1 auto;
}

.dup-occ-source:focus-visible {
  outline-offset: 2px;
  border-radius: var(--radius-xs);
}

.dup-occ:hover .dup-occ-source {
  color: var(--accent-text);
}

.dup-occ-date {
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
}

.dup-occ-tag {
  font-size: var(--text-2xs);
  font-weight: 600;
  color: var(--accent-text);
  flex-shrink: 0;
}

.dup-occ-title {
  font-size: var(--text-sm);
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
  flex: 0 1 auto;
}

.dup-occ-marks {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  align-self: center;
  color: var(--text-muted);
}

.dup-keep-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  flex-shrink: 0;
  font-size: calc(var(--text-2xs) * var(--caps-scale));
  font-weight: var(--caps-weight);
  text-transform: uppercase;
  letter-spacing: var(--caps-tracking);
  padding: 1px 6px;
  border-radius: var(--radius-sm);
  color: var(--caps-strong-color);
  background: var(--bg-surface);
}

.dup-keep-icon {
  color: var(--success);
}

.btn-occ-remove {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
  padding: 3px 7px;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  font-size: var(--text-xs);
  cursor: pointer;
  opacity: 0;
}

.dup-occ:hover .btn-occ-remove,
.dup-occ:focus-within .btn-occ-remove {
  opacity: 1;
}

.btn-occ-remove:hover {
  background: var(--danger-bg);
  color: var(--danger);
}

@media (hover: none) {
  .btn-occ-remove {
    opacity: 1;
  }
}
</style>
