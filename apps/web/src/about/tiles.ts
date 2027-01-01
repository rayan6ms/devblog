import type { CSSProperties } from "react";

export type TileStyle = CSSProperties & Record<`--${string}`, string>;

export type TileKind = "hatched" | "wireframe" | "dots" | "framed";
export type TileHue = "indigo" | "sky" | "rose";

export type TileZone = {
	id: string;
	visibility: string;
	anchorX: "left" | "right";
	anchorY: "top" | "bottom";
	xRange: readonly [number, number];
	yRange: readonly [number, number];
	sizeRange: readonly [number, number];
	preferredKinds?: readonly TileKind[];
};

export type GeneratedTile = {
	id: string;
	kind: TileKind;
	hue: TileHue;
	visibility: string;
	style: TileStyle;
	surfaceClass: string;
	innerAccentClass: string;
};

export const DEFAULT_ABOUT_SEED = 4242;

export const TILE_ZONES: readonly TileZone[] = [
	{
		id: "header-primary",
		visibility: "block",
		anchorX: "right",
		anchorY: "top",
		xRange: [4, 9],
		yRange: [6.5, 9.5],
		sizeRange: [56, 78],
		preferredKinds: ["hatched", "dots", "wireframe"],
	},
	{
		id: "header-companion",
		visibility: "hidden sm:block",
		anchorX: "right",
		anchorY: "top",
		xRange: [15.5, 22],
		yRange: [11, 17],
		sizeRange: [32, 44],
		preferredKinds: ["framed", "wireframe"],
	},
	{
		id: "upper-left-gutter",
		visibility: "hidden md:block",
		anchorX: "left",
		anchorY: "top",
		xRange: [2.5, 6.5],
		yRange: [26, 35],
		sizeRange: [48, 68],
	},
	{
		id: "upper-right-gutter",
		visibility: "hidden lg:block",
		anchorX: "right",
		anchorY: "top",
		xRange: [3, 8],
		yRange: [28, 36],
		sizeRange: [34, 48],
		preferredKinds: ["framed", "wireframe"],
	},
	{
		id: "mid-right-gutter",
		visibility: "block",
		anchorX: "right",
		anchorY: "top",
		xRange: [2.5, 6],
		yRange: [41, 48],
		sizeRange: [60, 84],
	},
	{
		id: "mid-left-gutter",
		visibility: "block",
		anchorX: "left",
		anchorY: "top",
		xRange: [2.5, 6],
		yRange: [62, 72],
		sizeRange: [40, 56],
	},
	{
		id: "lower-left-gutter",
		visibility: "hidden md:block",
		anchorX: "left",
		anchorY: "bottom",
		xRange: [3.5, 8],
		yRange: [8, 15],
		sizeRange: [58, 80],
	},
	{
		id: "bottom-right-corner",
		visibility: "block",
		anchorX: "right",
		anchorY: "bottom",
		xRange: [4, 9],
		yRange: [5, 11],
		sizeRange: [44, 62],
	},
];

const TILE_HUES: readonly TileHue[] = ["indigo", "sky", "rose"];
const ALL_TILE_KINDS: readonly TileKind[] = ["hatched", "wireframe", "dots", "framed"];

const SURFACE_STYLES: Record<TileKind, Record<TileHue, string>> = {
	hatched: {
		indigo:
			"about-tile--hatched-indigo rounded-2xl border border-indigo-400/28 bg-indigo-400/[0.03]",
		sky: "about-tile--hatched-sky rounded-2xl border border-sky-400/28 bg-sky-400/[0.03]",
		rose: "about-tile--hatched-rose rounded-2xl border border-rose-400/28 bg-rose-400/[0.03]",
	},
	wireframe: {
		indigo: "rounded-xl border border-indigo-300/26 bg-indigo-300/[0.025]",
		sky: "rounded-xl border border-sky-300/26 bg-sky-300/[0.025]",
		rose: "rounded-xl border border-rose-300/26 bg-rose-300/[0.025]",
	},
	dots: {
		indigo: "about-tile--dots-indigo rounded-2xl border border-indigo-400/26 bg-indigo-400/[0.04]",
		sky: "about-tile--dots-sky rounded-2xl border border-sky-400/26 bg-sky-400/[0.045]",
		rose: "about-tile--dots-rose rounded-2xl border border-rose-400/26 bg-rose-400/[0.04]",
	},
	framed: {
		indigo: "rounded-xl border border-indigo-400/28 bg-indigo-400/[0.055]",
		sky: "rounded-xl border border-sky-400/28 bg-sky-400/[0.055]",
		rose: "rounded-xl border border-rose-400/28 bg-rose-400/[0.055]",
	},
};

const INNER_ACCENT_STYLES: Record<TileHue, { border: string; mark: string }> = {
	indigo: { border: "border-indigo-300/16", mark: "bg-indigo-300/50" },
	sky: { border: "border-sky-300/16", mark: "bg-sky-300/50" },
	rose: { border: "border-rose-300/16", mark: "bg-rose-300/50" },
};

export function createSeededRandom(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export function buildAboutTiles(seed: number): GeneratedTile[] {
	const rand = createSeededRandom(seed);
	const between = (min: number, max: number) => min + rand() * (max - min);
	const sign = () => (rand() < 0.5 ? -1 : 1);
	const hueOffset = Math.floor(rand() * TILE_HUES.length);

	return TILE_ZONES.map((zone, index) => {
		const kinds = zone.preferredKinds ?? ALL_TILE_KINDS;
		const kind = kinds[Math.floor(rand() * kinds.length)];
		const hue = TILE_HUES[(index + hueOffset) % TILE_HUES.length];
		const size = Math.round(between(zone.sizeRange[0], zone.sizeRange[1]));
		const x = `${between(zone.xRange[0], zone.xRange[1]).toFixed(1)}%`;
		const y = `${between(zone.yRange[0], zone.yRange[1]).toFixed(1)}%`;
		const rawRotate = between(-16, 16);
		const duration = between(9.5, 15.5);
		const phase = -between(0, duration);
		const dxA = sign() * between(14, 28);
		const dyA = sign() * between(14, 28);
		const dxB = -dxA * between(0.45, 0.95) + sign() * between(4, 10);
		const dyB = -dyA * between(0.45, 0.95) + sign() * between(4, 10);
		const spinA = sign() * between(7, 15);
		const spinB = -spinA * between(0.55, 1.05);
		const baseRotate = Number(rawRotate.toFixed(1));
		const rotA = baseRotate + Number(spinA.toFixed(1));
		const rotB = baseRotate + Number(spinB.toFixed(1));

		const style: TileStyle = {
			[zone.anchorX]: x,
			[zone.anchorY]: y,
			width: `${size}px`,
			height: `${size}px`,
			"--tile-rotate": `${baseRotate.toFixed(1)}deg`,
			"--tile-pos-a": `${dxA.toFixed(1)}px ${dyA.toFixed(1)}px`,
			"--tile-pos-b": `${dxB.toFixed(1)}px ${dyB.toFixed(1)}px`,
			"--tile-rot-a": `${rotA.toFixed(1)}deg`,
			"--tile-rot-b": `${rotB.toFixed(1)}deg`,
			"--tile-duration": `${duration.toFixed(1)}s`,
			"--tile-phase": `${phase.toFixed(1)}s`,
			"--tile-delay": `${(0.04 + index * 0.04).toFixed(2)}s`,
		};

		return {
			id: zone.id,
			kind,
			hue,
			visibility: zone.visibility,
			style,
			surfaceClass: SURFACE_STYLES[kind][hue],
			innerAccentClass:
				kind === "wireframe" ? INNER_ACCENT_STYLES[hue].border : INNER_ACCENT_STYLES[hue].mark,
		};
	});
}
