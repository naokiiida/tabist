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
  (TypeScript then asks for it in the Classic palettes, which pin every
  token), then run `pnpm design-doc`. `tests/theme-contrast.spec.ts` checks
  every palette; `tests/theme.spec.ts` checks the CSS against themes.ts.
- Hover backgrounds: `--bg-surface-hover` on the page or a card,
  `--bg-elevated-hover` on an element whose container is
  `--bg-surface-elevated` (the batch bar, Options buttons): the first sits
  too close to the elevated colour to show there.
- check-tokens does not see named colours (`white`), `oklch()`, `font:`
  shorthands or colours in comments-like backticks; review those by eye.
- Do not set custom properties from scripts. A page only switches attributes
  on `<html>`:
  - `data-theme`: `light` | `dark` (what is shown)
  - `data-palette`: `asagao-light`, `asagao-dark`, `catppuccin-latte`, `catppuccin-frappe`, `catppuccin-macchiato`, `catppuccin-mocha`, `legacy-light`, `legacy-dark`
  - `data-font-size`: `small`, `medium`, `large`
  - `data-density`: `compact`, `comfortable`
- `public/theme-boot.js` sets them from a localStorage cache before the first
  paint; `src/composables/useTheme.ts` then applies the stored settings.
- Px geometry that scripts predict (`src/timeline/layout.ts`) follows
  `DENSITY_LAYOUT`: keep the CSS tokens and that file in step.

## Palettes

| id | name | scheme | default |
|---|---|---|---|
| `asagao-light` | Asagao Light | light | yes |
| `asagao-dark` | Asagao Dark | dark | yes |
| `catppuccin-latte` | Catppuccin Latte | light |  |
| `catppuccin-frappe` | Catppuccin Frappé | dark |  |
| `catppuccin-macchiato` | Catppuccin Macchiato | dark |  |
| `catppuccin-mocha` | Catppuccin Mocha | dark |  |
| `legacy-light` | Classic Light | light |  |
| `legacy-dark` | Classic Dark | dark |  |

### Role colours (`--c-<role>`)

Palettes set these; semantic tokens derive from them.

| role | `asagao-light` | `asagao-dark` | `catppuccin-latte` | `catppuccin-frappe` | `catppuccin-macchiato` | `catppuccin-mocha` | `legacy-light` | `legacy-dark` |
|---|---|---|---|---|---|---|---|---|
| `base` | `#faf8f3` | `#15172a` | `#eff1f5` | `#303446` | `#24273a` | `#1e1e2e` | `#ffffff` | `#0f1218` |
| `mantle` | `#f3efe6` | `#1b1e33` | `#e6e9ef` | `#292c3c` | `#1e2030` | `#181825` | `#f8fafc` | `#151921` |
| `crust` | `#ebe6da` | `#101222` | `#dce0e8` | `#232634` | `#181926` | `#11111b` | `#f1f5f9` | `#12151c` |
| `surface0` | `#e4dfd2` | `#242842` | `#ccd0da` | `#414559` | `#363a4f` | `#313244` | `#e2e8f0` | `#222834` |
| `surface1` | `#d3cdbf` | `#2e3350` | `#bcc0cc` | `#51576d` | `#494d64` | `#45475a` | `#cbd5e1` | `#29303e` |
| `surface2` | `#b7b1a3` | `#434966` | `#acb0be` | `#626880` | `#5b6078` | `#585b70` | `#94a3b8` | `#3b4353` |
| `overlay0` | `#8b8a90` | `#696f8f` | `#9ca0b0` | `#737994` | `#6e738d` | `#6c7086` | `#64748b` | `#848e9f` |
| `overlay1` | `#7a7b86` | `#7b819f` | `#8c8fa1` | `#838ba7` | `#8087a2` | `#7f849c` | `#64748b` | `#8b95a6` |
| `subtext0` | `#5b6275` | `#8a8fa8` | `#6c6f85` | `#a5adce` | `#a5adcb` | `#a6adc8` | `#64748b` | `#848e9f` |
| `subtext1` | `#3b4058` | `#c3c2d4` | `#5c5f77` | `#b5bfe2` | `#b8c0e0` | `#bac2de` | `#334155` | `#cbd5e1` |
| `text` | `#1f2238` | `#edeaf2` | `#4c4f69` | `#c6d0f5` | `#cad3f5` | `#cdd6f4` | `#0f172a` | `#f1f5f9` |
| `accent` | `#4a5cc4` | `#9aa6f2` | `#1e66f5` | `#8caaee` | `#8aadf4` | `#89b4fa` | `#0284c7` | `#38bdf8` |
| `red` | `#b8322b` | `#f08c8c` | `#d20f39` | `#e78284` | `#ed8796` | `#f38ba8` | `#ef4444` | `#f87171` |
| `green` | `#2f7a4b` | `#7fcf9f` | `#40a02b` | `#a6d189` | `#a6da95` | `#a6e3a1` | `#10b981` | `#34d399` |
| `yellow` | `#9a6700` | `#e8c46a` | `#df8e1d` | `#e5c890` | `#eed49f` | `#f9e2af` | `#f59e0b` | `#fbbf24` |

### Semantic colours

Resolved values (alpha as the last hex pair).

| token | `asagao-light` | `asagao-dark` | `catppuccin-latte` | `catppuccin-frappe` | `catppuccin-macchiato` | `catppuccin-mocha` | `legacy-light` | `legacy-dark` |
|---|---|---|---|---|---|---|---|---|
| `--bg-app` | `#faf8f3` | `#15172a` | `#eff1f5` | `#303446` | `#24273a` | `#1e1e2e` | `#ffffff` | `#0f1218` |
| `--bg-sidebar` | `#f3efe6` | `#1b1e33` | `#e6e9ef` | `#292c3c` | `#1e2030` | `#181825` | `#f8fafc` | `#151921` |
| `--bg-surface` | `#faf8f3` | `#15172a` | `#eff1f5` | `#303446` | `#24273a` | `#1e1e2e` | `#ffffff` | `#1a1f29` |
| `--bg-surface-glass` | `#faf8f3e0` | `#15172ae0` | `#eff1f5e0` | `#303446e0` | `#24273ae0` | `#1e1e2ee0` | `#ffffffe0` | `#0f1218d9` |
| `--bg-surface-elevated` | `#f0ede4` | `#242842` | `#dfe2e9` | `#414559` | `#363a4f` | `#313244` | `#f1f5f9` | `#222834` |
| `--bg-surface-hover` | `#eeeae1` | `#282c48` | `#dcdfe6` | `#474c61` | `#3e4257` | `#393a4d` | `#f1f5f9` | `#29303e` |
| `--bg-elevated-hover` | `#e8e4d9` | `#2a2f4a` | `#d3d7df` | `#474b60` | `#41455c` | `#3d3f51` | `#f1f5f9` | `#29303e` |
| `--bg-input` | `#f3efe6` | `#101222` | `#e6e9ef` | `#232634` | `#181926` | `#11111b` | `#f8fafc` | `#12151c` |
| `--bg-active-pill` | `#4a5cc41f` | `#9aa6f224` | `#1e66f51f` | `#8caaee24` | `#8aadf424` | `#89b4fa24` | `#0284c71a` | `#38bdf81f` |
| `--bg-session-focus` | `#1f22380a` | `#edeaf20f` | `#4c4f690a` | `#c6d0f50f` | `#cad3f50f` | `#cdd6f40f` | `#0f172a0a` | `#94a3b812` |
| `--border-color` | `#e8e4d9` | `#242842` | `#d3d7df` | `#414559` | `#363a4f` | `#313244` | `#e2e8f0` | `#262c38` |
| `--border-subtle` | `#efece3` | `#1d2036` | `#dee1e8` | `#393d50` | `#2d3145` | `#282839` | `#edf2f7` | `#1e2430` |
| `--border-hover` | `#d3cdbf` | `#434966` | `#bcc0cc` | `#626880` | `#5b6078` | `#585b70` | `#cbd5e1` | `#3b4353` |
| `--text-primary` | `#1f2238` | `#edeaf2` | `#4c4f69` | `#c6d0f5` | `#cad3f5` | `#cdd6f4` | `#0f172a` | `#f1f5f9` |
| `--text-secondary` | `#3b4058` | `#c3c2d4` | `#5c5f77` | `#b5bfe2` | `#b8c0e0` | `#bac2de` | `#334155` | `#cbd5e1` |
| `--text-muted` | `#5b6275` | `#9b9eb5` | `#5c5f77` | `#b3bde0` | `#adb5d3` | `#a6adc8` | `#64748b` | `#848e9f` |
| `--accent` | `#4a5cc4` | `#9aa6f2` | `#1e66f5` | `#8caaee` | `#8aadf4` | `#89b4fa` | `#0284c7` | `#38bdf8` |
| `--accent-hover` | `#4453af` | `#a6b0f2` | `#2563e0` | `#95b0ef` | `#94b3f4` | `#93b9f9` | `#0369a1` | `#0ea5e9` |
| `--accent-text` | `#4453af` | `#b3baf2` | `#3759a8` | `#b2c3f3` | `#9db8f4` | `#9dbef8` | `#0369a1` | `#7dd3fc` |
| `--accent-strong` | `#4150a8` | `#5b6ad6` | `#2761d9` | `#8caaee` | `#8aadf4` | `#89b4fa` | `#0369a1` | `#0369a1` |
| `--on-accent` | `#ffffff` | `#ffffff` | `#eff1f5` | `#232634` | `#181926` | `#11111b` | `#ffffff` | `#ffffff` |
| `--on-mark` | `#faf8f3` | `#edeaf2` | `#eff1f5` | `#c6d0f5` | `#cad3f5` | `#cdd6f4` | `#ffffff` | `#ffffff` |
| `--tooltip-bg` | `#1f2238` | `#242842` | `#4c4f69` | `#414559` | `#363a4f` | `#313244` | `#0f172a` | `#2d3442` |
| `--tooltip-fg` | `#faf8f3` | `#edeaf2` | `#eff1f5` | `#c6d0f5` | `#cad3f5` | `#cdd6f4` | `#f8fafc` | `#f1f5f9` |
| `--tooltip-accent` | `#c5c9e5` | `#c4c8f2` | `#b0c7f5` | `#a9bdf2` | `#aac0f5` | `#abc5f7` | `#7dd3fc` | `#7dd3fc` |
| `--tooltip-hover` | `#5b627540` | `#8a8fa840` | `#6c6f8540` | `#a5adce40` | `#a5adcb40` | `#a6adc840` | `#7f7f7f33` | `#7f7f7f33` |
| `--danger` | `#b8322b` | `#f08c8c` | `#d20f39` | `#e78284` | `#ed8796` | `#f38ba8` | `#ef4444` | `#f87171` |
| `--danger-bg` | `#b8322b1a` | `#f08c8c24` | `#d20f391a` | `#e7828424` | `#ed879624` | `#f38ba824` | `#ef444414` | `#f871711f` |
| `--danger-hover` | `#b8322b` | `#f08c8c` | `#d20f39` | `#e78284` | `#ed8796` | `#f38ba8` | `#f87171` | `#f87171` |
| `--danger-hover-bg` | `#b8322b1a` | `#f08c8c1a` | `#d20f391a` | `#e782841a` | `#ed87961a` | `#f38ba81a` | `#f871711a` | `#f871711a` |
| `--success` | `#2f7a4b` | `#7fcf9f` | `#438c3b` | `#a6d189` | `#a6da95` | `#a6e3a1` | `#10b981` | `#34d399` |
| `--warning` | `#9a6700` | `#e8c46a` | `#a4753b` | `#e5c890` | `#eed49f` | `#f9e2af` | `#f59e0b` | `#fbbf24` |
| `--star` | `#9a6700` | `#e8c46a` | `#a4753b` | `#e5c890` | `#eed49f` | `#f9e2af` | `#b45309` | `#fbbf24` |
| `--nightly` | `#7032b8` | `#c5a3f5` | `#582d98` | `#c9b0eb` | `#c7b2f6` | `#ccb7f6` | `#a78bfa` | `#a78bfa` |
| `--action-sleep` | `#7032b8` | `#c5a3f5` | `#582d98` | `#c9b0eb` | `#c7b2f6` | `#ccb7f6` | `#c084fc` | `#c084fc` |
| `--action-discard` | `#2f7a4b` | `#7fcf9f` | `#40a02b` | `#a6d189` | `#a6da95` | `#a6e3a1` | `#34d399` | `#34d399` |
| `--match-highlight` | `#9a670059` | `#e8c46a59` | `#df8e1d59` | `#e5c89059` | `#eed49f59` | `#f9e2af59` | `#fbbf2459` | `#fbbf2459` |
| `--swatch-outline` | `#ebe6da4d` | `#1012224d` | `#dce0e84d` | `#2326344d` | `#1819264d` | `#11111b4d` | `#00000033` | `#00000033` |
| `--scrim` | `#000000a6` | `#000000a6` | `#000000a6` | `#000000a6` | `#000000a6` | `#000000a6` | `#000000a6` | `#000000a6` |
| `--checkbox-border` | `#7a7b86` | `#7b819f` | `#6c6f85` | `#838ba7` | `#8087a2` | `#7f849c` | `#64748b` | `#8b95a6` |
| `--checkbox-checked` | `#4a5cc4` | `#9aa6f2` | `#1e66f5` | `#8caaee` | `#8aadf4` | `#89b4fa` | `#0369a1` | `#38bdf8` |
| `--scrollbar-thumb` | `#e4dfd2` | `#2e3350` | `#ccd0da` | `#51576d` | `#494d64` | `#45475a` | `#cbd5e1` | `#2d3442` |
| `--scrollbar-track` | `#f3efe6` | `#15172a` | `#e6e9ef` | `#303446` | `#24273a` | `#1e1e2e` | `#f8fafc` | `#0f1218` |
| `--focus-ring` | `#4a5cc466` | `#9aa6f266` | `#1e66f566` | `#8caaee66` | `#8aadf466` | `#89b4fa66` | `#0284c759` | `#38bdf866` |

### Tab-group colours (`--group-<color>`)

| color | `asagao-light` | `asagao-dark` | `catppuccin-latte` | `catppuccin-frappe` | `catppuccin-macchiato` | `catppuccin-mocha` | `legacy-light` | `legacy-dark` |
|---|---|---|---|---|---|---|---|---|
| `grey` | `#55596b` | `#a3a8bd` | `#525366` | `#b1b9dc` | `#b2bada` | `#b4bbd7` | `#475569` | `#94a3b8` |
| `blue` | `#3349b0` | `#8fa3f5` | `#1e469b` | `#a0b7f0` | `#a0baf4` | `#a1c0f8` | `#0369a1` | `#38bdf8` |
| `red` | `#b02a2a` | `#f28b8b` | `#811634` | `#db9dac` | `#e1a2b7` | `#e6a5c3` | `#b91c1c` | `#f87171` |
| `yellow` | `#8a5200` | `#ebc46b` | `#885c25` | `#dacbb3` | `#e1d4bd` | `#eadec7` | `#92400e` | `#fbbf24` |
| `green` | `#1f6b45` | `#7fd3a3` | `#31662c` | `#b1d1af` | `#b3d8b7` | `#b4debe` | `#046c4e` | `#34d399` |
| `pink` | `#b0306e` | `#f29bc8` | `#8e4e84` | `#e4c0ea` | `#e6c5eb` | `#e7c9ec` | `#be185d` | `#f472b6` |
| `purple` | `#7032b8` | `#c5a3f5` | `#582d98` | `#c9b0eb` | `#c7b2f6` | `#ccb7f6` | `#7e22ce` | `#c084fc` |
| `cyan` | `#14606f` | `#7fd0de` | `#1f6578` | `#9cc6e5` | `#98c9ea` | `#93ccef` | `#155e75` | `#22d3ee` |
| `orange` | `#9a3d12` | `#f2a77a` | `#99451b` | `#e1b0a2` | `#e6b8a8` | `#eabfad` | `#9a3412` | `#fb923c` |
| badge tint (`--group-badge-tint`) | 10% | 15% | 10% | 10% | 10% | 10% | 10% | 15% |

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
| `--radius-xs` | 2px |
| `--radius-sm` | 4px |
| `--radius-md` | 6px |
| `--radius-lg` | 10px |
| `--radius-full` | 9999px |
| `--space-0-5` | 2px |
| `--space-1` | 4px |
| `--space-1-5` | 6px |
| `--space-2` | 8px |
| `--space-3` | 12px |
| `--space-4` | 16px |
| `--space-5` | 20px |
| `--space-6` | 24px |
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

## Credits

- Catppuccin Latte: [Catppuccin](https://github.com/catppuccin/palette) v1.8.0 colours, MIT License, © 2021 Catppuccin
- Catppuccin Frappé: [Catppuccin](https://github.com/catppuccin/palette) v1.8.0 colours, MIT License, © 2021 Catppuccin
- Catppuccin Macchiato: [Catppuccin](https://github.com/catppuccin/palette) v1.8.0 colours, MIT License, © 2021 Catppuccin
- Catppuccin Mocha: [Catppuccin](https://github.com/catppuccin/palette) v1.8.0 colours, MIT License, © 2021 Catppuccin
