import { disconnect, parseAuthRedirect } from "../src/backup/auth";
import {
	type BackupDeps,
	downloadDriveBackup,
	listDriveBackups,
	type RestoreDeps,
	restoreDriveBackup,
	runBackup,
} from "../src/backup/run";
import {
	BackupError,
	type BackupState,
	clampGenerations,
	describeBackupFailure,
} from "../src/backup/types";
import {
	DEFAULT_SETTINGS,
	type Session,
	type Settings,
} from "../src/types/session";
import { parseImportData } from "../src/utils/importer";
import { type ChromeStub, installChrome } from "./chrome-stub";
import { expect, test } from "./fixtures";

function session(id: string, title = id): Session {
	return {
		id,
		title,
		createdAt: 1_700_000_000_000,
		updatedAt: 1_700_000_000_000,
		tabs: [{ id: `${id}-t`, url: `https://example.com/${id}`, title }],
		tags: [],
	};
}

interface DriveFile {
	id: string;
	name: string;
	createdTime: string;
	size?: string;
	body?: string;
	content?: string;
}

/** An in-memory stand-in for the Drive endpoints the backup calls. */
function fakeDrive(initial: DriveFile[] = []) {
	const files = [...initial];
	const requests: { method: string; url: string }[] = [];
	let seq = 0;
	let unauthorized = false;
	const reply = (status: number, body: unknown = {}) =>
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
		const method = init?.method ?? "GET";
		const href = url.toString();
		requests.push({ method, url: href });
		if (unauthorized) return reply(401);
		if (method === "GET" && href.includes("/drive/v3/files?")) {
			return reply(200, {
				files: [...files].sort((a, b) =>
					b.createdTime.localeCompare(a.createdTime),
				),
			});
		}
		if (
			method === "GET" &&
			href.includes("/drive/v3/files/") &&
			href.includes("alt=media")
		) {
			const id = decodeURIComponent(
				href.split("/files/")[1].split("?")[0] ?? "",
			);
			const file = files.find((f) => f.id === id);
			if (!file) return reply(404);
			const raw =
				file.content ??
				(file.body ? file.body.split("\r\n\r\n")[2]?.split("\r\n--")[0] : "");
			return reply(200, raw ?? "");
		}
		if (method === "POST" && href.includes("/upload/drive/v3/files")) {
			const body = String(init?.body);
			const content = body.split("\r\n\r\n")[2]?.split("\r\n--")[0] ?? "";
			const file: DriveFile = {
				id: `up${++seq}`,
				name: /"name":"([^"]+)"/.exec(body)?.[1] ?? "",
				createdTime: new Date(2_000_000_000_000 + seq * 1000).toISOString(),
				size: String(content.length),
				body,
				content,
			};
			files.push(file);
			return reply(200, file);
		}
		if (method === "DELETE") {
			const id = decodeURIComponent(href.split("/files/")[1]);
			files.splice(
				files.findIndex((f) => f.id === id),
				1,
			);
			return reply(204);
		}
		return reply(404);
	}) as typeof fetch;
	return {
		files,
		requests,
		fetchStub,
		revoke: () => {
			unauthorized = true;
		},
		uploads: () => requests.filter((r) => r.method === "POST").length,
		deleted: () => requests.filter((r) => r.method === "DELETE"),
	};
}

test.describe("disconnecting Google Drive", () => {
	const TOKEN_KEY = "tabist:backup:token";
	const originalFetch = globalThis.fetch;
	let stub: ChromeStub;
	/** Tokens sent to Google's revoke endpoint */
	let revoked: string[];
	/** Every sign-in asked for: true when it may show a window */
	let signIns: boolean[];
	/** Whether Google hands out a token without asking the user */
	let silentSignIn: boolean;

	test.beforeEach(() => {
		stub = installChrome();
		revoked = [];
		signIns = [];
		silentSignIn = true;
		(globalThis.chrome as { identity: unknown }).identity = {
			getRedirectURL: () => "https://tabist.chromiumapp.org/",
			launchWebAuthFlow: async (o: { url: string; interactive: boolean }) => {
				signIns.push(o.interactive);
				if (!silentSignIn) throw new Error("User interaction required.");
				const state = new URL(o.url).searchParams.get("state");
				return `https://tabist.chromiumapp.org/#access_token=fresh&state=${state}&expires_in=3600`;
			},
		};
		globalThis.fetch = (async (url: string) => {
			revoked.push(new URL(url).searchParams.get("token") ?? "");
			return { ok: true, status: 200 } as Response;
		}) as typeof fetch;
	});

	test.afterEach(() => {
		globalThis.fetch = originalFetch;
		stub.restore();
	});

	test("revokes the cached token while it lasts", async () => {
		stub.session[TOKEN_KEY] = {
			accessToken: "cached",
			expiresAt: Date.now() + 3_600_000,
		};
		expect(await disconnect()).toBe(true);
		expect(revoked).toEqual(["cached"]);
		expect(signIns).toEqual([]);
		expect(stub.session).toEqual({});
	});

	test("gets a fresh token silently when none is cached or it expired", async () => {
		expect(await disconnect()).toBe(true);
		stub.session[TOKEN_KEY] = { accessToken: "old", expiresAt: 1 };
		expect(await disconnect()).toBe(true);
		expect(revoked).toEqual(["fresh", "fresh"]);
		expect(signIns).toEqual([false, false]);
		expect(stub.session).toEqual({});
	});

	test("says so when the access may remain", async () => {
		silentSignIn = false;
		expect(await disconnect()).toBe(false);
		expect(revoked).toEqual([]);

		silentSignIn = true;
		globalThis.fetch = (async () => {
			throw new TypeError("Failed to fetch");
		}) as typeof fetch;
		expect(await disconnect()).toBe(false);
		expect(stub.session).toEqual({});
	});
});

function oldBackups(n: number): DriveFile[] {
	return Array.from({ length: n }, (_, i) => ({
		id: `old${i}`,
		name: `tabist-backup-2026-01-0${i + 1}.json`,
		createdTime: `2026-01-0${i + 1}T00:00:00.000Z`,
	}));
}

function makeDeps(
	sessions: () => Session[],
	overrides: Partial<BackupDeps> = {},
) {
	let state: BackupState | undefined;
	let tokens = 0;
	let clock = 1_800_000_000_000;
	const deps: BackupDeps = {
		getToken: async () => {
			tokens++;
			return "test-token";
		},
		getSessions: async () => sessions(),
		readState: async () => state,
		writeState: async (s) => {
			state = s;
		},
		now: () => clock++,
		...overrides,
	};
	return { deps, tokens: () => tokens, state: () => state };
}

test.describe("Google Drive backup", () => {
	const originalFetch = globalThis.fetch;
	test.afterEach(() => {
		globalThis.fetch = originalFetch;
	});

	test("keeps only the newest N generations", async () => {
		const drive = fakeDrive(oldBackups(5));
		globalThis.fetch = drive.fetchStub;
		const { deps, state } = makeDeps(() => [session("a")]);

		await runBackup(deps, { interactive: false, generations: 3 });

		// 5 old + the new one = 6; the 3 oldest go
		expect(
			drive
				.deleted()
				.map((r) => r.url.split("/files/")[1])
				.sort(),
		).toEqual(["old0", "old1", "old2"]);
		expect(drive.files.map((f) => f.id).sort()).toEqual([
			"old3",
			"old4",
			"up1",
		]);
		expect(state()).toMatchObject({ ok: true, files: 3 });
	});

	test("a smaller generation count prunes down to it", async () => {
		const drive = fakeDrive(oldBackups(2));
		globalThis.fetch = drive.fetchStub;
		const { deps } = makeDeps(() => [session("a")]);

		await runBackup(deps, { interactive: false, generations: 1 });

		expect(drive.files.map((f) => f.id)).toEqual(["up1"]);
	});

	test("leaves files that are not Tabist backups alone", async () => {
		const other: DriveFile = {
			id: "other",
			name: "notes.txt",
			createdTime: "2020-01-01T00:00:00.000Z",
		};
		const drive = fakeDrive([other, ...oldBackups(1)]);
		globalThis.fetch = drive.fetchStub;
		const { deps } = makeDeps(() => [session("a")]);

		await runBackup(deps, { interactive: false, generations: 1 });

		expect(drive.files.map((f) => f.id).sort()).toEqual(["other", "up1"]);
	});

	test("skips the upload and the token when nothing changed", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		let sessions = [session("a")];
		const { deps, tokens, state } = makeDeps(() => sessions);

		await runBackup(deps, { interactive: false, generations: 3 });
		expect(drive.uploads()).toBe(1);
		const firstSuccess = state()?.lastSuccessAt;

		const second = await runBackup(deps, {
			interactive: false,
			generations: 3,
		});
		expect(second).toMatchObject({ ok: true, skipped: true });
		expect(second.lastSuccessAt).toBe(firstSuccess);
		expect(drive.uploads()).toBe(1);
		expect(tokens()).toBe(1);

		sessions = [session("a"), session("b")];
		await runBackup(deps, { interactive: false, generations: 3 });
		expect(drive.uploads()).toBe(2);
	});

	test("never uploads an empty snapshot", async () => {
		const drive = fakeDrive(oldBackups(3));
		globalThis.fetch = drive.fetchStub;
		const { deps, state } = makeDeps(() => []);

		await runBackup(deps, { interactive: false, generations: 3 });

		expect(drive.requests).toHaveLength(0);
		expect(state()).toMatchObject({ ok: true, skipped: true });
	});

	test("records auth_required when the silent token fails", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		let sessions = [session("a")];
		const asked: boolean[] = [];
		const { deps, state } = makeDeps(() => sessions, {
			getToken: async (interactive) => {
				asked.push(interactive);
				throw new BackupError("auth_required", "interaction_required");
			},
		});

		const result = await runBackup(deps, {
			interactive: false,
			generations: 3,
		});

		expect(asked).toEqual([false]);
		expect(drive.requests).toHaveLength(0);
		expect(result).toMatchObject({ ok: false, error: "auth_required" });
		expect(state()).toEqual(result);
		expect(describeBackupFailure(result)).toContain("sign in again");

		// The failed run is not counted as a backup: the same data is retried
		deps.getToken = async () => "test-token";
		sessions = [session("a")];
		await runBackup(deps, { interactive: false, generations: 3 });
		expect(drive.uploads()).toBe(1);
	});

	test("a rejected token (401) asks for sign-in again", async () => {
		const drive = fakeDrive();
		drive.revoke();
		globalThis.fetch = drive.fetchStub;
		const { deps } = makeDeps(() => [session("a")]);

		const result = await runBackup(deps, {
			interactive: false,
			generations: 3,
		});

		expect(result).toMatchObject({ ok: false, error: "auth_required" });
	});

	test("a network failure is reported as such and keeps the last success", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		let sessions = [session("a")];
		const { deps } = makeDeps(() => sessions);
		const first = await runBackup(deps, { interactive: false, generations: 3 });

		sessions = [session("a"), session("b")];
		globalThis.fetch = (async () => {
			throw new TypeError("Failed to fetch");
		}) as typeof fetch;
		const failed = await runBackup(deps, {
			interactive: false,
			generations: 3,
		});

		expect(failed).toMatchObject({ ok: false, error: "network" });
		expect(failed.lastSuccessAt).toBe(first.lastSuccessAt);
		expect(failed.lastHash).toBe(first.lastHash);
	});

	test("uploads the Export JSON text, readable by Import", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		const sessions = [session("a", "Alpha"), session("b", "Beta")];
		const { deps } = makeDeps(() => sessions);

		await runBackup(deps, { interactive: false, generations: 3 });

		const body = drive.files[0].body ?? "";
		const json = body.split("\r\n\r\n")[2].split("\r\n--")[0];
		expect(json).toBe(JSON.stringify(sessions, null, 2));
		expect(parseImportData(json).sessions.map((s) => s.title)).toEqual([
			"Alpha",
			"Beta",
		]);
		expect(body).toContain('"parents":["appDataFolder"]');
	});

	test("reads the access token from the redirect fragment", () => {
		const url =
			"https://abc.chromiumapp.org/#access_token=tok&token_type=Bearer&expires_in=3599&state=s1";
		expect(parseAuthRedirect(url, "s1", 1000)).toEqual({
			accessToken: "tok",
			expiresAt: 1000 + 3599 * 1000,
		});
		expect(() => parseAuthRedirect(url, "other", 0)).toThrow(BackupError);
		expect(() =>
			parseAuthRedirect(
				"https://abc.chromiumapp.org/#error=interaction_required&state=s1",
				"s1",
				0,
			),
		).toThrow(/interaction_required/);
	});

	test("clamps the generation count", () => {
		expect(clampGenerations(0)).toBe(1);
		expect(clampGenerations(99)).toBe(30);
		expect(clampGenerations(4.7)).toBe(4);
		expect(clampGenerations(undefined)).toBe(3);
		expect(clampGenerations(Number.NaN)).toBe(3);
	});

	test("includes settings in backup bundle when includeSettings is true", async () => {
		const drive = fakeDrive();
		globalThis.fetch = drive.fetchStub;
		const sessions = [session("a", "Alpha")];
		let currentSettings: Settings = {
			...DEFAULT_SETTINGS,
			theme: "dark",
			scheduledSleepTime: "01:30",
			backupIncludeSettings: true,
		};
		const { deps } = makeDeps(() => sessions, {
			getSettings: async () => currentSettings,
		});

		await runBackup(deps, {
			interactive: false,
			generations: 3,
			includeSettings: true,
		});
		expect(drive.uploads()).toBe(1);
		const parsed = parseImportData(drive.files[0].content ?? "");
		expect(parsed.sessions.map((s) => s.title)).toEqual(["Alpha"]);
		expect(parsed.settings?.theme).toBe("dark");
		expect(parsed.settings?.scheduledSleepTime).toBe("01:30");

		// Unchanged sessions and settings are skipped
		const skipped = await runBackup(deps, {
			interactive: false,
			generations: 3,
			includeSettings: true,
		});
		expect(skipped).toMatchObject({ ok: true, skipped: true });
		expect(drive.uploads()).toBe(1);

		// Changing a setting triggers a new upload even when sessions are unchanged
		currentSettings = { ...currentSettings, theme: "light" };
		await runBackup(deps, {
			interactive: false,
			generations: 3,
			includeSettings: true,
		});
		expect(drive.uploads()).toBe(2);
	});

	test("lists, downloads, and restores both session-only and settings-bundle backups", async () => {
		const legacySessions = [session("legacy-1", "Legacy Session")];
		const bundleSessions = [session("bundle-1", "Bundle Session")];
		const bundlePayload = {
			version: 1,
			sessions: bundleSessions,
			settings: {
				...DEFAULT_SETTINGS,
				theme: "dark" as const,
				scheduledSleepTime: "04:15",
				backupIncludeSettings: true,
			},
		};
		const drive = fakeDrive([
			{
				id: "other",
				name: "notes.txt",
				createdTime: "2026-01-03T00:00:00.000Z",
				content: "ignore me",
			},
			{
				id: "legacy",
				name: "tabist-backup-2026-01-01T00-00-00-000Z.json",
				createdTime: "2026-01-01T00:00:00.000Z",
				content: JSON.stringify(legacySessions, null, 2),
			},
			{
				id: "bundle",
				name: "tabist-backup-2026-01-02T00-00-00-000Z.json",
				createdTime: "2026-01-02T00:00:00.000Z",
				content: JSON.stringify(bundlePayload, null, 2),
			},
		]);
		globalThis.fetch = drive.fetchStub;

		const savedSessions: Session[][] = [];
		const savedSettings: Partial<Settings>[] = [];
		const restoreDeps: RestoreDeps = {
			getToken: async () => "test-token",
			saveSessions: async (s) => {
				savedSessions.push(s);
			},
			saveSettings: async (patch) => {
				savedSettings.push(patch);
				return { ...DEFAULT_SETTINGS, ...patch };
			},
		};

		// List filters to Tabist backups, newest first
		const listed = await listDriveBackups(restoreDeps, false);
		expect(listed.map((f) => f.id)).toEqual(["bundle", "legacy"]);

		// Download returns raw JSON text
		const raw = await downloadDriveBackup(restoreDeps, "legacy", false);
		expect(JSON.parse(raw)).toEqual(legacySessions);

		// Restore legacy session-only backup (backwards-compatible: settings untouched)
		const legacyRes = await restoreDriveBackup(restoreDeps, "legacy", {
			interactive: false,
			restoreSettings: true,
		});
		expect(legacyRes).toEqual({ sessionCount: 1, settingsRestored: false });
		expect(savedSessions[0].map((s) => s.id)).toEqual(["legacy-1"]);
		expect(savedSettings).toHaveLength(0);

		// Restore bundle with restoreSettings: false (sessions only)
		const sessionsOnlyRes = await restoreDriveBackup(restoreDeps, "bundle", {
			interactive: false,
			restoreSettings: false,
		});
		expect(sessionsOnlyRes).toEqual({
			sessionCount: 1,
			settingsRestored: false,
		});
		expect(savedSettings).toHaveLength(0);

		// Restore bundle with restoreSettings: true (sessions + settings)
		const fullRes = await restoreDriveBackup(restoreDeps, "bundle", {
			interactive: false,
			restoreSettings: true,
		});
		expect(fullRes).toEqual({ sessionCount: 1, settingsRestored: true });
		expect(savedSettings).toHaveLength(1);
		expect(savedSettings[0].theme).toBe("dark");
		expect(savedSettings[0].scheduledSleepTime).toBe("04:15");
	});
});

test.describe("Backup failure display", () => {
	const failed: BackupState = {
		lastRunAt: Date.now(),
		ok: false,
		error: "auth_required",
		message: "interaction_required",
	};

	test("Options shows the last result", async ({ context, extensionId }) => {
		const page = await context.newPage();
		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await page.getByText("Backup & Portability").click();

		await page.evaluate(
			(state) => chrome.storage.local.set({ "tabist:backup": state }),
			failed,
		);
		await expect(page.locator(".backup-status")).toContainText("sign in again");
		await expect(page.locator(".btn-backup-reconnect")).toBeVisible();

		await page.evaluate(
			(now) =>
				chrome.storage.local.set({
					"tabist:backup": {
						lastRunAt: now,
						ok: true,
						lastSuccessAt: now,
						files: 2,
					},
				}),
			Date.now(),
		);
		await expect(page.locator(".backup-status")).toContainText("2 kept");
		await expect(page.locator(".btn-backup-reconnect")).toHaveCount(0);
	});

	test("Options toggles include-settings and browses/restores Drive backups", async ({
		context,
		extensionId,
	}) => {
		const page = await context.newPage();
		await page.goto(`chrome-extension://${extensionId}/src/options/index.html`);
		await page.getByText("Backup & Portability").click();

		// Toggle "Include settings & configuration" and verify it persists
		const includeSettingsToggle = page.locator(".backup-include-settings");
		await expect(includeSettingsToggle).not.toBeChecked();
		await includeSettingsToggle.check();
		await expect
			.poll(() =>
				page.evaluate(async () => {
					const stored = await chrome.storage.local.get("tabist_settings");
					return (stored.tabist_settings as { backupIncludeSettings?: boolean })
						?.backupIncludeSettings;
				}),
			)
			.toBe(true);

		// Seed a cached session token and stub runtime.sendMessage for Drive list/restore
		await page.evaluate(async () => {
			await chrome.storage.session.set({
				"tabist:backup:token": {
					accessToken: "fake-token",
					expiresAt: Date.now() + 3_600_000,
				},
			});
			const originalSend = chrome.runtime.sendMessage.bind(chrome.runtime);
			// biome-ignore lint/suspicious/noExplicitAny: test stub for runtime IPC
			(chrome.runtime as any).sendMessage = async (msg: {
				action?: string;
				fileId?: string;
				restoreSettings?: boolean;
			}) => {
				if (msg?.action === "list_backups") {
					return {
						success: true,
						files: [
							{
								id: "drive-1",
								name: "tabist-backup-2026-02-01T03-00-00-000Z.json",
								createdTime: "2026-02-01T03:00:00.000Z",
								size: "2048",
							},
						],
					};
				}
				if (msg?.action === "restore_backup") {
					return {
						success: true,
						sessionCount: 4,
						settingsRestored: Boolean(msg.restoreSettings),
					};
				}
				return originalSend(msg);
			};
		});

		await page.locator(".btn-backup-list").click();
		await expect(page.locator(".drive-backup-item")).toHaveCount(1);
		await expect(page.locator(".drive-backup-item")).toContainText(
			"tabist-backup-2026-02-01T03-00-00-000Z.json",
		);
		await expect(page.locator(".drive-backup-item")).toContainText("2.0 KB");

		// Accept confirm dialog and click Restore
		page.once("dialog", (dialog) => dialog.accept());
		await page.locator(".btn-drive-restore").click();
		await expect(page.locator(".drive-action-status")).toContainText(
			"Restored 4 sessions and settings",
		);
	});

	test("Timeline toasts a failed backup", async ({ context, extensionId }) => {
		const page = await context.newPage();
		await page.goto(
			`chrome-extension://${extensionId}/src/timeline/index.html`,
		);
		await page.locator("body").waitFor();

		await page.evaluate(
			(state) => chrome.storage.local.set({ "tabist:backup": state }),
			failed,
		);
		await expect(page.locator(".global-toast.is-error")).toContainText(
			"sign in again",
		);
	});
});
