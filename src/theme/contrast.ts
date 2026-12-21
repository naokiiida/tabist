import {
	type ColorExpr,
	type ColorToken,
	deriveSemantic,
	type Palette,
	ROLES,
	type Role,
} from "./themes";

/** sRGB channels 0–255 and alpha 0–1 */
export interface Rgba {
	r: number;
	g: number;
	b: number;
	a: number;
}

function parseLiteral(s: string): Rgba {
	if (s === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
	const hex = /^#([0-9a-f]{3,8})$/i.exec(s)?.[1];
	if (hex) {
		const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
		const n = (i: number) => Number.parseInt(full.slice(i, i + 2), 16);
		return { r: n(0), g: n(2), b: n(4), a: full.length === 8 ? n(6) / 255 : 1 };
	}
	const rgba = /^rgba?\(([^)]+)\)$/.exec(s)?.[1];
	if (rgba) {
		const [r, g, b, a = 1] = rgba.split(",").map((v) => Number(v.trim()));
		return { r, g, b, a };
	}
	throw new Error(`Unknown colour literal: ${s}`);
}

/** `color-mix(in srgb, a p%, b)`: premultiplied, as CSS Color 5 defines it */
function mixRgba(x: Rgba, p: number, y: Rgba): Rgba {
	const w = p / 100;
	const a = x.a * w + y.a * (1 - w);
	if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
	const ch = (k: "r" | "g" | "b") =>
		(x[k] * x.a * w + y[k] * y.a * (1 - w)) / a;
	return { r: ch("r"), g: ch("g"), b: ch("b"), a };
}

export function resolveExpr(p: Palette, e: ColorExpr): Rgba {
	if (typeof e === "object") {
		const [x, pct, y] = e.mix;
		return mixRgba(resolveExpr(p, x), pct, resolveExpr(p, y));
	}
	if ((ROLES as readonly string[]).includes(e)) {
		return parseLiteral(p.roles[e as Role]);
	}
	return parseLiteral(e);
}

/** A semantic token's colour as the page computes it */
export function resolveToken(p: Palette, token: ColorToken): Rgba {
	return resolveExpr(p, deriveSemantic(p)[token]);
}

/** `fg` painted over an opaque `bg` */
export function over(fg: Rgba, bg: Rgba): Rgba {
	const a = fg.a;
	return {
		r: fg.r * a + bg.r * (1 - a),
		g: fg.g * a + bg.g * (1 - a),
		b: fg.b * a + bg.b * (1 - a),
		a: 1,
	};
}

function luminance(c: Rgba): number {
	const lin = (v: number) => {
		const s = v / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

/** WCAG 2 contrast ratio of two opaque colours */
export function contrast(x: Rgba, y: Rgba): number {
	const [hi, lo] = [luminance(x), luminance(y)].sort((a, b) => b - a);
	return (hi + 0.05) / (lo + 0.05);
}
