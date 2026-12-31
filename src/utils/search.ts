import uFuzzy from "@leeoniya/ufuzzy";
import type { Session, TabItem } from "../types/session";
import { toLocalDateKey } from "./date";
import { hashRouteKey } from "./hashRoute";
import { isStarredSession } from "./sessions";
import type { HighlightPart } from "./url";

/**
 * Search over saved sessions, shared by the timeline, the side panel and
 * the omnibox (the service worker imports it too, so it stays free of Vue,
 * the DOM and the URL catalogs).
 *
 * A query is free text plus operators:
 * - words match anywhere in a tab's title, URL or note, or in its session's
 *   title, tags or note, in any order; each word matches as typed, so
 *   `t.co`, `c++` or a pasted URL keep their punctuation; `"a phrase"`
 *   matches as written;
 *   `-word` / `-"a phrase"` leaves out tabs (and sessions) containing it
 * - `site:github.com` (or a leading part, `site:githu`) keeps tabs on that
 *   host or its subdomains; `-site:` leaves them out
 * - `tag:work` / `#work` keeps sessions tagged so (a prefix while typing);
 *   `-tag:` leaves them out
 * - `on:` / `after:` / `before:` take `YYYY`, `YYYY-MM`, `YYYY-MM-DD`,
 *   `today` or `yesterday`: `on:` is that period, `after:` / `before:` are
 *   strictly after / before it (`after:2025` starts on 2026-01-01)
 * - `is:pinned`, `is:starred`, `is:nightly` (and `-is:`) filter sessions;
 *   `in:open` keeps URLs open in a window (where the caller knows them)
 *
 * Matching is literal and case-insensitive: every term must appear. Ranked
 * lists (`rankMatches`) add uFuzzy's typo-tolerant matches below the literal
 * ones, and order by where the terms hit (title word start > host > rest of
 * the title > URL > note > session) times a frecency boost (recency of the
 * newest session holding the URL, how many sessions hold it, stars, pins).
 */

export type QueryFlag = "pinned" | "starred" | "nightly";

const FLAGS: readonly QueryFlag[] = ["pinned", "starred", "nightly"];

export interface ParsedQuery {
	/** Positive terms, lower-cased and literal: typed words and phrases */
	terms: string[];
	/** Exclusions, lower-cased and literal */
	negs: string[];
	/** The positive words and phrases as typed (the typo-tolerant needle) */
	fuzzyNeedle: string;
	/** What to mark: whole typed tokens, then their words */
	highlights: string[];
	sites: string[];
	notSites: string[];
	tags: string[];
	notTags: string[];
	/** Inclusive local YYYY-MM-DD bounds; "" is unbounded */
	dateFrom: string;
	dateTo: string;
	flags: QueryFlag[];
	notFlags: QueryFlag[];
	inOpen: boolean;
}

// ---------------------------------------------------------------------------
// uFuzzy: Unicode-aware term splitting (titles are often not Latin) and a
// typo-tolerant instance for ranked lists. Built on first use.

const UF_OPTS: uFuzzy.Options = {
	unicode: true,
	interSplit: "[^\\p{L}\\d']+",
	intraSplit: "\\p{Ll}\\p{Lu}",
	interBound: "[^\\p{L}\\d]",
	intraBound: "\\p{L}\\d|\\d\\p{L}|\\p{Ll}\\p{Lu}",
	intraChars: "[\\p{L}\\d']",
	intraContr: "'\\p{L}{1,2}\\b",
};

let literalUf: uFuzzy | null = null;
let fuzzyUf: uFuzzy | null = null;

const literal = () => {
	literalUf ??= new uFuzzy(UF_OPTS);
	return literalUf;
};
// One substitution, transposition, insertion or deletion per term
// (stricter for short terms: uFuzzy's default intraRules)
const fuzzy = () => {
	fuzzyUf ??= new uFuzzy({ ...UF_OPTS, intraMode: 1 });
	return fuzzyUf;
};

// ---------------------------------------------------------------------------
// Parsing

interface Token {
	text: string;
	start: number;
	end: number;
}

// Runs of non-space text and quoted strings (an unclosed quote runs to the
// end), so `tag:"deep work"` and `-"a phrase"` are one token each
const TOKEN_RE = /(?:[^\s"]+|"[^"]*(?:"|$))+/g;

function tokenize(raw: string): Token[] {
	const out: Token[] = [];
	for (const m of raw.matchAll(TOKEN_RE)) {
		out.push({ text: m[0], start: m.index, end: m.index + m[0].length });
	}
	return out;
}

function unquote(s: string): string {
	if (!s.startsWith('"')) return s;
	return s.length > 1 && s.endsWith('"') ? s.slice(1, -1) : s.slice(1);
}

type OperatorKey = "site" | "tag" | "before" | "after" | "on" | "is" | "in";

interface Operator {
	key: OperatorKey;
	negated: boolean;
	value: string;
}

const OPERATOR_RE = /^(-?)(site|tag|before|after|on|is|in):(.*)$/is;
// `#` then a letter: `#work` is a tag, `#123` (an issue number) is text
const HASHTAG_RE = /^(-?)#(\p{L}\S*)$/u;

function operatorOf(token: string): Operator | null {
	const op = OPERATOR_RE.exec(token);
	if (op) {
		return {
			key: op[2].toLowerCase() as OperatorKey,
			negated: op[1] === "-",
			value: unquote(op[3]).trim(),
		};
	}
	const tag = HASHTAG_RE.exec(token);
	if (tag) return { key: "tag", negated: tag[1] === "-", value: tag[2] };
	return null;
}

const DAY_RE = /^(\d{4})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/;

/** `key` (YYYY-MM-DD) moved by `days` calendar days. */
export function addDays(key: string, days: number): string {
	const [y, m, d] = key.split("-").map(Number);
	return toLocalDateKey(new Date(y, m - 1, d + days));
}

/**
 * The inclusive local-date range a date operand names: a year, a month, a
 * day, `today` or `yesterday`. Null when it names none (also while typed
 * half-way, e.g. `2026-`).
 */
export function dateRange(
	value: string,
	now: Date = new Date(),
): { from: string; to: string } | null {
	const v = value.toLowerCase();
	if (v === "today" || v === "yesterday") {
		const offset = v === "today" ? 0 : -1;
		const day = toLocalDateKey(
			new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset),
		);
		return { from: day, to: day };
	}
	const m = DAY_RE.exec(v);
	if (!m) return null;
	const year = Number(m[1]);
	if (m[2] === undefined) {
		return { from: `${m[1]}-01-01`, to: `${m[1]}-12-31` };
	}
	const month = Number(m[2]);
	if (month < 1 || month > 12) return null;
	const last = new Date(year, month, 0).getDate();
	const mm = String(month).padStart(2, "0");
	if (m[3] === undefined) {
		return { from: `${m[1]}-${mm}-01`, to: `${m[1]}-${mm}-${last}` };
	}
	const day = Number(m[3]);
	if (day < 1 || day > last) return null;
	const key = `${m[1]}-${mm}-${String(day).padStart(2, "0")}`;
	return { from: key, to: key };
}

/**
 * The bounds one date operator sets: `on:` the period itself, `after:` the
 * day after it onwards, `before:` up to the day before it. "" is unbounded.
 */
function dateBounds(
	key: "on" | "after" | "before",
	value: string,
	now?: Date,
): { from: string; to: string } | null {
	const range = dateRange(value, now);
	if (!range) return null;
	if (key === "on") return range;
	if (key === "after") return { from: addDays(range.to, 1), to: "" };
	return { from: "", to: addDays(range.from, -1) };
}

/** `site:` values compare as bare hosts: no scheme, `www.` or path */
function normalizeSite(value: string): string {
	return (
		value
			.toLowerCase()
			.replace(/^[a-z][a-z\d+.-]*:\/\//, "")
			.replace(/^www\./, "")
			.replace(/[/?#].*$/, "")
			// Hosts compare without their port (`hostOf` drops it too)
			.replace(/:\d*$/, "")
	);
}

const EMPTY_QUERY: ParsedQuery = Object.freeze({
	terms: [],
	negs: [],
	fuzzyNeedle: "",
	highlights: [],
	sites: [],
	notSites: [],
	tags: [],
	notTags: [],
	dateFrom: "",
	dateTo: "",
	flags: [],
	notFlags: [],
	inOpen: false,
}) as ParsedQuery;

/** Splits a query into terms, exclusions and operators (see the module doc). */
export function parseQuery(raw: string, now?: Date): ParsedQuery {
	const tokens = tokenize(raw);
	if (tokens.length === 0) return EMPTY_QUERY;
	const q: ParsedQuery = {
		terms: [],
		negs: [],
		fuzzyNeedle: "",
		highlights: [],
		sites: [],
		notSites: [],
		tags: [],
		notTags: [],
		dateFrom: "",
		dateTo: "",
		flags: [],
		notFlags: [],
		inOpen: false,
	};
	const needle: string[] = [];
	const words: string[] = [];
	const addTerm = (t: string) => {
		if (t && !q.terms.includes(t)) q.terms.push(t);
	};
	for (const { text } of tokens) {
		const op = operatorOf(text);
		if (op) {
			// An operator still without its value filters nothing yet
			if (!op.value) continue;
			const value = op.value.toLowerCase();
			switch (op.key) {
				case "site": {
					const site = normalizeSite(value);
					if (site) (op.negated ? q.notSites : q.sites).push(site);
					break;
				}
				case "tag":
					(op.negated ? q.notTags : q.tags).push(value);
					break;
				case "is":
					if ((FLAGS as string[]).includes(value)) {
						(op.negated ? q.notFlags : q.flags).push(value as QueryFlag);
					}
					break;
				case "in":
					if (value === "open" && !op.negated) q.inOpen = true;
					break;
				default: {
					const bounds = op.negated ? null : dateBounds(op.key, value, now);
					if (bounds?.from && bounds.from > q.dateFrom)
						q.dateFrom = bounds.from;
					if (bounds?.to && (!q.dateTo || bounds.to < q.dateTo)) {
						q.dateTo = bounds.to;
					}
				}
			}
			continue;
		}
		if (text.startsWith("-") && text.length > 1) {
			const neg = unquote(text.slice(1)).trim().toLowerCase();
			if (neg && !q.negs.includes(neg)) q.negs.push(neg);
			continue;
		}
		if (text.startsWith('"')) {
			const phrase = unquote(text).trim().toLowerCase();
			if (!phrase) continue;
			addTerm(phrase);
			q.highlights.push(phrase);
			needle.push(phrase);
			continue;
		}
		// A token is one literal term, punctuation and all: `t.co` must not
		// become `t` and `co`. Its words only add highlights and the needle.
		const parts = literal().split(text);
		if (parts.length === 0) continue;
		const lower = text.toLowerCase();
		addTerm(lower);
		q.highlights.push(lower);
		for (const p of parts) words.push(p.toLowerCase());
		needle.push(text);
	}
	// Whole tokens first, so `issues/48` is marked as one run; then their
	// words of two or more letters, marked wherever they appear on their own
	for (const w of words) {
		if (w.length > 1 && !q.highlights.includes(w)) q.highlights.push(w);
	}
	q.fuzzyNeedle = needle.join(" ");
	return q;
}

// ---------------------------------------------------------------------------
// Committing operators: the timeline turns finished operators into its own
// filter state (the date chip, the tag, the view) and drops them from the
// text.

export type CommittedOperator =
	| { kind: "tag"; tag: string }
	/** "" leaves that bound as it was */
	| { kind: "date"; from: string; to: string }
	| { kind: "view"; view: QueryFlag | "active" };

export interface TakeOperatorsOptions {
	/** Also take the last token, even without a space after it (Enter, blur) */
	final: boolean;
	/**
	 * Where the caret is in `raw`: without `final`, the token it touches is
	 * still being typed and stays (as does the last token)
	 */
	caret?: number | null;
	/** The saved tag a `tag:` value names, or null to leave it in the text */
	resolveTag?: (value: string) => string | null;
	now?: Date;
}

/**
 * Takes the finished state operators (`tag:`/`#`, `on:`/`after:`/`before:`,
 * `is:`, `in:open`) out of `raw`. A token is finished once a space follows
 * it, or always when `final`. `site:`, exclusions, negated operators and
 * anything malformed stay in the text, where they keep filtering.
 */
export function takeOperators(
	raw: string,
	{ final, caret, resolveTag, now }: TakeOperatorsOptions,
): { rest: string; ops: CommittedOperator[] } {
	const ops: CommittedOperator[] = [];
	const taken: Token[] = [];
	for (const token of tokenize(raw)) {
		if (
			!final &&
			(token.end >= raw.length ||
				(caret != null && token.start <= caret && caret <= token.end))
		) {
			continue;
		}
		const op = operatorOf(token.text);
		if (!op || op.negated || !op.value) continue;
		const value = op.value.toLowerCase();
		let committed: CommittedOperator | null = null;
		switch (op.key) {
			case "tag": {
				const tag = resolveTag?.(op.value) ?? null;
				if (tag) committed = { kind: "tag", tag };
				break;
			}
			case "is":
				if ((FLAGS as string[]).includes(value)) {
					committed = { kind: "view", view: value as QueryFlag };
				}
				break;
			case "in":
				if (value === "open") committed = { kind: "view", view: "active" };
				break;
			case "on":
			case "after":
			case "before": {
				const bounds = dateBounds(op.key, value, now);
				if (bounds) committed = { kind: "date", ...bounds };
				break;
			}
		}
		if (committed) {
			ops.push(committed);
			taken.push(token);
		}
	}
	if (ops.length === 0) return { rest: raw, ops };
	let rest = "";
	let at = 0;
	for (const t of taken) {
		rest += raw.slice(at, t.start);
		at = t.end;
	}
	// One space where a token left two; a trailing one stays for the next word
	rest = (rest + raw.slice(at)).replace(/\s+/g, " ").trimStart();
	return { rest, ops };
}

// ---------------------------------------------------------------------------
// Haystacks. Sessions and tabs are replaced, never mutated, so per-object
// caches stay valid and go with them.

const tabTexts = new WeakMap<TabItem, string>();
const tabHosts = new WeakMap<TabItem, string>();
const ownTexts = new WeakMap<Session, string>();

const HOST_RE = /^[a-z][a-z\d+.-]*:\/\/(?:[^@/?#]*@)?([^/?#:]*)/i;

/** The URL's host, lower-cased and without `www.` ("" when it has none) */
export function hostOf(url: string): string {
	const host = HOST_RE.exec(url)?.[1].toLowerCase() ?? "";
	return host.startsWith("www.") ? host.slice(4) : host;
}

function tabHost(tab: TabItem): string {
	let host = tabHosts.get(tab);
	if (host === undefined) {
		host = hostOf(tab.url);
		tabHosts.set(tab, host);
	}
	return host;
}

function decoded(url: string): string {
	if (!url.includes("%")) return url;
	try {
		return decodeURI(url);
	} catch {
		return url;
	}
}

// "\n" can't be typed into a search field, so joining fields with it never
// lets one term run across two of them
function tabText(tab: TabItem): string {
	let text = tabTexts.get(tab);
	if (text === undefined) {
		const url = decoded(tab.url);
		text = [tab.title, url === tab.url ? "" : tab.url, url, tab.note ?? ""]
			.join("\n")
			.toLowerCase();
		tabTexts.set(tab, text);
	}
	return text;
}

function ownText(session: Session): string {
	let text = ownTexts.get(session);
	if (text === undefined) {
		text = [session.title, ...session.tags, session.note ?? ""]
			.join("\n")
			.toLowerCase();
		ownTexts.set(session, text);
	}
	return text;
}

function siteMatches(host: string, site: string): boolean {
	// At a label boundary: `githu` and `github.com` match gist.github.com,
	// `t.co` does not match reddit.com
	return `.${host}`.includes(`.${site}`);
}

// ---------------------------------------------------------------------------
// Matching

export interface SearchMatcher {
	readonly query: ParsedQuery;
	/** The query filters nothing */
	readonly isEmpty: boolean;
	/** The query can hide tabs (text, exclusions or `site:`) */
	readonly filtersTabs: boolean;
	/** The session-level operators (tags, dates, `is:`) let it through */
	sessionPasses(session: Session): boolean;
	/** The tab matches the text and `site:` (its session's text counts too) */
	matchesTab(session: Session, tab: TabItem): boolean;
	/** The session's own title, tags or note hold every term */
	ownMatches(session: Session): boolean;
	/** The session is shown: it passes and it or one of its tabs matches */
	sessionMatches(session: Session): boolean;
	/** Tabs the query hides in a shown session; null when none */
	hiddenTabIds(session: Session): Set<string> | null;
	/** `text` cut into marked and unmarked parts */
	highlight(text: string): HighlightPart[];
}

function escapeRegExp(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

function createMatcher(q: ParsedQuery): SearchMatcher {
	const filtersTabs =
		q.terms.length + q.negs.length + q.sites.length + q.notSites.length > 0;
	const filtersSessions =
		q.tags.length + q.notTags.length + q.flags.length + q.notFlags.length > 0 ||
		!!q.dateFrom ||
		!!q.dateTo;
	const isEmpty = !filtersTabs && !filtersSessions && !q.inOpen;
	const highlightRe =
		q.highlights.length > 0
			? new RegExp(q.highlights.map(escapeRegExp).join("|"), "giu")
			: null;

	const hasNeg = (text: string) => q.negs.some((n) => text.includes(n));

	function flagOf(session: Session, flag: QueryFlag): boolean {
		if (flag === "pinned") return !!session.pinned;
		if (flag === "nightly") return !!session.isNightly;
		return isStarredSession(session);
	}

	function sessionPasses(session: Session): boolean {
		if (!filtersSessions) return true;
		if (q.tags.length || q.notTags.length) {
			const tags = session.tags.map((t) => t.toLowerCase());
			if (!q.tags.every((t) => tags.some((s) => s.startsWith(t)))) {
				return false;
			}
			if (q.notTags.some((t) => tags.includes(t))) return false;
		}
		if (!q.flags.every((f) => flagOf(session, f))) return false;
		if (q.notFlags.some((f) => flagOf(session, f))) return false;
		if (q.dateFrom || q.dateTo) {
			const day = toLocalDateKey(session.createdAt);
			if (q.dateFrom && day < q.dateFrom) return false;
			if (q.dateTo && day > q.dateTo) return false;
		}
		return true;
	}

	function matchesTab(session: Session, tab: TabItem): boolean {
		if (q.sites.length || q.notSites.length) {
			const host = tabHost(tab);
			if (q.sites.length && !q.sites.some((s) => siteMatches(host, s))) {
				return false;
			}
			if (q.notSites.some((s) => siteMatches(host, s))) return false;
		}
		const text = tabText(tab);
		if (hasNeg(text)) return false;
		if (q.terms.length === 0) return true;
		let own: string | undefined;
		return q.terms.every((t) => {
			if (text.includes(t)) return true;
			own ??= ownText(session);
			return own.includes(t);
		});
	}

	function ownMatches(session: Session): boolean {
		if (q.terms.length === 0) return false;
		const own = ownText(session);
		return q.terms.every((t) => own.includes(t));
	}

	function sessionMatches(session: Session): boolean {
		if (!sessionPasses(session)) return false;
		if (!filtersTabs) return true;
		if (q.negs.length && hasNeg(ownText(session))) return false;
		if (!q.sites.length && !q.notSites.length && ownMatches(session)) {
			return true;
		}
		return session.tabs.some((tab) => matchesTab(session, tab));
	}

	function hiddenTabIds(session: Session): Set<string> | null {
		if (!filtersTabs) return null;
		let hidden: Set<string> | null = null;
		for (const tab of session.tabs) {
			if (!matchesTab(session, tab)) {
				hidden ??= new Set();
				hidden.add(tab.id);
			}
		}
		return hidden;
	}

	function highlight(text: string): HighlightPart[] {
		if (!highlightRe || !text) return [{ text, match: false }];
		const out: HighlightPart[] = [];
		let at = 0;
		// exec on the shared global regexp, reset first: no iterator per row
		highlightRe.lastIndex = 0;
		for (let m = highlightRe.exec(text); m; m = highlightRe.exec(text)) {
			if (m.index > at)
				out.push({ text: text.slice(at, m.index), match: false });
			out.push({ text: m[0], match: true });
			at = m.index + m[0].length;
		}
		if (out.length === 0) return [{ text, match: false }];
		if (at < text.length) out.push({ text: text.slice(at), match: false });
		return out;
	}

	return {
		query: q,
		isEmpty,
		filtersTabs,
		sessionPasses,
		matchesTab,
		ownMatches,
		sessionMatches,
		hiddenTabIds,
		highlight,
	};
}

// The cards of a page all ask for the same few queries while typing
const MATCHER_CACHE_SIZE = 32;
const matchers = new Map<string, SearchMatcher>();
const RELATIVE_DAY_RE = /today|yesterday/i;

/**
 * The matcher for a query as typed, memoised: every card and row asking
 * for the same query shares one parse and one highlight regexp.
 */
export function getMatcher(raw: string): SearchMatcher {
	const text = raw.trim();
	// `today` / `yesterday` resolve when parsed: such a query is cached per
	// day, so a page left open past midnight moves on with the date
	const now = RELATIVE_DAY_RE.test(text) ? new Date(Date.now()) : undefined;
	const key = now ? `${toLocalDateKey(now)}\n${text}` : text;
	let matcher = matchers.get(key);
	if (!matcher) {
		matcher = createMatcher(parseQuery(text, now));
		if (matchers.size >= MATCHER_CACHE_SIZE) {
			matchers.delete(matchers.keys().next().value as string);
		}
		matchers.set(key, matcher);
	}
	return matcher;
}

// ---------------------------------------------------------------------------
// Unique URLs: ranked lists show each page once, with how often and how
// recently it was saved

// Click IDs every catalog strips everywhere (the built-in list of
// `utils/cleanPref`, which imports Vue and so can't be used from here)
const TRACKING_PARAM =
	/^(?:utm_[^=]*|fbclid|gclid|dclid|gbraid|wbraid|msclkid)$/i;
const URL_PARTS_RE = /^([a-z][a-z\d+.-]*:\/\/)([^/?#]*)([^?#]*)(\?[^#]*)?/i;
const KEY_CACHE_LIMIT = 20_000;
const keys = new Map<string, string>();

/**
 * The URL a ranked list counts as one page: scheme and host lower-cased,
 * no `www.`, hash (unless it is a client-side route), trailing slash or
 * common click IDs.
 */
export function searchKey(url: string): string {
	let key = keys.get(url);
	if (key !== undefined) return key;
	const m = URL_PARTS_RE.exec(url.trim());
	if (m) {
		const host = m[2].toLowerCase().replace(/^www\./, "");
		const path = m[3].replace(/\/+$/, "");
		const params = (m[4] ?? "")
			.slice(1)
			.split("&")
			.filter((p) => p && !TRACKING_PARAM.test(p.split("=")[0]));
		key = `${m[1].toLowerCase()}${host}${path}${params.length ? `?${params.join("&")}` : ""}`;
	} else {
		key = url.trim().replace(/#.*$/, "").toLowerCase();
	}
	key += hashRouteKey(url.trim());
	if (keys.size >= KEY_CACHE_LIMIT) keys.clear();
	keys.set(url, key);
	return key;
}

interface UrlStat {
	/** Sessions holding the URL */
	sessions: number;
	/** `createdAt` of the newest of them */
	newest: number;
	starred: boolean;
	pinned: boolean;
}

const statsCache = new WeakMap<readonly Session[], Map<string, UrlStat>>();

function urlStats(sessions: readonly Session[]): Map<string, UrlStat> {
	let stats = statsCache.get(sessions);
	if (stats) return stats;
	stats = new Map();
	for (const session of sessions) {
		const seen = new Set<string>();
		for (const tab of session.tabs) {
			const key = searchKey(tab.url);
			let stat = stats.get(key);
			if (!stat) {
				stat = { sessions: 0, newest: 0, starred: false, pinned: false };
				stats.set(key, stat);
			}
			if (!seen.has(key)) {
				seen.add(key);
				stat.sessions++;
			}
			if (session.createdAt > stat.newest) stat.newest = session.createdAt;
			if (tab.starred) stat.starred = true;
			if (session.pinned) stat.pinned = true;
		}
	}
	statsCache.set(sessions, stats);
	return stats;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function frecency(stat: UrlStat | undefined, now: number): number {
	if (!stat) return 0;
	const age = now - stat.newest;
	const recency =
		age <= DAY_MS
			? 1
			: age <= 7 * DAY_MS
				? 0.7
				: age <= 30 * DAY_MS
					? 0.45
					: age <= 90 * DAY_MS
						? 0.25
						: 0.1;
	return (
		recency +
		Math.log2(1 + stat.sessions) * 0.35 +
		(stat.starred ? 0.5 : 0) +
		(stat.pinned ? 0.3 : 0)
	);
}

const WORD_CHAR = /[\p{L}\p{N}]/u;

function atWordStart(text: string, term: string): boolean {
	for (let i = text.indexOf(term); i !== -1; i = text.indexOf(term, i + 1)) {
		if (i === 0 || !WORD_CHAR.test(text[i - 1])) return true;
	}
	return false;
}

/** Where the terms hit: title word start 4, title 2, host 3, URL 1.5, note 1, session 0.5 */
function textScore(q: ParsedQuery, tab: TabItem): number {
	if (q.terms.length === 0) return 1;
	const title = tab.title.toLowerCase();
	const host = tabHost(tab);
	const text = tabText(tab);
	const note = (tab.note ?? "").toLowerCase();
	let sum = 0;
	for (const t of q.terms) {
		let s = 0;
		if (title.includes(t)) s = atWordStart(title, t) ? 4 : 2;
		if (s < 3 && host.includes(t)) s = 3;
		if (s < 1.5 && text.includes(t) && !note.includes(t)) s = 1.5;
		if (s < 1 && note.includes(t)) s = 1;
		if (s === 0) s = 0.5; // the session's own title or tags
		sum += s;
	}
	let score = sum / q.terms.length;
	if (q.terms.length > 1 && title.includes(q.terms.join(" "))) score += 1;
	return score;
}

export interface RankedMatch {
	/** `searchKey` of the URL: one entry per page */
	key: string;
	url: string;
	title: string;
	host: string;
	/** The newest matching occurrence (what opening and revealing use) */
	sessionId: string;
	tabId: string;
	sessionTitle: string;
	createdAt: number;
	/** Sessions holding the URL */
	sessionCount: number;
	starred: boolean;
	score: number;
	/** Matched only with a typo allowed (its session may be filtered out) */
	fuzzy: boolean;
	titleParts: HighlightPart[];
}

export interface RankOptions {
	/** How many to return (default 8) */
	limit?: number;
	/** For the recency boost (default now) */
	now?: number;
	/** Add typo-tolerant matches below the literal ones */
	fuzzy?: boolean;
	/** What frecency counts over (default: the sessions searched) */
	corpus?: readonly Session[];
	/** `searchKey`s of the URLs open now, for `in:open` (ignored when absent) */
	openKeys?: ReadonlySet<string>;
}

// Above this many literal candidates only the most frecent are scored
const RANK_SLICE = 1000;

interface Candidate {
	session: Session;
	tab: TabItem;
	key: string;
	frecency: number;
}

// Title then host, space-separated so terms may hit either
function fuzzyHay(tab: TabItem): string {
	return `${tab.title || tab.url} ${tabHost(tab)}`;
}

/**
 * The best pages for `raw` among `sessions`, one per URL: literal matches
 * by `textScore × (1 + frecency)`, then (with `fuzzy`) typo-tolerant ones.
 * Empty without words or `site:`.
 */
export function rankMatches(
	sessions: readonly Session[],
	raw: string,
	opts: RankOptions = {},
): RankedMatch[] {
	const matcher = getMatcher(raw);
	const q = matcher.query;
	if (q.terms.length === 0 && q.sites.length === 0) return [];
	const limit = opts.limit ?? 8;
	const now = opts.now ?? Date.now();
	const stats = urlStats(opts.corpus ?? sessions);
	const openKeys = q.inOpen ? opts.openKeys : undefined;

	const best = new Map<string, Candidate>();
	const passing: Session[] = [];
	for (const session of sessions) {
		if (!matcher.sessionPasses(session)) continue;
		if (q.negs.length && q.negs.some((n) => ownText(session).includes(n))) {
			continue;
		}
		passing.push(session);
		for (const tab of session.tabs) {
			if (!matcher.matchesTab(session, tab)) continue;
			const key = searchKey(tab.url);
			if (openKeys && !openKeys.has(key)) continue;
			const prev = best.get(key);
			if (!prev || session.createdAt > prev.session.createdAt) {
				best.set(key, { session, tab, key, frecency: 0 });
			}
		}
	}

	let candidates = [...best.values()];
	for (const c of candidates) c.frecency = frecency(stats.get(c.key), now);
	if (candidates.length > RANK_SLICE) {
		candidates.sort((a, b) => b.frecency - a.frecency);
		candidates = candidates.slice(0, RANK_SLICE);
	}
	const scored = candidates
		.map((c) => ({
			c,
			score: textScore(q, c.tab) * (1 + c.frecency),
		}))
		.sort(
			(a, b) =>
				b.score - a.score || b.c.session.createdAt - a.c.session.createdAt,
		)
		.slice(0, limit);

	const out = scored.map(({ c, score }) =>
		toMatch(
			c,
			score,
			false,
			matcher.highlight(c.tab.title || c.tab.url),
			stats,
		),
	);

	if (opts.fuzzy && out.length < limit && q.fuzzyNeedle) {
		out.push(
			...fuzzyMatches(passing, matcher, {
				exclude: best,
				openKeys,
				stats,
				now,
				limit: limit - out.length,
			}),
		);
	}
	return out;
}

function toMatch(
	c: Candidate,
	score: number,
	isFuzzy: boolean,
	titleParts: HighlightPart[],
	stats: Map<string, UrlStat>,
): RankedMatch {
	const stat = stats.get(c.key);
	return {
		key: c.key,
		url: c.tab.url,
		title: c.tab.title || c.tab.url,
		host: tabHost(c.tab),
		sessionId: c.session.id,
		tabId: c.tab.id,
		sessionTitle: c.session.title,
		createdAt: c.session.createdAt,
		sessionCount: stat?.sessions ?? 1,
		starred: !!stat?.starred,
		score,
		fuzzy: isFuzzy,
		titleParts,
	};
}

/** Pages that match `needle` with typos allowed, minus the literal ones */
function fuzzyMatches(
	sessions: readonly Session[],
	matcher: SearchMatcher,
	{
		exclude,
		openKeys,
		stats,
		now,
		limit,
	}: {
		/** The literal matches, already listed */
		exclude: ReadonlyMap<string, Candidate>;
		openKeys: ReadonlySet<string> | undefined;
		stats: Map<string, UrlStat>;
		now: number;
		limit: number;
	},
): RankedMatch[] {
	const q = matcher.query;
	const pool = new Map<string, Candidate>();
	for (const session of sessions) {
		for (const tab of session.tabs) {
			const key = searchKey(tab.url);
			if (exclude.has(key) || (openKeys && !openKeys.has(key))) continue;
			if (q.sites.length || q.notSites.length || q.negs.length) {
				// Only the words may be misspelt: `site:` and exclusions still hold
				const host = tabHost(tab);
				if (q.sites.length && !q.sites.some((s) => siteMatches(host, s))) {
					continue;
				}
				if (q.notSites.some((s) => siteMatches(host, s))) continue;
				if (q.negs.some((n) => tabText(tab).includes(n))) continue;
			}
			const prev = pool.get(key);
			if (!prev || session.createdAt > prev.session.createdAt) {
				pool.set(key, { session, tab, key, frecency: 0 });
			}
		}
	}
	if (pool.size === 0) return [];
	const entries = [...pool.values()];
	const hay = entries.map((c) => fuzzyHay(c.tab));
	const uf = fuzzy();
	// Terms in any order (uFuzzy permutes up to 5); no ranking info, which
	// costs per match: frecency orders these, and only the kept few get ranges
	const [idxs] = uf.search(hay, q.fuzzyNeedle, 5, 0);
	if (!idxs || idxs.length === 0) return [];
	const found = idxs.map((i) => {
		const c = entries[i];
		c.frecency = frecency(stats.get(c.key), now);
		return { i, c };
	});
	found.sort((a, b) => b.c.frecency - a.c.frecency);
	const terms = uf.split(q.fuzzyNeedle);
	return found.slice(0, limit).map(({ c }) => {
		const title = c.tab.title || c.tab.url;
		return toMatch(
			c,
			0.5 * (1 + c.frecency),
			true,
			rangeParts(title, fuzzyRanges(uf, title, terms)),
			stats,
		);
	});
}

/**
 * Where each term hits `title`, with typos allowed. Per term, since uFuzzy's
 * ranges follow the needle's order and the terms may come in any order.
 */
function fuzzyRanges(uf: uFuzzy, title: string, terms: string[]): number[] {
	const spans: [number, number][] = [];
	for (const term of terms) {
		if (!uf.filter([title], term)?.length) continue;
		const { ranges } = uf.info([0], [title], term);
		const r = ranges[0] ?? [];
		for (let i = 0; i + 1 < r.length; i += 2) spans.push([r[i], r[i + 1]]);
	}
	spans.sort((a, b) => a[0] - b[0]);
	return spans.flat();
}

/** `text` cut at uFuzzy's [start, end, start, end…] ranges (clipped to it) */
function rangeParts(text: string, ranges: number[]): HighlightPart[] {
	const out: HighlightPart[] = [];
	let at = 0;
	for (let r = 0; r + 1 < ranges.length; r += 2) {
		const from = Math.min(ranges[r], text.length);
		const to = Math.min(ranges[r + 1], text.length);
		if (to <= from || from < at) continue;
		if (from > at) out.push({ text: text.slice(at, from), match: false });
		out.push({ text: text.slice(from, to), match: true });
		at = to;
	}
	if (at < text.length || out.length === 0) {
		out.push({ text: text.slice(at), match: false });
	}
	return out;
}
