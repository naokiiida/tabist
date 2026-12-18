import { t } from "../i18n";

/** A failed chrome.storage write, worded for a toast. */
export function describeWriteError(err: unknown): string {
	const message = err instanceof Error ? err.message : String(err);
	return /quota/i.test(message)
		? t("shared_saveErrorQuota")
		: t("shared_saveError", message);
}

/** A failed chrome.storage read, worded for a toast and an error state. */
export function describeReadError(err: unknown): string {
	return t(
		"shared_loadError",
		err instanceof Error ? err.message : String(err),
	);
}
