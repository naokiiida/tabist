import { expect, test } from "@playwright/test";
import { effectScope } from "vue";
import { useFlashMessage } from "../src/composables/useFlashMessage";
import {
	initTheme,
	type ThemePreference,
	useTheme,
	useThemeState,
} from "../src/composables/useTheme";

/**
 * The refactor foundation's composables (plan §4.2), run in Node against
 * small stand-ins for `window.matchMedia`, `document` and
 * `chrome.storage.local`. The real surfaces are covered by theme.spec.
 */

const SETTINGS_KEY = "tabist_settings";

type Listener = () => void;

/** Installs the browser stand-ins; `restore()` removes them again. */
function installBrowser(stored: ThemePreference | undefined) {
	const g = globalThis as Record<string, unknown>;
	const saved = { window: g.window, document: g.document, chrome: g.chrome };

	const osListeners = new Set<Listener>();
	const state = {
		prefersLight: false,
		reads: 0,
		writes: [] as Record<string, unknown>[],
		attrs: {} as Record<string, string>,
		stored: stored === undefined ? {} : { theme: stored },
	};

	g.window = {
		matchMedia: (query: string) => ({
			get matches() {
				return query.includes("light")
					? state.prefersLight
					: !state.prefersLight;
			},
			addEventListener: (_type: string, fn: Listener) => osListeners.add(fn),
			removeEventListener: (_type: string, fn: Listener) =>
				osListeners.delete(fn),
		}),
	};
	g.document = {
		documentElement: {
			setAttribute: (name: string, value: string) => {
				state.attrs[name] = value;
			},
		},
	};
	g.chrome = {
		storage: {
			local: {
				get: async (key: string) => {
					state.reads++;
					return key === SETTINGS_KEY ? { [key]: state.stored } : {};
				},
				set: async (items: Record<string, unknown>) => {
					state.writes.push(items);
					if (SETTINGS_KEY in items) {
						state.stored = items[SETTINGS_KEY] as typeof state.stored;
					}
				},
			},
		},
	};

	return {
		state,
		osListeners,
		/** Flips the OS colour scheme and notifies listeners. */
		setOsLight(light: boolean) {
			state.prefersLight = light;
			for (const fn of [...osListeners]) fn();
		},
		restore() {
			for (const [k, v] of Object.entries(saved)) {
				if (v === undefined) delete g[k];
				else g[k] = v;
			}
		},
	};
}

/** Lets pending storage reads resolve. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test.describe("initTheme", () => {
	let browser: ReturnType<typeof installBrowser>;

	test.afterEach(() => browser.restore());

	test("is idempotent: one settings read and one OS listener for many callers", async () => {
		browser = installBrowser("light");
		const root = effectScope();
		const child = effectScope();
		root.run(() => {
			initTheme();
			initTheme();
		});
		child.run(() => initTheme());
		await settle();

		expect(browser.state.reads).toBe(1);
		expect(browser.osListeners.size).toBe(1);
		expect(browser.state.attrs["data-theme"]).toBe("light");
		expect(useThemeState().theme.value).toBe("light");

		// The listener stays until the last caller's scope is disposed
		root.stop();
		expect(browser.osListeners.size).toBe(1);
		child.stop();
		expect(browser.osListeners.size).toBe(0);
	});

	test("starts over once every caller is gone", async () => {
		browser = installBrowser("dark");
		const scope = effectScope();
		scope.run(() => initTheme());
		await settle();
		expect(browser.state.reads).toBe(1);
		expect(browser.state.attrs["data-theme"]).toBe("dark");
		scope.stop();
		expect(browser.osListeners.size).toBe(0);

		const again = effectScope();
		again.run(() => initTheme());
		await settle();
		expect(browser.state.reads).toBe(2);
		expect(browser.osListeners.size).toBe(1);
		again.stop();
	});

	test("follows the OS while the preference is system", async () => {
		browser = installBrowser(undefined);
		const scope = effectScope();
		scope.run(() => initTheme());
		await settle();
		const { theme, resolved } = useThemeState();
		expect(theme.value).toBe("system");
		expect(browser.state.attrs["data-theme"]).toBe("dark");

		browser.setOsLight(true);
		expect(resolved.value).toBe("light");
		expect(browser.state.attrs["data-theme"]).toBe("light");
		scope.stop();
	});

	test("an explicit choice ignores the OS and is stored as a theme patch", async () => {
		browser = installBrowser(undefined);
		browser.state.stored = { theme: "system", karakeepTag: "keep" } as never;
		const scope = effectScope();
		scope.run(() => initTheme());
		await settle();

		const { setTheme, resolved } = useThemeState();
		await setTheme("light");
		expect(browser.state.attrs["data-theme"]).toBe("light");
		browser.setOsLight(false);
		expect(resolved.value).toBe("light");
		// Other stored settings survive the write
		expect(browser.state.writes.at(-1)?.[SETTINGS_KEY]).toMatchObject({
			theme: "light",
			karakeepTag: "keep",
		});
		scope.stop();
	});

	test("a choice made before the stored theme loads is kept", async () => {
		browser = installBrowser("dark");
		const scope = effectScope();
		scope.run(() => initTheme());
		// Before the read settles
		const pending = useThemeState().setTheme("light");
		await pending;
		await settle();
		expect(useThemeState().theme.value).toBe("light");
		expect(browser.state.attrs["data-theme"]).toBe("light");
		scope.stop();
	});

	test("useTheme() keeps the old names and initializes the theme", async () => {
		browser = installBrowser("dark");
		const scope = effectScope();
		const api = scope.run(() => useTheme());
		await settle();
		expect(api && Object.keys(api).sort()).toEqual([
			"resolvedTheme",
			"setTheme",
			"theme",
			"toggleTheme",
		]);
		expect(api?.resolvedTheme.value).toBe("dark");
		expect(browser.osListeners.size).toBe(1);
		api?.toggleTheme();
		expect(api?.resolvedTheme.value).toBe("light");
		await settle();
		scope.stop();
		expect(browser.osListeners.size).toBe(0);
	});
});

test.describe("useFlashMessage", () => {
	test("shows a message, then clears it after the delay", async () => {
		const scope = effectScope();
		const flash = scope.run(() => useFlashMessage(20));
		if (!flash) throw new Error("no scope result");
		flash.show("Saved");
		expect(flash.message.value).toBe("Saved");
		await new Promise((resolve) => setTimeout(resolve, 60));
		expect(flash.message.value).toBe("");
		scope.stop();
	});

	test("a new message replaces the old one and restarts the timer", async () => {
		const scope = effectScope();
		const flash = scope.run(() => useFlashMessage(40));
		if (!flash) throw new Error("no scope result");
		flash.show("One");
		await new Promise((resolve) => setTimeout(resolve, 25));
		flash.show("Two");
		await new Promise((resolve) => setTimeout(resolve, 25));
		// "One"'s timer would have fired by now
		expect(flash.message.value).toBe("Two");
		flash.clear();
		expect(flash.message.value).toBe("");
		scope.stop();
	});

	test("Infinity keeps the message until cleared; disposing cancels the timer", async () => {
		const scope = effectScope();
		const flash = scope.run(() => useFlashMessage(10));
		if (!flash) throw new Error("no scope result");
		flash.show("Sticky", Number.POSITIVE_INFINITY);
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(flash.message.value).toBe("Sticky");

		flash.show("Leaving");
		scope.stop();
		await new Promise((resolve) => setTimeout(resolve, 30));
		// The timer died with its scope
		expect(flash.message.value).toBe("Leaving");
	});
});
