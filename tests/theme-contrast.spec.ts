import { expect, test } from "@playwright/test";
import {
	contrast,
	over,
	type Rgba,
	resolveExpr,
	resolveToken,
} from "../src/theme/contrast";
import {
	type ColorToken,
	GROUP_COLORS,
	PALETTES,
	type Palette,
} from "../src/theme/themes";

/**
 * Every palette, checked from src/theme/themes.ts without a browser: the
 * screenshots cover the default palettes only, this covers them all.
 * Text needs 4.5:1 (WCAG AA), marks and control outlines 3:1.
 */

const TEXT = 4.5;
const MARK = 3;

/**
 * Shortfalls the palette had before this check existed, kept as they were.
 * Listed cases are expected to fail (test.fail), so fixing one shows up.
 */
const KNOWN_GAPS: Record<string, string[]> = {
	"legacy-light": [
		"success on bg-app (marks)",
		"nightly on bg-app (marks)",
		"text-muted on bg-surface-elevated",
		"text-muted on bg-surface-hover",
		// Its menus never changed colour on hover
		"bg-elevated-hover differs from bg-surface-elevated",
	],
	"legacy-dark": [
		"text-muted on bg-surface-elevated",
		"text-muted on bg-surface-hover",
	],
};

/** `fg` over `bg`, with `bg` laid on `under` (translucent fills differ by what they sit on) */
function on(
	p: Palette,
	fg: ColorToken | Rgba,
	bg: ColorToken,
	under: ColorToken = "bg-app",
): number {
	const base = resolveToken(p, under);
	const back = over(resolveToken(p, bg), base);
	const front = typeof fg === "string" ? resolveToken(p, fg) : fg;
	return contrast(over(front, back), back);
}

for (const p of PALETTES) {
	test.describe(`Contrast: ${p.name} (${p.id})`, () => {
		const cases: [
			string,
			ColorToken | Rgba,
			ColorToken,
			number,
			ColorToken?,
		][] = [
			["text-primary on bg-app", "text-primary", "bg-app", TEXT],
			["text-primary on bg-sidebar", "text-primary", "bg-sidebar", TEXT],
			[
				"text-primary on bg-surface-elevated",
				"text-primary",
				"bg-surface-elevated",
				TEXT,
			],
			["text-secondary on bg-app", "text-secondary", "bg-app", TEXT],
			[
				"text-secondary on bg-surface-elevated",
				"text-secondary",
				"bg-surface-elevated",
				TEXT,
			],
			["text-muted on bg-app", "text-muted", "bg-app", TEXT],
			["text-muted on bg-sidebar", "text-muted", "bg-sidebar", TEXT],
			["accent-text on bg-app", "accent-text", "bg-app", TEXT],
			["accent-text on bg-sidebar", "accent-text", "bg-sidebar", TEXT],
			["on-accent on accent-strong", "on-accent", "accent-strong", TEXT],
			["accent-text on bg-active-pill", "accent-text", "bg-active-pill", TEXT],
			[
				"text-primary on bg-surface-hover",
				"text-primary",
				"bg-surface-hover",
				TEXT,
			],
			["text-muted on bg-input", "text-muted", "bg-input", TEXT],
			["text-primary on bg-input", "text-primary", "bg-input", TEXT],
			[
				"text-muted on bg-surface-elevated",
				"text-muted",
				"bg-surface-elevated",
				TEXT,
			],
			[
				"accent-text on bg-surface-elevated",
				"accent-text",
				"bg-surface-elevated",
				TEXT,
			],
			[
				"text-muted on bg-surface-hover",
				"text-muted",
				"bg-surface-hover",
				TEXT,
			],
			[
				"accent-text on bg-surface-hover",
				"accent-text",
				"bg-surface-hover",
				TEXT,
			],
			// Menus and the batch bar: hovered items on an elevated surface
			[
				"text-primary on bg-elevated-hover",
				"text-primary",
				"bg-elevated-hover",
				TEXT,
			],
			[
				"accent-text on bg-elevated-hover",
				"accent-text",
				"bg-elevated-hover",
				TEXT,
			],
			// The rail's selected item: the pill sits on the sidebar
			[
				"text-primary on bg-active-pill over bg-sidebar",
				"text-primary",
				"bg-active-pill",
				TEXT,
				"bg-sidebar",
			],
			[
				"accent-text on bg-active-pill over bg-sidebar",
				"accent-text",
				"bg-active-pill",
				TEXT,
				"bg-sidebar",
			],
			["danger on danger-bg (marks)", "danger", "danger-bg", MARK],
			["tooltip-fg on tooltip-bg", "tooltip-fg", "tooltip-bg", TEXT],
			["tooltip-accent on tooltip-bg", "tooltip-accent", "tooltip-bg", TEXT],
			["accent on bg-app (marks)", "accent", "bg-app", MARK],
			["checkbox-border on bg-app", "checkbox-border", "bg-app", MARK],
			["danger on bg-app (marks)", "danger", "bg-app", MARK],
			["success on bg-app (marks)", "success", "bg-app", MARK],
			["star on bg-app (marks)", "star", "bg-app", MARK],
			["nightly on bg-app (marks)", "nightly", "bg-app", MARK],
		];
		for (const [name, fg, bg, min, under] of cases) {
			test(`${name} ≥ ${min}`, () => {
				test.fail(KNOWN_GAPS[p.id]?.includes(name) ?? false, "known gap");
				expect(on(p, fg, bg, under)).toBeGreaterThanOrEqual(min);
			});
		}

		// A hover must show: same colour as what it sits on reads as no hover
		const HOVER_STEP = 1.05;
		for (const [hover, rest] of [
			["bg-surface-hover", "bg-app"],
			["bg-elevated-hover", "bg-surface-elevated"],
		] as const) {
			const name = `${hover} differs from ${rest}`;
			test(`${name} (≥ ${HOVER_STEP}:1)`, () => {
				test.fail(KNOWN_GAPS[p.id]?.includes(name) ?? false, "known gap");
				expect(on(p, hover, rest)).toBeGreaterThanOrEqual(HOVER_STEP);
			});
		}

		for (const g of GROUP_COLORS) {
			test(`group ${g}: dot ≥ ${MARK}, badge text ≥ ${TEXT}`, () => {
				const color = resolveExpr(p, p.groups[g]);
				const base = resolveToken(p, "bg-app");
				expect(contrast(color, base)).toBeGreaterThanOrEqual(MARK);
				// SessionCard: color-mix(group tint%, transparent) behind the text
				const tint = over({ ...color, a: p.groupBadgeTint / 100 }, base);
				expect(contrast(color, tint)).toBeGreaterThanOrEqual(TEXT);
			});
		}
	});
}
