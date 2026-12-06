import { type Ref, shallowRef } from "vue";
import { COPY_FORMAT_KEY } from "../storage/preferences";
import type { ExportFormat } from "../types/session";
import { EXPORT_FORMATS } from "../utils/export";

/** The format "Copy" uses before the user has copied anything. */
export const DEFAULT_COPY_FORMAT: ExportFormat = "markdown-list";

/** How often each format was copied; formats never used are absent. */
export type CopyCounts = Readonly<Partial<Record<ExportFormat, number>>>;

/** What `tabist:copy_format` holds. */
export interface StoredCopyFormat {
	/** The format of the most recent copy */
	last: ExportFormat;
	/** Copies per format, to order the "Copy as" menu */
	counts: Partial<Record<ExportFormat, number>>;
}

export interface CopyPreference {
	/** The last-used format (`DEFAULT_COPY_FORMAT` until one is recorded) */
	last: Readonly<Ref<ExportFormat>>;
	/** Copies per format; only orders menus, never picks the default */
	counts: Readonly<Ref<CopyCounts>>;
	/**
	 * Remembers a copy in `format`: `last` and `counts` change at once, the
	 * storage write follows. Call it after the clipboard write, without
	 * awaiting it, so the copy stays inside its user gesture.
	 */
	record(format: ExportFormat): Promise<void>;
	/** Settles once the stored preference has been read (or failed to be). */
	ready: Promise<void>;
}

const FORMAT_IDS: ReadonlySet<string> = new Set(
	EXPORT_FORMATS.map((f) => f.id),
);

function isExportFormat(value: unknown): value is ExportFormat {
	return typeof value === "string" && FORMAT_IDS.has(value);
}

/**
 * A stored (or restored) `tabist:copy_format` value made safe to use:
 * unknown formats and non-positive or non-integer counts are dropped, and
 * anything unreadable gives the default.
 */
export function parseStoredCopyFormat(raw: unknown): StoredCopyFormat {
	const value =
		typeof raw === "object" && raw !== null
			? (raw as Record<string, unknown>)
			: {};
	const counts: Partial<Record<ExportFormat, number>> = {};
	const rawCounts = value.counts;
	if (typeof rawCounts === "object" && rawCounts !== null) {
		for (const [format, n] of Object.entries(rawCounts)) {
			if (isExportFormat(format) && Number.isSafeInteger(n) && Number(n) > 0) {
				counts[format] = Number(n);
			}
		}
	}
	return {
		last: isExportFormat(value.last) ? value.last : DEFAULT_COPY_FORMAT,
		counts,
	};
}

function hasStorage(): boolean {
	return typeof chrome !== "undefined" && Boolean(chrome.storage?.local);
}

/**
 * A copy preference backed by `chrome.storage.local`, kept current by
 * `storage.onChanged` (another page's copy, a backup restore). Surfaces use
 * the shared `useCopyPreference()`; this is exported for tests, which can
 * create a second one to stand for a reloaded page.
 */
export function createCopyPreference(): CopyPreference & {
	/** Stops following storage changes (tests only). */
	dispose(): void;
} {
	const last = shallowRef<ExportFormat>(DEFAULT_COPY_FORMAT);
	const counts = shallowRef<CopyCounts>(Object.freeze({}));
	const storage = hasStorage();
	// A storage change that lands before the first read is newer than it
	let settled = false;
	// False until the first read has settled; nothing is written before then
	let loaded = !storage;
	// Copies recorded before the first read, replayed onto what it loads
	const early: ExportFormat[] = [];

	function apply(stored: StoredCopyFormat): void {
		last.value = stored.last;
		counts.value = Object.freeze({ ...stored.counts });
	}

	/** `stored` plus one copy in `format`, as the latest. */
	function withCopy(
		stored: StoredCopyFormat,
		format: ExportFormat,
	): StoredCopyFormat {
		return {
			last: format,
			counts: { ...stored.counts, [format]: (stored.counts[format] ?? 0) + 1 },
		};
	}

	/** Applies a stored value, keeping copies made before it was loaded. */
	function applyStored(stored: StoredCopyFormat): void {
		apply(loaded ? stored : early.reduce(withCopy, stored));
	}

	function onChanged(
		changes: Record<string, chrome.storage.StorageChange>,
		area: string,
	): void {
		const change = area === "local" ? changes[COPY_FORMAT_KEY] : undefined;
		if (!change) return;
		settled = true;
		applyStored(parseStoredCopyFormat(change.newValue));
	}

	if (storage) chrome.storage.onChanged?.addListener(onChanged);

	const ready: Promise<void> = storage
		? chrome.storage.local
				.get(COPY_FORMAT_KEY)
				.then((stored) => {
					if (!settled) {
						applyStored(parseStoredCopyFormat(stored[COPY_FORMAT_KEY]));
					}
				})
				.catch((err: unknown) => {
					console.warn("[Tabist] Failed to read the copy format:", err);
				})
				.finally(() => {
					settled = true;
					loaded = true;
					early.length = 0;
				})
		: Promise.resolve();

	async function record(format: ExportFormat): Promise<void> {
		if (!isExportFormat(format)) return;
		// Shown at once, even before the stored counts have loaded
		apply(withCopy({ last: last.value, counts: counts.value }, format));
		if (!storage) return;
		if (!loaded) {
			// The first read replays this copy onto the stored counts, so
			// writing before it lands would overwrite them
			early.push(format);
			await ready;
		}
		const next: StoredCopyFormat = {
			last: last.value,
			counts: { ...counts.value },
		};
		try {
			// Not writeLocal: a failed preference write should not raise the
			// storage-full toast meant for lost sessions
			await chrome.storage.local.set({ [COPY_FORMAT_KEY]: next });
		} catch (err) {
			console.warn("[Tabist] Failed to save the copy format:", err);
		}
	}

	return {
		last,
		counts,
		record,
		ready,
		dispose() {
			if (storage) chrome.storage.onChanged?.removeListener(onChanged);
		},
	};
}

let shared: CopyPreference | undefined;

/**
 * The page's "Copy as" preference (`tabist:copy_format`): one per document,
 * shared by every caller, read from storage as soon as this module loads in
 * an extension page so the first click already knows the last format.
 * Registers nothing per caller, so any component may call it.
 */
export function useCopyPreference(): CopyPreference {
	shared ??= createCopyPreference();
	return shared;
}

// Preload on first import in an extension page
if (hasStorage()) useCopyPreference();
