import { parseAuthRedirect } from "../src/backup/auth";
import { type BackupDeps, runBackup } from "../src/backup/run";
import {
	BackupError,
	type BackupState,
	clampGenerations,
	describeBackupFailure,
} from "../src/backup/types";
import type { Session } from "../src/types/session";
import { parseImportData } from "../src/utils/importer";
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
	body?: string;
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
			text: async () => JSON.stringify(body),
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
		if (method === "POST" && href.includes("/upload/drive/v3/files")) {
			const body = String(init?.body);
			const file: DriveFile = {
				id: `up${++seq}`,
				name: /"name":"([^"]+)"/.exec(body)?.[1] ?? "",
				createdTime: new Date(2_000_000_000_000 + seq * 1000).toISOString(),
				body,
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
