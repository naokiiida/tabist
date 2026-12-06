/**
 * Saves `json` as a file named `filename` through a temporary object URL
 * (page contexts only: it needs `document`).
 */
export function triggerJsonDownload(filename: string, json: string): void {
	const blob = new Blob([json], { type: "application/json" });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	a.click();
	URL.revokeObjectURL(url);
}

/**
 * "512 B", "2.0 KB", "1.5 MB". Accepts a byte count or the decimal string
 * Drive reports; returns "" for a missing, zero or invalid size.
 */
export function formatFileSize(bytes?: number | string): string {
	const n = Number(bytes);
	if (!Number.isFinite(n) || n <= 0) return "";
	if (n < 1024) return `${n} B`;
	if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
	return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}
