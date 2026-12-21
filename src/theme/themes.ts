/**
 * Tabist design tokens: the one place colours, type, radii and spacing are
 * defined. `src/theme/vitePlugin.ts` turns this file into the CSS every
 * surface loads (`virtual:tabist-tokens.css`), `tests/theme-contrast.spec.ts`
 * checks every palette's contrast, and `scripts/design-doc.ts` writes
 * docs/DESIGN.md from it. At run time a page only switches attributes on
 * <html> (`data-theme`, `data-palette`, `data-font-size`, `data-density`);
 * no script writes a custom property.
 *
 * Colours come in two layers:
 * - A palette sets ~15 role colours (Catppuccin's names: base, mantle, …),
 *   emitted as `--c-<role>`, plus its 9 tab-group colours.
 * - The semantic tokens components use (`--bg-app`, `--accent-text`, …) are
 *   derived from the roles (`SEMANTIC`), mostly with `color-mix()`. A palette
 *   may pin any of them with `overrides` (the legacy palettes pin all).
 */

export type Scheme = "light" | "dark";

export const ROLES = [
	"base",
	"mantle",
	"crust",
	"surface0",
	"surface1",
	"surface2",
	"overlay0",
	"overlay1",
	"subtext0",
	"subtext1",
	"text",
	"accent",
	"red",
	"green",
	"yellow",
] as const;
export type Role = (typeof ROLES)[number];

export const GROUP_COLORS = [
	"grey",
	"blue",
	"red",
	"yellow",
	"green",
	"pink",
	"purple",
	"cyan",
	"orange",
] as const;
export type GroupColor = (typeof GROUP_COLORS)[number];

/**
 * A colour value: a role name, a literal (`#rrggbb`, `#rrggbbaa`,
 * `rgba(r, g, b, a)`, `transparent`), or a mix of two of them, which the
 * CSS writes as `color-mix(in srgb, a p%, b)`.
 */
export type ColorExpr =
	| Role
	| `#${string}`
	| `rgba(${string})`
	| "transparent"
	| { mix: [ColorExpr, number, ColorExpr] };

/** Semantic colour tokens, each emitted as `--<name>` */
export const COLOR_TOKENS = [
	"bg-app",
	"bg-sidebar",
	"bg-surface",
	"bg-surface-glass",
	"bg-surface-elevated",
	"bg-surface-hover",
	"bg-input",
	"bg-active-pill",
	"bg-session-focus",
	"border-color",
	"border-subtle",
	"border-hover",
	"text-primary",
	"text-secondary",
	"text-muted",
	"accent",
	"accent-hover",
	"accent-text",
	"accent-strong",
	"on-accent",
	"tooltip-bg",
	"tooltip-fg",
	"tooltip-accent",
	"tooltip-hover",
	"danger",
	"danger-bg",
	"danger-hover",
	"danger-hover-bg",
	"success",
	"warning",
	"star",
	"nightly",
	"action-sleep",
	"action-discard",
	"match-highlight",
	"swatch-outline",
	"scrim",
	"checkbox-border",
	"checkbox-checked",
	"scrollbar-thumb",
	"scrollbar-track",
	"focus-ring",
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

export interface Palette {
	id: string;
	/** Shown in the theme pickers (a brand name, so not translated) */
	name: string;
	scheme: Scheme;
	roles: Record<Role, `#${string}`>;
	/** Badge text and session dot for each Chrome tab-group colour */
	groups: Record<GroupColor, `#${string}`>;
	/** Mix of the group colour into the badge background */
	groupBadgeTint: number;
	/** Text on an accent fill */
	onAccent: `#${string}`;
	/** The checkbox tick on its accent fill (default: `onAccent`) */
	checkboxTick?: `#${string}`;
	/** Semantic tokens this palette sets itself instead of deriving */
	overrides?: Partial<Record<ColorToken, ColorExpr>>;
	/** Where the values come from, for docs/DESIGN.md */
	credit?: string;
}

const mix = (a: ColorExpr, p: number, b: ColorExpr): ColorExpr => ({
	mix: [a, p, b],
});

/** How each semantic token follows from a palette's roles */
export function deriveSemantic(p: Palette): Record<ColorToken, ColorExpr> {
	const dark = p.scheme === "dark";
	const derived: Record<ColorToken, ColorExpr> = {
		"bg-app": "base",
		"bg-sidebar": "mantle",
		"bg-surface": "base",
		"bg-surface-glass": mix("base", 88, "transparent"),
		"bg-surface-elevated": dark ? "surface0" : mix("surface0", 45, "base"),
		"bg-surface-hover": dark ? "surface1" : mix("surface0", 70, "base"),
		"bg-input": dark ? "crust" : "mantle",
		"bg-active-pill": mix("accent", dark ? 14 : 12, "transparent"),
		"bg-session-focus": mix("text", dark ? 6 : 4, "transparent"),
		"border-color": dark ? "surface0" : mix("surface0", 80, "base"),
		"border-subtle": mix("surface0", 50, "base"),
		"border-hover": dark ? "surface2" : "surface1",
		"text-primary": "text",
		"text-secondary": "subtext1",
		"text-muted": "subtext0",
		accent: "accent",
		"accent-hover": mix("accent", 85, dark ? "text" : "crust"),
		"accent-text": "accent",
		"accent-strong": mix("accent", 80, dark ? "crust" : "text"),
		"on-accent": p.onAccent,
		"tooltip-bg": dark ? "surface1" : "text",
		"tooltip-fg": dark ? "text" : "base",
		"tooltip-accent": dark ? "accent" : mix("accent", 55, "base"),
		"tooltip-hover": mix("subtext0", 25, "transparent"),
		danger: "red",
		"danger-bg": mix("red", dark ? 14 : 10, "transparent"),
		"danger-hover": "red",
		"danger-hover-bg": mix("red", 10, "transparent"),
		success: "green",
		warning: "yellow",
		star: "yellow",
		nightly: p.groups.purple,
		"action-sleep": p.groups.purple,
		"action-discard": "green",
		"match-highlight": mix("yellow", 35, "transparent"),
		"swatch-outline": mix("crust", 30, "transparent"),
		scrim: "rgba(0, 0, 0, 0.65)",
		"checkbox-border": "overlay1",
		"checkbox-checked": "accent",
		"scrollbar-thumb": dark ? "surface1" : "surface0",
		"scrollbar-track": dark ? "base" : "mantle",
		"focus-ring": mix("accent", 40, "transparent"),
	};
	return { ...derived, ...p.overrides };
}

/* ------------------------------------------------------------------ */
/* Palettes                                                            */
/* ------------------------------------------------------------------ */

/**
 * The colours Tabist shipped with up to v0.16 (Tailwind sky / slate), kept
 * value for value: every semantic token is pinned, so the derivation rules
 * above do not apply to them.
 */
export const legacyDark: Palette = {
	id: "legacy-dark",
	name: "Classic Dark",
	scheme: "dark",
	roles: {
		base: "#0f1218",
		mantle: "#151921",
		crust: "#12151c",
		surface0: "#222834",
		surface1: "#29303e",
		surface2: "#3b4353",
		overlay0: "#848e9f",
		overlay1: "#8b95a6",
		subtext0: "#848e9f",
		subtext1: "#cbd5e1",
		text: "#f1f5f9",
		accent: "#38bdf8",
		red: "#f87171",
		green: "#34d399",
		yellow: "#fbbf24",
	},
	groups: {
		grey: "#94a3b8",
		blue: "#38bdf8",
		red: "#f87171",
		yellow: "#fbbf24",
		green: "#34d399",
		pink: "#f472b6",
		purple: "#c084fc",
		cyan: "#22d3ee",
		orange: "#fb923c",
	},
	groupBadgeTint: 15,
	onAccent: "#ffffff",
	checkboxTick: "#0f1218",
	overrides: {
		"bg-app": "#0f1218",
		"bg-sidebar": "#151921",
		"bg-surface": "#1a1f29",
		"bg-surface-glass": "rgba(15, 18, 24, 0.85)",
		"bg-surface-elevated": "#222834",
		"bg-surface-hover": "#29303e",
		"bg-input": "#12151c",
		"bg-active-pill": "rgba(56, 189, 248, 0.12)",
		"bg-session-focus": "rgba(148, 163, 184, 0.07)",
		"border-color": "#262c38",
		"border-subtle": "#1e2430",
		"border-hover": "#3b4353",
		"text-primary": "#f1f5f9",
		"text-secondary": "#cbd5e1",
		"text-muted": "#848e9f",
		accent: "#38bdf8",
		"accent-hover": "#0ea5e9",
		"accent-text": "#7dd3fc",
		"accent-strong": "#0369a1",
		"on-accent": "#ffffff",
		"tooltip-bg": "#2d3442",
		"tooltip-fg": "#f1f5f9",
		"tooltip-accent": "#7dd3fc",
		"tooltip-hover": "rgba(127, 127, 127, 0.2)",
		danger: "#f87171",
		"danger-bg": "rgba(248, 113, 113, 0.12)",
		"danger-hover": "#f87171",
		"danger-hover-bg": "rgba(248, 113, 113, 0.1)",
		success: "#34d399",
		warning: "#fbbf24",
		star: "#fbbf24",
		nightly: "#a78bfa",
		"action-sleep": "#c084fc",
		"action-discard": "#34d399",
		"match-highlight": "rgba(251, 191, 36, 0.35)",
		"swatch-outline": "rgba(0, 0, 0, 0.2)",
		scrim: "rgba(0, 0, 0, 0.65)",
		"checkbox-border": "#8b95a6",
		"checkbox-checked": "#38bdf8",
		"scrollbar-thumb": "#2d3442",
		"scrollbar-track": "#0f1218",
		"focus-ring": "rgba(56, 189, 248, 0.4)",
	},
};

export const legacyLight: Palette = {
	id: "legacy-light",
	name: "Classic Light",
	scheme: "light",
	roles: {
		base: "#ffffff",
		mantle: "#f8fafc",
		crust: "#f1f5f9",
		surface0: "#e2e8f0",
		surface1: "#cbd5e1",
		surface2: "#94a3b8",
		overlay0: "#64748b",
		overlay1: "#64748b",
		subtext0: "#64748b",
		subtext1: "#334155",
		text: "#0f172a",
		accent: "#0284c7",
		red: "#ef4444",
		green: "#10b981",
		yellow: "#f59e0b",
	},
	// Darker shades keep badge text ≥4.5:1 and dots ≥3:1 on white
	groups: {
		grey: "#475569",
		blue: "#0369a1",
		red: "#b91c1c",
		yellow: "#92400e",
		green: "#046c4e",
		pink: "#be185d",
		purple: "#7e22ce",
		cyan: "#155e75",
		orange: "#9a3412",
	},
	groupBadgeTint: 10,
	onAccent: "#ffffff",
	overrides: {
		"bg-app": "#ffffff",
		"bg-sidebar": "#f8fafc",
		"bg-surface": "#ffffff",
		"bg-surface-glass": "rgba(255, 255, 255, 0.88)",
		"bg-surface-elevated": "#f1f5f9",
		"bg-surface-hover": "#f1f5f9",
		"bg-input": "#f8fafc",
		"bg-active-pill": "rgba(2, 132, 199, 0.1)",
		"bg-session-focus": "rgba(15, 23, 42, 0.04)",
		"border-color": "#e2e8f0",
		"border-subtle": "#edf2f7",
		"border-hover": "#cbd5e1",
		"text-primary": "#0f172a",
		"text-secondary": "#334155",
		"text-muted": "#64748b",
		accent: "#0284c7",
		"accent-hover": "#0369a1",
		"accent-text": "#0369a1",
		"accent-strong": "#0369a1",
		"on-accent": "#ffffff",
		"tooltip-bg": "#0f172a",
		"tooltip-fg": "#f8fafc",
		"tooltip-accent": "#7dd3fc",
		"tooltip-hover": "rgba(127, 127, 127, 0.2)",
		danger: "#ef4444",
		"danger-bg": "rgba(239, 68, 68, 0.08)",
		"danger-hover": "#f87171",
		"danger-hover-bg": "rgba(248, 113, 113, 0.1)",
		success: "#10b981",
		warning: "#f59e0b",
		star: "#b45309",
		nightly: "#a78bfa",
		"action-sleep": "#c084fc",
		"action-discard": "#34d399",
		"match-highlight": "rgba(251, 191, 36, 0.35)",
		"swatch-outline": "rgba(0, 0, 0, 0.2)",
		scrim: "rgba(0, 0, 0, 0.65)",
		"checkbox-border": "#64748b",
		"checkbox-checked": "#0369a1",
		"scrollbar-thumb": "#cbd5e1",
		"scrollbar-track": "#f8fafc",
		"focus-ring": "rgba(2, 132, 199, 0.35)",
	},
};

export const PALETTES = [
	legacyLight,
	legacyDark,
] as const satisfies readonly Palette[];
export type PaletteId = (typeof PALETTES)[number]["id"];

export const DEFAULT_PALETTE: Record<Scheme, PaletteId> = {
	light: "legacy-light",
	dark: "legacy-dark",
};

export function paletteById(id: string | undefined): Palette | undefined {
	return PALETTES.find((p) => p.id === id);
}

export function palettesFor(scheme: Scheme): Palette[] {
	return PALETTES.filter((p) => p.scheme === scheme);
}

/* ------------------------------------------------------------------ */
/* Type, radius, spacing and density                                   */
/* ------------------------------------------------------------------ */

export const FONT_SIZES = ["small", "medium", "large"] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export const DENSITIES = ["compact", "comfortable"] as const;
export type Density = (typeof DENSITIES)[number];

export const TYPE_STEPS = [
	"2xs",
	"xs",
	"sm",
	"md",
	"lg",
	"xl",
	"2xl",
	"3xl",
] as const;
export type TypeStep = (typeof TYPE_STEPS)[number];

/** `--text-<step>` in px for each font-size setting */
export const TYPE_SCALE: Record<FontSize, Record<TypeStep, number>> = {
	small: {
		"2xs": 9,
		xs: 10,
		sm: 11,
		md: 12,
		lg: 13,
		xl: 15,
		"2xl": 17,
		"3xl": 19,
	},
	medium: {
		"2xs": 10,
		xs: 11,
		sm: 12,
		md: 13,
		lg: 14,
		xl: 16,
		"2xl": 18,
		"3xl": 20,
	},
	large: {
		"2xs": 11,
		xs: 12,
		sm: 13,
		md: 14,
		lg: 15,
		xl: 17,
		"2xl": 19,
		"3xl": 21,
	},
};

/** `--radius-<name>` */
export const RADII = {
	sm: "4px",
	md: "6px",
	lg: "10px",
	full: "9999px",
} as const;

/** `--space-<n>`: a 4px grid (plus 2px for hairline gaps) */
export const SPACE = {
	"0-5": "2px",
	"1": "4px",
	"1-5": "6px",
	"2": "8px",
	"3": "12px",
	"4": "16px",
	"5": "20px",
	"6": "24px",
} as const;

export interface DensityLayout {
	/** One tab row (`.tab-item`, live rows, duplicate rows) */
	rowHeight: number;
	/** A session card's sticky header */
	cardHeaderHeight: number;
	/** A navigation item in the left rails */
	navItemHeight: number;
}

export const DENSITY_LAYOUT: Record<Density, DensityLayout> = {
	compact: { rowHeight: 30, cardHeaderHeight: 40, navItemHeight: 30 },
	comfortable: { rowHeight: 36, cardHeaderHeight: 46, navItemHeight: 36 },
};

/** Layout sizes that are the same at every density */
export const FIXED_SIZES = {
	"rail-width": "208px",
	"header-height": "56px",
} as const;

/** Shadows (shared by every palette) */
export const SHADOWS = {
	tooltip: "0 4px 12px rgba(0, 0, 0, 0.2)",
	popover: "0 8px 24px rgba(0, 0, 0, 0.18)",
	menu: "0 4px 16px rgba(0, 0, 0, 0.18)",
	"menu-sm": "0 2px 10px rgba(0, 0, 0, 0.18)",
	toast: "0 6px 20px rgba(0, 0, 0, 0.25)",
	bubble: "0 1px 2px rgba(0, 0, 0, 0.3), 0 2px 6px 2px rgba(0, 0, 0, 0.15)",
	floating:
		"0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.15)",
	"floating-sm": "0 10px 20px rgba(0, 0, 0, 0.2)",
	modal: "0 20px 48px rgba(0, 0, 0, 0.45)",
} as const;

/**
 * The UI font. Japanese names come after the Latin ones so Latin text keeps
 * the system UI face and kana/kanji fall to a Japanese UI face rather than
 * whatever the browser picks.
 */
export const FONT_FAMILY =
	'-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", Meiryo, "Noto Sans JP", sans-serif';

/** Code, keys and counters */
export const FONT_MONO = "ui-monospace, monospace";

/* ------------------------------------------------------------------ */
/* CSS                                                                 */
/* ------------------------------------------------------------------ */

export function exprToCss(e: ColorExpr): string {
	if (typeof e === "object") {
		const [a, p, b] = e.mix;
		return `color-mix(in srgb, ${exprToCss(a)} ${p}%, ${exprToCss(b)})`;
	}
	if ((ROLES as readonly string[]).includes(e)) return `var(--c-${e})`;
	return e;
}

function checkboxMark(stroke: string): string {
	const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' fill='none' stroke='${stroke}' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'><path d='M3.5 8.5l3 3 6-7'/></svg>`;
	return `url("data:image/svg+xml,${svg
		.replaceAll("<", "%3C")
		.replaceAll(">", "%3E")
		.replaceAll("#", "%23")}")`;
}

function block(selector: string, decls: [string, string][]): string {
	return `${selector} {\n${decls.map(([k, v]) => `\t--${k}: ${v};`).join("\n")}\n}\n`;
}

function paletteDecls(p: Palette): [string, string][] {
	const semantic = deriveSemantic(p);
	const out: [string, string][] = [];
	// Roles only matter where a derived token refers to them
	for (const role of ROLES) out.push([`c-${role}`, p.roles[role]]);
	for (const token of COLOR_TOKENS)
		out.push([token, exprToCss(semantic[token])]);
	for (const g of GROUP_COLORS) out.push([`group-${g}`, p.groups[g]]);
	out.push(["group-badge-tint", `${p.groupBadgeTint}%`]);
	out.push(["checkbox-mark", checkboxMark(p.checkboxTick ?? p.onAccent)]);
	return out;
}

/** The complete token stylesheet */
export function generateTokensCss(): string {
	let css =
		"/* Generated from src/theme/themes.ts by src/theme/vitePlugin.ts. Do not edit. */\n\n";

	const shared: [string, string][] = [
		["font-sans", FONT_FAMILY],
		["font-mono", FONT_MONO],
		...Object.entries(FIXED_SIZES),
		...Object.entries(RADII).map(([k, v]): [string, string] => [
			`radius-${k}`,
			v,
		]),
		...Object.entries(SPACE).map(([k, v]): [string, string] => [
			`space-${k}`,
			v,
		]),
		...Object.entries(SHADOWS).map(([k, v]): [string, string] => [
			`shadow-${k}`,
			v,
		]),
	];
	css += block(":root", shared);

	// Type scale: medium is the default, the attribute picks another
	const typeDecls = (size: FontSize): [string, string][] =>
		TYPE_STEPS.map((s) => [`text-${s}`, `${TYPE_SCALE[size][s]}px`]);
	css += block(':root,\n[data-font-size="medium"]', typeDecls("medium"));
	for (const size of FONT_SIZES) {
		if (size !== "medium")
			css += block(`[data-font-size="${size}"]`, typeDecls(size));
	}

	const densityDecls = (d: Density): [string, string][] => [
		["row-h", `${DENSITY_LAYOUT[d].rowHeight}px`],
		["card-header-h", `${DENSITY_LAYOUT[d].cardHeaderHeight}px`],
		["nav-item-h", `${DENSITY_LAYOUT[d].navItemHeight}px`],
	];
	css += block(':root,\n[data-density="compact"]', densityDecls("compact"));
	css += block('[data-density="comfortable"]', densityDecls("comfortable"));

	// Palettes. Before a script runs, <html> has no data-palette: the default
	// dark palette applies, as the plain `data-theme` pair did before.
	// `:root` and `[data-palette]` weigh the same, so the default comes first
	// and any palette set on <html> overrides it.
	const fallback = paletteById(DEFAULT_PALETTE.dark) as Palette;
	css += block(
		`:root,\n[data-palette="${fallback.id}"]`,
		paletteDecls(fallback),
	);
	for (const p of PALETTES) {
		if (p !== fallback)
			css += block(`[data-palette="${p.id}"]`, paletteDecls(p));
	}
	return css;
}
