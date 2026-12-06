import type { Locator, Page } from "@playwright/test";
import type { Session, Settings } from "../src/types/session";
import { expect, test } from "./fixtures";
import { seedSessions } from "./perf/harness";

/**
 * The nightly sleep schedule, edited where it matters (roadmap F13): a time
 * chip on the Nightly Sleep rail item, in the nightly empty state and in
 * the Last Night header, each opening the schedule popover. The page only
 * stores the schedule; the service worker reschedules the alarm.
 */

const DAILY_SLEEP_ALARM = "tabist_daily_sleep_alarm";

function pageUrl(extensionId: string, name: "timeline" | "options") {
	return `chrome-extension://${extensionId}/src/${name}/index.html`;
}

async function openTimeline(page: Page, extensionId: string) {
	await page.goto(pageUrl(extensionId, "timeline"));
	await expect(page.locator(".active-window-section.is-host")).toBeVisible();
}

const railChip = (page: Page) => page.locator(".nav-sleep-chip .sleep-chip");
const popover = (page: Page) => page.locator(".sleep-popover");
const timeInput = (page: Page) => popover(page).locator('input[type="time"]');
const enableSwitch = (page: Page) =>
	popover(page).getByRole("checkbox", {
		name: /Enable daily scheduled sleep routine/,
	});

async function storedSettings(page: Page): Promise<Partial<Settings>> {
	return page.evaluate(async () => {
		const { tabist_settings } =
			await chrome.storage.local.get("tabist_settings");
		return (tabist_settings ?? {}) as Partial<Settings>;
	});
}

/** The sleep alarm's local "HH:MM" (to the nearest minute), or null without one */
async function alarmTime(page: Page): Promise<string | null> {
	return page.evaluate(async (name) => {
		const alarm = await chrome.alarms.get(name);
		if (!alarm) return null;
		const minute = 60 * 1000;
		const at = new Date(Math.round(alarm.scheduledTime / minute) * minute);
		const pad = (n: number) => String(n).padStart(2, "0");
		return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
	}, DAILY_SLEEP_ALARM);
}

/**
 * How far, in minutes, the popover's "Next sleep in …" countdown is from the
 * live sleep alarm (null while either is missing). Ties the shown text to
 * the alarm actually scheduled, so a stale countdown cannot pass. The text
 * rounds up to the minute and refreshes every 30 s, hence the ±2 checks.
 */
async function countdownDrift(page: Page): Promise<number | null> {
	const text = (await popover(page).locator(".sleep-next").textContent()) ?? "";
	const match = /^Next sleep in (?:(\d+)h)? ?(?:(\d+)m)?$/.exec(text.trim());
	if (!match || (match[1] === undefined && match[2] === undefined)) return null;
	const shown = Number(match[1] ?? 0) * 60 + Number(match[2] ?? 0);
	const left = await page.evaluate(async (name) => {
		const alarm = await chrome.alarms.get(name);
		return alarm ? (alarm.scheduledTime - Date.now()) / 60000 : null;
	}, DAILY_SLEEP_ALARM);
	return left === null ? null : Math.abs(shown - left);
}

async function openPopover(chip: Locator, page: Page) {
	await chip.click();
	await expect(popover(page)).toBeVisible();
	await expect(timeInput(page)).toBeVisible();
}

function nightlySession(createdAt: number): Session {
	return {
		id: "nightly-1",
		title: "Nightly Sleep - Window 1",
		createdAt,
		updatedAt: createdAt,
		isNightly: true,
		tags: [],
		tabs: [
			{ id: "t1", url: "https://example.com/a", title: "Night A" },
			{ id: "t2", url: "https://example.com/b", title: "Night B" },
		],
	};
}

test.describe("Sleep schedule inline", () => {
	test("the rail chip edits the time; the alarm follows without a restart", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId);

		await expect(railChip(page)).toHaveText("03:00");
		await expect.poll(() => alarmTime(page)).toBe("03:00");

		await openPopover(railChip(page), page);
		await expect(railChip(page)).toHaveAttribute("aria-expanded", "true");
		await expect(popover(page).locator(".sleep-next")).toHaveText(
			/^Next sleep in (\d+h( \d+m)?|\d+m)$/,
		);
		await expect.poll(() => countdownDrift(page)).toBeLessThanOrEqual(2);
		const before = await popover(page).locator(".sleep-next").textContent();
		// Opening moves the focus into the popover
		await expect(enableSwitch(page)).toBeFocused();

		await timeInput(page).fill("05:30");
		await expect
			.poll(() => storedSettings(page).then((s) => s.scheduledSleepTime))
			.toBe("05:30");
		await expect(railChip(page)).toHaveText("05:30");
		// The service worker reschedules from the stored change
		await expect.poll(() => alarmTime(page)).toBe("05:30");
		// The popover re-reads the moved alarm: 03:00 -> 05:30 adds 2h30 to
		// the countdown, so the text changes and tracks the new alarm
		await expect(popover(page).locator(".sleep-next")).not.toHaveText(
			before ?? "",
		);
		await expect.poll(() => countdownDrift(page)).toBeLessThanOrEqual(2);

		// Esc closes it and gives the focus back to the chip
		await page.keyboard.press("Escape");
		await expect(popover(page)).toHaveCount(0);
		await expect(railChip(page)).toBeFocused();
		await expect(railChip(page)).toHaveAttribute("aria-expanded", "false");

		// Pressing the chip again toggles it
		await railChip(page).click();
		await expect(popover(page)).toBeVisible();
		await expect(timeInput(page)).toHaveValue("05:30");
		await railChip(page).click();
		await expect(popover(page)).toHaveCount(0);
	});

	test("turning the routine off clears the alarm and the chip reads Off", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId);
		await expect.poll(() => alarmTime(page)).toBe("03:00");

		await openPopover(railChip(page), page);
		await enableSwitch(page).uncheck();
		await expect(railChip(page)).toHaveText("Off");
		await expect(railChip(page)).toHaveClass(/is-off/);
		await expect(timeInput(page)).toHaveCount(0);
		await expect(popover(page).locator(".sleep-next")).toHaveText("");
		await expect
			.poll(() => storedSettings(page).then((s) => s.scheduledSleepEnabled))
			.toBe(false);
		await expect.poll(() => alarmTime(page)).toBeNull();

		await enableSwitch(page).check();
		await expect(railChip(page)).toHaveText("03:00");
		await expect.poll(() => alarmTime(page)).toBe("03:00");

		// The rail item itself still picks the view
		await page.locator(".nav-item", { hasText: "Nightly Sleep" }).click();
		await expect(popover(page)).toHaveCount(0);
		await expect(
			page.locator(".nav-item.active", { hasText: "Nightly Sleep" }),
		).toBeVisible();
	});

	test("the chip reflects Options edits live", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId);
		await expect(railChip(page)).toHaveText("03:00");

		const options = await context.newPage();
		await options.goto(pageUrl(extensionId, "options"));
		const optionsTime = options.locator("#sleep-time-input");
		await expect(optionsTime).toHaveValue("03:00");
		await optionsTime.fill("06:15");
		await expect(railChip(page)).toHaveText("06:15");

		// An open popover follows too
		await openPopover(railChip(page), page);
		await options
			.getByRole("checkbox", { name: /Enable daily scheduled sleep routine/ })
			.uncheck();
		await expect(railChip(page)).toHaveText("Off");
		await expect(enableSwitch(page)).not.toBeChecked();
	});

	test("the nightly empty state and the Last Night header open the popover", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await openTimeline(page, extensionId);

		// No nightly sessions: the empty state carries the chip and the
		// Settings link
		await page.locator(".nav-item", { hasText: "Nightly Sleep" }).click();
		const emptyChip = page.locator(".empty-state .sleep-chip");
		await expect(emptyChip).toHaveText("03:00");
		await expect(page.locator(".empty-state .link-btn")).toHaveText("Settings");
		await openPopover(emptyChip, page);
		await timeInput(page).fill("02:45");
		await expect(emptyChip).toHaveText("02:45");
		await expect(railChip(page)).toHaveText("02:45");

		// One popover at a time: opening the rail's closes this one
		await railChip(page).click();
		await expect(popover(page)).toHaveCount(1);
		await expect(railChip(page)).toHaveAttribute("aria-expanded", "true");
		await expect(emptyChip).toHaveAttribute("aria-expanded", "false");

		// A press outside closes it
		await page.mouse.click(640, 400);
		await expect(popover(page)).toHaveCount(0);

		// Last night's snapshot (03:00 today) gets the chip in its header
		const now = new Date();
		const threeAm = new Date(
			now.getFullYear(),
			now.getMonth(),
			now.getDate(),
			3,
		).getTime();
		await seedSessions(page, [nightlySession(threeAm)]);
		await page.reload();
		const header = page.locator("#group-last-night .group-milestone-header");
		await expect(header).toContainText("Last Night");
		const headerChip = header.locator(".sleep-chip");
		await expect(headerChip).toHaveText("03:00");
		await openPopover(headerChip, page);
		await timeInput(page).fill("04:10");
		await expect(headerChip).toHaveText("04:10");
		await expect.poll(() => alarmTime(page)).toBe("04:10");
	});
});
