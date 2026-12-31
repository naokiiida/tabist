import { type MessageKey, t } from "../i18n";
import type { Session, Settings } from "../types/session";

export interface KarakeepList {
	id: string;
	name: string;
	parentId?: string | null;
	type?: "manual" | "smart";
}

export interface KarakeepSyncResult {
	success: boolean;
	syncedCount: number;
	rootListId?: string;
	nestedListId?: string;
	error?: string;
}

export interface KarakeepSyncAllResult {
	success: boolean;
	syncedSessionsCount: number;
	syncedTabsCount: number;
	error?: string;
}

const DATE_SLOT = "\u0001";
const NUMBER_SLOT = "\u0002";

/** A regex matching the localised text of `key`, its `$1` a date, `$2` a number. */
function autoTitlePattern(key: MessageKey): RegExp {
	const source = t(key, DATE_SLOT, NUMBER_SLOT)
		.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
		.replace(DATE_SLOT, "\\d{4}-\\d{2}-\\d{2}")
		.replace(NUMBER_SLOT, "\\d+");
	return new RegExp(`^${source}$`, "i");
}

let autoTitles: RegExp[] | undefined;

/** Patterns of the titles Tabist generates, in the UI language. */
function localisedAutoTitles(): RegExp[] {
	autoTitles ??= [
		autoTitlePattern("background_sleepArchiveTitle"),
		autoTitlePattern("background_dailySleepTitle"),
		autoTitlePattern("background_nightlyArchiveTitle"),
		autoTitlePattern("shared_untitledSession"),
	];
	return autoTitles;
}

/**
 * Determines whether a session has an explicit/custom name provided by the user,
 * as opposed to Tabist's auto-generated window or sleep session titles.
 */
export function isSessionExplicitlyNamed(session: Session): boolean {
	if (typeof session.isExplicitlyNamed === "boolean") {
		return session.isExplicitlyNamed;
	}
	const title = session.title?.trim();
	if (!title) return false;

	// Check against auto-generated Tabist patterns
	if (/^Window\s*-\s*.+\(\d+\s*tabs\)$/i.test(title)) return false;
	if (/^Sleep Archive\s*-\s*\d{4}-\d{2}-\d{2}$/i.test(title)) return false;
	if (
		/^Daily Sleep\s*-\s*\d{4}-\d{2}-\d{2}(\s*\(Window\s*\d+\))?$/i.test(title)
	)
		return false;
	if (
		/^Nightly Archive\s*-\s*\d{4}-\d{2}-\d{2}(\s*\(Window\s*\d+\))?$/i.test(
			title,
		)
	)
		return false;
	if (/^Untitled Session$/i.test(title)) return false;
	// The same titles as generated in the browser's language
	if (localisedAutoTitles().some((re) => re.test(title))) return false;

	return true;
}

export async function fetchKarakeepLists(
	baseUrl: string,
	apiKey: string,
): Promise<KarakeepList[]> {
	const res = await fetch(`${baseUrl}/api/v1/lists`, {
		headers: {
			Authorization: `Bearer ${apiKey}`,
			Accept: "application/json",
		},
	});

	if (!res.ok) {
		const errorText = await res.text();
		throw new Error(
			t("shared_karakeepFetchListsFailed", res.status, errorText),
		);
	}

	const data = await res.json();
	return Array.isArray(data) ? data : data.lists || [];
}

export async function getOrCreateKarakeepList(
	baseUrl: string,
	apiKey: string,
	name: string,
	parentId?: string | null,
	existingLists?: KarakeepList[],
	icon = "📁",
): Promise<string> {
	const trimmedName = name.trim().slice(0, 100);
	const targetParent = parentId || null;
	const resolvedIcon =
		icon === "pin" ? "📌" : icon === "folder" ? "📁" : icon || "📁";

	let lists = existingLists;
	if (!lists) {
		lists = await fetchKarakeepLists(baseUrl, apiKey);
	}

	const found = lists.find(
		(l) =>
			l.name.toLowerCase() === trimmedName.toLowerCase() &&
			(targetParent ? l.parentId === targetParent : !l.parentId),
	);
	if (found) {
		return found.id;
	}

	const createRes = await fetch(`${baseUrl}/api/v1/lists`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json",
			Authorization: `Bearer ${apiKey}`,
		},
		body: JSON.stringify({
			name: trimmedName,
			icon: resolvedIcon,
			type: "manual",
			...(targetParent ? { parentId: targetParent } : {}),
		}),
	});

	if (!createRes.ok) {
		const errText = await createRes.text();
		throw new Error(
			t(
				"shared_karakeepCreateListFailed",
				trimmedName,
				createRes.status,
				errText,
			),
		);
	}

	const created = (await createRes.json()) as KarakeepList;
	lists.push(created);
	return created.id;
}

export async function addBookmarkToKarakeepList(
	baseUrl: string,
	apiKey: string,
	listId: string,
	bookmarkId: string,
): Promise<void> {
	const res = await fetch(
		`${baseUrl}/api/v1/lists/${encodeURIComponent(listId)}/bookmarks/${encodeURIComponent(bookmarkId)}`,
		{
			method: "PUT",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				Accept: "application/json",
			},
		},
	);
	if (!res.ok && res.status !== 409) {
		const errText = await res.text();
		throw new Error(t("shared_karakeepAddBookmarkFailed", res.status, errText));
	}
}

export async function addTagsToKarakeepBookmark(
	baseUrl: string,
	apiKey: string,
	bookmarkId: string,
	tags: string[],
): Promise<void> {
	if (tags.length === 0) return;
	const res = await fetch(
		`${baseUrl}/api/v1/bookmarks/${encodeURIComponent(bookmarkId)}/tags`,
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "application/json",
				Authorization: `Bearer ${apiKey}`,
			},
			body: JSON.stringify({
				tags: tags.map((tagName) => ({ tagName })),
			}),
		},
	);
	if (!res.ok) {
		const errText = await res.text();
		throw new Error(t("shared_karakeepAttachTagsFailed", res.status, errText));
	}
}

export async function testKarakeepConnection(
	settings: Settings,
): Promise<{ success: boolean; message: string; listId?: string }> {
	if (!settings.karakeepApiUrl || !settings.karakeepApiKey) {
		return {
			success: false,
			message: t("shared_karakeepMissingConfig"),
		};
	}
	try {
		const baseUrl = settings.karakeepApiUrl.replace(/\/+$/, "");
		const rootListName = (settings.karakeepListName || "tabist").trim();
		const rootIcon = settings.karakeepListIcon?.trim() || "📁";
		const listId = await getOrCreateKarakeepList(
			baseUrl,
			settings.karakeepApiKey,
			rootListName,
			null,
			undefined,
			rootIcon,
		);
		return {
			success: true,
			message: t("shared_karakeepConnected", rootListName),
			listId,
		};
	} catch (err) {
		return {
			success: false,
			message: err instanceof Error ? err.message : String(err),
		};
	}
}

export function collectSessionKarakeepTags(
	session: Session,
	settings: Settings,
): string[] {
	const tagSet = new Set<string>();
	for (const raw of session.tags || []) {
		const cleaned = raw.trim().replace(/^#/, "");
		if (cleaned) tagSet.add(cleaned);
	}
	if (settings.karakeepTag?.trim()) {
		for (const part of settings.karakeepTag.split(",")) {
			const cleaned = part.trim().replace(/^#/, "");
			if (cleaned) tagSet.add(cleaned);
		}
	}
	return Array.from(tagSet);
}

export async function syncSessionToKarakeep(
	session: Session,
	settings: Settings,
	existingLists?: KarakeepList[],
): Promise<KarakeepSyncResult> {
	if (
		!settings.karakeepEnabled ||
		!settings.karakeepApiUrl ||
		!settings.karakeepApiKey
	) {
		return {
			success: false,
			syncedCount: 0,
			error: t("shared_karakeepNotConfigured"),
		};
	}

	const baseUrl = settings.karakeepApiUrl.replace(/\/+$/, "");
	const rootListName = (settings.karakeepListName || "tabist").trim();
	const tags = collectSessionKarakeepTags(session, settings);

	let listsCache: KarakeepList[] = existingLists || [];
	if (!existingLists) {
		try {
			listsCache = await fetchKarakeepLists(baseUrl, settings.karakeepApiKey);
		} catch (err) {
			return {
				success: false,
				syncedCount: 0,
				error: t(
					"shared_karakeepListsFailed",
					err instanceof Error ? err.message : String(err),
				),
			};
		}
	}

	let rootListId: string;
	const rootIcon = settings.karakeepListIcon?.trim() || "📁";
	try {
		rootListId = await getOrCreateKarakeepList(
			baseUrl,
			settings.karakeepApiKey,
			rootListName,
			null,
			listsCache,
			rootIcon,
		);
	} catch (err) {
		return {
			success: false,
			syncedCount: 0,
			error: t(
				"shared_karakeepRootListFailed",
				rootListName,
				err instanceof Error ? err.message : String(err),
			),
		};
	}

	// Determine if session should have a nested sub-list under root list
	const isExplicit =
		Boolean(settings.karakeepNestExplicitlyNamed) &&
		isSessionExplicitlyNamed(session);
	const isSessionPinned =
		Boolean(settings.karakeepNestPinned) && Boolean(session.pinned);

	let sessionSubListId: string | undefined;
	if (isExplicit || isSessionPinned) {
		const subListName = session.title.trim().slice(0, 100);
		try {
			sessionSubListId = await getOrCreateKarakeepList(
				baseUrl,
				settings.karakeepApiKey,
				subListName,
				rootListId,
				listsCache,
				isSessionPinned ? "📌" : "📁",
			);
		} catch (err) {
			console.warn(
				`[Tabist] Failed to create nested list "${subListName}":`,
				err,
			);
		}
	}

	// Pinned tabs sublist (when session as a whole isn't already a nested list)
	let pinnedTabsSubListId: string | undefined;
	const hasPinnedTabs = session.tabs.some((t) => t.pinned);
	if (!sessionSubListId && settings.karakeepNestPinned && hasPinnedTabs) {
		try {
			pinnedTabsSubListId = await getOrCreateKarakeepList(
				baseUrl,
				settings.karakeepApiKey,
				"Pinned Tabs",
				rootListId,
				listsCache,
				"📌",
			);
		} catch (err) {
			console.warn("[Tabist] Failed to create Pinned Tabs nested list:", err);
		}
	}

	let syncedCount = 0;
	const errors: string[] = [];

	for (const tab of session.tabs) {
		if (
			!tab.url ||
			tab.url.startsWith("chrome://") ||
			tab.url.startsWith("chrome-extension://")
		) {
			continue;
		}

		// Target list for this tab
		const targetListId =
			sessionSubListId ||
			(tab.pinned && pinnedTabsSubListId ? pinnedTabsSubListId : rootListId);

		try {
			const res = await fetch(`${baseUrl}/api/v1/bookmarks`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json",
					Authorization: `Bearer ${settings.karakeepApiKey}`,
				},
				body: JSON.stringify({
					type: "link",
					url: tab.url,
					title: tab.title,
				}),
			});

			if (!res.ok) {
				const errorText = await res.text();
				errors.push(`${tab.url}: HTTP ${res.status} - ${errorText}`);
				continue;
			}

			const bookmark = (await res.json()) as { id?: string };
			if (bookmark?.id && tags.length > 0) {
				try {
					await addTagsToKarakeepBookmark(
						baseUrl,
						settings.karakeepApiKey,
						bookmark.id,
						tags,
					);
				} catch (tagErr) {
					console.warn(
						`[Tabist] Could not attach tags to bookmark ${bookmark.id}:`,
						tagErr,
					);
					errors.push(
						`${tab.url} (tags): ${tagErr instanceof Error ? tagErr.message : String(tagErr)}`,
					);
				}
			}
			if (bookmark?.id && targetListId) {
				try {
					await addBookmarkToKarakeepList(
						baseUrl,
						settings.karakeepApiKey,
						targetListId,
						bookmark.id,
					);
				} catch (listErr) {
					console.warn(
						`[Tabist] Could not add bookmark ${bookmark.id} to list ${targetListId}:`,
						listErr,
					);
					errors.push(
						`${tab.url} (list): ${listErr instanceof Error ? listErr.message : String(listErr)}`,
					);
				}
			}

			syncedCount++;
		} catch (err) {
			errors.push(
				`${tab.url}: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
	}

	return {
		success: syncedCount > 0,
		syncedCount,
		rootListId,
		nestedListId: sessionSubListId || pinnedTabsSubListId,
		error: errors.length > 0 ? errors.join("; ") : undefined,
	};
}

export async function syncAllSessionsToKarakeep(
	sessions: Session[],
	settings: Settings,
): Promise<KarakeepSyncAllResult> {
	if (
		!settings.karakeepEnabled ||
		!settings.karakeepApiUrl ||
		!settings.karakeepApiKey
	) {
		return {
			success: false,
			syncedSessionsCount: 0,
			syncedTabsCount: 0,
			error: t("shared_karakeepNotConfigured"),
		};
	}

	if (sessions.length === 0) {
		return {
			success: false,
			syncedSessionsCount: 0,
			syncedTabsCount: 0,
			error: t("shared_karakeepNoSessions"),
		};
	}

	const baseUrl = settings.karakeepApiUrl.replace(/\/+$/, "");
	let listsCache: KarakeepList[];
	try {
		listsCache = await fetchKarakeepLists(baseUrl, settings.karakeepApiKey);
	} catch (err) {
		return {
			success: false,
			syncedSessionsCount: 0,
			syncedTabsCount: 0,
			error: t(
				"shared_karakeepListsFailed",
				err instanceof Error ? err.message : String(err),
			),
		};
	}

	let syncedSessionsCount = 0;
	let syncedTabsCount = 0;
	const errors: string[] = [];

	for (const session of sessions) {
		const res = await syncSessionToKarakeep(session, settings, listsCache);
		if (res.syncedCount > 0) {
			syncedSessionsCount++;
			syncedTabsCount += res.syncedCount;
		}
		if (res.error) {
			errors.push(`${session.title}: ${res.error}`);
		}
	}

	return {
		success: syncedTabsCount > 0,
		syncedSessionsCount,
		syncedTabsCount,
		error: errors.length > 0 ? errors.join("; ") : undefined,
	};
}
