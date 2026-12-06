import { test as unitTest } from "@playwright/test";
import type { Session } from "../src/types/session";
import { groupSessions } from "../src/utils/sessions";
import { expect } from "./fixtures";

const HOUR = 3600_000;
const DAY = 24 * HOUR;
// Local 2026-09-04 09:00, a Friday
const NOW = new Date(2026, 8, 4, 9, 0);
const today = new Date(2026, 8, 4).getTime();

function session(id: string, createdAt: number, extra: Partial<Session> = {}) {
	return {
		id,
		title: `Session ${id}`,
		createdAt,
		updatedAt: createdAt,
		tags: [],
		tabs: [{ id: `${id}-1`, url: `https://example.com/${id}`, title: "Ex" }],
		...extra,
	} satisfies Session;
}

unitTest.describe("timeline group labels", () => {
	unitTest("days 2–6 ago are labelled by weekday, newest first", () => {
		const groups = groupSessions(
			[
				session("d6", today - 6 * DAY + 10 * HOUR),
				session("d2", today - 2 * DAY + 23 * HOUR),
				session("d2b", today - 2 * DAY + 1 * HOUR),
				session("d4", today - 4 * DAY + 12 * HOUR),
				session("d7", today - 7 * DAY + 12 * HOUR),
				session("yest", today - 1 * HOUR),
			],
			NOW,
		);
		expect(
			groups.map((g) => [g.label, g.kind, g.sessions.map((s) => s.id)]),
		).toEqual([
			["Yesterday", "yesterday", ["yest"]],
			["Wednesday", "week", ["d2", "d2b"]],
			["Monday", "week", ["d4"]],
			["Saturday", "week", ["d6"]],
			// 7 days ago shares today's weekday: it stays "This Week"
			["This Week", "week", ["d7"]],
		]);
		const wednesday = groups[1];
		expect(wednesday.id).toBe("group-day-2026-09-02");
		expect(wednesday.timestamp).toBe(new Date(2026, 8, 2).getTime());
		expect(wednesday.tabCount).toBe(2);
		expect(new Set(groups.map((g) => g.id)).size).toBe(groups.length);
	});

	unitTest(
		"the pinned group is labelled without an emoji and found by kind",
		() => {
			const groups = groupSessions(
				[
					session("pin", today - 3 * DAY, { pinned: true }),
					session("d3", today - 3 * DAY),
				],
				NOW,
			);
			const pinned = groups.find((g) => g.kind === "pinned");
			expect(pinned?.label).toBe("Pinned");
			expect(pinned?.sessions.map((s) => s.id)).toEqual(["pin"]);
			expect(groups.map((g) => g.label)).toEqual(["Pinned", "Tuesday"]);
		},
	);
});
