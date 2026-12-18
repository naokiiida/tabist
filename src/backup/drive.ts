import { t } from "../i18n";
import { BackupError } from "./types";

/**
 * Google Drive REST calls for the backup, against the hidden appDataFolder
 * (scope drive.appdata). Pure functions of a token: no chrome.* here.
 */

const FILES_URL = "https://www.googleapis.com/drive/v3/files";
const UPLOAD_URL = "https://www.googleapis.com/upload/drive/v3/files";
const NAME_PREFIX = "tabist-backup-";

export interface BackupFile {
	id: string;
	name: string;
	createdTime: string;
	size?: string;
}

export function backupFileName(at: Date): string {
	return `${NAME_PREFIX}${at.toISOString().replace(/[:.]/g, "-")}.json`;
}

async function call(
	token: string,
	url: string,
	init: RequestInit = {},
): Promise<Response> {
	let res: Response;
	try {
		res = await fetch(url, {
			...init,
			headers: { ...init.headers, Authorization: `Bearer ${token}` },
		});
	} catch (err) {
		throw new BackupError(
			"network",
			err instanceof Error ? err.message : String(err),
		);
	}
	if (res.status === 401) {
		throw new BackupError("auth_required", t("backup_errorTokenRejected"));
	}
	if (!res.ok) {
		const body = await res.text().catch(() => "");
		throw new BackupError(
			"api",
			`Drive responded ${res.status}${body ? ` ${body.slice(0, 200)}` : ""}`,
		);
	}
	return res;
}

/** Tabist's own backups, newest first. */
export async function listBackups(token: string): Promise<BackupFile[]> {
	const params = new URLSearchParams({
		spaces: "appDataFolder",
		q: `name contains '${NAME_PREFIX}' and trashed = false`,
		fields: "files(id,name,createdTime,size)",
		orderBy: "createdTime desc",
		pageSize: "1000",
	});
	const res = await call(token, `${FILES_URL}?${params}`);
	const { files = [] } = (await res.json()) as { files?: BackupFile[] };
	return files
		.filter((f) => f.name.startsWith(NAME_PREFIX))
		.sort(
			(a, b) =>
				b.createdTime.localeCompare(a.createdTime) ||
				b.name.localeCompare(a.name),
		);
}

export async function uploadBackup(
	token: string,
	name: string,
	json: string,
): Promise<BackupFile> {
	const boundary = `tabist-${crypto.randomUUID()}`;
	const metadata = JSON.stringify({
		name,
		parents: ["appDataFolder"],
		mimeType: "application/json",
	});
	const body =
		`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
		`--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n--${boundary}--`;
	const res = await call(
		token,
		`${UPLOAD_URL}?uploadType=multipart&fields=id,name,createdTime`,
		{
			method: "POST",
			headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
			body,
		},
	);
	return (await res.json()) as BackupFile;
}

export async function downloadBackup(
	token: string,
	id: string,
): Promise<string> {
	const res = await call(
		token,
		`${FILES_URL}/${encodeURIComponent(id)}?alt=media`,
	);
	return res.text();
}

export async function deleteBackup(token: string, id: string): Promise<void> {
	await call(token, `${FILES_URL}/${encodeURIComponent(id)}`, {
		method: "DELETE",
	});
}

/**
 * Deletes all but the newest `keep` backups; returns how many remain.
 * `latest` is the file just uploaded: it is counted even if the listing
 * does not show it yet.
 */
export async function pruneBackups(
	token: string,
	keep: number,
	latest?: BackupFile,
): Promise<number> {
	const files = await listBackups(token);
	if (latest && !files.some((f) => f.id === latest.id)) files.unshift(latest);
	const extra = files.slice(keep);
	for (const file of extra) await deleteBackup(token, file.id);
	return files.length - extra.length;
}
