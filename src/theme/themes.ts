/**
 * Tabist design tokens: the one place colours, type, radii and spacing are
 * defined. `src/theme/vitePlugin.ts` turns this file into the CSS every
 * surface loads (`virtual:tabist-tokens.css`), `tests/theme-contrast.spec.ts`
 * checks every palette's contrast, and `src/theme/designDoc.ts` writes
 * docs/DESIGN.md from it (`pnpm design-doc`). At run time a page only switches attributes on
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

import {
	DEFAULT_PALETTE,
	DENSITIES,
	type Density,
	FONT_SIZES,
	type FontSize,
	type Scheme,
} from "./defaults";

export {
	DEFAULT_PALETTE,
	DENSITIES,
	type Density,
	FONT_SIZES,
	type FontSize,
	type PaletteId,
	type Scheme,
} from "./defaults";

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
	"bg-elevated-hover",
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
	"on-mark",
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
	groups: Record<GroupColor, ColorExpr>;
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
		"bg-surface-hover": dark
			? mix("surface1", 40, "surface0")
			: mix("surface0", 55, "base"),
		// Hover on an elevated surface (menus, the batch bar): one step past
		// bg-surface-elevated, which bg-surface-hover sits too close to
		"bg-elevated-hover": dark
			? mix("surface1", 60, "surface0")
			: mix("surface0", 80, "base"),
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
		"accent-hover": mix("accent", 85, "text"),
		// Accent-coloured text, also on the active pill's accent tint
		"accent-text": mix("accent", dark ? 70 : 85, "text"),
		// A fill under on-accent text: darker in light palettes, the accent
		// itself in dark ones (their on-accent is dark; a palette with white
		// on-accent overrides this, as Asagao Dark does)
		"accent-strong": dark ? "accent" : mix("accent", 80, "text"),
		"on-accent": p.onAccent,
		// The star inside the asagao mark: paper-light on any background, as
		// in the logo (the page colour in light palettes, the text in dark)
		"on-mark": dark ? "text" : "base",
		"tooltip-bg": dark ? "surface0" : "text",
		"tooltip-fg": dark ? "text" : "base",
		"tooltip-accent": mix("accent", dark ? 50 : 30, dark ? "text" : "base"),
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

/** Every semantic token, so adding one to COLOR_TOKENS is a type error here */
const pinAll = (tokens: Record<ColorToken, ColorExpr>) => tokens;

/**
 * "Classic": the colours Tabist shipped with up to v0.16 (Tailwind sky / slate), kept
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
	overrides: pinAll({
		"bg-app": "#0f1218",
		"bg-sidebar": "#151921",
		"bg-surface": "#1a1f29",
		"bg-surface-glass": "rgba(15, 18, 24, 0.85)",
		"bg-surface-elevated": "#222834",
		"bg-surface-hover": "#29303e",
		"bg-elevated-hover": "#29303e",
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
		"on-mark": "#ffffff",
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
	}),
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
	overrides: pinAll({
		"bg-app": "#ffffff",
		"bg-sidebar": "#f8fafc",
		"bg-surface": "#ffffff",
		"bg-surface-glass": "rgba(255, 255, 255, 0.88)",
		"bg-surface-elevated": "#f1f5f9",
		"bg-surface-hover": "#f1f5f9",
		"bg-elevated-hover": "#f1f5f9",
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
		"on-mark": "#ffffff",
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
	}),
};

/**
 * 朝顔 (Asagao, morning glory): the Tabist mark's indigo on paper (light) and
 * on night ink (dark). The default palettes.
 */
export const asagaoLight: Palette = {
	id: "asagao-light",
	name: "Asagao Light",
	scheme: "light",
	roles: {
		base: "#faf8f3",
		mantle: "#f3efe6",
		crust: "#ebe6da",
		surface0: "#e4dfd2",
		surface1: "#d3cdbf",
		surface2: "#b7b1a3",
		overlay0: "#8b8a90",
		overlay1: "#7a7b86",
		subtext0: "#5b6275",
		subtext1: "#3b4058",
		text: "#1f2238",
		accent: "#4a5cc4",
		red: "#b8322b",
		green: "#2f7a4b",
		yellow: "#9a6700",
	},
	groups: {
		grey: "#55596b",
		blue: "#3349b0",
		red: "#b02a2a",
		yellow: "#8a5200",
		green: "#1f6b45",
		pink: "#b0306e",
		purple: "#7032b8",
		cyan: "#14606f",
		orange: "#9a3d12",
	},
	groupBadgeTint: 10,
	onAccent: "#ffffff",
};

export const asagaoDark: Palette = {
	id: "asagao-dark",
	name: "Asagao Dark",
	scheme: "dark",
	roles: {
		base: "#15172a",
		mantle: "#1b1e33",
		crust: "#101222",
		surface0: "#242842",
		surface1: "#2e3350",
		surface2: "#434966",
		overlay0: "#696f8f",
		overlay1: "#7b819f",
		subtext0: "#8a8fa8",
		subtext1: "#c3c2d4",
		text: "#edeaf2",
		accent: "#9aa6f2",
		red: "#f08c8c",
		green: "#7fcf9f",
		yellow: "#e8c46a",
	},
	groups: {
		grey: "#a3a8bd",
		blue: "#8fa3f5",
		red: "#f28b8b",
		yellow: "#ebc46b",
		green: "#7fd3a3",
		pink: "#f29bc8",
		purple: "#c5a3f5",
		cyan: "#7fd0de",
		orange: "#f2a77a",
	},
	groupBadgeTint: 15,
	// Filled buttons are a deep indigo with white text, as in the light
	// palette; the pale accent stays for text, rings and the checkbox fill
	onAccent: "#ffffff",
	checkboxTick: "#15172a",
	overrides: {
		"accent-strong": "#5b6ad6",
		// #8a8fa8 itself falls short of 4.5:1 on hovered rows
		"text-muted": mix("subtext0", 70, "subtext1"),
	},
};

/*
 * Catppuccin (https://github.com/catppuccin/palette v1.8.0), MIT License,
 * Copyright (c) 2021 Catppuccin. Values copied from its palette.json.
 */
const ctpLatteColors = {
	rosewater: "#dc8a78",
	flamingo: "#dd7878",
	pink: "#ea76cb",
	mauve: "#8839ef",
	red: "#d20f39",
	maroon: "#e64553",
	peach: "#fe640b",
	yellow: "#df8e1d",
	green: "#40a02b",
	teal: "#179299",
	sky: "#04a5e5",
	sapphire: "#209fb5",
	blue: "#1e66f5",
	lavender: "#7287fd",
	text: "#4c4f69",
	subtext1: "#5c5f77",
	subtext0: "#6c6f85",
	overlay2: "#7c7f93",
	overlay1: "#8c8fa1",
	overlay0: "#9ca0b0",
	surface2: "#acb0be",
	surface1: "#bcc0cc",
	surface0: "#ccd0da",
	base: "#eff1f5",
	mantle: "#e6e9ef",
	crust: "#dce0e8",
} as const;

const ctpFrappeColors = {
	rosewater: "#f2d5cf",
	flamingo: "#eebebe",
	pink: "#f4b8e4",
	mauve: "#ca9ee6",
	red: "#e78284",
	maroon: "#ea999c",
	peach: "#ef9f76",
	yellow: "#e5c890",
	green: "#a6d189",
	teal: "#81c8be",
	sky: "#99d1db",
	sapphire: "#85c1dc",
	blue: "#8caaee",
	lavender: "#babbf1",
	text: "#c6d0f5",
	subtext1: "#b5bfe2",
	subtext0: "#a5adce",
	overlay2: "#949cbb",
	overlay1: "#838ba7",
	overlay0: "#737994",
	surface2: "#626880",
	surface1: "#51576d",
	surface0: "#414559",
	base: "#303446",
	mantle: "#292c3c",
	crust: "#232634",
} as const;

const ctpMacchiatoColors = {
	rosewater: "#f4dbd6",
	flamingo: "#f0c6c6",
	pink: "#f5bde6",
	mauve: "#c6a0f6",
	red: "#ed8796",
	maroon: "#ee99a0",
	peach: "#f5a97f",
	yellow: "#eed49f",
	green: "#a6da95",
	teal: "#8bd5ca",
	sky: "#91d7e3",
	sapphire: "#7dc4e4",
	blue: "#8aadf4",
	lavender: "#b7bdf8",
	text: "#cad3f5",
	subtext1: "#b8c0e0",
	subtext0: "#a5adcb",
	overlay2: "#939ab7",
	overlay1: "#8087a2",
	overlay0: "#6e738d",
	surface2: "#5b6078",
	surface1: "#494d64",
	surface0: "#363a4f",
	base: "#24273a",
	mantle: "#1e2030",
	crust: "#181926",
} as const;

const ctpMochaColors = {
	rosewater: "#f5e0dc",
	flamingo: "#f2cdcd",
	pink: "#f5c2e7",
	mauve: "#cba6f7",
	red: "#f38ba8",
	maroon: "#eba0ac",
	peach: "#fab387",
	yellow: "#f9e2af",
	green: "#a6e3a1",
	teal: "#94e2d5",
	sky: "#89dceb",
	sapphire: "#74c7ec",
	blue: "#89b4fa",
	lavender: "#b4befe",
	text: "#cdd6f4",
	subtext1: "#bac2de",
	subtext0: "#a6adc8",
	overlay2: "#9399b2",
	overlay1: "#7f849c",
	overlay0: "#6c7086",
	surface2: "#585b70",
	surface1: "#45475a",
	surface0: "#313244",
	base: "#1e1e2e",
	mantle: "#181825",
	crust: "#11111b",
} as const;

type CatppuccinColors = {
	[K in keyof typeof ctpMochaColors]: `#${string}`;
};

const CATPPUCCIN_CREDIT =
	"[Catppuccin](https://github.com/catppuccin/palette) v1.8.0 colours, MIT License, © 2021 Catppuccin";

function catppuccin(
	id: string,
	name: string,
	scheme: Scheme,
	c: CatppuccinColors,
	overrides?: Palette["overrides"],
): Palette {
	const light = scheme === "light";
	// Catppuccin's accents are pastel: as badge text on their tint they need
	// pulling toward the text colour (darker in Latte, lighter in the rest)
	// (Latte's own text is mid-grey, so it darkens toward Mocha's base)
	const g = (x: `#${string}`): ColorExpr =>
		light ? mix(x, 55, ctpMochaColors.base) : mix(x, 65, c.text);
	return {
		id,
		name,
		scheme,
		roles: {
			base: c.base,
			mantle: c.mantle,
			crust: c.crust,
			surface0: c.surface0,
			surface1: c.surface1,
			surface2: c.surface2,
			overlay0: c.overlay0,
			overlay1: c.overlay1,
			subtext0: c.subtext0,
			subtext1: c.subtext1,
			text: c.text,
			accent: c.blue,
			red: c.red,
			green: c.green,
			yellow: c.yellow,
		},
		groups: {
			grey: g(light ? c.overlay2 : c.subtext0),
			blue: g(c.blue),
			red: g(c.red),
			yellow: g(c.yellow),
			green: g(c.green),
			pink: g(c.pink),
			purple: g(c.mauve),
			cyan: g(c.sapphire),
			orange: g(c.peach),
		},
		groupBadgeTint: 10,
		onAccent: light ? c.base : c.crust,
		overrides,
		credit: CATPPUCCIN_CREDIT,
	};
}

// Latte is a low-contrast palette: muted text, accents and marks are taken
// a step toward its text colour to reach 4.5:1 (text) and 3:1 (marks)
export const catppuccinLatte = catppuccin(
	"catppuccin-latte",
	"Catppuccin Latte",
	"light",
	ctpLatteColors,
	{
		"text-muted": "subtext1",
		"accent-text": mix("accent", 45, "text"),
		"checkbox-border": "subtext0",
		success: mix("green", 75, "text"),
		warning: mix("yellow", 60, "text"),
		star: mix("yellow", 60, "text"),
	},
);
export const catppuccinFrappe = catppuccin(
	"catppuccin-frappe",
	"Catppuccin Frappé",
	"dark",
	ctpFrappeColors,
	{
		// Frappé's surfaces are the lightest of the dark flavours: muted text
		// leans towards subtext1 to stay readable on them
		"text-muted": mix("subtext0", 10, "subtext1"),
		"accent-text": mix("accent", 35, "text"),
		// One step darker than the other flavours, so accent text keeps 4.8:1
		"bg-elevated-hover": mix("surface1", 35, "surface0"),
	},
);
export const catppuccinMacchiato = catppuccin(
	"catppuccin-macchiato",
	"Catppuccin Macchiato",
	"dark",
	ctpMacchiatoColors,
	{ "text-muted": mix("subtext0", 60, "subtext1") },
);
export const catppuccinMocha = catppuccin(
	"catppuccin-mocha",
	"Catppuccin Mocha",
	"dark",
	ctpMochaColors,
);

/** Every palette, in picker order */
export const PALETTES = [
	asagaoLight,
	asagaoDark,
	catppuccinLatte,
	catppuccinFrappe,
	catppuccinMacchiato,
	catppuccinMocha,
	legacyLight,
	legacyDark,
] as const satisfies readonly Palette[];

export function paletteById(id: string | undefined): Palette | undefined {
	return PALETTES.find((p) => p.id === id);
}

export function palettesFor(scheme: Scheme): Palette[] {
	return PALETTES.filter((p) => p.scheme === scheme);
}

/* ------------------------------------------------------------------ */
/* Type, radius, spacing and density                                   */
/* ------------------------------------------------------------------ */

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
	xs: "2px",
	sm: "4px",
	md: "6px",
	lg: "10px",
	full: "9999px",
} as const;

/**
 * `--space-<n>`: a 4px grid (plus 2px and 6px for tight gaps). Pairs, not an
 * object: integer-like keys would be reordered ahead of "0-5".
 */
export const SPACE: readonly (readonly [string, string])[] = [
	["0-5", "2px"],
	["1", "4px"],
	["1-5", "6px"],
	["2", "8px"],
	["3", "12px"],
	["4", "16px"],
	["5", "20px"],
	["6", "24px"],
];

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

/**
 * Small uppercase section labels ("PINNED", "TODAY", menu group titles).
 * In Latin script the capitals and the tracking mark them as headings;
 * Japanese has no capitals, and spaced kana only read as gappy, so pages in
 * Japanese (`<html lang="ja">`) mark them with weight, a step darker ink and
 * a slightly larger size instead. Components use
 * `font-size: calc(var(--text-…) * var(--caps-scale))`,
 * `font-weight: var(--caps-weight)`, `letter-spacing: var(--caps-tracking)`
 * and `color: var(--caps-color)` (or `--caps-strong-color` where the label
 * is already in secondary ink).
 */
export const CAPS_LABEL = {
	default: {
		"caps-tracking": "0.05em",
		"caps-scale": "1",
		"caps-weight": "600",
		"caps-color": "var(--text-muted)",
		"caps-strong-color": "var(--text-secondary)",
	},
	ja: {
		"caps-tracking": "0",
		"caps-scale": "1.1",
		"caps-weight": "700",
		"caps-color": "var(--text-secondary)",
		"caps-strong-color": "var(--text-primary)",
	},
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

/** A rule of custom properties; a name starting with "=" is a plain property */
function block(selector: string, decls: [string, string][]): string {
	const lines = decls.map(([k, v]) =>
		k.startsWith("=") ? `\t${k.slice(1)}: ${v};` : `\t--${k}: ${v};`,
	);
	return `${selector} {\n${lines.join("\n")}\n}\n`;
}

function paletteDecls(p: Palette): [string, string][] {
	const semantic = deriveSemantic(p);
	// Native controls (select, date and time inputs) follow the palette
	const out: [string, string][] = [["=color-scheme", p.scheme]];
	// Roles only matter where a derived token refers to them
	for (const role of ROLES) out.push([`c-${role}`, p.roles[role]]);
	for (const token of COLOR_TOKENS)
		out.push([token, exprToCss(semantic[token])]);
	for (const g of GROUP_COLORS) {
		out.push([`group-${g}`, exprToCss(p.groups[g])]);
	}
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
		...SPACE.map(([k, v]): [string, string] => [`space-${k}`, v]),
		...Object.entries(SHADOWS).map(([k, v]): [string, string] => [
			`shadow-${k}`,
			v,
		]),
	];
	css += block(":root", shared);
	// Default under :where() so the ja block wins whatever the order
	css += block(":where(:root)", Object.entries(CAPS_LABEL.default));
	css += block(":root:lang(ja)", Object.entries(CAPS_LABEL.ja));

	// Type scale: medium is the default, the attribute picks another
	const typeDecls = (size: FontSize): [string, string][] =>
		TYPE_STEPS.map((s) => [`text-${s}`, `${TYPE_SCALE[size][s]}px`]);
	// Defaults sit in :where() (no specificity), so an attribute on <html>
	// always wins whatever the order of the rules
	css += block(":where(:root)", typeDecls("medium"));
	for (const size of FONT_SIZES) {
		css += block(`[data-font-size="${size}"]`, typeDecls(size));
	}

	const densityDecls = (d: Density): [string, string][] => [
		["row-h", `${DENSITY_LAYOUT[d].rowHeight}px`],
		["card-header-h", `${DENSITY_LAYOUT[d].cardHeaderHeight}px`],
		["nav-item-h", `${DENSITY_LAYOUT[d].navItemHeight}px`],
	];
	css += block(":where(:root)", densityDecls("compact"));
	for (const d of DENSITIES) {
		css += block(`[data-density="${d}"]`, densityDecls(d));
	}

	// Palettes. Without a known data-palette (no script yet, or an id this
	// build does not have) the default palette of data-theme applies, dark
	// when that is unset too.
	const fallback = (scheme: Scheme) =>
		paletteDecls(paletteById(DEFAULT_PALETTE[scheme]) as Palette);
	css += block(":where(:root)", fallback("dark"));
	css += block(':where(:root[data-theme="light"])', fallback("light"));
	for (const p of PALETTES) {
		css += block(`[data-palette="${p.id}"]`, paletteDecls(p));
	}
	return css;
}
