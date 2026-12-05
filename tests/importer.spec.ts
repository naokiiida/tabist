import { expect, test } from "@playwright/test";
import { parseImportData } from "../src/utils/importer";

test.describe("Importer Unit Tests", () => {
	test("parses native Tabist JSON backup", () => {
		const raw = JSON.stringify([
			{
				id: "sess-1",
				title: "My Research",
				createdAt: 1730000000000,
				updatedAt: 1730000000000,
				tags: ["dev", "work"],
				tabs: [
					{
						id: "tab-1",
						url: "https://example.com/a",
						title: "Example A",
						pinned: false,
					},
					{
						id: "tab-2",
						url: "https://example.com/b",
						title: "Example B",
						pinned: true,
					},
				],
			},
		]);

		const res = parseImportData(raw);
		expect(res.format).toBe("tabist");
		expect(res.sessions).toHaveLength(1);
		expect(res.sessions[0].title).toBe("My Research");
		expect(res.sessions[0].tabs).toHaveLength(2);
		expect(res.sessions[0].tabs[1].pinned).toBe(true);
	});

	test("parses Tablerone backup format with clusters and ISO dates", () => {
		const tableroneBackup = JSON.stringify({
			export: [
				{
					_addedDate: "2025-10-09T21:50:44.304Z",
					_modifiedDate: "2025-10-09T21:50:40.512Z",
					_updatedDate: "2025-10-09T21:50:44.304Z",
					title: "Adam Smith Economics",
					tags: ["Philosophy", "Economics"],
					favourite: false,
					tabs: [
						{
							title: "Wealth of Nations",
							pinned: false,
							url: "https://example.com/wealth-of-nations",
							_addedDate: "2025-10-09T21:46:58.018Z",
							groupId: 1488181515,
						},
						{
							title: "Theory of Moral Sentiments",
							pinned: true,
							url: "https://example.com/moral-sentiments",
							_addedDate: "2025-10-09T21:46:58.018Z",
							groupId: -1,
						},
					],
				},
			],
		});

		const res = parseImportData(tableroneBackup);
		expect(res.format).toBe("tablerone");
		expect(res.sessions).toHaveLength(1);
		const sess = res.sessions[0];
		expect(sess.title).toBe("Adam Smith Economics");
		expect(sess.id).toBeTruthy();
		expect(sess.createdAt).toBe(new Date("2025-10-09T21:50:44.304Z").getTime());
		expect(sess.tags).toEqual(["Philosophy", "Economics"]);
		expect(sess.tabs).toHaveLength(2);
		expect(sess.tabs[0].title).toBe("Wealth of Nations");
		expect(sess.tabs[0].id).toBeTruthy();
		expect(sess.tabs[0].pinned).toBe(false);
		expect(sess.tabs[1].pinned).toBe(true);
	});

	test("parses single session export format", () => {
		const singleExport = JSON.stringify({
			title: "Quick Share",
			exportedAt: "2026-01-01T00:00:00.000Z",
			count: 1,
			tabs: [
				{
					title: "Home",
					url: "https://tabist.local",
					pinned: false,
				},
			],
		});

		const res = parseImportData(singleExport);
		expect(res.format).toBe("tabist-single");
		expect(res.sessions).toHaveLength(1);
		expect(res.sessions[0].title).toBe("Quick Share");
		expect(res.sessions[0].tabs).toHaveLength(1);
	});

	test("parses Tabist backup bundle with sessions and settings", () => {
		const bundle = JSON.stringify({
			version: 1,
			sessions: [
				{
					id: "sess-bundle",
					title: "Work Tabs",
					createdAt: 1730000000000,
					updatedAt: 1730000000000,
					tags: ["work"],
					pinned: true,
					starred: true,
					color: "blue",
					isExplicitlyNamed: true,
					groups: [{ id: 10, title: "Docs", color: "green", collapsed: false }],
					tabs: [
						{
							id: "t-1",
							url: "https://example.com/docs",
							title: "Docs",
							pinned: false,
							groupId: 10,
							groupTitle: "Docs",
							groupColor: "green",
							note: "Read later",
							starred: true,
						},
					],
				},
			],
			settings: {
				theme: "dark",
				scheduledSleepTime: "02:30",
				backupGenerations: 99,
				backupIncludeSettings: true,
				unknownKey: "should-be-ignored",
			},
		});

		const res = parseImportData(bundle);
		expect(res.format).toBe("tabist");
		expect(res.sessions).toHaveLength(1);
		expect(res.sessions[0].pinned).toBe(true);
		expect(res.sessions[0].groups).toEqual([
			{ id: 10, title: "Docs", color: "green", collapsed: false },
		]);
		expect(res.sessions[0].tabs[0].note).toBe("Read later");
		expect(res.sessions[0].tabs[0].starred).toBe(true);
		expect(res.settings).toEqual({
			theme: "dark",
			scheduledSleepTime: "02:30",
			backupGenerations: 30,
			backupIncludeSettings: true,
		});
	});

	test("throws on invalid JSON", () => {
		expect(() => parseImportData("{ invalid json")).toThrow(/Invalid JSON/);
	});

	test("throws on empty or unknown structures", () => {
		expect(() => parseImportData("{}")).toThrow(/Unrecognized JSON/);
		expect(() => parseImportData(JSON.stringify({ export: [] }))).toThrow(
			/No valid sessions/,
		);
	});
});
