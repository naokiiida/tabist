import type { Session, TabItem } from "../types/session";

export interface ImportResult {
	sessions: Session[];
	format: "tabist" | "tablerone" | "tabist-single";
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
						favIconUrl:
							typeof rawTab.favIconUrl === "string"
								? rawTab.favIconUrl
								: undefined,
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

	// 2. Native Tabist backup format: Session[]
	if (Array.isArray(data)) {
		const sessions: Session[] = [];

		for (const item of data) {
			if (!item || typeof item !== "object") continue;
			const s = item as Record<string, unknown>;

			const tabs: TabItem[] = [];
			if (Array.isArray(s.tabs)) {
				for (const t of s.tabs) {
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
						favIconUrl:
							typeof rawTab.favIconUrl === "string"
								? rawTab.favIconUrl
								: undefined,
					});
				}
			}

			sessions.push({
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
			});
		}

		if (sessions.length === 0) {
			throw new Error("No valid sessions found in JSON array.");
		}

		return { sessions, format: "tabist" };
	}

	// 3. Single Session Export: { title, exportedAt?, tabs: [...] }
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
				favIconUrl:
					typeof rawTab.favIconUrl === "string" ? rawTab.favIconUrl : undefined,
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
