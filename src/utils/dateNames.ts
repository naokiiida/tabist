/**
 * Localised month, weekday and day names for the feed headings, the index
 * bubbles and the rail, in the browser's UI language (`uiLocale()`). Each
 * formatter is built once; per-day callers go through tables or a memo so a
 * long feed does not make an Intl call per day. Formatters run in UTC on the
 * local calendar fields (`utc()`): a formatter keeps the time zone it was
 * built in, which would go stale if the zone changes later.
 */
import { uiLocale } from "../i18n";

let fmt: Map<string, Intl.DateTimeFormat> | undefined;

function formatter(options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
	fmt ??= new Map();
	const key = JSON.stringify(options);
	let f = fmt.get(key);
	if (!f) {
		f = new Intl.DateTimeFormat(uiLocale(), { ...options, timeZone: "UTC" });
		fmt.set(key, f);
	}
	return f;
}

/** Noon UTC on the given calendar day, for the UTC formatters */
function utc(year: number, month: number, day: number): Date {
	return new Date(Date.UTC(year, month, day, 12));
}

let shortMonths: string[] | undefined;
let longMonths: string[] | undefined;

function monthTable(month: "short" | "long"): string[] {
	const f = formatter({ month });
	return Array.from({ length: 12 }, (_, m) => f.format(utc(2000, m, 15)));
}

/** "Jan" for month 0 */
export function monthShort(month: number): string {
	shortMonths ??= monthTable("short");
	return shortMonths[month] ?? "";
}

/** "January" for month 0 */
export function monthLong(month: number): string {
	longMonths ??= monthTable("long");
	return longMonths[month] ?? "";
}

/** "Dec 2025" */
export function monthYearShort(year: number, month: number): string {
	return formatter({ year: "numeric", month: "short" }).format(
		utc(year, month, 15),
	);
}

/** "December 2025" */
export function monthYearLong(year: number, month: number): string {
	return formatter({ year: "numeric", month: "long" }).format(
		utc(year, month, 15),
	);
}

let longWeekdays: string[] | undefined;

/** "Tuesday" */
export function weekdayLong(d: Date): string {
	if (!longWeekdays) {
		const f = formatter({ weekday: "long" });
		// 2 Jan 2000 was a Sunday
		longWeekdays = Array.from({ length: 7 }, (_, i) =>
			f.format(utc(2000, 0, 2 + i)),
		);
	}
	return longWeekdays[d.getDay()];
}

const DAY_NO_YEAR: Intl.DateTimeFormatOptions = {
	weekday: "short",
	month: "short",
	day: "numeric",
};
const DAY_WITH_YEAR: Intl.DateTimeFormatOptions = {
	...DAY_NO_YEAR,
	year: "numeric",
};

const EN_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const EN_MONTHS = [
	"Jan",
	"Feb",
	"Mar",
	"Apr",
	"May",
	"Jun",
	"Jul",
	"Aug",
	"Sep",
	"Oct",
	"Nov",
	"Dec",
];

let enUsDays: boolean | undefined;
const dayMemo = new Map<string, string>();

/** The locale writes days as en-US does ("Tue, Nov 10, 2025") */
function daysLikeEnUs(): boolean {
	enUsDays ??=
		formatter(DAY_WITH_YEAR).format(utc(2025, 10, 11)) === "Tue, Nov 11, 2025";
	return enUsDays;
}

/** "Tue, Nov 10", with the year ("Tue, Nov 10, 2025") outside `thisYear` */
export function dayTitle(d: Date, thisYear: number): string {
	const year = d.getFullYear();
	if (daysLikeEnUs()) {
		const title = `${EN_WEEKDAYS[d.getDay()]}, ${EN_MONTHS[d.getMonth()]} ${d.getDate()}`;
		return year === thisYear ? title : `${title}, ${year}`;
	}
	const withYear = year !== thisYear;
	const key = `${withYear ? "y" : "n"}${year}-${d.getMonth()}-${d.getDate()}`;
	let title = dayMemo.get(key);
	if (title === undefined) {
		title = formatter(withYear ? DAY_WITH_YEAR : DAY_NO_YEAR).format(
			utc(year, d.getMonth(), d.getDate()),
		);
		dayMemo.set(key, title);
	}
	return title;
}
