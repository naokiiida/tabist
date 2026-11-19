import type { Session, TabGroupColor, TabItem } from "../../src/types/session";

/**
 * Deterministic sessions shaped like a real Tablerone import: a skewed number
 * of tabs per session (1 to 100+), long and Japanese titles, query-heavy URLs
 * over hundreds of hosts, tab groups, stars, notes, tags and favicons stored
 * as data: URIs the way Tablerone exports them. Never commit real user data;
 * point TABIST_PERF_DATA at a gitignored JSON file to measure with it.
 */
export interface FixtureOptions {
	sessions?: number;
	tabs?: number;
	/** Fraction of tabs whose favIconUrl is an inline data: URI */
	dataFavicons?: number;
	seed?: number;
	now?: number;
}

export const REAL_SHAPE = { sessions: 234, tabs: 2477 } as const;
export const STRESS_SHAPE = { sessions: 468, tabs: 4954 } as const;

const COLORS: TabGroupColor[] = [
	"blue",
	"green",
	"yellow",
	"red",
	"purple",
	"orange",
	"cyan",
	"pink",
	"grey",
];

const EN = [
	"kyoto",
	"november",
	"rust",
	"production",
	"vue",
	"composable",
	"memory",
	"manager",
	"extension",
	"performance",
	"guide",
	"release",
	"notes",
	"fix",
	"race",
	"condition",
	"travel",
	"ramen",
	"tokyo",
	"design",
	"system",
	"review",
	"pricing",
	"benchmark",
	"layout",
	"typescript",
	"migration",
	"database",
];
const JA = [
	"京都",
	"紅葉",
	"混雑",
	"予約",
	"ラーメン",
	"東京",
	"設計",
	"性能",
	"比較",
	"レビュー",
	"まとめ",
	"入門",
	"使い方",
	"最新",
	"おすすめ",
	"料金",
	"ブラウザ",
	"拡張機能",
];
const TLDS = ["com", "org", "io", "dev", "jp", "co.jp", "net", "app"];

export function makeRealisticSessions(options: FixtureOptions = {}): Session[] {
	const {
		sessions: sessionCount = REAL_SHAPE.sessions,
		tabs: tabTotal = REAL_SHAPE.tabs,
		dataFavicons = 0.5,
		seed = 7,
		now = Date.now(),
	} = options;

	let state = seed;
	const rnd = () => {
		state = (state * 1103515245 + 12345) & 0x7fffffff;
		return state / 0x7fffffff;
	};
	const pick = <T>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
	const words = (n: number, list: readonly string[] = EN) =>
		Array.from({ length: n }, () => pick(list));
	const token = (len = 8) =>
		Array.from({ length: len }, () =>
			"abcdefghijklmnopqrstuvwxyz0123456789".charAt(Math.floor(rnd() * 36)),
		).join("");

	// ~400 distinct hosts, a few of them very common (Zipf-like)
	const hosts = Array.from({ length: 400 }, (_, i) =>
		i < 12
			? [
					"github.com",
					"www.youtube.com",
					"www.google.com",
					"docs.google.com",
					"x.com",
					"www.reddit.com",
					"news.ycombinator.com",
					"zenn.dev",
					"qiita.com",
					"developer.mozilla.org",
					"www.amazon.co.jp",
					"note.com",
				][i]
			: `${pick(["www.", "blog.", "docs.", "app.", ""])}${token(4 + (i % 6))}.${pick(TLDS)}`,
	);
	const host = () =>
		hosts[Math.min(hosts.length - 1, Math.floor(rnd() ** 2.2 * hosts.length))];

	// Skewed tab counts: log-normal, clamped to 1..140, then nudged to total
	const counts = Array.from({ length: sessionCount }, () => {
		const z =
			Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
		return Math.max(1, Math.min(140, Math.round(Math.exp(1.7 + 1.05 * z))));
	});
	if (tabTotal < sessionCount)
		throw new Error(`${sessionCount} sessions need at least as many tabs`);
	counts[0] = 1;
	// Two very large sessions, when the total leaves room for them
	const big = [
		Math.floor(sessionCount / 3),
		Math.floor((sessionCount * 2) / 3),
	];
	const pinBig = sessionCount >= 3 && tabTotal >= 118 + 104 + sessionCount - 2;
	if (pinBig) {
		counts[big[0]] = 118;
		counts[big[1]] = 104;
	}
	let diff = tabTotal - counts.reduce((a, b) => a + b, 0);
	if (sessionCount === 1) {
		counts[0] = tabTotal;
		diff = 0;
	}
	for (let i = 1; diff !== 0; i = (i % (sessionCount - 1)) + 1) {
		if (pinBig && big.includes(i)) continue;
		if (diff > 0) {
			counts[i]++;
			diff--;
		} else if (counts[i] > 1) {
			counts[i]--;
			diff++;
		}
	}

	const fakeDataUri = () =>
		`data:image/png;base64,iVBORw0KGgo${token(900 + Math.floor(rnd() * 2600))}`;

	function makeTab(s: number, i: number): TabItem {
		const h = host();
		const ja = rnd() < 0.3;
		const t = ja
			? words(3 + Math.floor(rnd() * 6), JA).join("")
			: words(3 + Math.floor(rnd() * 8)).join(" ");
		let url: string;
		let title: string;
		if (h === "www.youtube.com") {
			url = `https://${h}/watch?v=${token(11)}&t=${i}s&list=${token(18)}&index=${i}&pp=${token(12)}`;
			title = `${t} - YouTube`;
		} else if (h === "www.google.com") {
			url = `https://${h}/search?q=${encodeURIComponent(t)}&sca_esv=${token(16)}&ei=${token(22)}&ved=${token(40)}&uact=5&oq=${encodeURIComponent(t.slice(0, 6))}`;
			title = `${t} - Google 検索`;
		} else if (h === "github.com") {
			url = `https://${h}/${pick(EN)}-${token(4)}/${pick(EN)}/${pick(["issues", "pull", "blob/main/src", "discussions"])}/${Math.floor(rnd() * 9000)}`;
			title = `${t} · ${pick(["Issue", "Pull Request", "Discussion"])} #${Math.floor(rnd() * 9000)} · ${pick(EN)}/${pick(EN)}`;
		} else {
			const path = words(1 + Math.floor(rnd() * 4)).join("/");
			const query =
				rnd() < 0.45
					? `?utm_source=${pick(EN)}&utm_medium=social&id=${token(10)}&ref=${token(6)}`
					: "";
			url = `https://${h}/${path}${ja ? `/${encodeURIComponent(t.slice(0, 8))}` : ""}${query}${rnd() < 0.15 ? `#${pick(EN)}` : ""}`;
			title =
				rnd() < 0.12 ? `${t} ${words(18).join(" ")} | ${h}` : `${t} | ${h}`;
		}
		const tab: TabItem = { id: `t${s}-${i}-${token(5)}`, url, title };
		const f = rnd();
		if (f < dataFavicons) tab.favIconUrl = fakeDataUri();
		else if (f < dataFavicons + 0.25)
			tab.favIconUrl = `https://${h}/favicon.ico`;
		if (rnd() < 0.03) tab.starred = true;
		if (rnd() < 0.012) tab.note = words(4 + Math.floor(rnd() * 8)).join(" ");
		if (rnd() < 0.04) tab.pinned = true;
		return tab;
	}

	const out: Session[] = [];
	let t = now - 2 * 3600_000;
	for (let s = 0; s < sessionCount; s++) {
		const tabs = Array.from({ length: counts[s] }, (_, i) => makeTab(s, i));
		// Tab groups: runs of 3–12 tabs in ~30% of sessions
		if (tabs.length > 4 && rnd() < 0.3) {
			let i = Math.floor(rnd() * 3);
			while (i < tabs.length - 2) {
				const len = Math.min(tabs.length - i, 3 + Math.floor(rnd() * 10));
				const groupTitle = rnd() < 0.5 ? pick(EN) : pick(JA);
				const groupColor = pick(COLORS);
				for (let k = i; k < i + len; k++)
					Object.assign(tabs[k], {
						groupId: s * 100 + i,
						groupTitle,
						groupColor,
					});
				i += len + Math.floor(rnd() * 6);
			}
		}
		// Irregular gaps: bursts of saves, then quiet weeks, ~2 years total
		t -= rnd() < 0.7 ? rnd() * 20 * 3600_000 : rnd() * 9 * 86400_000;
		const nightly = rnd() < 0.15;
		out.push({
			id: `s${s}-${token(6)}`,
			title: nightly
				? `Nightly ${new Date(t).toISOString().slice(0, 10)} (Window ${1 + Math.floor(rnd() * 3)})`
				: rnd() < 0.5
					? words(2 + Math.floor(rnd() * 4), rnd() < 0.3 ? JA : EN).join(" ")
					: `Window ${new Date(t).toLocaleString("en-US")}`,
			createdAt: Math.floor(t),
			updatedAt: Math.floor(t),
			tabs,
			tags:
				rnd() < 0.2
					? [
							...new Set(
								words(1 + Math.floor(rnd() * 2), [
									"work",
									"research",
									"travel",
									"shopping",
									"読む",
									"later",
								]),
							),
						]
					: [],
			isNightly: nightly || undefined,
			pinned: s % 79 === 5 || undefined,
			starred: s % 47 === 3 || undefined,
			color: rnd() < 0.08 ? pick(COLORS) : undefined,
		});
	}
	return out;
}

/**
 * `list` as the app stores it since v0.3.1: tabs lose `data:` favIconUrls,
 * nothing else changes (key order included, so JSON compares byte for byte).
 */
export function stripDataFavicons(list: Session[]): Session[] {
	return list.map((s) => ({
		...s,
		tabs: s.tabs.map((t) => {
			if (!t.favIconUrl?.startsWith("data:")) return t;
			const { favIconUrl: _, ...rest } = t;
			return rest;
		}),
	}));
}
