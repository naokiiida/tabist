<script setup lang="ts">
/**
 * The single-key shortcuts of the timeline: the vim keys, the leader
 * sequences with their which-key popover, and the cheat sheet. App renders
 * it once with no props.
 *
 * While the "Vim keys" switch (`tabist:keymap`, Options › Keyboard) is on,
 * it installs the user's bindings (`VIM_BINDINGS` and `LEADER_BINDINGS`
 * with their overrides) as key layers running registry commands; turned
 * off (on any page), the layers go away at once, so no single-key shortcut
 * is left (WCAG 2.1.4). Nothing is installed until the stored value has
 * been read; a change to the leader or a binding reinstalls them.
 *
 * The leader (Space by default) starts a sequence only from a row or the
 * page: on a button, a checkbox or in a text field it keeps its own
 * meaning. A sequence pending for `WHICH_KEY_DELAY_MS` shows its next keys.
 *
 * `?` (`nav.help`) opens the cheat sheet.
 */
import { Keyboard, X } from "@lucide/vue";
import {
	computed,
	type EffectScope,
	effectScope,
	inject,
	nextTick,
	onBeforeUnmount,
	onMounted,
	onScopeDispose,
	shallowRef,
	useId,
	useTemplateRef,
	watch,
} from "vue";
import {
	createKeymap,
	createSequenceMatcher,
	eventChord,
	formatChords,
	type KeyBinding,
	type Keymap,
	type KeyOverrides,
	LEADER_GROUPS,
	LEADER_TIMEOUT_MS,
	type LeaderKey,
	parseSequence,
	WHICH_KEY_DELAY_MS,
	whichKeyItems,
} from "../../commands/keymap";
import { inOverlay, KEY_HINTS_EVENT } from "../../commands/nav";
import { VIM_KEY_HELP } from "../../commands/navHelp";
import type { CommandRegistry } from "../../commands/types";
import { KEY_LAYER, useKeyLayer } from "../../composables/useKeyLayer";
import { targetsAt, useKeymap } from "../../composables/useKeymap";
import { useKeymapPrefs } from "../../composables/useKeymapPrefs";
import { t, tn } from "../../i18n";
import ModalDialog from "../../ui/ModalDialog.vue";
import { COMMAND_REGISTRY } from "../context/commands";

const registry = inject(COMMAND_REGISTRY, null);
const prefs = useKeymapPrefs();
const vimOn = computed(() => prefs.loaded.value && prefs.vim.value);

const titleOf = (command: string) => registry?.get(command)?.title ?? command;

// --- Installing the keys ----------------------------------------------------

/**
 * Above the selection's Esc: while a leader sequence is pending, Esc
 * cancels it (and nothing else); below menus and dialogs.
 */
const LEADER_LAYER = KEY_LAYER.SELECTION + 50;

/** Focus on these keeps Space (and the leader) for itself */
const CONTROLS = [
	"button",
	"input",
	"select",
	"textarea",
	"summary",
	'[contenteditable]:not([contenteditable="false"])',
	...[
		"button",
		"checkbox",
		"radio",
		"switch",
		"tab",
		"slider",
		"spinbutton",
		"combobox",
		"textbox",
	].map((role) => `[role="${role}"]`),
].join(",");

function onControl(event: KeyboardEvent): boolean {
	const el = event.composedPath()[0] ?? event.target;
	return el instanceof Element && el.matches(CONTROLS);
}

/** The first chord of a binding; null when it does not parse */
function firstChord(binding: KeyBinding, leader: LeaderKey): string | null {
	try {
		return parseSequence(binding.keys, { leader })[0];
	} catch {
		return null;
	}
}

/** A leader sequence under way, as a rebuilt layer takes it over */
interface PendingLeader {
	chords: readonly string[];
	/** `event.timeStamp` of its last key (the `performance.now()` clock) */
	at: number;
}

/**
 * The leader sequences as their own key layer. Unlike the vim layer it
 * starts only on the leader chord and only off controls, waits
 * `LEADER_TIMEOUT_MS` for the next key (the which-key popover is up), and
 * lets Esc cancel it. A key the sequence does not bind drops it (and does
 * what it otherwise does), as does a click or a focus change.
 *
 * `resume` continues a sequence the layer it replaces had pending (the
 * keymap changed in Options mid-sequence), if it is still a prefix of the
 * new bindings, with the time it had left.
 */
function useLeaderKeys(
	commands: CommandRegistry,
	bindings: readonly KeyBinding[],
	leader: LeaderKey,
	resume: PendingLeader | null = null,
) {
	const keymap = createKeymap(bindings, { leader });
	const matcher = createSequenceMatcher(keymap, LEADER_TIMEOUT_MS);
	const leaderChord = parseSequence(leader)[0];
	const pending = shallowRef<readonly string[]>([]);
	let timer: ReturnType<typeof setTimeout> | undefined;
	let lastAt = 0;

	function drop() {
		clearTimeout(timer);
		matcher.reset();
		pending.value = [];
	}

	function hold(at: number, wait = LEADER_TIMEOUT_MS) {
		clearTimeout(timer);
		lastAt = at;
		pending.value = matcher.pending;
		timer = setTimeout(drop, wait);
	}

	if (resume) {
		const left = LEADER_TIMEOUT_MS - (performance.now() - resume.at);
		if (left > 0 && matcher.resume(resume.chords, resume.at)) {
			hold(resume.at, left);
		}
	}

	// Focus that moves while a sequence is pending (a click into the search
	// box, say) drops it: keys typed in a text field, Esc included, never
	// reach this layer, and a stale prefix must not complete later
	function onFocusMove() {
		if (pending.value.length > 0) drop();
	}
	document.addEventListener("focusin", onFocusMove, true);
	document.addEventListener("pointerdown", onFocusMove, true);

	onScopeDispose(() => {
		clearTimeout(timer);
		document.removeEventListener("focusin", onFocusMove, true);
		document.removeEventListener("pointerdown", onFocusMove, true);
	});

	useKeyLayer(LEADER_LAYER, (event) => {
		const chord = eventChord(event);
		if (!chord) return;
		if (pending.value.length === 0) {
			if (chord !== leaderChord || inOverlay() || onControl(event)) return;
		} else if (chord === "Escape") {
			drop();
			return true;
		}
		const result = matcher.feed(chord, event.timeStamp);
		if (result.kind === "pending") {
			hold(event.timeStamp);
			return true;
		}
		drop();
		if (result.kind === "none") return;
		// A completed sequence is consumed even where its command does not
		// apply: its last key must not run a vim key as well
		const target = targetsAt(document.activeElement).find((target) =>
			commands.canRun(result.command, target),
		);
		if (target) commands.run(result.command, target);
		return true;
	});

	/** The sequence under way, for the layer that replaces this one */
	function snapshot(): PendingLeader | null {
		return pending.value.length > 0
			? { chords: pending.value, at: lastAt }
			: null;
	}

	return { keymap, pending, snapshot };
}

// The layers live in their own scope, stopped when the switch goes off
let vimScope: EffectScope | undefined;
// The live leader layer's pending sequence, read when it is replaced
let leaderSnapshot: (() => PendingLeader | null) | undefined;

function stopVim() {
	leaderSnapshot = undefined;
	vimScope?.stop();
	vimScope = undefined;
}

watch(
	[vimOn, prefs.leader, prefs.bindings],
	([on, leader, bindings]) => {
		// A keymap edit (in Options, say) rebuilds the layers: a leader
		// sequence under way carries over when the new keymap still has it
		const carried = leaderSnapshot?.() ?? null;
		// (Short-circuits on the first, immediate run: whichKey comes later)
		const whichKeyShown = carried !== null && whichKey.value !== null;
		stopVim();
		if (!on || !registry) return;
		vimScope = effectScope(true);
		vimScope.run(() => {
			const leaderChord = parseSequence(leader)[0];
			const led = bindings.filter((b) => firstChord(b, leader) === leaderChord);
			const plain = bindings.filter((b) => !led.includes(b));
			// Keys typed in a menu or dialog never reach the sequence matcher: a
			// `d` there must not pair with a `d` on the row once it closes
			useKeymap(registry, plain, { enabled: () => !inOverlay() });
			const keys = useLeaderKeys(registry, led, leader, carried);
			leaderSnapshot = keys.snapshot;
			const chords = keys.pending.value;
			// Carried over: the which-key popover stays as it was
			if (chords.length > 0 && whichKeyShown) {
				whichKey.value = { keymap: keys.keymap, pending: chords };
			} else if (chords.length > 0) {
				showWhichKey(keys.keymap, chords);
			}
			watch(keys.pending, (next) => showWhichKey(keys.keymap, next));
			onScopeDispose(() => showWhichKey(keys.keymap, []));
		});
	},
	{ immediate: true },
);
onScopeDispose(stopVim);

// --- Which-key ----------------------------------------------------------------

const whichKey = shallowRef<{
	keymap: Keymap;
	pending: readonly string[];
} | null>(null);
let whichKeyTimer: ReturnType<typeof setTimeout> | undefined;

/** Shows the next keys once a sequence has been pending for a moment */
function showWhichKey(keymap: Keymap, pending: readonly string[]) {
	clearTimeout(whichKeyTimer);
	if (pending.length === 0) {
		whichKey.value = null;
	} else if (whichKey.value) {
		whichKey.value = { keymap, pending };
	} else {
		whichKeyTimer = setTimeout(() => {
			whichKey.value = { keymap, pending };
		}, WHICH_KEY_DELAY_MS);
	}
}
onScopeDispose(() => clearTimeout(whichKeyTimer));

/** A group's label: known leader groups by name, others by size */
function groupLabel(sequence: readonly string[], count: number): string {
	return (
		LEADER_GROUPS[sequence.slice(1).join(" ")] ??
		tn("timeline_moreCommands", count)
	);
}

const whichKeyView = computed(() => {
	const state = whichKey.value;
	if (!state) return null;
	const { keymap, pending } = state;
	return {
		prefix: pending.flatMap((chord) => formatChords(chord)),
		title:
			pending.length === 1
				? t("timeline_leader")
				: groupLabel(pending, whichKeyItems(keymap, pending).length),
		items: whichKeyItems(keymap, pending).map((item) => ({
			chord: item.chord,
			keys: formatChords(item.chord).join(" "),
			label:
				item.kind === "command"
					? titleOf(item.command)
					: `${groupLabel(item.sequence, item.count)}…`,
			group: item.kind === "group",
		})),
	};
});

const whichKeyEl = useTemplateRef<HTMLElement>("whichKeyEl");
watch(
	() => whichKeyView.value !== null,
	(open) => {
		const el = whichKeyEl.value;
		if (!el?.showPopover) return;
		const shown = el.matches(":popover-open");
		if (open && !shown) el.showPopover();
		else if (!open && shown) el.hidePopover();
	},
	{ flush: "post" },
);

// --- The cheat sheet ----------------------------------------------------------

interface SheetSection {
	title: string;
	rows: { label: string; keys: string[][] }[];
}

/** The cheat sheet with the user's keys, formatted for this platform */
function cheatSheet(
	bindings: readonly KeyBinding[],
	overrides: KeyOverrides,
	leader: LeaderKey,
): SheetSection[] {
	const keysOf = new Map<string, string[]>();
	for (const b of bindings) {
		const list = keysOf.get(b.command) ?? [];
		list.push(b.keys);
		keysOf.set(b.command, list);
	}
	const format = (keys: string) => formatChords(keys, { leader });
	const covered = new Set<string>();
	const out: SheetSection[] = [];
	for (const group of VIM_KEY_HELP) {
		const rows: SheetSection["rows"] = [];
		for (const entry of group.entries) {
			for (const c of entry.commands) covered.add(c);
			const rebound = entry.commands.some((c) => Object.hasOwn(overrides, c));
			const own =
				entry.display && !rebound
					? entry.display
					: entry.commands.flatMap((c) => keysOf.get(c) ?? []);
			const keys = [...own, ...(entry.also ?? [])];
			if (keys.length > 0)
				rows.push({ label: entry.label, keys: keys.map(format) });
		}
		if (rows.length > 0) out.push({ title: group.title, rows });
	}
	const more = [...keysOf]
		.filter(([command]) => !covered.has(command))
		.map(([command, keys]) => ({
			label: titleOf(command),
			keys: keys.map(format),
		}));
	if (more.length > 0) {
		out.push({ title: t("timeline_sessionsAndTabs"), rows: more });
	}
	return out;
}

const sections = computed(() =>
	cheatSheet(prefs.bindings.value, prefs.overrides.value, prefs.leader.value),
);
const titleId = `${useId()}-title`;
const isOpen = shallowRef(false);
const closeButton = useTemplateRef<HTMLButtonElement>("closeButton");

async function open() {
	if (isOpen.value) return;
	isOpen.value = true;
	await nextTick();
	closeButton.value?.focus();
}

function close() {
	isOpen.value = false;
}

const footerText = t(
	"timeline_keyHintsFooter",
	t(
		"timeline_settingsPath",
		t("common_settings"),
		t("options_section_keyboard_label"),
	),
);

function openSettings() {
	if (typeof chrome !== "undefined" && chrome.runtime?.openOptionsPage) {
		void chrome.runtime.openOptionsPage();
	}
}

onMounted(() => window.addEventListener(KEY_HINTS_EVENT, open));
onBeforeUnmount(() => window.removeEventListener(KEY_HINTS_EVENT, open));
</script>

<template>
  <ModalDialog
    v-if="isOpen"
    :title-id="titleId"
    dialog-class="key-hints-dialog"
    @close="close"
  >
    <template #header>
      <header class="key-hints-header">
        <Keyboard :size="16" :stroke-width="1.75" class="key-hints-icon" />
        <h2 :id="titleId" class="key-hints-title">{{ t("commands_keyboardShortcuts") }}</h2>
        <button
          ref="closeButton"
          type="button"
          class="key-hints-close"
          :aria-label="t('common_close')"
          @click="close"
        >
          <X :size="16" :stroke-width="1.75" />
        </button>
      </header>
    </template>

    <div class="key-hints-body">
      <section
        v-for="section in sections"
        :key="section.title"
        class="key-hints-group"
      >
        <h3 class="key-hints-group-title">{{ section.title }}</h3>
        <dl class="key-hints-list">
          <div
            v-for="(row, r) in section.rows"
            :key="`${r}-${row.label}`"
            class="key-hints-row"
          >
            <dt class="key-hints-label">{{ row.label }}</dt>
            <dd class="key-hints-keys">
              <template v-for="(chords, i) in row.keys" :key="i">
                <span v-if="i > 0" class="key-hints-or">{{ t("timeline_keysOr") }}</span>
                <span class="key-hints-binding"><kbd
                  v-for="(chord, j) in chords"
                  :key="j"
                >{{ chord }}</kbd></span>
              </template>
            </dd>
          </div>
        </dl>
      </section>
    </div>

    <template #footer>
      <footer class="key-hints-footer">
        <span>{{ footerText }}</span>
        <button type="button" class="key-hints-settings" @click="openSettings">
          {{ t("timeline_openSettings") }}
        </button>
      </footer>
    </template>
  </ModalDialog>

  <!-- Which-key: a top-layer popover that never takes focus -->
  <div
    ref="whichKeyEl"
    popover="manual"
    class="which-key"
    role="status"
    :aria-label="t('timeline_nextKeys')"
  >
    <template v-if="whichKeyView">
      <div class="which-key-head">
        <span class="which-key-prefix"><kbd
          v-for="(chord, i) in whichKeyView.prefix"
          :key="i"
        >{{ chord }}</kbd></span>
        <span class="which-key-title">{{ whichKeyView.title }}</span>
        <span class="which-key-hint">{{ t("timeline_escToCancel") }}</span>
      </div>
      <ul class="which-key-list">
        <li
          v-for="item in whichKeyView.items"
          :key="item.chord"
          class="which-key-item"
          :class="{ 'is-group': item.group }"
          :data-chord="item.chord"
        >
          <kbd>{{ item.keys }}</kbd>
          <span class="which-key-label">{{ item.label }}</span>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.key-hints-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--border-color);
}

.key-hints-icon {
  color: var(--accent-text);
}

.key-hints-title {
  flex: 1;
  margin: 0;
  font-size: var(--text-xl);
  font-weight: 600;
  color: var(--text-primary);
}

.key-hints-close {
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  background: transparent;
  border: none;
  border-radius: var(--radius-md);
  color: var(--text-muted);
  cursor: pointer;
}

.key-hints-close:hover,
.key-hints-close:focus-visible {
  background: var(--bg-surface-hover);
  color: var(--text-primary);
}

.key-hints-body {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
  gap: 16px 28px;
  padding: 16px 20px;
  overflow-y: auto;
}

.key-hints-group-title {
  margin: 0 0 6px;
  font-size: calc(var(--text-2xs) * var(--caps-scale));
  font-weight: var(--caps-weight);
  letter-spacing: var(--caps-tracking);
  text-transform: uppercase;
  color: var(--caps-color);
}

.key-hints-list {
  margin: 0;
}

.key-hints-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 3px 0;
}

.key-hints-label {
  font-size: var(--text-sm);
  color: var(--text-secondary);
}

.key-hints-keys {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  align-items: baseline;
  gap: 4px;
  margin: 0;
}

.key-hints-binding {
  display: inline-flex;
  gap: 2px;
}

.key-hints-or {
  font-size: var(--text-2xs);
  color: var(--text-muted);
}

.key-hints-keys kbd {
  min-width: 18px;
  padding: 1px 5px;
  font-family: inherit;
  font-size: var(--text-xs);
  font-weight: 600;
  text-align: center;
  color: var(--text-primary);
  background: var(--bg-surface-elevated);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
}

.key-hints-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 20px;
  border-top: 1px solid var(--border-subtle);
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.key-hints-settings {
  padding: 0;
  background: none;
  border: none;
  font: inherit;
  color: var(--accent-text);
  text-decoration: underline;
  cursor: pointer;
  white-space: nowrap;
}

/* Hidden by the UA's [popover] rule until shown: set display only when open */
.which-key {
  position: fixed;
  inset: auto auto 24px 50%;
  translate: -50% 0;
  width: max-content;
  max-width: min(560px, calc(100vw - 32px));
  margin: 0;
  padding: 10px 14px 12px;
  background: var(--bg-surface-elevated);
  color: var(--text-primary);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-popover);
}

.which-key:popover-open {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.which-key-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: var(--text-sm);
}

.which-key-prefix {
  display: inline-flex;
  gap: 2px;
}

.which-key-title {
  flex: 1;
  font-weight: 600;
}

.which-key-hint {
  font-size: var(--text-xs);
  color: var(--text-muted);
}

.which-key-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 4px 20px;
  margin: 0;
  padding: 0;
  list-style: none;
}

.which-key-item {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: var(--text-sm);
  color: var(--text-secondary);
}

.which-key-item.is-group .which-key-label {
  color: var(--accent-text);
}

.which-key kbd {
  min-width: 18px;
  padding: 1px 5px;
  font-family: inherit;
  font-size: var(--text-xs);
  font-weight: 600;
  text-align: center;
  color: var(--text-primary);
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-sm);
}
</style>
