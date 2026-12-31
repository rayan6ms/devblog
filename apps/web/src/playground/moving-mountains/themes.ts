export type TimeMood = "cycle" | "dawn" | "day" | "sunset" | "night";
export type WeatherMode = "clear" | "mist" | "snow";
export type SpeedPreset = 0.5 | 1 | 2;

export interface RGB {
	r: number;
	g: number;
	b: number;
}

export interface MountainTheme {
	id: Exclude<TimeMood, "cycle">;
	label: string;
	skyTop: RGB;
	skyMid: RGB;
	skyHorizon: RGB;
	sunColor: RGB;
	sunGlow: RGB;
	moonColor: RGB;
	cloudBase: RGB;
	cloudLit: RGB;
	mistColor: RGB;
	mistAlpha: number;
	snowLit: RGB;
	snowShadow: RGB;
	/** 6 ridge colors from farthest (0) to closest foreground (5) */
	ridgeTops: [RGB, RGB, RGB, RGB, RGB, RGB];
	ridgeBottoms: [RGB, RGB, RGB, RGB, RGB, RGB];
	/** Faceted shadow & sunlit tint multipliers */
	ridgeLit: RGB;
	ridgeLitStrength: number;
	ridgeShadow: RGB;
	ridgeShadowStrength: number;
	waterTop: RGB;
	waterBottom: RGB;
	waterHighlight: RGB;
	starAlpha: number;
	auroraAlpha: number;
	birdAlpha: number;
	fireflyAlpha: number;
	/** Sun vertical elevation (0 = horizon, 1 = high sky, <0 = below horizon) */
	sunElevation: number;
	sunAzimuth: number;
	moonElevation: number;
	moonAzimuth: number;
}

function hex(h: string): RGB {
	const v = h.replace("#", "");
	return {
		r: parseInt(v.slice(0, 2), 16),
		g: parseInt(v.slice(2, 4), 16),
		b: parseInt(v.slice(4, 6), 16),
	};
}

export function lerp(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

export function lerpRGB(a: RGB, b: RGB, t: number): RGB {
	return {
		r: a.r + (b.r - a.r) * t,
		g: a.g + (b.g - a.g) * t,
		b: a.b + (b.b - a.b) * t,
	};
}

export function rgba(c: RGB, a = 1): string {
	return `rgba(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)}, ${a.toFixed(3)})`;
}

export function rgb(c: RGB): string {
	return `rgb(${Math.round(c.r)}, ${Math.round(c.g)}, ${Math.round(c.b)})`;
}

export const STATIC_THEMES: Record<Exclude<TimeMood, "cycle">, MountainTheme> = {
	sunset: {
		id: "sunset",
		label: "Firewatch",
		skyTop: hex("#231433"),
		skyMid: hex("#872d44"),
		skyHorizon: hex("#f59956"),
		sunColor: hex("#fff1c9"),
		sunGlow: hex("#ff9e4a"),
		moonColor: hex("#d9e6ff"),
		cloudBase: hex("#722b44"),
		cloudLit: hex("#ffbc75"),
		mistColor: hex("#f59e66"),
		mistAlpha: 0.34,
		snowLit: hex("#ffd7a8"),
		snowShadow: hex("#995262"),
		ridgeTops: [
			hex("#c76a61"),
			hex("#9e4454"),
			hex("#732d48"),
			hex("#4d1f3c"),
			hex("#2c142d"),
			hex("#150b1c"),
		],
		ridgeBottoms: [
			hex("#d9856a"),
			hex("#b35a5d"),
			hex("#853c52"),
			hex("#592744"),
			hex("#341836"),
			hex("#100816"),
		],
		ridgeLit: hex("#ffc078"),
		ridgeLitStrength: 0.34,
		ridgeShadow: hex("#1a0a1f"),
		ridgeShadowStrength: 0.32,
		waterTop: hex("#3b1c36"),
		waterBottom: hex("#120917"),
		waterHighlight: hex("#ffb56b"),
		starAlpha: 0.14,
		auroraAlpha: 0.0,
		birdAlpha: 0.85,
		fireflyAlpha: 0.35,
		sunElevation: 0.31,
		sunAzimuth: 0.64,
		moonElevation: -0.25,
		moonAzimuth: 0.2,
	},
	night: {
		id: "night",
		label: "Moonlit",
		skyTop: hex("#070d1c"),
		skyMid: hex("#10203b"),
		skyHorizon: hex("#1f3d59"),
		sunColor: hex("#ffd9a0"),
		sunGlow: hex("#ff8844"),
		moonColor: hex("#edf5ff"),
		cloudBase: hex("#0e1c33"),
		cloudLit: hex("#3c6082"),
		mistColor: hex("#6ca6c9"),
		mistAlpha: 0.22,
		snowLit: hex("#bfd9f2"),
		snowShadow: hex("#2c4666"),
		ridgeTops: [
			hex("#2c4a69"),
			hex("#213954"),
			hex("#182b42"),
			hex("#111f32"),
			hex("#0a1422"),
			hex("#050a13"),
		],
		ridgeBottoms: [
			hex("#35597a"),
			hex("#284563"),
			hex("#1e344f"),
			hex("#14243a"),
			hex("#0c1829"),
			hex("#040810"),
		],
		ridgeLit: hex("#99c8f0"),
		ridgeLitStrength: 0.26,
		ridgeShadow: hex("#040812"),
		ridgeShadowStrength: 0.42,
		waterTop: hex("#0d1c2e"),
		waterBottom: hex("#040912"),
		waterHighlight: hex("#a6d4fa"),
		starAlpha: 1.0,
		auroraAlpha: 0.82,
		birdAlpha: 0.0,
		fireflyAlpha: 0.85,
		sunElevation: -0.35,
		sunAzimuth: 0.85,
		moonElevation: 0.68,
		moonAzimuth: 0.72,
	},
	dawn: {
		id: "dawn",
		label: "Alpine Dawn",
		skyTop: hex("#273259"),
		skyMid: hex("#81648c"),
		skyHorizon: hex("#f7bfa0"),
		sunColor: hex("#fff4d9"),
		sunGlow: hex("#ffb591"),
		moonColor: hex("#dde9ff"),
		cloudBase: hex("#6f5c82"),
		cloudLit: hex("#ffd6bc"),
		mistColor: hex("#f2c7bd"),
		mistAlpha: 0.36,
		snowLit: hex("#ffe7db"),
		snowShadow: hex("#7c7299"),
		ridgeTops: [
			hex("#857da3"),
			hex("#66628a"),
			hex("#4c4c73"),
			hex("#363a5c"),
			hex("#222942"),
			hex("#121829"),
		],
		ridgeBottoms: [
			hex("#a895ad"),
			hex("#84789c"),
			hex("#625e85"),
			hex("#44476b"),
			hex("#2a324f"),
			hex("#0d1221"),
		],
		ridgeLit: hex("#ffd2ba"),
		ridgeLitStrength: 0.3,
		ridgeShadow: hex("#171933"),
		ridgeShadowStrength: 0.28,
		waterTop: hex("#313454"),
		waterBottom: hex("#111629"),
		waterHighlight: hex("#ffd0b3"),
		starAlpha: 0.22,
		auroraAlpha: 0.0,
		birdAlpha: 0.9,
		fireflyAlpha: 0.15,
		sunElevation: 0.29,
		sunAzimuth: 0.32,
		moonElevation: -0.18,
		moonAzimuth: 0.82,
	},
	day: {
		id: "day",
		label: "Sunlit Mist",
		skyTop: hex("#336ba3"),
		skyMid: hex("#7ab0d4"),
		skyHorizon: hex("#e1f0ec"),
		sunColor: hex("#fffdf2"),
		sunGlow: hex("#ffeec2"),
		moonColor: hex("#e8f2ff"),
		cloudBase: hex("#b7d2e3"),
		cloudLit: hex("#ffffff"),
		mistColor: hex("#e4f2f0"),
		mistAlpha: 0.38,
		snowLit: hex("#ffffff"),
		snowShadow: hex("#8cb0c9"),
		ridgeTops: [
			hex("#82a9c4"),
			hex("#648ead"),
			hex("#4a7391"),
			hex("#345a73"),
			hex("#214052"),
			hex("#132836"),
		],
		ridgeBottoms: [
			hex("#abc9db"),
			hex("#88aec7"),
			hex("#6890ab"),
			hex("#4a728c"),
			hex("#2c5063"),
			hex("#0f212e"),
		],
		ridgeLit: hex("#fff8e0"),
		ridgeLitStrength: 0.28,
		ridgeShadow: hex("#183247"),
		ridgeShadowStrength: 0.26,
		waterTop: hex("#37617d"),
		waterBottom: hex("#142b3b"),
		waterHighlight: hex("#f0faff"),
		starAlpha: 0.0,
		auroraAlpha: 0.0,
		birdAlpha: 0.78,
		fireflyAlpha: 0.0,
		sunElevation: 0.72,
		sunAzimuth: 0.44,
		moonElevation: -0.35,
		moonAzimuth: 0.15,
	},
};

const CYCLE_ORDER: Exclude<TimeMood, "cycle">[] = [
	"sunset",
	"night",
	"dawn",
	"day",
];

function smoothstep(t: number): number {
	return t * t * (3 - 2 * t);
}

export function interpolateTheme(
	a: MountainTheme,
	b: MountainTheme,
	rawT: number,
): MountainTheme {
	const t = smoothstep(Math.max(0, Math.min(1, rawT)));
	return {
		id: t < 0.5 ? a.id : b.id,
		label: t < 0.5 ? a.label : b.label,
		skyTop: lerpRGB(a.skyTop, b.skyTop, t),
		skyMid: lerpRGB(a.skyMid, b.skyMid, t),
		skyHorizon: lerpRGB(a.skyHorizon, b.skyHorizon, t),
		sunColor: lerpRGB(a.sunColor, b.sunColor, t),
		sunGlow: lerpRGB(a.sunGlow, b.sunGlow, t),
		moonColor: lerpRGB(a.moonColor, b.moonColor, t),
		cloudBase: lerpRGB(a.cloudBase, b.cloudBase, t),
		cloudLit: lerpRGB(a.cloudLit, b.cloudLit, t),
		mistColor: lerpRGB(a.mistColor, b.mistColor, t),
		mistAlpha: lerp(a.mistAlpha, b.mistAlpha, t),
		snowLit: lerpRGB(a.snowLit, b.snowLit, t),
		snowShadow: lerpRGB(a.snowShadow, b.snowShadow, t),
		ridgeTops: [
			lerpRGB(a.ridgeTops[0], b.ridgeTops[0], t),
			lerpRGB(a.ridgeTops[1], b.ridgeTops[1], t),
			lerpRGB(a.ridgeTops[2], b.ridgeTops[2], t),
			lerpRGB(a.ridgeTops[3], b.ridgeTops[3], t),
			lerpRGB(a.ridgeTops[4], b.ridgeTops[4], t),
			lerpRGB(a.ridgeTops[5], b.ridgeTops[5], t),
		],
		ridgeBottoms: [
			lerpRGB(a.ridgeBottoms[0], b.ridgeBottoms[0], t),
			lerpRGB(a.ridgeBottoms[1], b.ridgeBottoms[1], t),
			lerpRGB(a.ridgeBottoms[2], b.ridgeBottoms[2], t),
			lerpRGB(a.ridgeBottoms[3], b.ridgeBottoms[3], t),
			lerpRGB(a.ridgeBottoms[4], b.ridgeBottoms[4], t),
			lerpRGB(a.ridgeBottoms[5], b.ridgeBottoms[5], t),
		],
		ridgeLit: lerpRGB(a.ridgeLit, b.ridgeLit, t),
		ridgeLitStrength: lerp(a.ridgeLitStrength, b.ridgeLitStrength, t),
		ridgeShadow: lerpRGB(a.ridgeShadow, b.ridgeShadow, t),
		ridgeShadowStrength: lerp(a.ridgeShadowStrength, b.ridgeShadowStrength, t),
		waterTop: lerpRGB(a.waterTop, b.waterTop, t),
		waterBottom: lerpRGB(a.waterBottom, b.waterBottom, t),
		waterHighlight: lerpRGB(a.waterHighlight, b.waterHighlight, t),
		starAlpha: lerp(a.starAlpha, b.starAlpha, t),
		auroraAlpha: lerp(a.auroraAlpha, b.auroraAlpha, t),
		birdAlpha: lerp(a.birdAlpha, b.birdAlpha, t),
		fireflyAlpha: lerp(a.fireflyAlpha, b.fireflyAlpha, t),
		sunElevation: lerp(a.sunElevation, b.sunElevation, t),
		sunAzimuth: lerp(a.sunAzimuth, b.sunAzimuth, t),
		moonElevation: lerp(a.moonElevation, b.moonElevation, t),
		moonAzimuth: lerp(a.moonAzimuth, b.moonAzimuth, t),
	};
}

/**
 * Resolve the current theme for a given mood and continuous cycle phase [0, 4).
 * Phase 0 = Firewatch Sunset, 1 = Moonlit Night, 2 = Alpine Dawn, 3 = Sunlit Mist.
 */
export function resolveTheme(mood: TimeMood, cyclePhase: number): MountainTheme {
	if (mood !== "cycle") {
		return STATIC_THEMES[mood];
	}
	const wrapped = ((cyclePhase % 4) + 4) % 4;
	const idxA = Math.floor(wrapped) % 4;
	const idxB = (idxA + 1) % 4;
	const frac = wrapped - Math.floor(wrapped);
	// Hold each mood gracefully for 35% of its slot, then glide smoothly across 65%
	const blendT = frac < 0.35 ? 0 : (frac - 0.35) / 0.65;
	return interpolateTheme(
		STATIC_THEMES[CYCLE_ORDER[idxA]],
		STATIC_THEMES[CYCLE_ORDER[idxB]],
		blendT,
	);
}
