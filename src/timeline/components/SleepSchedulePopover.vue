<script lang="ts">
import { onScopeDispose, type ShallowRef, shallowRef } from "vue";
import { t, tFormat } from "../../i18n";
import { getSettings } from "../../storage/db";
import { SETTINGS_KEY } from "../../storage/keys";
import { DEFAULT_SETTINGS, type Settings } from "../../types/session";

/** The service worker's daily sleep alarm (src/background/service-worker.ts) */
export const DAILY_SLEEP_ALARM = "tabist_daily_sleep_alarm";

/** What the chip shows: whether the routine runs, and when ("HH:MM") */
export interface SleepScheduleSummary {
	enabled: boolean;
	time: string;
}

const MINUTE = 60 * 1000;

/** "7h 12m", "45m", "3h"; anything under a minute reads "1m". */
export function formatCountdown(ms: number): string {
	const minutes = Math.max(1, Math.ceil(ms / MINUTE));
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	if (h === 0) return t("timeline_countdownMinutes", m);
	return m === 0
		? t("timeline_countdownHours", h)
		: t("timeline_countdownHoursMinutes", h, m);
}

// Every chip on the page shares these
const CHIP_TIP = t("timeline_sleepChipTip");
const SCHEDULE_LABEL = t("timeline_sleepSchedule");
const NIGHTLY_SLEEP = t("timeline_nightlySleep");
const ALL_SETTINGS = t("timeline_allSettings");
const SLEEP_OFF = t("timeline_sleepOff");
const chipAriaLabel = tFormat("timeline_sleepChipLabel");
const nextSleepIn = tFormat("timeline_nextSleepIn");

/**
 * Whether `alarm` is what the service worker schedules for `schedule`: none
 * while off, else one at the set local time (to the nearest minute, since
 * the delay it is created with carries the milliseconds of "now").
 */
export function alarmMatches(
	alarm: { scheduledTime: number } | undefined,
	schedule: SleepScheduleSummary,
): boolean {
	if (!schedule.enabled) return alarm === undefined;
	if (!alarm) return false;
	const at = new Date(Math.round(alarm.scheduledTime / MINUTE) * MINUTE);
	const hhmm = `${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}`;
	return hhmm === schedule.time;
}

// ─── The schedule every chip shows ──────────────────────────────────────
// One storage read and one onChanged listener for all the chips on the
// page (the rail, the empty state, the Last Night header), kept while any
// chip is mounted.

const summary = shallowRef<SleepScheduleSummary | null>(null);
let subscribers = 0;
/** Bumped by each stored change, so a slower read can't undo a newer one */
let changeVersion = 0;

function acceptSettings(stored: Partial<Settings> | undefined): void {
	const settings = { ...DEFAULT_SETTINGS, ...(stored ?? {}) };
	const next: SleepScheduleSummary = {
		// The service worker schedules nothing without a time
		enabled:
			settings.scheduledSleepEnabled && Boolean(settings.scheduledSleepTime),
		time: settings.scheduledSleepTime,
	};
	const prev = summary.value;
	// Other settings change too (theme, backups): only a new schedule renders
	if (prev?.enabled === next.enabled && prev.time === next.time) return;
	summary.value = next;
}

function onSettingsChanged(
	changes: Record<string, chrome.storage.StorageChange>,
	area: string,
): void {
	if (area !== "local" || !(SETTINGS_KEY in changes)) return;
	changeVersion++;
	acceptSettings(
		changes[SETTINGS_KEY].newValue as Partial<Settings> | undefined,
	);
}

const hasStorage = () =>
	typeof chrome !== "undefined" && Boolean(chrome.storage?.onChanged);

/** The stored schedule, live; null until first read. Call in a setup. */
function useSleepScheduleSummary(): Readonly<
	ShallowRef<SleepScheduleSummary | null>
> {
	if (subscribers++ === 0 && hasStorage()) {
		chrome.storage.onChanged.addListener(onSettingsChanged);
		const version = changeVersion;
		void getSettings().then((stored) => {
			if (version === changeVersion) acceptSettings(stored);
		});
	}
	onScopeDispose(() => {
		if (--subscribers === 0 && hasStorage()) {
			chrome.storage.onChanged.removeListener(onSettingsChanged);
		}
	});
	return summary;
}
</script>

<script setup lang="ts">
/**
 * The nightly sleep time as a chip ("03:00", or "Off" while the routine is
 * off) that opens the schedule in a popover: the sleep fields and when the
 * next sleep runs. Hosted on the Nightly rail item, in the nightly
 * empty state and in the Last Night group header.
 *
 * The popover is a native `popover="auto"` in the top layer (no ancestor
 * clips it; opening another chip's popover closes this one) anchored under
 * the chip. Its settings store lives only while it is open: opening creates
 * one in its own effect scope, so the fields start from what is stored and
 * every edit is committed per key, like Options. The page never schedules:
 * the service worker reschedules the alarm when the stored time changes.
 */
import {
	computed,
	type EffectScope,
	effectScope,
	onBeforeUnmount,
	useId,
	useTemplateRef,
	watch,
} from "vue";
import { KEY_LAYER, useKeyLayer } from "../../composables/useKeyLayer";
import {
	createSettingsStore,
	type SettingsStore,
} from "../../composables/useSettings";
import SleepScheduleFields, {
	type SleepScheduleKey,
	type SleepSchedulePatch,
} from "../../ui/SleepScheduleFields.vue";
import { openSettings } from "../../utils/runtime";

/** How often an open popover re-reads the alarm after a schedule change */
const ALARM_POLL_MS = 150;
/** …and how many times, while the service worker catches up */
const ALARM_POLL_TRIES = 20;
/** The countdown's refresh while open */
const TICK_MS = 30 * 1000;

const schedule = useSleepScheduleSummary();

const uid = useId().replace(/[^\w-]/g, "-");
const anchorName = `--sleep-chip-${uid}`;
const idPrefix = `sleep-popover-${uid}-`;

const chip = useTemplateRef<HTMLButtonElement>("chip");
const panel = useTemplateRef<HTMLElement>("panel");

const isOpen = shallowRef(false);
/** The open popover's settings store; null while closed */
const store = shallowRef<SettingsStore | null>(null);
/** When the next sleep runs (the alarm's time); null when none is set */
const nextSleepAt = shallowRef<number | null>(null);
const now = shallowRef(Date.now());

let openScope: EffectScope | null = null;
/** Bumped to cancel an alarm read still waiting on the service worker */
let alarmRead = 0;

async function getAlarm(): Promise<chrome.alarms.Alarm | undefined> {
	if (typeof chrome === "undefined" || !chrome.alarms?.get) return undefined;
	return chrome.alarms.get(DAILY_SLEEP_ALARM);
}

/**
 * Reads the alarm, again for a little while until it matches the stored
 * schedule: the service worker reschedules it after the change lands.
 */
async function readAlarm(): Promise<void> {
	const read = ++alarmRead;
	for (let tries = 0; tries < ALARM_POLL_TRIES; tries++) {
		const alarm = await getAlarm().catch(() => undefined);
		if (read !== alarmRead) return;
		nextSleepAt.value = alarm?.scheduledTime ?? null;
		now.value = Date.now();
		const current = schedule.value;
		if (!current || alarmMatches(alarm, current)) return;
		await new Promise((resolve) => setTimeout(resolve, ALARM_POLL_MS));
		if (read !== alarmRead) return;
	}
}

/** Everything that lives only while the popover is open */
function setUpOpen(): void {
	store.value = createSettingsStore();

	// Esc closes the popover first (above the selection's Esc), from any
	// field, and gives the focus back to the chip
	useKeyLayer(
		KEY_LAYER.MENU,
		(event) => {
			if (event.key !== "Escape") return;
			close(true);
			return true;
		},
		{ allowInInputs: true },
	);

	watch(schedule, () => void readAlarm(), { immediate: true });
	watch(store.value.loaded, focusFirstField, { flush: "post" });

	const timer = setInterval(() => {
		now.value = Date.now();
		// A periodic alarm that just ran has moved on to tomorrow
		if (nextSleepAt.value !== null && nextSleepAt.value <= now.value) {
			void readAlarm();
		}
	}, TICK_MS);
	onScopeDispose(() => {
		clearInterval(timer);
		alarmRead++;
	});
}

function open(): void {
	if (isOpen.value) return;
	openScope = effectScope(true);
	openScope.run(setUpOpen);
	isOpen.value = true;
}

function close(restoreFocus = false): void {
	if (!isOpen.value) return;
	isOpen.value = false;
	const el = panel.value;
	const trigger = chip.value;
	// Leave the top layer before leaving the DOM (see MenuSurface)
	if (el?.matches(":popover-open")) el.hidePopover();
	if (trigger && trigger.popoverTargetElement === el) {
		trigger.popoverTargetElement = null;
	}
	openScope?.stop();
	openScope = null;
	store.value = null;
	nextSleepAt.value = null;
	if (restoreFocus) trigger?.focus();
}

function toggle(): void {
	if (isOpen.value) close();
	else open();
}

// Shown once rendered: the chip becomes its invoker, so pressing the chip
// again is not an outside press (its click closes it instead)
watch(
	panel,
	(el) => {
		if (!el || !isOpen.value) return;
		const trigger = chip.value;
		if (trigger) {
			trigger.popoverTargetElement = el;
			trigger.popoverTargetAction = "show";
		}
		try {
			el.showPopover();
		} catch (err) {
			console.error("[Tabist] Could not open the sleep schedule:", err);
			close();
			return;
		}
		focusFirstField();
	},
	{ flush: "post" },
);

/** Into the shown popover, once the fields have read the settings */
function focusFirstField(): void {
	const el = panel.value;
	if (!el?.matches(":popover-open") || !store.value?.loaded.value) return;
	el.querySelector<HTMLElement>("input, select")?.focus();
}

// Light dismiss: a press outside, or another popover opening
function handleToggle(event: Event): void {
	if (event.target !== panel.value) return;
	if ((event as ToggleEvent).newState === "closed") close();
}

// Before the DOM goes, so the popover leaves the top layer first
onBeforeUnmount(() => close());

function update(patch: SleepSchedulePatch): void {
	if (store.value) Object.assign(store.value.draft, patch);
}

function commit(key: SleepScheduleKey): void {
	store.value?.commit(key).catch((err) => {
		console.error("[Tabist] Could not save the sleep schedule:", err);
	});
}

const chipLabel = computed(() => {
	const s = schedule.value;
	if (!s) return "";
	return s.enabled ? s.time : SLEEP_OFF;
});

const countdown = computed(() => {
	if (!schedule.value?.enabled || nextSleepAt.value === null) return "";
	return nextSleepIn(formatCountdown(nextSleepAt.value - now.value));
});
</script>

<template>
  <span class="sleep-schedule">
    <button
      v-if="schedule"
      ref="chip"
      type="button"
      class="sleep-chip"
      :class="{ 'is-off': !schedule.enabled, 'is-open': isOpen }"
      :style="{ anchorName }"
      :data-tip="CHIP_TIP"
      data-tip-align="end"
      :aria-label="chipAriaLabel(chipLabel)"
      aria-haspopup="dialog"
      :aria-expanded="isOpen"
      @click="toggle"
    >
      {{ chipLabel }}
    </button>

    <div
      v-if="isOpen && store"
      ref="panel"
      popover="auto"
      class="sleep-popover"
      role="dialog"
      :aria-label="SCHEDULE_LABEL"
      :style="{ positionAnchor: anchorName }"
      @toggle="handleToggle"
    >
      <!-- Names what the chip opens, as the rail's "Nightly" row does -->
      <h3 class="sleep-popover-title">{{ NIGHTLY_SLEEP }}</h3>
      <SleepScheduleFields
        v-if="store.loaded.value"
        :schedule="store.draft"
        :id-prefix="idPrefix"
        @update="update"
        @commit="commit"
      />
      <div class="sleep-popover-footer">
        <span class="sleep-next">{{ countdown }}</span>
        <button type="button" class="sleep-settings-link" @click="openSettings()">
          {{ ALL_SETTINGS }}
        </button>
      </div>
    </div>
  </span>
</template>

<style scoped>
.sleep-schedule {
  display: inline-flex;
  align-items: center;
}

.sleep-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 38px;
  margin: -2px 0;
  padding: 1px 5px;
  background: transparent;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  color: var(--text-secondary);
  font-family: inherit;
  font-size: var(--text-xs);
  font-weight: 500;
  line-height: 14px;
  letter-spacing: 0;
  text-transform: none;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
}

.sleep-chip:hover {
  background: var(--bg-surface-hover);
  border-color: var(--border-color);
  color: var(--text-primary);
}

.sleep-chip.is-off {
  color: var(--text-muted);
}

.sleep-chip.is-open {
  background: var(--bg-active-pill);
  border-color: transparent;
  color: var(--accent-text);
}

/* The popover says it all while open */
.sleep-chip.is-open::after {
  display: none;
}

.sleep-chip:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 1px;
}

/* Hosts set uppercase headers and centred text: the popover resets them */
.sleep-popover {
  position: fixed;
  inset: auto;
  top: anchor(bottom);
  left: anchor(left);
  margin: 6px 0 0;
  position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
  box-sizing: border-box;
  width: 300px;
  max-height: calc(100vh - 16px);
  overflow-y: auto;
  padding: 14px;
  background: var(--bg-surface);
  border: 1px solid var(--border-color);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-popover);
  color: var(--text-primary);
  font-size: var(--text-md);
  font-weight: 400;
  line-height: 1.4;
  letter-spacing: normal;
  text-align: left;
  text-transform: none;
  white-space: normal;
}

.sleep-popover:popover-open {
  display: flex;
  flex-direction: column;
}

.sleep-popover-title {
  margin: 0 0 10px;
  color: var(--text-primary);
  font-size: var(--text-md);
  font-weight: 600;
  line-height: 1.3;
}

.sleep-popover :deep(.form-group) {
  margin-bottom: 4px;
}

.sleep-popover :deep(.settings-subgroup) {
  gap: 10px;
  padding-left: 12px;
}

.sleep-popover :deep(.select-input) {
  max-width: 100%;
}

.sleep-popover-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 12px;
  padding-top: 10px;
  box-shadow: inset 0 1px 0 var(--border-subtle);
  font-size: var(--text-sm);
}

.sleep-next {
  color: var(--text-muted);
  font-variant-numeric: tabular-nums;
}

.sleep-settings-link {
  margin-left: auto;
  padding: 0;
  background: none;
  border: none;
  color: var(--accent-text);
  font: inherit;
  cursor: pointer;
}

.sleep-settings-link:hover {
  text-decoration: underline;
}
</style>
