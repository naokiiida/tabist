/**
 * The appearance settings' value sets and defaults, apart from the palettes
 * so that code which only needs these (Settings defaults, the service
 * worker through it) does not bundle every palette.
 */

export type Scheme = "light" | "dark";

/** A palette id from src/theme/themes.ts (checked there) */
export type PaletteId = string;

export const DEFAULT_PALETTE: Record<Scheme, PaletteId> = {
	light: "asagao-light",
	dark: "asagao-dark",
};

export const FONT_SIZES = ["small", "medium", "large"] as const;
export type FontSize = (typeof FONT_SIZES)[number];

export const DENSITIES = ["compact", "comfortable"] as const;
export type Density = (typeof DENSITIES)[number];

/** localStorage key of the appearance cache: useTheme.ts writes it, the
 * generated /theme-boot.js (bootScript.ts) reads it before the first paint */
export const BOOT_KEY = "tabist:appearance";
