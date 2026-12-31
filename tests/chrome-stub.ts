/**
 * An in-memory stand-in for the parts of `chrome` that session storage and
 * the service worker use, for tests that run them in Node. Timers, menus and
 * other surfaces are inert.
 */

type Area = Record<string, unknown>;

function storageArea(data: Area, failing: { key?: string }) {
	const pick = (keys: string | string[] | null | undefined): Area => {
		if (keys === null || keys === undefined) return { ...data };
		const list = typeof keys === "string" ? [keys] : keys;
		return Object.fromEntries(
			list.filter((k) => k in data).map((k) => [k, data[k]]),
		);
	};
	return {
		get: async (keys?: string | string[] | null) => structuredClone(pick(keys)),
		set: async (items: Area) => {
			if (failing.key !== undefined && failing.key in items) {
				failing.key = undefined;
				throw new Error("QUOTA_BYTES quota exceeded");
			}
			// As storage does: JSON, so undefined fields are gone
			Object.assign(data, JSON.parse(JSON.stringify(items)));
		},
		remove: async (keys: string | string[]) => {
			for (const k of typeof keys === "string" ? [keys] : keys) delete data[k];
		},
		getKeys: async () => Object.keys(data),
		getBytesInUse: async () => 0,
	};
}

const event = () => ({ addListener() {}, removeListener() {} });

export interface ChromeStub {
	local: Area;
	session: Area;
	/** What `windows.getAll` / `windows.get` find */
	windows: chrome.windows.Window[];
	/** Tab ids passed to `tabs.remove` */
	closed: number[];
	/** Every `tabs.update` call */
	updated: { id: number; props: chrome.tabs.UpdateProperties }[];
	/** Every `tabs.group` call */
	grouped: number[][];
	/** Makes the next `storage.local.set` of `key` fail as a full disk does */
	failNextSet(key: string): void;
	/** Puts the previous globals back */
	restore(): void;
}

/** Installs the stand-in as `globalThis.chrome` (and Web Locks if absent). */
export function installChrome(): ChromeStub {
	const previous = globalThis.chrome;
	const failing: { key?: string } = {};
	let nextTabId = 1000;
	const stub: ChromeStub = {
		local: {},
		session: {},
		windows: [],
		closed: [],
		updated: [],
		grouped: [],
		failNextSet(key) {
			failing.key = key;
		},
		restore() {
			globalThis.chrome = previous;
		},
	};
	const newTab = (url: string, windowId: number) =>
		({ id: nextTabId++, url, windowId }) as chrome.tabs.Tab;

	globalThis.chrome = {
		runtime: {
			id: "tabist-test",
			getURL: (path: string) => `chrome-extension://tabist-test/${path}`,
			onInstalled: event(),
			onStartup: event(),
			onMessage: event(),
		},
		storage: {
			local: storageArea(stub.local, failing),
			session: storageArea(stub.session, {}),
			onChanged: event(),
		},
		action: {
			setBadgeText: async () => {},
			setBadgeBackgroundColor: async () => {},
		},
		alarms: {
			get: async () => undefined,
			create: async () => {},
			clear: async () => true,
			onAlarm: event(),
		},
		commands: { onCommand: event() },
		contextMenus: {
			create() {},
			removeAll(done?: () => void) {
				done?.();
			},
			onClicked: event(),
		},
		omnibox: {
			onInputChanged: event(),
			onInputEntered: event(),
			setDefaultSuggestion() {},
		},
		tabGroups: { query: async () => [], update: async () => ({}) },
		tabs: {
			create: async ({ url, windowId }: chrome.tabs.CreateProperties) =>
				newTab(url ?? "", windowId ?? 1),
			update: async (id: number, props: chrome.tabs.UpdateProperties) => {
				stub.updated.push({ id, props });
			},
			remove: async (ids: number | number[]) => {
				stub.closed.push(...[ids].flat());
			},
			group: async ({ tabIds }: { tabIds: number | number[] }) => {
				stub.grouped.push([tabIds].flat());
				return 1;
			},
			query: async () => [],
			onActivated: event(),
			onAttached: event(),
			onCreated: event(),
			onDetached: event(),
			onRemoved: event(),
			onUpdated: event(),
		},
		windows: {
			WINDOW_ID_NONE: -1,
			getAll: async () => stub.windows,
			get: async (id: number) => stub.windows.find((w) => w.id === id),
			getLastFocused: async () => stub.windows[0],
			create: async ({ url }: { url: string[] }) => ({
				id: 2,
				tabs: url.map((u) => newTab(u, 2)),
			}),
			onFocusChanged: event(),
		},
	} as unknown as typeof chrome;

	if (!globalThis.navigator?.locks) {
		// Node before 24 has no Web Locks; one caller at a time needs none
		Object.defineProperty(globalThis.navigator, "locks", {
			configurable: true,
			value: { request: (_name: string, fn: () => unknown) => fn() },
		});
	}
	return stub;
}
