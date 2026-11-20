import type { Session } from "../types/session";
import { backupFileName, pruneBackups, uploadBackup } from "./drive";
import { BackupError, type BackupState, clampGenerations } from "./types";

/** Everything runBackup touches outside this module, so tests can fake it. */
export interface BackupDeps {
	getToken(interactive: boolean): Promise<string>;
	getSessions(): Promise<Session[]>;
	readState(): Promise<BackupState | undefined>;
	writeState(state: BackupState): Promise<void>;
	now(): number;
}

export interface BackupOptions {
	interactive: boolean;
	generations: number;
}

async function sha256Hex(text: string): Promise<string> {
	const digest = await crypto.subtle.digest(
		"SHA-256",
		new TextEncoder().encode(text),
	);
	return Array.from(new Uint8Array(digest), (b) =>
		b.toString(16).padStart(2, "0"),
	).join("");
}

function failure(err: unknown): Pick<BackupState, "error" | "message"> {
	if (err instanceof BackupError) {
		return { error: err.kind, message: err.message };
	}
	return {
		error: "api",
		message: err instanceof Error ? err.message : String(err),
	};
}

/**
 * Uploads every session as JSON, the same text as Options → Export, to
 * Drive and keeps the newest `generations` backups. Nothing is sent, and
 * so no token is needed, when the sessions match the last upload. The
 * outcome is saved through deps.writeState and returned.
 */
export async function runBackup(
	deps: BackupDeps,
	options: BackupOptions,
): Promise<BackupState> {
	const previous = await deps.readState();
	const carried = {
		lastSuccessAt: previous?.lastSuccessAt,
		lastHash: previous?.lastHash,
		files: previous?.files,
	};
	let state: BackupState;
	try {
		const sessions = await deps.getSessions();
		const json = JSON.stringify(sessions, null, 2);
		const hash = await sha256Hex(json);
		// An empty snapshot would push real backups out of the generations
		if (sessions.length === 0 || hash === previous?.lastHash) {
			state = { ...carried, lastRunAt: deps.now(), ok: true, skipped: true };
		} else {
			const token = await deps.getToken(options.interactive);
			const file = await uploadBackup(
				token,
				backupFileName(new Date(deps.now())),
				json,
			);
			// Uploaded: later runs compare against it even if pruning fails
			carried.lastHash = hash;
			carried.lastSuccessAt = deps.now();
			const files = await pruneBackups(
				token,
				clampGenerations(options.generations),
				file,
			);
			state = {
				lastRunAt: deps.now(),
				ok: true,
				lastSuccessAt: carried.lastSuccessAt,
				lastHash: hash,
				files,
			};
		}
	} catch (err) {
		state = { ...carried, lastRunAt: deps.now(), ok: false, ...failure(err) };
	}
	await deps.writeState(state);
	return state;
}
