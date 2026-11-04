import type { Session, Settings } from "../types/session";

export interface KarakeepSyncResult {
	success: boolean;
	syncedCount: number;
	error?: string;
}

export async function syncSessionToKarakeep(
	session: Session,
	settings: Settings,
): Promise<KarakeepSyncResult> {
	if (
		!settings.karakeepEnabled ||
		!settings.karakeepApiUrl ||
		!settings.karakeepApiKey
	) {
		return {
			success: false,
			syncedCount: 0,
			error: "Karakeep is not configured",
		};
	}

	const baseUrl = settings.karakeepApiUrl.replace(/\/+$/, "");
	const endpoint = `${baseUrl}/api/v1/bookmarks`;
	const tags = [
		settings.karakeepTag || "tabist-backup",
		...session.tags,
	].filter(Boolean);

	let syncedCount = 0;
	const errors: string[] = [];

	for (const tab of session.tabs) {
		// Ignore internal chrome/extension pages
		if (
			!tab.url ||
			tab.url.startsWith("chrome://") ||
			tab.url.startsWith("chrome-extension://")
		) {
			continue;
		}

		try {
			const res = await fetch(endpoint, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Authorization: `Bearer ${settings.karakeepApiKey}`,
				},
				body: JSON.stringify({
					type: "link",
					url: tab.url,
					title: tab.title,
					tags,
				}),
			});

			if (!res.ok) {
				const errorText = await res.text();
				errors.push(`${tab.url}: HTTP ${res.status} - ${errorText}`);
			} else {
				syncedCount++;
			}
		} catch (err) {
			errors.push(
				`${tab.url}: ${err instanceof Error ? err.message : String(err)}`,
			);
		}
	}

	return {
		success: syncedCount > 0,
		syncedCount,
		error: errors.length > 0 ? errors.join("; ") : undefined,
	};
}
