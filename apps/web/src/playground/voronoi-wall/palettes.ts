export type PaletteId = "seaGlass" | "kiln" | "glacier" | "onyx" | "solstice";
export type VoronoiStyle = "glass" | "cells" | "ridges" | "wire";

export interface RGB {
	r: number;
	g: number;
	b: number;
}

export interface VoronoiPalette {
	id: PaletteId;
	label: string;
	shortLabel: string;
	/** Deep architectural background / interstitial grout color */
	grout: RGB;
	groutHex: string;
	/** 4 ordered color stops spanning the spatial gradient field */
	stops: [RGB, RGB, RGB, RGB];
	/** Specular rim & glint accent color */
	highlight: RGB;
	/** Wire / Delaunay accent color */
	wireAccent: RGB;
}

function hex(h: string): RGB {
	const v = h.replace("#", "");
	return {
		r: parseInt(v.slice(0, 2), 16),
		g: parseInt(v.slice(2, 4), 16),
		b: parseInt(v.slice(4, 6), 16),
	};
}

export function lerpRGB(a: RGB, b: RGB, t: number): RGB {
	const k = Math.max(0, Math.min(1, t));
	return {
		r: a.r + (b.r - a.r) * k,
		g: a.g + (b.g - a.g) * k,
		b: a.b + (b.b - a.b) * k,
	};
}

export function rgb(c: RGB): string {
	return `rgb(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)})`;
}

export function rgba(c: RGB, a: number): string {
	return `rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${a.toFixed(3)})`;
}

export const VORONOI_PALETTES: VoronoiPalette[] = [
	{
		id: "seaGlass",
		label: "Sea Glass",
		shortLabel: "Sea Glass",
		grout: hex("#08161e"),
		groutHex: "#08161e",
		stops: [
			hex("#0f2c3a"),
			hex("#1d5a66"),
			hex("#559b99"),
			hex("#c4e3dc"),
		],
		highlight: hex("#e8faf6"),
		wireAccent: hex("#7cd4cc"),
	},
	{
		id: "kiln",
		label: "Kiln Clay",
		shortLabel: "Kiln",
		grout: hex("#140d0b"),
		groutHex: "#140d0b",
		stops: [
			hex("#2b1916"),
			hex("#783226"),
			hex("#c4693d"),
			hex("#edd0ae"),
		],
		highlight: hex("#fff0d9"),
		wireAccent: hex("#e3955f"),
	},
	{
		id: "glacier",
		label: "Glacier",
		shortLabel: "Glacier",
		grout: hex("#09101d"),
		groutHex: "#09101d",
		stops: [
			hex("#12213b"),
			hex("#2c4c73"),
			hex("#6993bd"),
			hex("#d4e5f5"),
		],
		highlight: hex("#f2f8ff"),
		wireAccent: hex("#8fc2f2"),
	},
	{
		id: "onyx",
		label: "Onyx & Gold",
		shortLabel: "Onyx",
		grout: hex("#0a0b0f"),
		groutHex: "#0a0b0f",
		stops: [
			hex("#161820"),
			hex("#2b2e3b"),
			hex("#755c39"),
			hex("#dbbc7e"),
		],
		highlight: hex("#fff3d1"),
		wireAccent: hex("#dfc082"),
	},
	{
		id: "solstice",
		label: "Solstice",
		shortLabel: "Solstice",
		grout: hex("#110b19"),
		groutHex: "#110b19",
		stops: [
			hex("#221533"),
			hex("#632b4f"),
			hex("#b35a66"),
			hex("#f0b584"),
		],
		highlight: hex("#ffe6cc"),
		wireAccent: hex("#e88c82"),
	},
];

export function getPalette(id: PaletteId): VoronoiPalette {
	return VORONOI_PALETTES.find((p) => p.id === id) ?? VORONOI_PALETTES[0];
}

/**
 * Sample a smooth multi-stop spatial color at t in [0, 1].
 */
export function samplePaletteGradient(palette: VoronoiPalette, t: number): RGB {
	const clamped = Math.max(0, Math.min(1, t));
	const scaled = clamped * 3;
	const idx = Math.min(2, Math.floor(scaled));
	const frac = scaled - idx;
	return lerpRGB(palette.stops[idx], palette.stops[idx + 1], frac);
}
