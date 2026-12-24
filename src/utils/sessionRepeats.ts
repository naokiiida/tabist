import type { Session } from "../types/session";
import { toLocalDateKey } from "./date";
import { parseNormalizedUrl } from "./urlKey";

/**
 * Repeated sessions: two sessions saved on the same local day holding the
 * same set of links (by comparison key, order and titles ignored) and the
 * same tags. A held shortcut or a double save makes them; they add nothing,
 * so the Duplicates view offers to remove them and the service worker does
 * not store a new one (no Vue here, so the worker can use it).
 */

/** A URL's comparison key */
export type UrlKey = (url: string) => string;

/** `parseNormalizedUrl` without the tracking cleaners (what the worker has) */
export const plainUrlKey: UrlKey = (url) => parseNormalizedUrl(url);

/**
 * What two repeated sessions share: their distinct link keys and tags,
 * sorted. "" for a session with no link, which never repeats another.
 */
export function sessionContentKey(
	session: Pick<Session, "tabs" | "tags">,
	urlKey: UrlKey = plainUrlKey,
): string {
	const urls = [
		...new Set(session.tabs.map((tab) => urlKey(tab.url)).filter(Boolean)),
	];
	if (urls.length === 0) return "";
	const tags = [...new Set(session.tags ?? [])].sort();
	return `${tags.join("\t")}\n${urls.sort().join("\n")}`;
}

/**
 * A session whose removal would lose something the user added: pinned,
 * starred or noted, or holding a starred or noted tab. The view never
 * removes one.
 */
export function isAnnotatedSession(session: Session): boolean {
	return (
		!!(session.pinned || session.starred || session.note) ||
		session.tabs.some((tab) => tab.starred || tab.note)
	);
}

export interface RepeatedSessions {
	/** Local day they were saved, YYYY-MM-DD */
	day: string;
	/** The copy kept: an annotated one, else a named one, else the oldest */
	kept: Session;
	/** Copies a cleanup removes, oldest first */
	repeats: Session[];
	/** Other annotated copies, left in place */
	annotated: Session[];
}

const oldestFirst = (a: Session, b: Session) =>
	a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/**
 * Every set of repeated sessions with something to remove, newest day
 * first, then by when the kept copy was saved.
 */
export function findRepeatedSessions(
	sessions: readonly Session[],
	urlKey: UrlKey = plainUrlKey,
): RepeatedSessions[] {
	const sets = new Map<string, Session[]>();
	for (const session of sessions) {
		const content = sessionContentKey(session, urlKey);
		if (!content) continue;
		const day = toLocalDateKey(session.createdAt);
		const key = `${day}\n${content}`;
		const list = sets.get(key);
		if (list) list.push(session);
		else sets.set(key, [session]);
	}

	const out: RepeatedSessions[] = [];
	for (const list of sets.values()) {
		if (list.length < 2) continue;
		list.sort(oldestFirst);
		const annotated = list.filter(isAnnotatedSession);
		const kept =
			annotated[0] ?? list.find((s) => s.isExplicitlyNamed) ?? list[0];
		const repeats = list.filter((s) => s !== kept && !isAnnotatedSession(s));
		if (repeats.length === 0) continue;
		out.push({
			day: toLocalDateKey(kept.createdAt),
			kept,
			repeats,
			annotated: annotated.filter((s) => s !== kept),
		});
	}
	return out.sort(
		(a, b) => b.day.localeCompare(a.day) || b.kept.createdAt - a.kept.createdAt,
	);
}

/**
 * A session saved on `at`'s local day with the same content as `candidate`,
 * if any: saving `candidate` would only repeat it.
 */
export function findSameDayCopy(
	sessions: readonly Session[],
	candidate: Pick<Session, "tabs" | "tags">,
	at: number,
	urlKey: UrlKey = plainUrlKey,
): Session | undefined {
	const content = sessionContentKey(candidate, urlKey);
	if (!content) return undefined;
	const day = toLocalDateKey(at);
	return sessions.find(
		(s) =>
			toLocalDateKey(s.createdAt) === day &&
			sessionContentKey(s, urlKey) === content,
	);
}
