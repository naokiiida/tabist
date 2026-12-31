import { t } from "../i18n";
import { BackupError } from "./types";

/**
 * Sign-in with chrome.identity.launchWebAuthFlow, implicit flow
 * (response_type=token), because getAuthToken is unavailable in Brave. The
 * OAuth client is a "Web application" one whose redirect URI is
 * https://<extension id>.chromiumapp.org/ (the id is pinned by the
 * manifest `key`). A client ID is public; there is no client secret.
 */

export const OAUTH_CLIENT_ID =
	"590294516048-nmbog5kohoifdi26h3q0l4i0irjqcj9h.apps.googleusercontent.com";
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.appdata";

const TOKEN_KEY = "tabist:backup:token";
/** Renew a cached token this long before it expires */
const EXPIRY_MARGIN_MS = 60_000;

interface CachedToken {
	accessToken: string;
	expiresAt: number;
}

export function buildAuthUrl(
	redirectUri: string,
	state: string,
	interactive: boolean,
): string {
	const params = new URLSearchParams({
		client_id: OAUTH_CLIENT_ID,
		response_type: "token",
		redirect_uri: redirectUri,
		scope: DRIVE_SCOPE,
		state,
	});
	// Silent runs must fail with an error instead of showing a page
	if (!interactive) params.set("prompt", "none");
	return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/** Reads the token from the redirect's fragment; throws BackupError. */
export function parseAuthRedirect(
	redirectUrl: string,
	expectedState: string,
	now: number,
): CachedToken {
	const hash = redirectUrl.split("#")[1] ?? "";
	const params = new URLSearchParams(hash);
	const error = params.get("error");
	if (error) throw new BackupError("auth_required", error);
	const accessToken = params.get("access_token");
	if (!accessToken || params.get("state") !== expectedState) {
		throw new BackupError("auth_required", t("backup_errorSignInResponse"));
	}
	const expiresIn = Number(params.get("expires_in")) || 3600;
	return { accessToken, expiresAt: now + expiresIn * 1000 };
}

async function readCached(): Promise<CachedToken | undefined> {
	const stored = (await chrome.storage.session.get(TOKEN_KEY))[TOKEN_KEY] as
		| CachedToken
		| undefined;
	return stored && stored.expiresAt - EXPIRY_MARGIN_MS > Date.now()
		? stored
		: undefined;
}

/**
 * An access token for Drive. Tokens last about an hour and there is no
 * refresh token, so the alarm asks Google for a fresh one silently
 * (interactive: false); a Google session that has already approved Tabist
 * is enough. The token is kept in storage.session, never on disk.
 */
export async function getToken(interactive: boolean): Promise<string> {
	const cached = await readCached();
	if (cached) return cached.accessToken;

	const state = crypto.randomUUID();
	let redirect: string | undefined;
	try {
		redirect = await chrome.identity.launchWebAuthFlow({
			url: buildAuthUrl(chrome.identity.getRedirectURL(), state, interactive),
			interactive,
		});
	} catch (err) {
		throw new BackupError(
			"auth_required",
			err instanceof Error ? err.message : String(err),
		);
	}
	if (!redirect)
		throw new BackupError("auth_required", t("backup_errorSignInCancelled"));
	const token = parseAuthRedirect(redirect, state, Date.now());
	await chrome.storage.session.set({ [TOKEN_KEY]: token });
	return token.accessToken;
}

/**
 * Tells Google to revoke Tabist's access, then forgets the token. Revoking
 * needs a live token and the cached one is usually gone (it lasts about an
 * hour, and not past a browser restart), so a fresh one is asked for
 * silently. False when Google did not confirm: it may still list Tabist
 * among the apps with access.
 */
export async function disconnect(): Promise<boolean> {
	try {
		const token = await getToken(false);
		const res = await fetch(
			`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(token)}`,
			{ method: "POST" },
		);
		return res.ok;
	} catch {
		// Offline, or Google wants the user to choose or sign in to an account
		return false;
	} finally {
		await chrome.storage.session.remove(TOKEN_KEY);
	}
}
