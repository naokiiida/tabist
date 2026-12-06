import { expect, test } from "@playwright/test";
import {
	type BackupDeps,
	type RestoreDeps,
	restoreDriveBackup,
	runBackup,
} from "../src/backup/run";
import type { BackupState } from "../src/backup/types";
import {
	COPY_FORMAT_KEY,
	KEYMAP_KEY,
	PREFERENCE_KEYS,
	type Preferences,
	pickPreferences,
	readPreferences,
	writePreferences,
} from "../src/storage/preferences";
import {
	DEFAULT_SETTINGS,
	type Session,
	type Settings,
} from "../src/types/session";
import { parseImportData } from "../src/utils/importer";

/**
 * `PREFERENCE_KEYS` in the Drive backup (roadmap W2 contracts §4): a backup
 * with settings carries the stored preferences, and a restore writes them
 * back. Runs in Node against an in-memory Drive and `chrome.storage.local`.
 */

const SETTINGS: Settings = { ...DEFAULT_SETTINGS, backupIncludeSettings: true };

function session(id: string): Session {
	return {
		id,
		title: id,
		createdAt: 1_700_000_000_000,
		updatedAt: 1_700_000_000_000,
		tabs: [{ id: `${id}-t`, url: `https://example.com/${id}`, title: id }],
		tags: [],
	};
}

/** The upload and download endpoints of Drive, enough for one round trip. */
function fakeDrive() {
	const files = new Map<string, string>();
	let seq = 0;
	const reply = (status: number, body: unknown) =>
		({
			ok: status < 300,
			status,
			json: async () => body,
			text: async () =>
				typeof body === "string" ? body : JSON.stringify(body),
		}) as Response;
	const fetchStub = (async (
		url: string | URL | Request,
		init?: RequestInit,
	) => {
		const href = url.toString();
		const method = init?.method ?? "GET";
		if (method === "POST" && href.includes("/upload/drive/v3/files")) {
			const content =
				String(init?.body).split("\r\n\r\n")[2]?.split("\r\n--")[0] ?? "";
			const id = `up${++seq}`;
			files.set(id, content);
			return reply(200, {
				id,
				name: `tabist-backup-${id}.json`,
				createdTime: new Date(2_000_000_000_000 + seq).toISOString(),
			});
		}
		if (method === "GET" && href.includes("alt=media")) {
			const id = decodeURIComponent(href.split("/files/")[1].split("?")[0]);
			const content = files.get(id);
			return content === undefined ? reply(404, "") : reply(200, content);
		}
		if (method === "GET" && href.includes("/drive/v3/files?")) {
			return reply(200, { files: [] });
		}
		return reply(404, "");
	}) as typeof fetch;
	return { files, fetchStub };
}

function backupDeps(
	preferences: Preferences | undefined,
	overrides: Partial<BackupDeps> = {},
) {
	let state: BackupState | undefined;
	let preferenceReads = 0;
	const deps: BackupDeps = {
		getToken: async () => "test-token",
		getSessions: async () => [session("a")],
		getSettings: async () => SETTINGS,
		getPreferences: async () => {
			preferenceReads++;
			return preferences ?? {};
		},
		readState: async () => state,
		writeState: async (s) => {
			state = s;
		},
		now: () => 1_800_000_000_000,
		...overrides,
	};
	return { deps, preferenceReads: () => preferenceReads };
}

function restoreDeps() {
	const saved: Preferences[] = [];
	const deps: RestoreDeps = {
		getToken: async () => "test-token",
		saveSessions: async () => {},
		saveSettings: async (patch) => ({ ...DEFAULT_SETTINGS, ...patch }),
		savePreferences: async (prefs) => {
			saved.push(structuredClone(prefs));
		},
	};
	return { deps, saved };
}

const STORED: Preferences = {
	[COPY_FORMAT_KEY]: { last: "csv", counts: { csv: 3, json: 1 } },
	[KEYMAP_KEY]: { bindings: [{ keys: "g g", command: "feed.first" }] },
};

test.describe("Preference keys", () => {
	test("are the copy format and the keymap", () => {
		expect(PREFERENCE_KEYS).toEqual(["tabist:copy_format", "tabist:keymap"]);
	});

	test("pickPreferences keeps known keys with a value", () => {
		expect(
			pickPreferences({
				[COPY_FORMAT_KEY]: { last: "json" },
				[KEYMAP_KEY]: null,
				tabist_settings: { theme: "dark" },
				"tabist:s:abc": {},
			}),
		).toEqual({ [COPY_FORMAT_KEY]: { last: "json" } });
		expect(pickPreferences(null)).toEqual({});
		expect(pickPreferences([1, 2])).toEqual({});
		expect(pickPreferences("tabist:keymap")).toEqual({});
	});
});

test.describe("Preferences in the Drive backup", () => {
	const originalFetch = globalThis.fetch;
	test.afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	test("round-trip: backed up with the settings, written back on restore", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		const { deps } = backupDeps(STORED);

		const state = await runBackup(deps, {
			interactive: false,
			generations: 3,
			includeSettings: true,
		});
		expect(state.ok).toBe(true);
		const [[fileId, json]] = [...drive.files];
		const bundle = JSON.parse(json);
		expect(bundle.version).toBe(1);
		expect(bundle.preferences).toEqual(STORED);
		// Import still reads the bundle (it ignores the preferences)
		expect(parseImportData(json).sessions).toHaveLength(1);

		const restore = restoreDeps();
		const result = await restoreDriveBackup(restore.deps, fileId, {
			interactive: false,
			restoreSettings: true,
		});
		expect(result).toEqual({
			sessionCount: 1,
			settingsRestored: true,
			preferencesRestored: true,
		});
		expect(restore.saved).toEqual([STORED]);
	});

	test("a backup with no stored preferences has no preferences field", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		const { deps } = backupDeps({});

		await runBackup(deps, {
			interactive: false,
			generations: 3,
			includeSettings: true,
		});
		const [[fileId, json]] = [...drive.files];
		// Same text as a settings backup made before preferences existed
		expect(json).toBe(
			JSON.stringify(
				{ version: 1, sessions: [session("a")], settings: SETTINGS },
				null,
				2,
			),
		);

		const restore = restoreDeps();
		const result = await restoreDriveBackup(restore.deps, fileId, {
			interactive: false,
			restoreSettings: true,
		});
		expect(result.preferencesRestored).toBeUndefined();
		expect(restore.saved).toEqual([]);
	});

	test("a sessions-only backup neither reads nor carries preferences", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		const backup = backupDeps(STORED);

		await runBackup(backup.deps, { interactive: false, generations: 3 });
		const [[, json]] = [...drive.files];
		expect(Array.isArray(JSON.parse(json))).toBe(true);
		expect(backup.preferenceReads()).toBe(0);
	});

	test("restoring sessions only leaves the preferences alone", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		await runBackup(backupDeps(STORED).deps, {
			interactive: false,
			generations: 3,
			includeSettings: true,
		});
		const [[fileId]] = [...drive.files];

		const restore = restoreDeps();
		const result = await restoreDriveBackup(restore.deps, fileId, {
			interactive: false,
			restoreSettings: false,
		});
		expect(result).toEqual({ sessionCount: 1, settingsRestored: false });
		expect(restore.saved).toEqual([]);
	});

	test("a restore writes back only the known keys the backup has", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		drive.files.set(
			"hand",
			JSON.stringify({
				version: 1,
				sessions: [session("b")],
				settings: SETTINGS,
				preferences: {
					[KEYMAP_KEY]: { bindings: [] },
					"tabist:unknown": 1,
				},
			}),
		);

		const restore = restoreDeps();
		const result = await restoreDriveBackup(restore.deps, "hand", {
			interactive: false,
		});
		expect(result.preferencesRestored).toBe(true);
		expect(restore.saved).toEqual([{ [KEYMAP_KEY]: { bindings: [] } }]);
	});
});

test.describe("Preference storage", () => {
	const g = globalThis as Record<string, unknown>;
	let saved: unknown;
	let data: Record<string, unknown>;
	let sets: Record<string, unknown>[];

	test.beforeEach(() => {
		saved = g.chrome;
		data = { tabist_settings: { theme: "dark" } };
		sets = [];
		g.chrome = {
			storage: {
				local: {
					get: async (keys: string[]) =>
						Object.fromEntries(
							keys.filter((k) => k in data).map((k) => [k, data[k]]),
						),
					set: async (items: Record<string, unknown>) => {
						sets.push(items);
						Object.assign(data, structuredClone(items));
					},
				},
			},
		};
	});

	test.afterEach(() => {
		if (saved === undefined) delete g.chrome;
		else g.chrome = saved;
	});

	test("writes and reads back the preference keys in one write", async () => {
		expect(await readPreferences()).toEqual({});

		await writePreferences({
			...STORED,
			tabist_settings: { theme: "light" },
		} as Preferences);
		expect(sets).toHaveLength(1);
		expect(data.tabist_settings).toEqual({ theme: "dark" });
		expect(await readPreferences()).toEqual(STORED);

		// Nothing to write, no write
		await writePreferences({});
		expect(sets).toHaveLength(1);
	});
});
