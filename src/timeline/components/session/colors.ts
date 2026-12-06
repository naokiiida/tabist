import type { TabGroupColor } from "../../../types/session";

/**
 * Swatch colours of the session colour picker. They match the dark
 * theme's `--group-*` tokens; the light theme's differ, so switching the
 * picker to the tokens is a visible change (roadmap F12).
 */
export const COLOR_HEX_MAP: Readonly<Record<TabGroupColor, string>> = {
	blue: "#38bdf8",
	green: "#34d399",
	yellow: "#fbbf24",
	red: "#f87171",
	purple: "#c084fc",
	orange: "#fb923c",
	cyan: "#22d3ee",
	pink: "#f472b6",
	grey: "#94a3b8",
};
