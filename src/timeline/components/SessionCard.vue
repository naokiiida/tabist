<script setup lang="ts">
import {
	CheckSquare,
	ChevronDown,
	ChevronRight,
	ExternalLink,
	FileText,
	FolderSync,
	Globe,
	Moon,
	Palette,
	Pin,
	Plus,
	SquareArrowOutUpRight,
	Star,
	Trash2,
	X,
} from "@lucide/vue";
import { computed, nextTick, ref } from "vue";
import {
	type Session,
	TAB_GROUP_COLORS,
	type TabGroupColor,
	type TabItem,
} from "../../types/session";
import { getFaviconUrl } from "../../utils/favicon";
import ExportMenu from "./ExportMenu.vue";

const props = defineProps<{
	session: Session;
	selectedTabIds?: Set<string>;
	selectionModeActive?: boolean;
}>();

const emit = defineEmits<{
	(e: "restore", sessionId: string): void;
	(e: "delete", sessionId: string): void;
	(e: "update-title", sessionId: string, newTitle: string): void;
	(e: "toggle-pin", sessionId: string): void;
	(e: "toggle-star-session", sessionId: string): void;
	(
		e: "update-color",
		sessionId: string,
		color: TabGroupColor | undefined,
	): void;
	(e: "sync-karakeep", sessionId: string): void;
	(e: "add-tag", sessionId: string, tag: string): void;
	(e: "remove-tag", sessionId: string, tag: string): void;
	(e: "remove-tab", sessionId: string, tabId: string): void;
	(e: "open-tab", url: string): void;
	(e: "update-tab-note", sessionId: string, tabId: string, note: string): void;
	(e: "toggle-star-tab", sessionId: string, tabId: string): void;
	(
		e: "move-tab",
		payload: {
			sourceSessionId: string;
			targetSessionId: string;
			tabId: string;
			targetIndex: number;
		},
	): void;
	(e: "toggle-select-tab", sessionId: string, tabId: string): void;
	(
		e: "select-tab-range",
		sessionId: string,
		tabId: string,
		index: number,
	): void;
	(e: "toggle-select-session", sessionId: string): void;
}>();

const COLOR_HEX_MAP: Record<TabGroupColor, string> = {
	blue: "#38bdf8",
	green: "#34d399",
	yellow: "#fbbf24",
	red: "#f87171",
	purple: "#c084fc",
	orange: "#fb923c",
	cyan: "#22d3ee",
	pink: "#f472b6",
	grey: "#94a3b8",
};

const isExpanded = ref(true);
const isEditingTitle = ref(false);
const titleInput = ref(props.session.title);
const titleInputField = ref<HTMLInputElement | null>(null);
const isAddingTag = ref(false);
const tagInput = ref("");

const showColorPicker = ref(false);

const editingNoteTabId = ref<string | null>(null);
const noteInput = ref("");
const noteInputField = ref<HTMLInputElement | null>(null);

function isTabSelected(tabId: string): boolean {
	return props.selectedTabIds ? props.selectedTabIds.has(tabId) : false;
}

const isAllSelected = computed(() => {
	if (!props.session.tabs || props.session.tabs.length === 0) return false;
	return props.session.tabs.every((tab) => isTabSelected(tab.id));
});

function handleTabClick(tab: TabItem, index: number, event: MouseEvent) {
	if (event.shiftKey) {
		event.preventDefault();
		emit("select-tab-range", props.session.id, tab.id, index);
		return;
	}
	if (event.metaKey || event.ctrlKey) {
		event.preventDefault();
		emit("toggle-select-tab", props.session.id, tab.id);
		return;
	}
	if (props.selectionModeActive) {
		emit("toggle-select-tab", props.session.id, tab.id);
		return;
	}
	emit("open-tab", tab.url);
}

function handleCheckboxClick(tab: TabItem, index: number, event: MouseEvent) {
	event.stopPropagation();
	if (event.shiftKey) {
		emit("select-tab-range", props.session.id, tab.id, index);
		return;
	}
	emit("toggle-select-tab", props.session.id, tab.id);
}

const formattedDate = computed(() => {
	const d = new Date(props.session.createdAt);
	return d.toLocaleDateString(undefined, {
		month: "short",
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
	});
});

const formattedTime = computed(() => {
	const d = new Date(props.session.createdAt);
	return d.toLocaleTimeString(undefined, {
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
	});
});

async function startEditing() {
	isEditingTitle.value = true;
	titleInput.value = props.session.title;
	await nextTick();
	titleInputField.value?.focus();
}

function saveTitle() {
	isEditingTitle.value = false;
	const trimmed = titleInput.value.trim();
	if (trimmed && trimmed !== props.session.title) {
		emit("update-title", props.session.id, trimmed);
	}
}

function handleAddTag() {
	const val = tagInput.value.trim().replace(/^#/, "");
	if (val && !props.session.tags.includes(val)) {
		emit("add-tag", props.session.id, val);
	}
	tagInput.value = "";
	isAddingTag.value = false;
}

function selectColor(color: TabGroupColor | undefined) {
	showColorPicker.value = false;
	emit("update-color", props.session.id, color);
}

async function toggleNoteEditor(tab: TabItem) {
	if (editingNoteTabId.value === tab.id) {
		saveTabNote(tab.id);
	} else {
		editingNoteTabId.value = tab.id;
		noteInput.value = tab.note || "";
		await nextTick();
		noteInputField.value?.focus();
	}
}

function saveTabNote(tabId: string) {
	if (editingNoteTabId.value === tabId) {
		emit("update-tab-note", props.session.id, tabId, noteInput.value.trim());
		editingNoteTabId.value = null;
	}
}

function cancelNoteEditor() {
	editingNoteTabId.value = null;
}

function handleDetachTab(url: string) {
	if (typeof chrome !== "undefined" && chrome.windows?.create) {
		chrome.windows.create({ url });
	} else {
		window.open(url, "_blank");
	}
}

const draggingTabId = ref<string | null>(null);
const dropTargetIndex = ref<number | null>(null);
const dropPosition = ref<"before" | "after" | null>(null);

function handleDragStart(e: DragEvent, tab: Session["tabs"][0]) {
	if (!e.dataTransfer) return;
	e.dataTransfer.effectAllowed = "move";
	const payload = {
		sessionId: props.session.id,
		tabId: tab.id,
		url: tab.url,
		title: tab.title,
	};
	e.dataTransfer.setData("application/json", JSON.stringify(payload));
	e.dataTransfer.setData("text/plain", tab.url);
	draggingTabId.value = tab.id;
}

function handleDragEnd() {
	draggingTabId.value = null;
	dropTargetIndex.value = null;
	dropPosition.value = null;
}

function handleDragOver(e: DragEvent, index: number) {
	if (!e.dataTransfer) return;
	e.dataTransfer.dropEffect = "move";
	const currentTarget = e.currentTarget as HTMLElement | null;
	if (currentTarget) {
		const rect = currentTarget.getBoundingClientRect();
		const midY = rect.top + rect.height / 2;
		dropPosition.value = e.clientY < midY ? "before" : "after";
		dropTargetIndex.value = index;
	}
}

function handleDragLeave(e: DragEvent, index: number) {
	const currentTarget = e.currentTarget as HTMLElement | null;
	if (
		currentTarget &&
		!currentTarget.contains(e.relatedTarget as Node | null)
	) {
		if (dropTargetIndex.value === index) {
			dropTargetIndex.value = null;
			dropPosition.value = null;
		}
	}
}

function handleDrop(e: DragEvent, index: number) {
	if (!e.dataTransfer) return;
	try {
		const raw = e.dataTransfer.getData("application/json");
		if (!raw) return;
		const data = JSON.parse(raw);
		if (!data?.sessionId || !data.tabId) return;

		const targetIndex = dropPosition.value === "after" ? index + 1 : index;

		emit("move-tab", {
			sourceSessionId: data.sessionId,
			targetSessionId: props.session.id,
			tabId: data.tabId,
			targetIndex,
		});
	} catch {
		// ignore invalid data
	} finally {
		dropTargetIndex.value = null;
		dropPosition.value = null;
		draggingTabId.value = null;
	}
}

function handleDropOnList(e: DragEvent) {
	if (dropTargetIndex.value !== null) return;
	if (!e.dataTransfer) return;
	try {
		const raw = e.dataTransfer.getData("application/json");
		if (!raw) return;
		const data = JSON.parse(raw);
		if (!data?.sessionId || !data.tabId) return;

		emit("move-tab", {
			sourceSessionId: data.sessionId,
			targetSessionId: props.session.id,
			tabId: data.tabId,
			targetIndex: props.session.tabs.length,
		});
	} catch {
		// ignore invalid data
	} finally {
		dropTargetIndex.value = null;
		dropPosition.value = null;
		draggingTabId.value = null;
	}
}
</script>

<template>
  <section
    class="session-card session-section"
    :class="{
      'is-nightly': session.isNightly,
      'is-pinned': session.pinned,
      'is-starred': session.starred,
    }"
    :style="session.color ? { borderLeft: `3px solid ${COLOR_HEX_MAP[session.color]}` } : undefined"
  >
    <!-- Sticky Section Header (Better History style) -->
    <header class="session-sticky-header">
      <div class="header-left">
        <button
          type="button"
          class="collapse-btn"
          :title="isExpanded ? 'Collapse' : 'Expand'"
          @click="isExpanded = !isExpanded"
        >
          <ChevronDown v-if="isExpanded" :size="15" />
          <ChevronRight v-else :size="15" />
        </button>

        <div class="title-meta-group">
          <input
            v-if="isEditingTitle"
            ref="titleInputField"
            v-model="titleInput"
            class="title-input"
            @blur="saveTitle"
            @keydown.enter="saveTitle"
            @keydown.esc="isEditingTitle = false"
          >
          <h3
            v-else
            class="session-title"
            title="Double-click to rename"
            @dblclick="startEditing"
          >
            {{ session.title }}
          </h3>

          <div class="session-meta">
            <span class="meta-date">{{ formattedDate }}</span>
            <span class="meta-separator">•</span>
            <span class="meta-count">{{ session.tabs.length }} tabs</span>
            <span v-if="session.pinned" class="pinned-badge">
              <Pin :size="11" /> Pinned
            </span>
            <span v-if="session.starred" class="starred-badge">
              <Star :size="11" fill="currentColor" /> Starred
            </span>
            <span v-if="session.isNightly" class="nightly-badge">
              <Moon :size="11" /> Nightly
            </span>
            <span
              v-if="session.color"
              class="session-color-pill"
              :style="{ backgroundColor: COLOR_HEX_MAP[session.color] }"
              :title="`Color: ${session.color}`"
            />
          </div>
        </div>
      </div>

      <!-- Action buttons on the right -->
      <div class="header-actions">
        <!-- Star Toggle Button -->
        <button
          type="button"
          class="btn-action btn-star"
          :class="{ active: session.starred }"
          :title="session.starred ? 'Unstar session' : 'Star session'"
          @click="emit('toggle-star-session', session.id)"
        >
          <Star :size="13" :fill="session.starred ? 'currentColor' : 'none'" />
        </button>

        <button
          type="button"
          class="btn-action btn-pin"
          :class="{ active: session.pinned }"
          :title="session.pinned ? 'Unpin session' : 'Pin session'"
          @click="emit('toggle-pin', session.id)"
        >
          <Pin :size="13" />
        </button>

        <!-- Color Picker Popover -->
        <div class="color-picker-container">
          <button
            type="button"
            class="btn-action btn-color"
            :class="{ active: !!session.color }"
            :title="session.color ? `Color: ${session.color}` : 'Set session color'"
            @click="showColorPicker = !showColorPicker"
          >
            <span
              v-if="session.color"
              class="color-indicator-dot"
              :style="{ backgroundColor: COLOR_HEX_MAP[session.color] }"
            />
            <Palette v-else :size="13" />
          </button>

          <div
            v-if="showColorPicker"
            class="color-popover-backdrop"
            @click="showColorPicker = false"
          />
          <div v-if="showColorPicker" class="color-picker-dropdown">
            <div class="color-options-grid">
              <button
                v-for="color in TAB_GROUP_COLORS"
                :key="color"
                type="button"
                class="color-swatch-btn"
                :class="{ active: session.color === color }"
                :style="{ backgroundColor: COLOR_HEX_MAP[color] }"
                :title="color"
                @click="selectColor(color)"
              />
            </div>
            <button
              v-if="session.color"
              type="button"
              class="color-clear-btn"
              @click="selectColor(undefined)"
            >
              <X :size="11" />
              <span>Clear color</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          class="btn-action btn-karakeep"
          title="Sync session to Karakeep"
          @click="emit('sync-karakeep', session.id)"
        >
          <FolderSync :size="13" />
          <span class="btn-label">Sync</span>
        </button>

        <button
          type="button"
          class="btn-action btn-select-session"
          :class="{ active: isAllSelected }"
          :title="isAllSelected ? 'Deselect all in session' : 'Select all in session'"
          @click="emit('toggle-select-session', session.id)"
        >
          <CheckSquare :size="13" />
          <span class="btn-label">{{ isAllSelected ? 'Deselect' : 'Select All' }}</span>
        </button>

        <button
          type="button"
          class="btn-action btn-restore"
          title="Restore session in new window"
          @click="emit('restore', session.id)"
        >
          <ExternalLink :size="13" />
          <span class="btn-label">Restore</span>
        </button>

        <ExportMenu :session="session" />

        <button
          type="button"
          class="btn-action btn-delete"
          title="Delete session"
          @click="emit('delete', session.id)"
        >
          <Trash2 :size="13" />
        </button>
      </div>
    </header>

    <!-- Tags Row (Clean inline chips) -->
    <div v-if="session.tags.length > 0 || isAddingTag" class="tags-row">
      <span
        v-for="tag in session.tags"
        :key="tag"
        class="tag-pill"
      >
        #{{ tag }}
        <button
          type="button"
          class="tag-remove"
          title="Remove tag"
          @click.stop="emit('remove-tag', session.id, tag)"
        >
          <X :size="10" />
        </button>
      </span>

      <div v-if="isAddingTag" class="add-tag-form">
        <input
          v-model="tagInput"
          placeholder="tag name..."
          class="tag-input"
          autofocus
          @blur="handleAddTag"
          @keydown.enter="handleAddTag"
          @keydown.esc="isAddingTag = false"
        >
      </div>
      <button
        v-else
        type="button"
        class="btn-add-tag"
        title="Add tag"
        @click="isAddingTag = true"
      >
        <Plus :size="11" />
        <span>Tag</span>
      </button>
    </div>
    <div v-else class="tags-row-empty">
      <button
        type="button"
        class="btn-add-tag subtle"
        title="Add tag"
        @click="isAddingTag = true"
      >
        <Plus :size="11" />
        <span>Add Tag</span>
      </button>
    </div>

    <!-- Borderless Tab List (Better History style) -->
    <div
      v-if="isExpanded"
      class="tabs-list"
      :class="{ 'selection-active': selectionModeActive }"
      @dragover.prevent
      @drop.prevent="handleDropOnList"
    >
      <div
        v-for="(tab, index) in session.tabs"
        :key="tab.id"
        class="tab-item"
        :class="{
          'is-dragging': draggingTabId === tab.id,
          'drop-target-before': dropTargetIndex === index && dropPosition === 'before',
          'drop-target-after': dropTargetIndex === index && dropPosition === 'after',
          'is-selected': isTabSelected(tab.id),
        }"
        draggable="true"
        @dragstart="handleDragStart($event, tab)"
        @dragend="handleDragEnd"
        @dragover.prevent="handleDragOver($event, index)"
        @dragleave="handleDragLeave($event, index)"
        @drop.prevent="handleDrop($event, index)"
        @click="handleTabClick(tab, index, $event)"
      >
        <div class="tab-checkbox-wrapper" @click.stop>
          <input
            type="checkbox"
            class="tab-checkbox"
            :checked="isTabSelected(tab.id)"
            :aria-label="`Select ${tab.title || tab.url}`"
            @click="handleCheckboxClick(tab, index, $event)"
          >
        </div>

        <div class="tab-leading">
          <img
            :src="getFaviconUrl(tab.url)"
            class="tab-favicon"
            alt=""
            loading="lazy"
            @error="($event.target as HTMLElement).style.display = 'none'"
          >
          <Globe :size="14" class="tab-favicon-fallback" />
        </div>

        <div class="tab-body">
          <div class="tab-main-line">
            <span class="tab-title" :title="tab.title || tab.url">{{ tab.title || tab.url }}</span>
            <span
              v-if="tab.groupTitle"
              class="group-badge"
              :class="`group-${tab.groupColor || 'blue'}`"
            >
              {{ tab.groupTitle }}
            </span>
          </div>

          <!-- Per-tab note snippet -->
          <div
            v-if="tab.note && editingNoteTabId !== tab.id"
            class="tab-note-snippet"
            :title="tab.note"
            @click.stop="toggleNoteEditor(tab)"
          >
            <FileText :size="11" class="tab-note-icon" />
            <span class="tab-note-text">{{ tab.note }}</span>
          </div>

          <!-- Per-tab inline note editor -->
          <div
            v-if="editingNoteTabId === tab.id"
            class="tab-note-editor"
            @click.stop
          >
            <input
              ref="noteInputField"
              v-model="noteInput"
              type="text"
              placeholder="Add note to tab... (Enter to save, Esc to cancel)"
              class="tab-note-input"
              @blur="saveTabNote(tab.id)"
              @keydown.enter.prevent="saveTabNote(tab.id)"
              @keydown.esc.prevent="cancelNoteEditor"
            >
          </div>

          <div class="tab-sub-line" :title="tab.url">
            {{ tab.url }}
          </div>
        </div>

        <div class="tab-trailing">
          <!-- Star toggle for tab -->
          <button
            type="button"
            class="btn-tab-action btn-tab-star"
            :class="{ active: tab.starred }"
            :title="tab.starred ? 'Unstar tab' : 'Star tab'"
            @click.stop="emit('toggle-star-tab', session.id, tab.id)"
          >
            <Star :size="12" :fill="tab.starred ? 'currentColor' : 'none'" />
          </button>

          <!-- Inline note button on hover -->
          <button
            type="button"
            class="btn-tab-action btn-tab-note"
            :class="{ 'has-note': !!tab.note, active: editingNoteTabId === tab.id }"
            :title="tab.note ? 'Edit note' : 'Add note'"
            @click.stop="toggleNoteEditor(tab)"
          >
            <FileText :size="12" />
          </button>

          <span class="tab-time">{{ formattedTime }}</span>
          <button
            type="button"
            class="btn-detach-tab"
            title="Detach / Open in New Window"
            @click.stop="handleDetachTab(tab.url)"
          >
            <SquareArrowOutUpRight :size="12" />
          </button>
          <button
            type="button"
            class="btn-remove-tab"
            title="Remove tab from session"
            @click.stop="emit('remove-tab', session.id, tab.id)"
          >
            <X :size="12" />
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<style scoped>
.session-section {
  display: flex;
  flex-direction: column;
  border-bottom: 1px solid var(--border-subtle);
  background: transparent;
  padding: 0;
  margin: 0;
}

/* Sticky Header with backdrop blur */
.session-sticky-header {
  position: sticky;
  top: var(--header-height);
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 10px 24px;
  background: var(--bg-surface-glass);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-bottom: 1px solid var(--border-subtle);
  border-top: 1px solid var(--border-subtle);
}

.header-left {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.collapse-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  cursor: pointer;
  border-radius: 4px;
  transition: all 0.15s ease;
  flex-shrink: 0;
}

.collapse-btn:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.title-meta-group {
  display: flex;
  align-items: baseline;
  gap: 12px;
  min-width: 0;
  flex-wrap: wrap;
}

.session-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
}

.session-title:hover {
  color: var(--accent);
}

.title-input {
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 14px;
  font-weight: 600;
  padding: 2px 6px;
  border-radius: 4px;
  outline: none;
}

.session-meta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 12px;
  color: var(--text-muted);
}

.meta-separator {
  opacity: 0.5;
}

.pinned-badge,
.nightly-badge,
.starred-badge {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  padding: 1px 6px;
  border-radius: 3px;
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
}

.pinned-badge {
  background: var(--bg-active-pill);
  color: var(--accent);
}

.nightly-badge {
  background: rgba(168, 85, 247, 0.12);
  color: #c084fc;
}

.starred-badge {
  background: rgba(251, 191, 36, 0.12);
  color: #fbbf24;
}

.session-color-pill {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.btn-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: transparent;
  color: var(--text-secondary);
  border: 1px solid var(--border-color);
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.15s ease;
}

.btn-action:hover {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
  border-color: var(--border-hover);
}

.btn-pin.active,
.btn-select-session.active {
  color: var(--accent);
  border-color: var(--accent);
  background: var(--bg-active-pill);
}

.btn-star.active {
  color: var(--warning, #fbbf24);
  border-color: var(--warning, #fbbf24);
  background: rgba(251, 191, 36, 0.12);
}

.color-picker-container {
  position: relative;
  display: inline-flex;
}

.btn-color.active {
  border-color: var(--border-hover);
}

.color-indicator-dot {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  display: inline-block;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
}

.color-popover-backdrop {
  position: fixed;
  inset: 0;
  z-index: 99;
}

.color-picker-dropdown {
  position: absolute;
  top: calc(100% + 6px);
  right: 0;
  z-index: 100;
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  border-radius: 8px;
  padding: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.25);
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 130px;
}

.color-options-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.color-swatch-btn {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 2px solid transparent;
  cursor: pointer;
  transition: transform 0.15s ease, border-color 0.15s ease;
  padding: 0;
}

.color-swatch-btn:hover {
  transform: scale(1.2);
}

.color-swatch-btn.active {
  border-color: var(--text-primary);
  transform: scale(1.1);
}

.color-clear-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  background: transparent;
  border: 1px dashed var(--border-color);
  border-radius: 4px;
  color: var(--text-muted);
  font-size: 10px;
  padding: 3px 6px;
  cursor: pointer;
  transition: all 0.15s ease;
  margin-top: 2px;
}

.color-clear-btn:hover {
  color: var(--text-primary);
  border-color: var(--border-hover);
  background: var(--bg-surface-hover);
}

.btn-delete:hover {
  color: var(--danger);
  border-color: var(--danger);
  background: var(--danger-bg);
}

/* Tags Row */
.tags-row,
.tags-row-empty {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 4px 24px 6px 58px;
  flex-wrap: wrap;
}

.tag-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--accent);
  background: var(--bg-active-pill);
  padding: 2px 7px;
  border-radius: 3px;
  font-weight: 500;
}

.tag-remove {
  background: transparent;
  border: none;
  color: var(--accent);
  cursor: pointer;
  padding: 0;
  display: flex;
  align-items: center;
  opacity: 0.7;
}

.tag-remove:hover {
  opacity: 1;
}

.btn-add-tag {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  font-size: 11px;
  cursor: pointer;
  padding: 2px 6px;
  border-radius: 3px;
  transition: all 0.15s ease;
}

.btn-add-tag:hover {
  color: var(--text-primary);
  background: var(--bg-surface-hover);
}

.btn-add-tag.subtle {
  opacity: 0.6;
}
.btn-add-tag.subtle:hover {
  opacity: 1;
}

.tag-input {
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 3px;
  outline: none;
}

/* Borderless Tab List */
.tabs-list {
  display: flex;
  flex-direction: column;
}

.tab-item {
  position: relative;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 24px 8px 21px;
  border-bottom: 1px solid var(--border-subtle);
  border-left: 3px solid transparent;
  cursor: pointer;
  transition: background 0.12s ease, border-color 0.12s ease;
}

.tab-item.is-dragging {
  opacity: 0.35;
  background: var(--bg-surface-hover);
}

.tab-item.drop-target-before::before {
  content: "";
  position: absolute;
  top: -1px;
  left: 24px;
  right: 24px;
  height: 2px;
  background: var(--accent);
  z-index: 10;
  pointer-events: none;
  border-radius: 1px;
}

.tab-item.drop-target-after::after {
  content: "";
  position: absolute;
  bottom: -1px;
  left: 24px;
  right: 24px;
  height: 2px;
  background: var(--accent);
  z-index: 10;
  pointer-events: none;
  border-radius: 1px;
}

.tab-item:last-child {
  border-bottom: none;
}

.tab-item:hover {
  background: var(--bg-surface-hover);
}

.tab-item.is-selected {
  background: var(--bg-active-pill);
  border-left-color: var(--accent);
}

.tab-item.is-selected:hover {
  background: var(--bg-surface-hover);
}

.tab-checkbox-wrapper {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.tab-item:hover .tab-checkbox-wrapper,
.tab-item.is-selected .tab-checkbox-wrapper,
.tabs-list.selection-active .tab-checkbox-wrapper {
  opacity: 1;
}

.tab-checkbox {
  width: 15px;
  height: 15px;
  margin: 0;
  cursor: pointer;
  accent-color: var(--accent);
  border-radius: 3px;
}

.tab-item:hover {
  background: var(--bg-surface-hover);
}

.tab-leading {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.tab-favicon {
  width: 16px;
  height: 16px;
  border-radius: 2px;
}

.tab-favicon-fallback {
  color: var(--text-muted);
}

.tab-body {
  display: flex;
  flex-direction: column;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.tab-main-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.tab-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-primary);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-item:hover .tab-title {
  color: var(--accent);
}

.tab-sub-line {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tab-note-snippet {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 11px;
  color: var(--accent);
  background: var(--bg-active-pill);
  padding: 1px 6px;
  border-radius: 3px;
  max-width: fit-content;
  cursor: pointer;
  transition: all 0.12s ease;
}

.tab-note-snippet:hover {
  filter: brightness(1.15);
}

.tab-note-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 450px;
}

.tab-note-editor {
  margin: 2px 0;
}

.tab-note-input {
  width: 100%;
  max-width: 480px;
  background: var(--bg-input);
  border: 1px solid var(--accent);
  color: var(--text-primary);
  font-size: 11px;
  padding: 2px 6px;
  border-radius: 3px;
  outline: none;
}

.tab-trailing {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.btn-tab-action {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 3px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.12s ease;
}

.tab-item:hover .btn-tab-action {
  opacity: 0.6;
}

.tab-item:hover .btn-tab-action:hover {
  opacity: 1;
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.btn-tab-action.active {
  opacity: 1;
}

.btn-tab-action.has-note {
  opacity: 0.85;
  color: var(--accent);
}

.btn-tab-star.active {
  color: var(--warning, #fbbf24);
}

.btn-tab-star:hover {
  color: var(--warning, #fbbf24);
}

.tab-time {
  font-size: 11px;
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.btn-detach-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 3px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.12s ease;
}

.tab-item:hover .btn-detach-tab {
  opacity: 1;
}

.btn-detach-tab:hover {
  background: var(--bg-hover);
  color: var(--accent);
}

.btn-remove-tab {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  background: transparent;
  border: none;
  color: var(--text-muted);
  border-radius: 3px;
  cursor: pointer;
  opacity: 0;
  transition: all 0.12s ease;
}

.tab-item:hover .btn-remove-tab {
  opacity: 1;
}

.btn-remove-tab:hover {
  background: var(--danger-bg);
  color: var(--danger);
}

/* Tab Group Badges */
.group-badge {
  font-size: 10px;
  padding: 1px 6px;
  border-radius: 3px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  flex-shrink: 0;
}

.group-grey { background: rgba(148, 163, 184, 0.15); color: #94a3b8; }
.group-blue { background: rgba(56, 189, 248, 0.15); color: #38bdf8; }
.group-red { background: rgba(248, 113, 113, 0.15); color: #f87171; }
.group-yellow { background: rgba(251, 191, 36, 0.15); color: #fbbf24; }
.group-green { background: rgba(52, 211, 153, 0.15); color: #34d399; }
.group-pink { background: rgba(244, 114, 182, 0.15); color: #f472b6; }
.group-purple { background: rgba(192, 132, 252, 0.15); color: #c084fc; }
.group-cyan { background: rgba(34, 211, 238, 0.15); color: #22d3ee; }
.group-orange { background: rgba(251, 146, 60, 0.15); color: #fb923c; }
</style>
