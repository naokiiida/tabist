import { expect, test } from "@playwright/test";
import {
	DEFAULT_SETTINGS,
	type Session,
	type Settings,
} from "../src/types/session";
import {
	collectSessionKarakeepTags,
	isSessionExplicitlyNamed,
	syncAllSessionsToKarakeep,
	syncSessionToKarakeep,
	testKarakeepConnection,
} from "../src/utils/karakeep";

test.describe("Karakeep Integration Tests", () => {
	test.describe("isSessionExplicitlyNamed", () => {
		test("detects auto-generated window session titles", () => {
			const session: Session = {
				id: "s1",
				title: "Window - Nov 4, 2026 10:49 AM (5 tabs)",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
			};
			expect(isSessionExplicitlyNamed(session)).toBe(false);
		});

		test("detects auto-generated sleep archive titles", () => {
			const session: Session = {
				id: "s2",
				title: "Sleep Archive - 2026-11-04",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
			};
			expect(isSessionExplicitlyNamed(session)).toBe(false);
		});

		test("detects auto-generated daily sleep and nightly titles", () => {
			const daily: Session = {
				id: "s3",
				title: "Daily Sleep - 2026-11-04 (Window 1)",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
			};
			const nightly: Session = {
				id: "s4",
				title: "Nightly Archive - 2026-11-04 (Window 2)",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
			};
			const untitled: Session = {
				id: "s5",
				title: "Untitled Session",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
			};

			expect(isSessionExplicitlyNamed(daily)).toBe(false);
			expect(isSessionExplicitlyNamed(nightly)).toBe(false);
			expect(isSessionExplicitlyNamed(untitled)).toBe(false);
		});

		test("identifies explicitly named custom titles", () => {
			const custom1: Session = {
				id: "c1",
				title: "React 19 Migration Notes",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
			};
			const custom2: Session = {
				id: "c2",
				title: "Trip to Kyoto 2026",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
			};

			expect(isSessionExplicitlyNamed(custom1)).toBe(true);
			expect(isSessionExplicitlyNamed(custom2)).toBe(true);
		});

		test("honors isExplicitlyNamed boolean flag if set", () => {
			const forcedExplicit: Session = {
				id: "f1",
				title: "Untitled Session",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
				isExplicitlyNamed: true,
			};
			const forcedNonExplicit: Session = {
				id: "f2",
				title: "React 19 Migration Notes",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [],
				isExplicitlyNamed: false,
			};

			expect(isSessionExplicitlyNamed(forcedExplicit)).toBe(true);
			expect(isSessionExplicitlyNamed(forcedNonExplicit)).toBe(false);
		});
	});

	test.describe("syncSessionToKarakeep", () => {
		const originalFetch = globalThis.fetch;

		test.afterEach(() => {
			globalThis.fetch = originalFetch;
		});

		test("returns error if Karakeep is not configured or disabled", async () => {
			const session: Session = {
				id: "s1",
				title: "Test Session",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [{ id: "t1", url: "https://example.com", title: "Example" }],
				tags: [],
			};

			const result = await syncSessionToKarakeep(session, DEFAULT_SETTINGS);
			expect(result.success).toBe(false);
			expect(result.error).toContain("Karakeep is not configured");
		});

		test("syncs un-nested session into root 'tabist' list and uses user-assigned tags", async () => {
			const requests: {
				url: string;
				method?: string;
				body?: Record<string, unknown>;
			}[] = [];

			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				const body = init?.body ? JSON.parse(init.body as string) : undefined;
				requests.push({ url: urlStr, method: init?.method, body });

				// 1. GET /api/v1/lists
				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => [],
					} as Response;
				}

				// 2. POST /api/v1/lists (create root 'tabist' list)
				if (urlStr.endsWith("/api/v1/lists") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({
							id: "list-tabist-root",
							name: body.name,
							parentId: body.parentId || null,
						}),
					} as Response;
				}

				// 3. POST /api/v1/bookmarks
				if (urlStr.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({
							id: `bm-${Math.random().toString(36).slice(2, 8)}`,
							content: { url: body.url, title: body.title },
						}),
					} as Response;
				}

				// 4. POST /api/v1/bookmarks/:bookmarkId/tags
				if (
					urlStr.includes("/api/v1/bookmarks/") &&
					urlStr.endsWith("/tags") &&
					init?.method === "POST"
				) {
					return {
						ok: true,
						status: 200,
						json: async () => ({ attached: body.tags }),
					} as Response;
				}

				// 5. PUT /api/v1/lists/:listId/bookmarks/:bookmarkId
				if (
					urlStr.includes("/api/v1/lists/") &&
					urlStr.includes("/bookmarks/") &&
					init?.method === "PUT"
				) {
					return {
						ok: true,
						status: 200,
						json: async () => ({}),
					} as Response;
				}

				return {
					ok: false,
					status: 404,
					text: async () => "Not found",
				} as Response;
			}) as typeof fetch;

			const session: Session = {
				id: "s1",
				title: "Window - Nov 4, 2026 10:49 AM (2 tabs)", // auto-generated title
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tags: ["dev-reading", "rust"],
				tabs: [
					{ id: "t1", url: "https://rust-lang.org", title: "Rust" },
					{ id: "t2", url: "chrome://settings", title: "Settings" }, // internal, must be skipped
					{
						id: "t3",
						url: "https://news.ycombinator.com",
						title: "Hacker News",
					},
				],
			};

			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepEnabled: true,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "mock-api-key-123",
				karakeepListName: "tabist",
				karakeepNestExplicitlyNamed: true,
				karakeepNestPinned: true,
			};

			const result = await syncSessionToKarakeep(session, settings);

			expect(result.success).toBe(true);
			expect(result.syncedCount).toBe(2);
			expect(result.rootListId).toBe("list-tabist-root");
			expect(result.nestedListId).toBeUndefined();

			// Verify root list creation
			const createListReq = requests.find(
				(r) => r.url.endsWith("/api/v1/lists") && r.method === "POST",
			);
			expect(createListReq?.body).toEqual({
				name: "tabist",
				icon: "📁",
				type: "manual",
			});

			// Verify bookmark creation requests do not embed tags directly
			const bookmarkReqs = requests.filter((r) =>
				r.url.endsWith("/api/v1/bookmarks"),
			);
			expect(bookmarkReqs).toHaveLength(2);
			for (const bReq of bookmarkReqs) {
				expect(bReq.body?.tags).toBeUndefined();
			}

			// Verify tags were attached via POST /api/v1/bookmarks/:bookmarkId/tags
			const tagReqs = requests.filter(
				(r) => r.url.includes("/api/v1/bookmarks/") && r.url.endsWith("/tags"),
			);
			expect(tagReqs).toHaveLength(2);
			for (const tReq of tagReqs) {
				expect(tReq.body).toEqual({
					tags: [{ tagName: "dev-reading" }, { tagName: "rust" }],
				});
			}

			// Verify bookmarks were added to 'list-tabist-root'
			const addToListReqs = requests.filter((r) =>
				r.url.includes("/api/v1/lists/list-tabist-root/bookmarks/"),
			);
			expect(addToListReqs).toHaveLength(2);
		});

		test("creates nested list for explicitly named session and attaches bookmarks to it", async () => {
			const requests: {
				url: string;
				method?: string;
				body?: Record<string, unknown>;
			}[] = [];

			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				const body = init?.body ? JSON.parse(init.body as string) : undefined;
				requests.push({ url: urlStr, method: init?.method, body });

				// Return existing 'tabist' root list
				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => [
							{
								id: "root-123",
								name: "tabist",
								parentId: null,
								type: "manual",
							},
						],
					} as Response;
				}

				// Create nested list
				if (urlStr.endsWith("/api/v1/lists") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({
							id: `sublist-${body.name}`,
							name: body.name,
							parentId: body.parentId,
						}),
					} as Response;
				}

				if (urlStr.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({
							id: "bm-react-doc",
							content: { url: body.url, title: body.title },
						}),
					} as Response;
				}

				if (
					urlStr.includes("/api/v1/lists/") &&
					urlStr.includes("/bookmarks/")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => ({}),
					} as Response;
				}

				return {
					ok: false,
					status: 404,
					text: async () => "Not found",
				} as Response;
			}) as typeof fetch;

			const session: Session = {
				id: "s2",
				title: "Deep Learning Research",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tags: [], // no tags assigned by user
				tabs: [
					{
						id: "t1",
						url: "https://arxiv.org/abs/1706.03762",
						title: "Attention Is All You Need",
					},
				],
			};

			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepEnabled: true,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "mock-api-key-123",
				karakeepListName: "tabist",
				karakeepNestExplicitlyNamed: true,
				karakeepNestPinned: true,
			};

			const result = await syncSessionToKarakeep(session, settings);

			expect(result.success).toBe(true);
			expect(result.syncedCount).toBe(1);
			expect(result.rootListId).toBe("root-123");
			expect(result.nestedListId).toBe("sublist-Deep Learning Research");

			// Verify nested list creation under root-123
			const createSubListReq = requests.find(
				(r) => r.url.endsWith("/api/v1/lists") && r.method === "POST",
			);
			expect(createSubListReq?.body).toEqual({
				name: "Deep Learning Research",
				icon: "📁",
				parentId: "root-123",
				type: "manual",
			});

			// Verify bookmark creation has NO tags because user assigned none
			const bmReq = requests.find((r) => r.url.endsWith("/api/v1/bookmarks"));
			expect(bmReq?.body?.tags).toBeUndefined();
			const tagReqs = requests.filter(
				(r) => r.url.includes("/api/v1/bookmarks/") && r.url.endsWith("/tags"),
			);
			expect(tagReqs).toHaveLength(0);

			// Verify bookmark was added to the nested sublist
			const addReq = requests.find(
				(r) =>
					r.url.includes(
						"/api/v1/lists/sublist-Deep%20Learning%20Research/bookmarks/bm-react-doc",
					) ||
					r.url.includes(
						"/api/v1/lists/sublist-Deep Learning Research/bookmarks/bm-react-doc",
					),
			);
			expect(addReq).toBeDefined();
		});

		test("creates nested list for pinned session", async () => {
			const requests: {
				url: string;
				method?: string;
				body?: Record<string, unknown>;
			}[] = [];

			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				const body = init?.body ? JSON.parse(init.body as string) : undefined;
				requests.push({ url: urlStr, method: init?.method, body });

				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => [
							{ id: "root-123", name: "tabist", parentId: null },
						],
					} as Response;
				}

				if (urlStr.endsWith("/api/v1/lists") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({
							id: "sublist-pinned",
							name: body.name,
							parentId: body.parentId,
						}),
					} as Response;
				}

				if (urlStr.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({ id: "bm-1" }),
					} as Response;
				}

				if (
					urlStr.includes("/api/v1/lists/") &&
					urlStr.includes("/bookmarks/")
				) {
					return { ok: true, status: 200, json: async () => ({}) } as Response;
				}

				return {
					ok: false,
					status: 404,
					text: async () => "Not found",
				} as Response;
			}) as typeof fetch;

			const session: Session = {
				id: "s3",
				title: "Window - Nov 4, 2026 10:49 AM (1 tabs)", // default title, but session is pinned
				createdAt: Date.now(),
				updatedAt: Date.now(),
				pinned: true,
				tags: [],
				tabs: [
					{ id: "t1", url: "https://example.com/pinned", title: "Pinned Work" },
				],
			};

			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepEnabled: true,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "mock-key",
				karakeepNestExplicitlyNamed: false, // explicit nesting turned off
				karakeepNestPinned: true, // pinned nesting turned on
			};

			const result = await syncSessionToKarakeep(session, settings);
			expect(result.success).toBe(true);
			expect(result.nestedListId).toBe("sublist-pinned");

			const createReq = requests.find(
				(r) => r.url.endsWith("/api/v1/lists") && r.method === "POST",
			);
			expect(createReq?.body?.parentId).toBe("root-123");
			expect(createReq?.body?.icon).toBe("📌");
		});

		test("creates 'Pinned Tabs' nested list for un-nested session containing pinned tabs", async () => {
			const requests: {
				url: string;
				method?: string;
				body?: Record<string, unknown>;
			}[] = [];

			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				const body = init?.body ? JSON.parse(init.body as string) : undefined;
				requests.push({ url: urlStr, method: init?.method, body });

				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => [
							{ id: "root-123", name: "tabist", parentId: null },
						],
					} as Response;
				}

				if (urlStr.endsWith("/api/v1/lists") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({
							id: "list-pinned-tabs",
							name: body.name,
							parentId: body.parentId,
						}),
					} as Response;
				}

				if (urlStr.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({ id: `bm-${body.title}` }),
					} as Response;
				}

				if (
					urlStr.includes("/api/v1/lists/") &&
					urlStr.includes("/bookmarks/")
				) {
					return { ok: true, status: 200, json: async () => ({}) } as Response;
				}

				return {
					ok: false,
					status: 404,
					text: async () => "Not found",
				} as Response;
			}) as typeof fetch;

			const session: Session = {
				id: "s4",
				title: "Window - Nov 4, 2026 10:49 AM (2 tabs)",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tags: [],
				tabs: [
					{
						id: "t1",
						url: "https://example.com/pinned-tab",
						title: "PinnedTab",
						pinned: true,
					},
					{
						id: "t2",
						url: "https://example.com/regular-tab",
						title: "RegularTab",
						pinned: false,
					},
				],
			};

			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepEnabled: true,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "mock-key",
				karakeepNestExplicitlyNamed: true,
				karakeepNestPinned: true,
			};

			const result = await syncSessionToKarakeep(session, settings);
			expect(result.success).toBe(true);
			expect(result.nestedListId).toBe("list-pinned-tabs");

			const pinnedTabsListReq = requests.find(
				(r) =>
					r.url.endsWith("/api/v1/lists") &&
					r.method === "POST" &&
					r.body?.name === "Pinned Tabs",
			);
			expect(pinnedTabsListReq?.body?.icon).toBe("📌");
			expect(pinnedTabsListReq?.body?.parentId).toBe("root-123");

			// Pinned tab was added to 'list-pinned-tabs'
			const pinnedAdd = requests.find((r) =>
				r.url.includes("/api/v1/lists/list-pinned-tabs/bookmarks/bm-PinnedTab"),
			);
			expect(pinnedAdd).toBeDefined();

			// Regular tab was added to 'root-123'
			const regularAdd = requests.find((r) =>
				r.url.includes("/api/v1/lists/root-123/bookmarks/bm-RegularTab"),
			);
			expect(regularAdd).toBeDefined();
		});

		test("collectSessionKarakeepTags cleans, splits comma-separated karakeepTag, and deduplicates", () => {
			const session: Session = {
				id: "s-tags",
				title: "Tagged Session",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tabs: [],
				tags: [" #work ", "rust", "work"],
			};
			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepTag: "tabist, #rust, reading ",
			};
			expect(collectSessionKarakeepTags(session, settings)).toEqual([
				"work",
				"rust",
				"tabist",
				"reading",
			]);
		});

		test("surfaces tag attachment errors in syncSessionToKarakeep result", async () => {
			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => [
							{ id: "root-123", name: "tabist", parentId: null },
						],
					} as Response;
				}
				if (urlStr.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({ id: "bm-1" }),
					} as Response;
				}
				if (
					urlStr.includes("/api/v1/bookmarks/") &&
					urlStr.endsWith("/tags") &&
					init?.method === "POST"
				) {
					return {
						ok: false,
						status: 403,
						text: async () => "Forbidden",
					} as Response;
				}
				if (
					urlStr.includes("/api/v1/lists/") &&
					urlStr.includes("/bookmarks/")
				) {
					return { ok: true, status: 200, json: async () => ({}) } as Response;
				}
				return { ok: false, status: 404, text: async () => "" } as Response;
			}) as typeof fetch;

			const session: Session = {
				id: "s-err",
				title: "Window - Nov 4, 2026 10:49 AM (1 tabs)",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tags: ["important"],
				tabs: [{ id: "t1", url: "https://example.com", title: "Example" }],
			};
			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepEnabled: true,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "mock-key",
			};

			const result = await syncSessionToKarakeep(session, settings);
			expect(result.success).toBe(true);
			expect(result.syncedCount).toBe(1);
			expect(result.error).toContain("HTTP 403");
		});

		test("surfaces list errors in syncSessionToKarakeep result", async () => {
			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => [
							{ id: "root-123", name: "tabist", parentId: null },
						],
					} as Response;
				}
				if (urlStr.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({ id: "bm-1" }),
					} as Response;
				}
				if (
					urlStr.includes("/api/v1/bookmarks/") &&
					urlStr.endsWith("/tags") &&
					init?.method === "POST"
				) {
					return { ok: true, status: 200, json: async () => ({}) } as Response;
				}
				if (
					urlStr.includes("/api/v1/lists/") &&
					urlStr.includes("/bookmarks/")
				) {
					return {
						ok: false,
						status: 403,
						text: async () => "Forbidden",
					} as Response;
				}
				return { ok: false, status: 404, text: async () => "" } as Response;
			}) as typeof fetch;

			const session: Session = {
				id: "s-err",
				title: "Window - Nov 4, 2026 10:49 AM (1 tabs)",
				createdAt: Date.now(),
				updatedAt: Date.now(),
				tags: ["important"],
				tabs: [{ id: "t1", url: "https://example.com", title: "Example" }],
			};
			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepEnabled: true,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "mock-key",
			};

			const result = await syncSessionToKarakeep(session, settings);
			expect(result.success).toBe(true);
			expect(result.syncedCount).toBe(1);
			expect(result.error).toContain("https://example.com (list): ");
		});

		test("syncAllSessionsToKarakeep syncs multiple sessions and shares list fetch", async () => {
			let listFetchCount = 0;
			const tagRequests: unknown[] = [];

			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				const body = init?.body ? JSON.parse(init.body as string) : undefined;
				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					listFetchCount++;
					return {
						ok: true,
						status: 200,
						json: async () => [
							{ id: "root-123", name: "tabist", parentId: null },
						],
					} as Response;
				}
				if (urlStr.endsWith("/api/v1/bookmarks") && init?.method === "POST") {
					return {
						ok: true,
						status: 201,
						json: async () => ({ id: `bm-${body.title}` }),
					} as Response;
				}
				if (
					urlStr.includes("/api/v1/bookmarks/") &&
					urlStr.endsWith("/tags") &&
					init?.method === "POST"
				) {
					tagRequests.push(body);
					return {
						ok: true,
						status: 200,
						json: async () => ({}),
					} as Response;
				}
				if (
					urlStr.includes("/api/v1/lists/") &&
					urlStr.includes("/bookmarks/")
				) {
					return { ok: true, status: 200, json: async () => ({}) } as Response;
				}
				return { ok: false, status: 404, text: async () => "" } as Response;
			}) as typeof fetch;

			const sessions: Session[] = [
				{
					id: "s1",
					title: "Window - Nov 4, 2026 10:00 AM (1 tabs)",
					createdAt: Date.now(),
					updatedAt: Date.now(),
					tags: ["alpha"],
					tabs: [{ id: "t1", url: "https://a.example.com", title: "A" }],
				},
				{
					id: "s2",
					title: "Window - Nov 4, 2026 11:00 AM (1 tabs)",
					createdAt: Date.now(),
					updatedAt: Date.now(),
					tags: ["beta"],
					tabs: [{ id: "t2", url: "https://b.example.com", title: "B" }],
				},
			];
			const settings: Settings = {
				...DEFAULT_SETTINGS,
				karakeepEnabled: true,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "mock-key",
				karakeepTag: "tabist",
			};

			const res = await syncAllSessionsToKarakeep(sessions, settings);
			expect(res.success).toBe(true);
			expect(res.syncedSessionsCount).toBe(2);
			expect(res.syncedTabsCount).toBe(2);
			expect(listFetchCount).toBe(1);
			expect(tagRequests).toEqual([
				{ tags: [{ tagName: "alpha" }, { tagName: "tabist" }] },
				{ tags: [{ tagName: "beta" }, { tagName: "tabist" }] },
			]);
		});
	});

	test.describe("testKarakeepConnection", () => {
		const originalFetch = globalThis.fetch;

		test.afterEach(() => {
			globalThis.fetch = originalFetch;
		});

		test("validates required URL and API key", async () => {
			const res = await testKarakeepConnection({
				...DEFAULT_SETTINGS,
				karakeepApiUrl: "",
				karakeepApiKey: "",
			});
			expect(res.success).toBe(false);
			expect(res.message).toContain("required");
		});

		test("successfully connects and ensures root list exists", async () => {
			globalThis.fetch = (async (
				url: string | URL | Request,
				init?: RequestInit,
			) => {
				const urlStr = url.toString();
				if (
					urlStr.endsWith("/api/v1/lists") &&
					(!init?.method || init.method === "GET")
				) {
					return {
						ok: true,
						status: 200,
						json: async () => [
							{ id: "tabist-root-id", name: "tabist", parentId: null },
						],
					} as Response;
				}
				return { ok: false, status: 404 } as Response;
			}) as typeof fetch;

			const res = await testKarakeepConnection({
				...DEFAULT_SETTINGS,
				karakeepApiUrl: "https://karakeep.example.com",
				karakeepApiKey: "token",
				karakeepListName: "tabist",
			});

			expect(res.success).toBe(true);
			expect(res.message).toContain("Connected successfully");
			expect(res.listId).toBe("tabist-root-id");
		});
	});
});
