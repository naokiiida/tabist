import type { Session } from "../src/types/session";

/**
 * RAIL_SHAPE: about 2.5 years of history for the timeline scrubber, shaped
 * like daily use: a nightly snapshot on most nights, a few other sessions on
 * many days, and two pinned. Deterministic (seeded), and every day is counted
 * back from local midnight, so a run between 00:00 and 03:00 builds the same
 * groups as any other.
 *
 * Lighter than the doc's sketch (2–6 other sessions every day) so the E2E
 * suite can load it in a few seconds: ~1,300 sessions, ~3,500 tabs.
 */
export interface RailFixtureOptions {
	/** Days of history before today */
	days?: number;
	/** Chance of a nightly snapshot each night */
	nightly?: number;
	/** Most other sessions a day (0 to this many) */
	others?: number;
	now?: number;
	seed?: number;
}

export const RAIL_SHAPE = { days: 912, nightly: 0.85, others: 2 } as const;

export function makeRailSessions({
	days = RAIL_SHAPE.days,
	nightly = RAIL_SHAPE.nightly,
	others = RAIL_SHAPE.others,
	now = Date.now(),
	seed = 7,
}: RailFixtureOptions = {}): Session[] {
	let state = seed >>> 0;
	const rnd = () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 2 ** 32;
	};
	const today = new Date(now);
	today.setHours(0, 0, 0, 0);
	const tabs = (id: string, n: number) =>
		Array.from({ length: n }, (_, i) => ({
			id: `${id}-${i}`,
			title: `${id} tab ${i + 1}`,
			url: `https://example.com/${id}/${i + 1}`,
		}));
	const out: Session[] = [];
	const add = (id: string, at: number, n: number, extra: Partial<Session>) =>
		out.push({
			id,
			title: id,
			createdAt: at,
			updatedAt: at,
			tags: [],
			tabs: tabs(id, n),
			...extra,
		});
	// Yesterday and back: nothing lands after "now", whatever the hour
	for (let d = 1; d <= days; d++) {
		const day = new Date(today);
		day.setDate(today.getDate() - d);
		const midnight = day.getTime();
		if (rnd() < nightly) {
			add(`n${d}`, midnight + 3 * 3600_000, 1 + Math.floor(rnd() * 3), {
				isNightly: true,
				tags: ["nightly"],
			});
		}
		const count = Math.floor(rnd() * (others + 1));
		for (let k = 0; k < count; k++) {
			const at = midnight + (10 + 4 * k) * 3600_000;
			add(`o${d}-${k}`, at, 2 + Math.floor(rnd() * 5), {});
		}
	}
	for (const d of [20, 200]) {
		const at = today.getTime() - d * 86400_000 + 12 * 3600_000;
		add(`p${d}`, at, 3, { pinned: true });
	}
	return out.sort((a, b) => b.createdAt - a.createdAt);
}
