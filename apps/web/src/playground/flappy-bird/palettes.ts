import type { BirdSkinId, TimeOfDayName } from "./types";

type Rgb = [number, number, number];

export type SkyPalette = {
	name: TimeOfDayName;
	skyStops: [string, string, string, string];
	horizonHaze: string;
	celestialCore: string;
	celestialEdge: string;
	celestialHalo: string;
	cloudRim: string;
	cloudTop: string;
	cloudMid: string;
	cloudShadow: string;
	distantRange: string;
	farMountain: string;
	farMountainLit: string;
	midHill: string;
	midHillHighlight: string;
	nearFoliage: string;
	nearFoliageHighlight: string;
	landmarkSilhouette: string;
	windowGlowAlpha: number;
	starAlpha: number;
	fireflyAlpha: number;
	moonFactor: number; // 0 = sun, 1 = moon
	pipeTintAlpha: number;
	pipeTintColor: string;
	grassTop: string;
	grassStripeA: string;
	grassStripeB: string;
	grassOutline: string;
	soilTop: string;
	soilMid: string;
	soilDeep: string;
	soilRidge: string;
	soilPebble: string;
	soilPebbleShadow: string;
};

export type BirdSkinPalette = {
	id: BirdSkinId;
	label: string;
	swatch: string;
	bodyTop: string;
	bodyMid: string;
	bodyShade: string;
	belly: string;
	wingTop: string;
	wingShade: string;
	tail: string;
	cheek: string;
	beakTop: string;
	beakBottom: string;
	outline: string;
	featherColors: [string, string];
};

export const BIRD_SKINS: Record<BirdSkinId, BirdSkinPalette> = {
	gold: {
		id: "gold",
		label: "Sunfinch",
		swatch: "#f59e0b",
		bodyTop: "#ffe566",
		bodyMid: "#f59e0b",
		bodyShade: "#d97706",
		belly: "#fff7d6",
		wingTop: "#fff5c8",
		wingShade: "#e3b149",
		tail: "#d97706",
		cheek: "rgba(244, 114, 92, 0.44)",
		beakTop: "#fb7c24",
		beakBottom: "#dc4c18",
		outline: "#2c180b",
		featherColors: ["#fde68a", "#fffbeb"],
	},
	azure: {
		id: "azure",
		label: "Skyjay",
		swatch: "#38bdf8",
		bodyTop: "#7dd3fc",
		bodyMid: "#0ea5e9",
		bodyShade: "#0369a1",
		belly: "#f0f9ff",
		wingTop: "#e0f2fe",
		wingShade: "#7cb9dc",
		tail: "#0369a1",
		cheek: "rgba(251, 146, 156, 0.42)",
		beakTop: "#fb923c",
		beakBottom: "#ea580c",
		outline: "#0f2238",
		featherColors: ["#bae6fd", "#f0f9ff"],
	},
	crimson: {
		id: "crimson",
		label: "Cardinal",
		swatch: "#e11d48",
		bodyTop: "#fb7185",
		bodyMid: "#e11d48",
		bodyShade: "#9f1239",
		belly: "#ffe4e6",
		wingTop: "#fda4af",
		wingShade: "#be123c",
		tail: "#881337",
		cheek: "rgba(253, 186, 116, 0.46)",
		beakTop: "#f59e0b",
		beakBottom: "#d97706",
		outline: "#311014",
		featherColors: ["#fb7185", "#ffe4e6"],
	},
};

export const BIRD_SKIN_LIST: BirdSkinPalette[] = [
	BIRD_SKINS.gold,
	BIRD_SKINS.azure,
	BIRD_SKINS.crimson,
];

export const SKY_KEYFRAMES: SkyPalette[] = [
	// 0: Crisp Morning — vibrant, inviting, fresh daylight
	{
		name: "Morning",
		skyStops: ["#3478d1", "#61b0ee", "#b6e3f7", "#f7ead0"],
		horizonHaze: "#fff6e3",
		celestialCore: "#ffffff",
		celestialEdge: "#fff3c4",
		celestialHalo: "#fff8eb",
		cloudRim: "#ffffff",
		cloudTop: "#ffffff",
		cloudMid: "#f3f8fc",
		cloudShadow: "#c9dfef",
		distantRange: "#9ec2de",
		farMountain: "#7aa5cb",
		farMountainLit: "#93bcdd",
		midHill: "#5ca078",
		midHillHighlight: "#7bc093",
		nearFoliage: "#3d7c58",
		nearFoliageHighlight: "#579e72",
		landmarkSilhouette: "#4c8369",
		windowGlowAlpha: 0,
		starAlpha: 0,
		fireflyAlpha: 0,
		moonFactor: 0,
		pipeTintAlpha: 0,
		pipeTintColor: "#0f172a",
		grassTop: "#a7e85f",
		grassStripeA: "#68c042",
		grassStripeB: "#4ea334",
		grassOutline: "#22461d",
		soilTop: "#dfb66e",
		soilMid: "#ca9c54",
		soilDeep: "#ab7e3e",
		soilRidge: "#ba8b46",
		soilPebble: "#b98944",
		soilPebbleShadow: "#8d642b",
	},
	// 1: High Noon — crisp coastal summer azure
	{
		name: "Midday",
		skyStops: ["#1f6dc4", "#4ba4ec", "#a3def9", "#e3f5fc"],
		horizonHaze: "#f2fbff",
		celestialCore: "#ffffff",
		celestialEdge: "#fff7cc",
		celestialHalo: "#f8fbff",
		cloudRim: "#ffffff",
		cloudTop: "#ffffff",
		cloudMid: "#f2f8fd",
		cloudShadow: "#c0d9ee",
		distantRange: "#8fbce0",
		farMountain: "#6a9bc7",
		farMountainLit: "#86b4dc",
		midHill: "#4b9a6c",
		midHillHighlight: "#69b987",
		nearFoliage: "#32734e",
		nearFoliageHighlight: "#4a9468",
		landmarkSilhouette: "#3d7a5b",
		windowGlowAlpha: 0,
		starAlpha: 0,
		fireflyAlpha: 0,
		moonFactor: 0,
		pipeTintAlpha: 0,
		pipeTintColor: "#0f172a",
		grassTop: "#9de456",
		grassStripeA: "#5eb93b",
		grassStripeB: "#45992d",
		grassOutline: "#1e411a",
		soilTop: "#dcb268",
		soilMid: "#c4944c",
		soilDeep: "#a67838",
		soilRidge: "#b58540",
		soilPebble: "#b2833f",
		soilPebbleShadow: "#865f29",
	},
	// 2: Golden Hour — warm amber sunlight & honey horizon
	{
		name: "Golden Hour",
		skyStops: ["#2d528b", "#6e88b0", "#e49f6c", "#ffd68a"],
		horizonHaze: "#ffe6b0",
		celestialCore: "#fffdf0",
		celestialEdge: "#fde08a",
		celestialHalo: "#ffe7b8",
		cloudRim: "#fff9e8",
		cloudTop: "#fff4d9",
		cloudMid: "#f8dcb4",
		cloudShadow: "#c48d75",
		distantRange: "#9d8da8",
		farMountain: "#7d7294",
		farMountainLit: "#9e8ba3",
		midHill: "#577b61",
		midHillHighlight: "#7d9c72",
		nearFoliage: "#3a5d48",
		nearFoliageHighlight: "#567d5d",
		landmarkSilhouette: "#4b6457",
		windowGlowAlpha: 0.35,
		starAlpha: 0.08,
		fireflyAlpha: 0.28,
		moonFactor: 0.08,
		pipeTintAlpha: 0.07,
		pipeTintColor: "#d97706",
		grassTop: "#bbd75c",
		grassStripeA: "#73a840",
		grassStripeB: "#578930",
		grassOutline: "#263c1a",
		soilTop: "#d7a55e",
		soilMid: "#bc8844",
		soilDeep: "#9a6a30",
		soilRidge: "#ab7838",
		soilPebble: "#a8763a",
		soilPebbleShadow: "#7c5223",
	},
	// 3: Twilight Dusk — rose-coral & indigo with first stars and lit village windows
	{
		name: "Twilight",
		skyStops: ["#1a2548", "#473c70", "#a65b73", "#ec9d6e"],
		horizonHaze: "#f4b482",
		celestialCore: "#fff7e8",
		celestialEdge: "#fbd8b4",
		celestialHalo: "#f5c4a8",
		cloudRim: "#fbe0cc",
		cloudTop: "#f5c9b3",
		cloudMid: "#cc8f97",
		cloudShadow: "#68527a",
		distantRange: "#6c5d88",
		farMountain: "#4f4873",
		farMountainLit: "#6c5d86",
		midHill: "#384c5c",
		midHillHighlight: "#526375",
		nearFoliage: "#253a44",
		nearFoliageHighlight: "#37525b",
		landmarkSilhouette: "#2b3b4c",
		windowGlowAlpha: 0.88,
		starAlpha: 0.62,
		fireflyAlpha: 0.78,
		moonFactor: 0.7,
		pipeTintAlpha: 0.13,
		pipeTintColor: "#312e81",
		grassTop: "#7fb258",
		grassStripeA: "#4b8542",
		grassStripeB: "#396935",
		grassOutline: "#172d1b",
		soilTop: "#b28755",
		soilMid: "#946c40",
		soilDeep: "#74522f",
		soilRidge: "#845e36",
		soilPebble: "#825d37",
		soilPebbleShadow: "#5c3f23",
	},
	// 4: Starlight — crisp luminous moonlit night (still high-readability!)
	{
		name: "Starlight",
		skyStops: ["#0d162c", "#192d52", "#2d4c77", "#56789c"],
		horizonHaze: "#7b9bb8",
		celestialCore: "#f8fbff",
		celestialEdge: "#dbeafe",
		celestialHalo: "#cfe2ff",
		cloudRim: "#b5cde8",
		cloudTop: "#9ab4d2",
		cloudMid: "#6b87aa",
		cloudShadow: "#3d567a",
		distantRange: "#3d577c",
		farMountain: "#2b4263",
		farMountainLit: "#3d597f",
		midHill: "#22424d",
		midHillHighlight: "#325866",
		nearFoliage: "#18343b",
		nearFoliageHighlight: "#264b52",
		landmarkSilhouette: "#1b3242",
		windowGlowAlpha: 1,
		starAlpha: 1,
		fireflyAlpha: 1,
		moonFactor: 1,
		pipeTintAlpha: 0.16,
		pipeTintColor: "#172554",
		grassTop: "#6ea861",
		grassStripeA: "#427c48",
		grassStripeB: "#31633b",
		grassOutline: "#13291b",
		soilTop: "#957b58",
		soilMid: "#7b6243",
		soilDeep: "#5e4931",
		soilRidge: "#6d5539",
		soilPebble: "#6b5439",
		soilPebbleShadow: "#4a3824",
	},
];

const rgbCache = new Map<string, Rgb>();

function hexToRgb(hex: string): Rgb {
	const cached = rgbCache.get(hex);
	if (cached) return cached;
	const clean = hex.startsWith("#") ? hex.slice(1) : hex;
	const num = Number.parseInt(clean, 16);
	const rgb: Rgb = [(num >> 16) & 255, (num >> 8) & 255, num & 255];
	rgbCache.set(hex, rgb);
	return rgb;
}

export function lerpHex(a: string, b: string, t: number): string {
	const ca = hexToRgb(a);
	const cb = hexToRgb(b);
	const r = Math.round(ca[0] + (cb[0] - ca[0]) * t);
	const g = Math.round(ca[1] + (cb[1] - ca[1]) * t);
	const bl = Math.round(ca[2] + (cb[2] - ca[2]) * t);
	return `rgb(${r}, ${g}, ${bl})`;
}

function lerpNum(a: number, b: number, t: number): number {
	return a + (b - a) * t;
}

function smoothstep(t: number): number {
	return t * t * (3 - 2 * t);
}

export function sampleSkyPalette(cycle: number): SkyPalette {
	const len = SKY_KEYFRAMES.length;
	const wrapped = ((cycle % len) + len) % len;
	const idxA = Math.floor(wrapped);
	const idxB = (idxA + 1) % len;
	const rawT = wrapped - idxA;
	const t = smoothstep(rawT);
	const a = SKY_KEYFRAMES[idxA]!;
	const b = SKY_KEYFRAMES[idxB]!;

	return {
		name: rawT < 0.5 ? a.name : b.name,
		skyStops: [
			lerpHex(a.skyStops[0], b.skyStops[0], t),
			lerpHex(a.skyStops[1], b.skyStops[1], t),
			lerpHex(a.skyStops[2], b.skyStops[2], t),
			lerpHex(a.skyStops[3], b.skyStops[3], t),
		],
		horizonHaze: lerpHex(a.horizonHaze, b.horizonHaze, t),
		celestialCore: lerpHex(a.celestialCore, b.celestialCore, t),
		celestialEdge: lerpHex(a.celestialEdge, b.celestialEdge, t),
		celestialHalo: lerpHex(a.celestialHalo, b.celestialHalo, t),
		cloudRim: lerpHex(a.cloudRim, b.cloudRim, t),
		cloudTop: lerpHex(a.cloudTop, b.cloudTop, t),
		cloudMid: lerpHex(a.cloudMid, b.cloudMid, t),
		cloudShadow: lerpHex(a.cloudShadow, b.cloudShadow, t),
		distantRange: lerpHex(a.distantRange, b.distantRange, t),
		farMountain: lerpHex(a.farMountain, b.farMountain, t),
		farMountainLit: lerpHex(a.farMountainLit, b.farMountainLit, t),
		midHill: lerpHex(a.midHill, b.midHill, t),
		midHillHighlight: lerpHex(a.midHillHighlight, b.midHillHighlight, t),
		nearFoliage: lerpHex(a.nearFoliage, b.nearFoliage, t),
		nearFoliageHighlight: lerpHex(a.nearFoliageHighlight, b.nearFoliageHighlight, t),
		landmarkSilhouette: lerpHex(a.landmarkSilhouette, b.landmarkSilhouette, t),
		windowGlowAlpha: lerpNum(a.windowGlowAlpha, b.windowGlowAlpha, t),
		starAlpha: lerpNum(a.starAlpha, b.starAlpha, t),
		fireflyAlpha: lerpNum(a.fireflyAlpha, b.fireflyAlpha, t),
		moonFactor: lerpNum(a.moonFactor, b.moonFactor, t),
		pipeTintAlpha: lerpNum(a.pipeTintAlpha, b.pipeTintAlpha, t),
		pipeTintColor: lerpHex(a.pipeTintColor, b.pipeTintColor, t),
		grassTop: lerpHex(a.grassTop, b.grassTop, t),
		grassStripeA: lerpHex(a.grassStripeA, b.grassStripeA, t),
		grassStripeB: lerpHex(a.grassStripeB, b.grassStripeB, t),
		grassOutline: lerpHex(a.grassOutline, b.grassOutline, t),
		soilTop: lerpHex(a.soilTop, b.soilTop, t),
		soilMid: lerpHex(a.soilMid, b.soilMid, t),
		soilDeep: lerpHex(a.soilDeep, b.soilDeep, t),
		soilRidge: lerpHex(a.soilRidge, b.soilRidge, t),
		soilPebble: lerpHex(a.soilPebble, b.soilPebble, t),
		soilPebbleShadow: lerpHex(a.soilPebbleShadow, b.soilPebbleShadow, t),
	};
}
