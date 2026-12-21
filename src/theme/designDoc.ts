import { type Rgba, resolveExpr, resolveToken } from "./contrast";
import {
	COLOR_TOKENS,
	DEFAULT_PALETTE,
	DENSITIES,
	DENSITY_LAYOUT,
	FIXED_SIZES,
	FONT_FAMILY,
	FONT_MONO,
	FONT_SIZES,
	GROUP_COLORS,
	PALETTES,
	RADII,
	ROLES,
	SHADOWS,
	SPACE,
	TYPE_SCALE,
	TYPE_STEPS,
} from "./themes";

function hex(c: Rgba): string {
	const h = (v: number) => Math.round(v).toString(16).padStart(2, "0");
	const a = c.a < 1 ? h(c.a * 255) : "";
	return `\`#${h(c.r)}${h(c.g)}${h(c.b)}${a}\``;
}

function table(head: string[], rows: string[][]): string {
	return [
		`| ${head.join(" | ")} |`,
		`|${head.map(() => "---").join("|")}|`,
		...rows.map((r) => `| ${r.join(" | ")} |`),
	].join("\n");
}

/** docs/DESIGN.md, generated from src/theme/themes.ts */
export function generateDesignDoc(): string {
	const ids = PALETTES.map((p) => `\`${p.id}\``);
	const credits = PALETTES.filter((p) => p.credit).map(
		(p) => `- ${p.name}: ${p.credit}`,
	);
	const out = [
		"# Tabist design tokens",
		"",
		"<!-- Generated from src/theme/themes.ts. Do not edit: run `pnpm design-doc`. -->",
		"",
		"Every colour, font size, radius, spacing step and shadow a surface uses is a",
		"CSS custom property generated from `src/theme/themes.ts`",
		"(`virtual:tabist-tokens.css`, imported by each surface entry).",
		"",
		"## Rules",
		"",
		"- Use the tokens below. `pnpm lint` runs `scripts/check-tokens.sh`, which fails",
		"  on a hex / `rgb()` / `hsl()` colour or a `font-size` in px outside `src/theme/`.",
		"- Derive states with `color-mix()` from tokens, e.g.",
		"  `color-mix(in srgb, var(--accent) 10%, transparent)`, instead of a new colour.",
		"- New colour: add it to `COLOR_TOKENS` and `deriveSemantic()` in themes.ts",
		"  (TypeScript then asks for it in the Classic palettes, which pin every",
		"  token), then run `pnpm design-doc`. `tests/theme-contrast.spec.ts` checks",
		"  every palette; `tests/theme.spec.ts` checks the CSS against themes.ts.",
		"- Hover backgrounds: `--bg-surface-hover` on the page or a card,",
		"  `--bg-elevated-hover` on an element whose container is",
		"  `--bg-surface-elevated` (the batch bar, Options buttons): the first sits",
		"  too close to the elevated colour to show there.",
		"- check-tokens does not see named colours (`white`), `oklch()`, `font:`",
		"  shorthands or colours in comments-like backticks; review those by eye.",
		"- Do not set custom properties from scripts. A page only switches attributes",
		"  on `<html>`:",
		"  - `data-theme`: `light` | `dark` (what is shown)",
		`  - \`data-palette\`: ${ids.join(", ")}`,
		`  - \`data-font-size\`: ${FONT_SIZES.map((s) => `\`${s}\``).join(", ")}`,
		`  - \`data-density\`: ${DENSITIES.map((s) => `\`${s}\``).join(", ")}`,
		"- `public/theme-boot.js` sets them from a localStorage cache before the first",
		"  paint; `src/composables/useTheme.ts` then applies the stored settings.",
		"- Px geometry that scripts predict (`src/timeline/layout.ts`) follows",
		"  `DENSITY_LAYOUT`: keep the CSS tokens and that file in step.",
		"",
		"## Palettes",
		"",
		table(
			["id", "name", "scheme", "default"],
			PALETTES.map((p) => [
				`\`${p.id}\``,
				p.name,
				p.scheme,
				DEFAULT_PALETTE[p.scheme] === p.id ? "yes" : "",
			]),
		),
		"",
		"### Role colours (`--c-<role>`)",
		"",
		"Palettes set these; semantic tokens derive from them.",
		"",
		table(
			["role", ...ids],
			ROLES.map((r) => [
				`\`${r}\``,
				...PALETTES.map((p) => `\`${p.roles[r]}\``),
			]),
		),
		"",
		"### Semantic colours",
		"",
		"Resolved values (alpha as the last hex pair).",
		"",
		table(
			["token", ...ids],
			COLOR_TOKENS.map((t) => [
				`\`--${t}\``,
				...PALETTES.map((p) => hex(resolveToken(p, t))),
			]),
		),
		"",
		"### Tab-group colours (`--group-<color>`)",
		"",
		table(
			["color", ...ids],
			[
				...GROUP_COLORS.map((g) => [
					`\`${g}\``,
					...PALETTES.map((p) => hex(resolveExpr(p, p.groups[g]))),
				]),
				[
					"badge tint (`--group-badge-tint`)",
					...PALETTES.map((p) => `${p.groupBadgeTint}%`),
				],
			],
		),
		"",
		"## Type",
		"",
		`- \`--font-sans\`: ${FONT_FAMILY}`,
		`- \`--font-mono\`: ${FONT_MONO}`,
		"",
		table(
			["token", ...FONT_SIZES],
			TYPE_STEPS.map((s) => [
				`\`--text-${s}\``,
				...FONT_SIZES.map((f) => `${TYPE_SCALE[f][s]}px`),
			]),
		),
		"",
		"## Radius, spacing, layout",
		"",
		table(
			["token", "value"],
			[
				...Object.entries(RADII).map(([k, v]) => [`\`--radius-${k}\``, v]),
				...SPACE.map(([k, v]) => [`\`--space-${k}\``, v]),
				...Object.entries(FIXED_SIZES).map(([k, v]) => [`\`--${k}\``, v]),
			],
		),
		"",
		table(
			["token", ...DENSITIES],
			[
				[
					"`--row-h`",
					...DENSITIES.map((d) => `${DENSITY_LAYOUT[d].rowHeight}px`),
				],
				[
					"`--card-header-h`",
					...DENSITIES.map((d) => `${DENSITY_LAYOUT[d].cardHeaderHeight}px`),
				],
				[
					"`--nav-item-h`",
					...DENSITIES.map((d) => `${DENSITY_LAYOUT[d].navItemHeight}px`),
				],
			],
		),
		"",
		"## Shadows",
		"",
		table(
			["token", "value"],
			Object.entries(SHADOWS).map(([k, v]) => [
				`\`--shadow-${k}\``,
				`\`${v}\``,
			]),
		),
		"",
	];
	if (credits.length > 0) out.push("## Credits", "", ...credits, "");
	return out.join("\n");
}
