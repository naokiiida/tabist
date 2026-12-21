# Tabist design tokens

<!-- Generated from src/theme/themes.ts. Do not edit: run `pnpm design-doc`. -->

Every colour, font size, radius, spacing step and shadow a surface uses is a
CSS custom property generated from `src/theme/themes.ts`
(`virtual:tabist-tokens.css`, imported by each surface entry).

## Rules

- Use the tokens below. `pnpm lint` runs `scripts/check-tokens.sh`, which fails
  on a hex / `rgb()` / `hsl()` colour or a `font-size` in px outside `src/theme/`.
- Derive states with `color-mix()` from tokens, e.g.
  `color-mix(in srgb, var(--accent) 10%, transparent)`, instead of a new colour.
- New colour: add it to `COLOR_TOKENS` and `deriveSemantic()` in themes.ts
  (TypeScript then asks for it in every palette that pins its tokens), then
  run `pnpm design-doc`. `tests/theme-contrast.spec.ts` checks every palette.
- Do not set custom properties from scripts. A page only switches attributes
  on `<html>`:
  - `data-theme`: `light` | `dark` (what is shown)
  - `data-palette`: `legacy-light`, `legacy-dark`
  - `data-font-size`: `small`, `medium`, `large`
  - `data-density`: `compact`, `comfortable`
- `public/theme-boot.js` sets them from a localStorage cache before the first
  paint; `src/composables/useTheme.ts` then applies the stored settings.
- Px geometry that scripts predict (`src/timeline/layout.ts`) follows
  `DENSITY_LAYOUT`: keep the CSS tokens and that file in step.

## Palettes

| id | name | scheme | default |
|---|---|---|---|
| `legacy-light` | Classic Light | light | yes |
| `legacy-dark` | Classic Dark | dark | yes |

### Role colours (`--c-<role>`)

Palettes set these; semantic tokens derive from them.

| role | `legacy-light` | `legacy-dark` |
|---|---|---|
| `base` | `#ffffff` | `#0f1218` |
| `mantle` | `#f8fafc` | `#151921` |
| `crust` | `#f1f5f9` | `#12151c` |
| `surface0` | `#e2e8f0` | `#222834` |
| `surface1` | `#cbd5e1` | `#29303e` |
| `surface2` | `#94a3b8` | `#3b4353` |
| `overlay0` | `#64748b` | `#848e9f` |
| `overlay1` | `#64748b` | `#8b95a6` |
| `subtext0` | `#64748b` | `#848e9f` |
| `subtext1` | `#334155` | `#cbd5e1` |
| `text` | `#0f172a` | `#f1f5f9` |
| `accent` | `#0284c7` | `#38bdf8` |
| `red` | `#ef4444` | `#f87171` |
| `green` | `#10b981` | `#34d399` |
| `yellow` | `#f59e0b` | `#fbbf24` |

### Semantic colours

Resolved values (alpha as the last hex pair).

| token | `legacy-light` | `legacy-dark` |
|---|---|---|
| `--bg-app` | `#ffffff` | `#0f1218` |
| `--bg-sidebar` | `#f8fafc` | `#151921` |
| `--bg-surface` | `#ffffff` | `#1a1f29` |
| `--bg-surface-glass` | `#ffffffe0` | `#0f1218d9` |
| `--bg-surface-elevated` | `#f1f5f9` | `#222834` |
| `--bg-surface-hover` | `#f1f5f9` | `#29303e` |
| `--bg-input` | `#f8fafc` | `#12151c` |
| `--bg-active-pill` | `#0284c71a` | `#38bdf81f` |
| `--bg-session-focus` | `#0f172a0a` | `#94a3b812` |
| `--border-color` | `#e2e8f0` | `#262c38` |
| `--border-subtle` | `#edf2f7` | `#1e2430` |
| `--border-hover` | `#cbd5e1` | `#3b4353` |
| `--text-primary` | `#0f172a` | `#f1f5f9` |
| `--text-secondary` | `#334155` | `#cbd5e1` |
| `--text-muted` | `#64748b` | `#848e9f` |
| `--accent` | `#0284c7` | `#38bdf8` |
| `--accent-hover` | `#0369a1` | `#0ea5e9` |
| `--accent-text` | `#0369a1` | `#7dd3fc` |
| `--accent-strong` | `#0369a1` | `#0369a1` |
| `--on-accent` | `#ffffff` | `#ffffff` |
| `--tooltip-bg` | `#0f172a` | `#2d3442` |
| `--tooltip-fg` | `#f8fafc` | `#f1f5f9` |
| `--tooltip-accent` | `#7dd3fc` | `#7dd3fc` |
| `--tooltip-hover` | `#7f7f7f33` | `#7f7f7f33` |
| `--danger` | `#ef4444` | `#f87171` |
| `--danger-bg` | `#ef444414` | `#f871711f` |
| `--danger-hover` | `#f87171` | `#f87171` |
| `--danger-hover-bg` | `#f871711a` | `#f871711a` |
| `--success` | `#10b981` | `#34d399` |
| `--warning` | `#f59e0b` | `#fbbf24` |
| `--star` | `#b45309` | `#fbbf24` |
| `--nightly` | `#a78bfa` | `#a78bfa` |
| `--action-sleep` | `#c084fc` | `#c084fc` |
| `--action-discard` | `#34d399` | `#34d399` |
| `--match-highlight` | `#fbbf2459` | `#fbbf2459` |
| `--swatch-outline` | `#00000033` | `#00000033` |
| `--scrim` | `#000000a6` | `#000000a6` |
| `--checkbox-border` | `#64748b` | `#8b95a6` |
| `--checkbox-checked` | `#0369a1` | `#38bdf8` |
| `--scrollbar-thumb` | `#cbd5e1` | `#2d3442` |
| `--scrollbar-track` | `#f8fafc` | `#0f1218` |
| `--focus-ring` | `#0284c759` | `#38bdf866` |

### Tab-group colours (`--group-<color>`)

| color | `legacy-light` | `legacy-dark` |
|---|---|---|
| `grey` | `#475569` | `#94a3b8` |
| `blue` | `#0369a1` | `#38bdf8` |
| `red` | `#b91c1c` | `#f87171` |
| `yellow` | `#92400e` | `#fbbf24` |
| `green` | `#046c4e` | `#34d399` |
| `pink` | `#be185d` | `#f472b6` |
| `purple` | `#7e22ce` | `#c084fc` |
| `cyan` | `#155e75` | `#22d3ee` |
| `orange` | `#9a3412` | `#fb923c` |
| badge tint (`--group-badge-tint`) | 10% | 15% |

## Type

- `--font-sans`: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic UI", Meiryo, "Noto Sans JP", sans-serif
- `--font-mono`: ui-monospace, monospace

| token | small | medium | large |
|---|---|---|---|
| `--text-2xs` | 9px | 10px | 11px |
| `--text-xs` | 10px | 11px | 12px |
| `--text-sm` | 11px | 12px | 13px |
| `--text-md` | 12px | 13px | 14px |
| `--text-lg` | 13px | 14px | 15px |
| `--text-xl` | 15px | 16px | 17px |
| `--text-2xl` | 17px | 18px | 19px |
| `--text-3xl` | 19px | 20px | 21px |

## Radius, spacing, layout

| token | value |
|---|---|
| `--radius-sm` | 4px |
| `--radius-md` | 6px |
| `--radius-lg` | 10px |
| `--radius-full` | 9999px |
| `--space-1` | 4px |
| `--space-2` | 8px |
| `--space-3` | 12px |
| `--space-4` | 16px |
| `--space-5` | 20px |
| `--space-6` | 24px |
| `--space-0-5` | 2px |
| `--space-1-5` | 6px |
| `--rail-width` | 208px |
| `--header-height` | 56px |

| token | compact | comfortable |
|---|---|---|
| `--row-h` | 30px | 36px |
| `--card-header-h` | 40px | 46px |
| `--nav-item-h` | 30px | 36px |

## Shadows

| token | value |
|---|---|
| `--shadow-tooltip` | `0 4px 12px rgba(0, 0, 0, 0.2)` |
| `--shadow-popover` | `0 8px 24px rgba(0, 0, 0, 0.18)` |
| `--shadow-menu` | `0 4px 16px rgba(0, 0, 0, 0.18)` |
| `--shadow-menu-sm` | `0 2px 10px rgba(0, 0, 0, 0.18)` |
| `--shadow-toast` | `0 6px 20px rgba(0, 0, 0, 0.25)` |
| `--shadow-bubble` | `0 1px 2px rgba(0, 0, 0, 0.3), 0 2px 6px 2px rgba(0, 0, 0, 0.15)` |
| `--shadow-floating` | `0 10px 25px -5px rgba(0, 0, 0, 0.2), 0 8px 10px -6px rgba(0, 0, 0, 0.15)` |
| `--shadow-floating-sm` | `0 10px 20px rgba(0, 0, 0, 0.2)` |
| `--shadow-modal` | `0 20px 48px rgba(0, 0, 0, 0.45)` |
