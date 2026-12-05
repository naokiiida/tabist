import { clampGenerations } from "../backup/types";
import {
	DEFAULT_SETTINGS,
	type Session,
	type Settings,
	TAB_GROUP_COLORS,
	type TabGroupColor,
	type TabGroupInfo,
	type TabItem,
} from "../types/session";
import { storableFavIconUrl } from "./favicon";

export interface ImportResult {
	sessions: Session[];
	settings?: Partial<Settings>;
	format: "tabist" | "tablerone" | "tabist-single";
}

const VALID_THEMES = new Set(["system", "light", "dark"]);
const VALID_GROUP_COLORS = new Set<string>(TAB_GROUP_COLORS);

function isGroupColor(value: unknown): value is TabGroupColor {
	return typeof value === "string" && VALID_GROUP_COLORS.has(value);
}

function parseTabistTab(t: unknown): TabItem | null {
	if (!t || typeof t !== "object") return null;
	const rawTab = t as Record<string, unknown>;
	const url = typeof rawTab.url === "string" ? rawTab.url.trim() : "";
	if (!url) return null;

	const tab: TabItem = {
		id: typeof rawTab.id === "string" && rawTab.id ? rawTab.id : generateId(),
		url,
		title:
			typeof rawTab.title === "string" && rawTab.title.trim()
				? rawTab.title.trim()
				: url,
		pinned: Boolean(rawTab.pinned),
		favIconUrl: storableFavIconUrl(rawTab.favIconUrl),
	};
	if (typeof rawTab.groupId === "number") tab.groupId = rawTab.groupId;
	if (typeof rawTab.groupTitle === "string") tab.groupTitle = rawTab.groupTitle;
	if (isGroupColor(rawTab.groupColor)) tab.groupColor = rawTab.groupColor;
	if (typeof rawTab.note === "string") tab.note = rawTab.note;
	if (typeof rawTab.starred === "boolean") tab.starred = rawTab.starred;
	return tab;
}

function parseTabistGroups(raw: unknown): TabGroupInfo[] | undefined {
	if (!Array.isArray(raw)) return undefined;
	const groups: TabGroupInfo[] = [];
	for (const g of raw) {
		if (!g || typeof g !== "object") continue;
		const item = g as Record<string, unknown>;
		if (typeof item.id !== "number" || !isGroupColor(item.color)) continue;
		groups.push({
			id: item.id,
			title: typeof item.title === "string" ? item.title : undefined,
			color: item.color,
			collapsed:
				typeof item.collapsed === "boolean" ? item.collapsed : undefined,
		});
	}
	return groups.length > 0 ? groups : undefined;
}

function parseTabistSessions(items: unknown[]): Session[] {
	const sessions: Session[] = [];
	for (const item of items) {
		if (!item || typeof item !== "object") continue;
		const s = item as Record<string, unknown>;
		const tabs: TabItem[] = [];
		if (Array.isArray(s.tabs)) {
			for (const t of s.tabs) {
				const parsed = parseTabistTab(t);
				if (parsed) tabs.push(parsed);
			}
		}

		const session: Session = {
			id: typeof s.id === "string" && s.id ? s.id : generateId(),
			title:
				typeof s.title === "string" && s.title.trim()
					? s.title.trim()
					: "Untitled Session",
			createdAt: typeof s.createdAt === "number" ? s.createdAt : Date.now(),
			updatedAt: typeof s.updatedAt === "number" ? s.updatedAt : Date.now(),
			tabs,
			tags: Array.isArray(s.tags)
				? s.tags.filter((t): t is string => typeof t === "string")
				: [],
			note: typeof s.note === "string" ? s.note : undefined,
			archived: Boolean(s.archived),
			isNightly: Boolean(s.isNightly),
		};
		const groups = parseTabistGroups(s.groups);
		if (groups) session.groups = groups;
		if (typeof s.pinned === "boolean") session.pinned = s.pinned;
		if (typeof s.starred === "boolean") session.starred = s.starred;
		if (isGroupColor(s.color)) session.color = s.color;
		if (typeof s.isExplicitlyNamed === "boolean") {
			session.isExplicitlyNamed = s.isExplicitlyNamed;
		}
		sessions.push(session);
	}
	return sessions;
}

function parseImportedSettings(raw: unknown): Partial<Settings> | undefined {
	if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
	const source = raw as Record<string, unknown>;
	const result: Partial<Settings> = {};
	for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
		const val = source[key];
		if (val === undefined) continue;
		if (key === "theme") {
			if (typeof val === "string" && VALID_THEMES.has(val)) {
				result.theme = val as Settings["theme"];
			}
			continue;
		}
		if (key === "backupGenerations") {
			if (typeof val === "number" && Number.isFinite(val)) {
				result.backupGenerations = clampGenerations(val);
			}
			continue;
		}
		if (typeof val === typeof DEFAULT_SETTINGS[key]) {
			(result as Record<string, unknown>)[key] = val;
		}
	}
	return Object.keys(result).length > 0 ? result : undefined;
}

function generateId(): string {
	if (
		typeof crypto !== "undefined" &&
		typeof crypto.randomUUID === "function"
	) {
		return crypto.randomUUID();
	}
	return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function parseImportData(rawJson: string): ImportResult {
	let data: unknown;
	try {
		data = JSON.parse(rawJson);
	} catch (err) {
		throw new Error(
			`Invalid JSON format: ${err instanceof Error ? err.message : String(err)}`,
		);
	}

	if (!data || typeof data !== "object") {
		throw new Error("Invalid import data: expected JSON object or array.");
	}

	// 1. Tablerone backup format: { export: [...] }
	if (
		"export" in data &&
		Array.isArray((data as { export: unknown[] }).export)
	) {
		const rawExport = (data as { export: unknown[] }).export;
		const sessions: Session[] = [];

		for (const item of rawExport) {
			if (!item || typeof item !== "object") continue;
			const cluster = item as Record<string, unknown>;

			const tabs: TabItem[] = [];
			if (Array.isArray(cluster.tabs)) {
				for (const t of cluster.tabs) {
					if (!t || typeof t !== "object") continue;
					const rawTab = t as Record<string, unknown>;
					const url = typeof rawTab.url === "string" ? rawTab.url.trim() : "";
					if (!url) continue;

					tabs.push({
						id:
							typeof rawTab.id === "string" && rawTab.id
								? rawTab.id
								: generateId(),
						url,
						title:
							typeof rawTab.title === "string" && rawTab.title.trim()
								? rawTab.title.trim()
								: url,
						pinned: Boolean(rawTab.pinned),
						favIconUrl: storableFavIconUrl(rawTab.favIconUrl),
					});
				}
			}

			const createdAt =
				typeof cluster._addedDate === "string"
					? new Date(cluster._addedDate).getTime() || Date.now()
					: Date.now();
			const updatedAt =
				typeof cluster._updatedDate === "string"
					? new Date(cluster._updatedDate).getTime() || createdAt
					: createdAt;

			const tags: string[] = Array.isArray(cluster.tags)
				? cluster.tags.filter((tag): tag is string => typeof tag === "string")
				: [];

			const title =
				typeof cluster.title === "string" && cluster.title.trim()
					? cluster.title.trim()
					: "Imported Tablerone Session";

			sessions.push({
				id:
					typeof cluster.id === "string" && cluster.id
						? cluster.id
						: generateId(),
				title,
				createdAt,
				updatedAt,
				tabs,
				tags,
				archived: false,
				isNightly: false,
			});
		}

		if (sessions.length === 0) {
			throw new Error("No valid sessions found in Tablerone backup.");
		}

		return { sessions, format: "tablerone" };
	}

	// 2. Native Tabist backup bundle: { version?, sessions: Session[], settings?: Settings }
	if (
		"sessions" in data &&
		Array.isArray((data as { sessions: unknown[] }).sessions)
	) {
		const bundle = data as { sessions: unknown[]; settings?: unknown };
		const sessions = parseTabistSessions(bundle.sessions);
		if (sessions.length === 0) {
			throw new Error("No valid sessions found in Tabist backup.");
		}
		const settings = parseImportedSettings(bundle.settings);
		return settings
			? { sessions, settings, format: "tabist" }
			: { sessions, format: "tabist" };
	}

	// 3. Native Tabist backup format: Session[]
	if (Array.isArray(data)) {
		const sessions = parseTabistSessions(data);
		if (sessions.length === 0) {
			throw new Error("No valid sessions found in JSON array.");
		}
		return { sessions, format: "tabist" };
	}

	// 4. Single Session Export: { title, exportedAt?, tabs: [...] }
	if ("tabs" in data && Array.isArray((data as { tabs: unknown[] }).tabs)) {
		const single = data as Record<string, unknown>;
		const tabs: TabItem[] = [];
		for (const t of single.tabs as unknown[]) {
			if (!t || typeof t !== "object") continue;
			const rawTab = t as Record<string, unknown>;
			const url = typeof rawTab.url === "string" ? rawTab.url.trim() : "";
			if (!url) continue;

			tabs.push({
				id:
					typeof rawTab.id === "string" && rawTab.id ? rawTab.id : generateId(),
				url,
				title:
					typeof rawTab.title === "string" && rawTab.title.trim()
						? rawTab.title.trim()
						: url,
				pinned: Boolean(rawTab.pinned),
				favIconUrl: storableFavIconUrl(rawTab.favIconUrl),
			});
		}

		const createdAt =
			typeof single.exportedAt === "string"
				? new Date(single.exportedAt).getTime() || Date.now()
				: Date.now();

		const session: Session = {
			id: typeof single.id === "string" && single.id ? single.id : generateId(),
			title:
				typeof single.title === "string" && single.title.trim()
					? single.title.trim()
					: "Imported Session",
			createdAt,
			updatedAt: Date.now(),
			tabs,
			tags: Array.isArray(single.tags)
				? single.tags.filter((t): t is string => typeof t === "string")
				: ["imported"],
			archived: false,
			isNightly: false,
		};

		return { sessions: [session], format: "tabist-single" };
	}

	throw new Error(
		"Unrecognized JSON structure. Expected a Tabist backup array or a Tablerone export object.",
	);
}
