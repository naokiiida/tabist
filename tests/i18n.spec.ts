import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { formatCount, substitute, t, tn } from "../src/i18n";
import { en } from "../src/i18n/messages/en";
import { ja } from "../src/i18n/messages/ja";
import { expect, launchExtension } from "./fixtures";

const dist =
	process.env.TABIST_DIST ?? path.resolve(import.meta.dirname, "../dist");

type MessagesJson = Record<string, { message: string }>;

function messagesJson(lang: string): MessagesJson {
	return JSON.parse(
		readFileSync(path.join(dist, "_locales", lang, "messages.json"), "utf8"),
	) as MessagesJson;
}

/** Every `__MSG_key__` in the built manifest. */
function manifestKeys(): string[] {
	const text = readFileSync(path.join(dist, "manifest.json"), "utf8");
	return [...text.matchAll(/__MSG_(\w+)__/g)].map((m) => m[1]);
}

test.describe("i18n: generated locales", () => {
	test("en and ja messages.json exist with identical key sets", () => {
		const enJson = messagesJson("en");
		const jaJson = messagesJson("ja");
		expect(Object.keys(enJson).sort()).toEqual(Object.keys(jaJson).sort());
		expect(Object.keys(enJson).sort()).toEqual(Object.keys(en).sort());
		for (const [key, { message }] of Object.entries(enJson)) {
			expect(key).toMatch(/^[A-Za-z0-9_]+$/);
			expect(message, key).toBe(en[key as keyof typeof en]);
		}
		for (const [key, { message }] of Object.entries(jaJson)) {
			expect(message.trim(), key).not.toBe("");
		}
	});

	test("Japanese uses the same substitutions as English", () => {
		const subs = (s: string) =>
			new Set([...s.matchAll(/\$[1-9]/g)].map((m) => m[0]));
		const texts = en as Record<string, string>;
		for (const key of Object.keys(en) as (keyof typeof en)[]) {
			// Plural forms may differ ("a tab" / "$1 tabs"): compare with both
			const base = key.replace(/_(one|other)$/, "");
			const english =
				base === key
					? subs(en[key])
					: subs(`${texts[`${base}_one`]} ${texts[`${base}_other`]}`);
			expect(english.isSupersetOf(subs(ja[key])), key).toBe(true);
			const required = new Set(english);
			if (base !== key) required.delete("$1");
			expect(subs(ja[key]).isSupersetOf(required), key).toBe(true);
			// A lone "$" is dropped by chrome.i18n: write "$$"
			expect(en[key].replace(/\$(\$|[1-9])/g, ""), key).not.toContain("$");
			expect(ja[key].replace(/\$(\$|[1-9])/g, ""), key).not.toContain("$");
		}
	});

	test("every __MSG_ key in the manifest resolves in both locales", () => {
		const keys = manifestKeys();
		expect(keys).toContain("extName");
		expect(keys).toContain("extDescription");
		for (const lang of ["en", "ja"]) {
			const json = messagesJson(lang);
			for (const key of keys) expect(json[key]?.message, key).toBeTruthy();
		}
		expect(messagesJson("en").extName.message).toBe("Tabist");
		// The store caps the description at 132 characters
		for (const lang of ["en", "ja"]) {
			expect(
				messagesJson(lang).extDescription.message.length,
			).toBeLessThanOrEqual(132);
		}
	});
});

test.describe("i18n: fallback without chrome.i18n", () => {
	test("t substitutes $1..$9 and $$ like chrome.i18n", () => {
		expect(t("common_tabs_other", 3)).toBe("3 tabs");
		expect(substitute("$1 costs $$5 ($2)", ["A", "B"])).toBe("A costs $5 (B)");
		expect(substitute("$3", ["a"])).toBe("");
	});

	test("tn picks the plural form and formats the count", () => {
		expect(tn("common_tabs", 1)).toBe("1 tab");
		expect(tn("common_tabs", 0)).toBe("0 tabs");
		expect(tn("common_tabs", 1234)).toBe(`${formatCount(1234)} tabs`);
	});
});

test.describe("i18n: in the browser", () => {
	test("chrome.i18n substitutes bare $1 and resolves the manifest (en-US)", async () => {
		const { context } = await launchExtension("", "en-US");
		try {
			const sw = context.serviceWorkers()[0];
			const r = await sw.evaluate(async () => ({
				ui: chrome.i18n.getUILanguage(),
				tabs: chrome.i18n.getMessage("common_tabs_other", ["3"]),
				name: chrome.runtime.getManifest().name,
				commands: (await chrome.commands.getAll()).map((c) => c.description),
			}));
			expect(r.ui).toBe("en-US");
			expect(r.tabs).toBe("3 tabs");
			expect(r.name).toBe("Tabist");
			expect(r.commands).toContain(en.cmd_saveWindow);
			expect(r.commands.join()).not.toContain("__MSG_");
		} finally {
			await context.close();
		}
	});

	test("popup, options and manifest render Japanese under --lang=ja", async () => {
		const { context, extensionId } = await launchExtension("", "ja");
		try {
			const sw = context.serviceWorkers()[0];
			const r = await sw.evaluate(async () => ({
				ui: chrome.i18n.getUILanguage(),
				tabs: chrome.i18n.getMessage("common_tabs_other", ["3"]),
				commands: (await chrome.commands.getAll()).map((c) => c.description),
			}));
			expect(r.ui).toBe("ja");
			expect(r.tabs).toBe(ja.common_tabs_other.replace("$1", "3"));
			expect(r.commands).toContain(ja.cmd_saveWindow);

			const page = await context.newPage();
			await page.goto(`chrome-extension://${extensionId}/src/popup/index.html`);
			await expect(page.locator("body")).toContainText(
				ja.popup_tabsSaved_other.replace("$1 ", ""),
			);
			await expect(page.locator("body")).not.toContainText(
				en.popup_tabsSaved_other.replace("$1 ", ""),
			);
			await page.goto(
				`chrome-extension://${extensionId}/src/options/index.html`,
			);
			await expect(page.locator("body")).toContainText(
				ja.options_section_sleep_title,
			);
			await expect(page).toHaveTitle(ja.options_pageTitle);
		} finally {
			await context.close();
		}
	});
});
