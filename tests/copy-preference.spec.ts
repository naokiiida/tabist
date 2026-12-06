import { expect, test } from "@playwright/test";
import {
	type CopyPreference,
	createCopyPreference,
	DEFAULT_COPY_FORMAT,
	parseStoredCopyFormat,
	useCopyPreference,
} from "../src/composables/useCopyPreference";

/**
 * `useCopyPreference` (roadmap W2 contracts §3), run in Node against a
 * stand-in for `chrome.storage` shared by every "page" created in a test.
 * A second `createCopyPreference()` over the same storage is a reloaded
 * page (or another open timeline).
 */

const KEY = "tabist:copy_format";
const SETTINGS_KEY = "tabist_settings";

type ChangeListener = (
	changes: Record<string, { oldValue?: unknown; newValue?: unknown }>,
	area: string,
) => void;

/** Installs `chrome.storage`; `restore()` removes it again. */
function installStorage(initial: Record<string, unknown> = {}) {
	const g = globalThis as Record<string, unknown>;
	const saved = g.chrome;
	const data: Record<string, unknown> = structuredClone(initial);
	const listeners = new Set<ChangeListener>();
	const writes: Record<string, unknown>[] = [];
	let readGate: Promise<void> = Promise.resolve();

	g.chrome = {
		storage: {
			local: {
				get: async (keys: string | string[]) => {
					await readGate;
					const out: Record<string, unknown> = {};
					for (const k of Array.isArray(keys) ? keys : [keys]) {
						if (k in data) out[k] = structuredClone(data[k]);
					}
					return out;
				},
				set: async (items: Record<string, unknown>) => {
					writes.push(structuredClone(items));
					const changes: Record<
						string,
						{ oldValue?: unknown; newValue?: unknown }
					> = {};
					for (const [k, v] of Object.entries(items)) {
						changes[k] = { oldValue: data[k], newValue: structuredClone(v) };
						data[k] = structuredClone(v);
					}
					// Chrome tells every page after the write, never inside it
					setTimeout(() => {
						for (const fn of [...listeners]) fn(changes, "local");
					}, 0);
				},
			},
			onChanged: {
				addListener: (fn: ChangeListener) => listeners.add(fn),
				removeListener: (fn: ChangeListener) => listeners.delete(fn),
			},
		},
	};

	return {
		data,
		writes,
		listeners,
		/** Holds every read until the returned function is called. */
		holdReads(): () => void {
			let release = () => {};
			readGate = new Promise((resolve) => {
				release = resolve;
			});
			return release;
		},
		restore() {
			if (saved === undefined) delete g.chrome;
			else g.chrome = saved;
		},
	};
}

/** Lets pending storage writes and change events land. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 5));

test.describe("useCopyPreference", () => {
	let storage: ReturnType<typeof installStorage>;
	const pages: (CopyPreference & { dispose(): void })[] = [];

	function openPage() {
		const page = createCopyPreference();
		pages.push(page);
		return page;
	}

	test.afterEach(() => {
		for (const page of pages.splice(0)) page.dispose();
		storage.restore();
	});

	test("starts at markdown-list with no counts when nothing is stored", async () => {
		storage = installStorage();
		const page = openPage();
		await page.ready;

		expect(DEFAULT_COPY_FORMAT).toBe("markdown-list");
		expect(page.last.value).toBe("markdown-list");
		expect(page.counts.value).toEqual({});
		expect(storage.writes).toHaveLength(0);
	});

	test("a copy persists in its own key and survives a reload", async () => {
		storage = installStorage({ [SETTINGS_KEY]: { theme: "dark" } });
		const page = openPage();
		await page.ready;

		const pending = page.record("csv");
		// Shown at once, before the write lands
		expect(page.last.value).toBe("csv");
		expect(page.counts.value).toEqual({ csv: 1 });
		await pending;

		expect(storage.writes).toEqual([
			{ [KEY]: { last: "csv", counts: { csv: 1 } } },
		]);
		// Never through tabist_settings (the SW reconfigures alarms on it)
		expect(storage.data[SETTINGS_KEY]).toEqual({ theme: "dark" });

		const reloaded = openPage();
		await reloaded.ready;
		expect(reloaded.last.value).toBe("csv");
		expect(reloaded.counts.value).toEqual({ csv: 1 });
	});

	test("counts every format, and last follows the latest copy", async () => {
		storage = installStorage();
		const page = openPage();
		await page.ready;

		await page.record("json");
		await page.record("markdown-table");
		await page.record("json");
		await page.record("html-list");
		await page.record("json");

		expect(page.last.value).toBe("json");
		expect(page.counts.value).toEqual({
			json: 3,
			"markdown-table": 1,
			"html-list": 1,
		});
		await settle();

		const reloaded = openPage();
		await reloaded.ready;
		expect(reloaded.last.value).toBe("json");
		expect(reloaded.counts.value).toEqual({
			json: 3,
			"markdown-table": 1,
			"html-list": 1,
		});
		expect(storage.data[KEY]).toEqual({
			last: "json",
			counts: { json: 3, "markdown-table": 1, "html-list": 1 },
		});
	});

	test("a copy made before the stored value loads is kept", async () => {
		storage = installStorage({
			[KEY]: { last: "text-list", counts: { "text-list": 4 } },
		});
		const release = storage.holdReads();
		const page = openPage();

		const first = page.record("csv");
		const second = page.record("json");
		// Shown at once, before the stored counts load
		expect(page.last.value).toBe("json");
		// Nothing is written over counts not yet read
		await settle();
		expect(storage.writes).toHaveLength(0);

		release();
		await page.ready;
		// The stored counts load with both copies on top
		expect(page.last.value).toBe("json");
		expect(page.counts.value).toEqual({ "text-list": 4, csv: 1, json: 1 });
		await Promise.all([first, second]);
		await settle();

		expect(storage.data[KEY]).toEqual({
			last: "json",
			counts: { "text-list": 4, csv: 1, json: 1 },
		});
	});

	test("follows a copy made in another page", async () => {
		storage = installStorage();
		const here = openPage();
		const there = openPage();
		await Promise.all([here.ready, there.ready]);

		await there.record("text-table");
		await settle();
		expect(here.last.value).toBe("text-table");
		expect(here.counts.value).toEqual({ "text-table": 1 });

		// The next copy here builds on the other page's counts
		await here.record("text-table");
		await settle();
		expect(there.counts.value).toEqual({ "text-table": 2 });
		expect(storage.data[KEY]).toEqual({
			last: "text-table",
			counts: { "text-table": 2 },
		});
	});

	test("ignores unknown formats and bad counts in what it reads", async () => {
		storage = installStorage({
			[KEY]: {
				last: "docx",
				counts: { csv: 2, docx: 9, json: -1, "text-list": 1.5, html: "3" },
			},
		});
		const page = openPage();
		await page.ready;

		expect(page.last.value).toBe("markdown-list");
		expect(page.counts.value).toEqual({ csv: 2 });
		expect(parseStoredCopyFormat(null)).toEqual({
			last: "markdown-list",
			counts: {},
		});
		expect(parseStoredCopyFormat({ last: "json", counts: [] })).toEqual({
			last: "json",
			counts: {},
		});
	});

	test("exposes read-only state", async () => {
		storage = installStorage();
		const page = openPage();
		await page.ready;
		await page.record("csv");

		expect(Object.isFrozen(page.counts.value)).toBe(true);
	});

	test("is one shared instance per page", () => {
		storage = installStorage();
		const a = useCopyPreference();
		const b = useCopyPreference();
		expect(a).toBe(b);
	});
});
