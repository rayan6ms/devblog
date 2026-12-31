export const CANVAS_BG = "#0E1116";
export const CANVAS_BG_R = 0x0e;
export const CANVAS_BG_G = 0x11;
export const CANVAS_BG_B = 0x16;

export const DEFAULT_CELL = 4;
export const DEFAULT_BRUSH_DIAM = 7;
export const BRUSH_DENSITY = 0.75;
export const GRAVITY = 0.12;
export const VEL_MAX = 14;
export const SLEEP_CHECK = 8;

export type ToolMode = "sand" | "wall" | "eraser";
export type Brush = "circle" | "square" | "spray";
export type HueMode = "cycle" | "random" | "randomLerp" | "single";
export type Cohesion = "none" | "checker" | "rings" | "cross";
export type Palette = "off" | "analogous" | "complementary" | "triad" | "mono";
export type NoiseMode = "off" | "hue" | "liquid" | "granular";

export type SettingsSnapshot = {
	brush: Brush;
	hueMode: HueMode;
	cohesion: Cohesion;
	singleHue: number;
	singleHex: string;
	singleS: number;
	singleV: number;
	randTargetHue: number;
	randCurrentHue: number;
	randT: number;
	solid: boolean;
	cell: number;
	brushDiam: number;
	eraser: boolean;
	palette: Palette;
	noiseMode: NoiseMode;
	noiseScale: number;
	shadow: boolean;
	shadowLayers: number;
	shadowDist: number;
};

export type DirtyRect = {
	dirty: boolean;
	minX: number;
	minY: number;
	maxX: number;
	maxY: number;
};
