// Handcrafted 16x16 dark-fantasy pixel-art item icons for every weapon and passive.
// Matches the pixel-art sprite atlas in sprites.ts (crisp 1px dark outlines, 3-tone shading)
// and renders cleanly at integer pixel scales via cached offscreen data URLs.

import type { SkillId } from "./types";

type IconSpec = {
	grid: readonly string[];
	palette: Record<string, string>;
};

const ICON_SPECS: Record<SkillId, IconSpec> = {
	// 1. Arc Bolt — Glowing cyan arcane bolt streaking diagonally with trailing sparks
	arcBolt: {
		palette: {
			k: "#09101d",
			d: "#1d5f85",
			c: "#4fc3e8",
			b: "#9ee8ff",
			w: "#ffffff",
			p: "#9e7aff",
		},
		grid: [
			"................",
			"...........kkkk.",
			"..........kbbwwk",
			".........kcbwwbk",
			"........kdcbbwck",
			".......kddcbcck.",
			"......kddcccdk..",
			"....kkddcccdk...",
			"...kppddccdk....",
			"..kppkddcdk.....",
			"..kk.kdddk..kk..",
			"....kppkk..kbbk.",
			"..kkppk.....kk..",
			".kbbkk..........",
			"..kk............",
			"................",
		],
	},

	// 2. Solar Blades — Twin razor-sharp golden crescent scythes orbiting in a spinning ring
	solarBlades: {
		palette: {
			k: "#140d08",
			r: "#8c2634",
			R: "#e04c5e",
			o: "#9c7840",
			d: "#b57d2b",
			g: "#ebc060",
			G: "#fff2b8",
			w: "#ffffff",
		},
		grid: [
			".....kkkkkk.....",
			"...kkGGwwGGkk...",
			"..kGGggggggGGk..",
			".kGgdkkkkkkdgk..",
			".kgdk..kRrk.k...",
			".kdk...krrk..o..",
			"..k..o..kk....o.",
			".o..o..........o",
			"o..........o..o.",
			".o....kk..o..k..",
			"..o..krrk...kdk.",
			"...k.kRrk..kdgk.",
			"..kgdkkkkkkdgGk.",
			"..kGGggggggGGk..",
			"...kkGGwwGGkk...",
			".....kkkkkk.....",
		],
	},

	// 3. Storm Coil — Jagged forked purple-white chain lightning bolt
	stormCoil: {
		palette: {
			k: "#110a21",
			d: "#5b3fa8",
			v: "#9f7aea",
			l: "#d6bcfa",
			w: "#ffffff",
		},
		grid: [
			"........kkkkk...",
			".......kdvllk...",
			"......kdvwwlk...",
			".....kdvwwvk....",
			"....kdvwwvk.....",
			"...kdvwwvkkkk...",
			"..kdvwwwwwwwvk..",
			"..kkddvvwwwwvk..",
			"......kdvwwvk...",
			".....kdvwwvk.kk.",
			"....kdvwwvk.kvlk",
			"...kdvwwvk.kvlk.",
			"..kdvwwvk..kk...",
			"..kdvllk........",
			"..kkkkk.........",
			"................",
		],
	},

	// 4. Frost Nova — Expanding icy shockwave ring bursting outward with frost spikes
	frostNova: {
		palette: {
			k: "#091826",
			d: "#2d749c",
			c: "#67c6e3",
			l: "#bceeff",
			w: "#ffffff",
		},
		grid: [
			".......kk.......",
			"......kwwk......",
			"....kkcllckk....",
			"..kkdclwwlcdkk..",
			"..kdcwckkcwcdk..",
			".kdcwck..kcwcdk.",
			".kclck....kclck.",
			"kwlwk..kk..kwlwk",
			"kwlwk..kk..kwlwk",
			".kclck....kclck.",
			".kdcwck..kcwcdk.",
			"..kdcwckkcwcdk..",
			"..kkdclwwlcdkk..",
			"....kkcllckk....",
			"......kwwk......",
			".......kk.......",
		],
	},

	// 5. Blight Flask — Glass alchemical potion flask with bubbling glowing green poison
	blightFlask: {
		palette: {
			k: "#0c140e",
			c: "#9e6b3f",
			C: "#c7915c",
			s: "#7d8fa3",
			S: "#c5d4e3",
			d: "#277d3b",
			g: "#56cc64",
			G: "#a9f7a8",
			w: "#ffffff",
		},
		grid: [
			"......kkkk......",
			"......kCCk..kk..",
			"......kcck.kGGk.",
			".....kksskk.kk..",
			".....kSSssk.....",
			"......kssk......",
			".....kSssSk.....",
			"....kSggggSk....",
			"...kSggGgggSk...",
			"..kSggwGggggSk..",
			"..kdgGgggggGdk..",
			"..kdggggggggdk..",
			"..kddggggggddk..",
			"...kddddddddk...",
			"....kkkkkkkk....",
			"................",
		],
	},

	// 6. Phantom Daggers — Three crisp parallel throwing daggers in a diagonal volley
	phantomDaggers: {
		palette: {
			k: "#14090d",
			s: "#6f778c",
			S: "#c5cde0",
			w: "#ffffff",
			r: "#9c2235",
			R: "#f2576b",
			g: "#e8bc5e",
		},
		grid: [
			"......kkk.......",
			".....kSwk...kkk.",
			"....kSwwk..kSwk.",
			"...kSsSk..kSwwk.",
			"..kgSSk..kSsSk..",
			".kRgk...kgSSk...",
			".krk...kRgk.kkk.",
			"..k....krk.kSwk.",
			"........k.kSwwk.",
			".........kSsSk..",
			"........kgSSk...",
			".......kRgk.....",
			".......krk......",
			"........k.......",
			"................",
			"................",
		],
	},

	// 7. Swift Boots — Winged emerald speed boot with golden trim & speed feather
	swiftBoots: {
		palette: {
			k: "#0b1411",
			d: "#1f6b52",
			g: "#45b58a",
			G: "#8de8c2",
			y: "#e5b85c",
			w: "#f4f7fb",
			s: "#a7b8c9",
		},
		grid: [
			".....kkkkkk.....",
			"....kGgggggk....",
			"....kgddddgk....",
			".kkkkGgggggk....",
			"kwwwskgggggk....",
			".ksswskggggk....",
			"..kwwwkgyygk....",
			"...ksskgGGgk....",
			"....kkkgGGggkk..",
			".....kggggggggk.",
			".....kgGGggggGgk",
			".....kgggggggggk",
			".....kdddddddddk",
			"....kkdddddddddk",
			"....kkkkkkkkkkkk",
			"................",
		],
	},

	// 8. Astral Magnet — Classic U-shaped horseshoe magnet pulling a glowing cyan XP gem between its poles
	astralMagnet: {
		palette: {
			k: "#0c0d1a",
			r: "#9e2537",
			R: "#e64e62",
			p: "#ff99a8",
			s: "#8d9bb0",
			S: "#e2eaf5",
			c: "#4fc3e8",
			w: "#ffffff",
		},
		grid: [
			".......kk.......",
			"......kcwk......",
			".....kccwck.....",
			"..kkkkkcwk.kkkk.",
			".kSSssk.kk.kssSk",
			".kSSssk....kssSk",
			".kRrrrk....krrRk",
			".kRpRrk....krpRk",
			".kRrrrk....krrRk",
			".kRrrrk....krrRk",
			".kRrrrk....krrRk",
			".kRrRrrkkkkrrRRk",
			"..kRrrrrrrrrRRk.",
			"..kkRrrrrrrRRkk.",
			"....kkkkkkkkk...",
			"................",
		],
	},

	// 9. Vital Heart — Gleaming ruby RPG heart with a crisp emerald healing cross (+)
	vitalHeart: {
		palette: {
			k: "#17070c",
			d: "#82182b",
			r: "#d9324b",
			R: "#ff667c",
			w: "#ffffff",
			g: "#3ec96b",
			G: "#b0ffbf",
		},
		grid: [
			"................",
			"..kkkk....kkkk..",
			".kRRRRk..krrrrk.",
			"kRRwwRRkkrrrrrrk",
			"kRRwRRRRrrrrrrrk",
			"kRRRRRRRRrrrrrrk",
			"kRRRRrrrrrrrrrdk",
			".kRRRrrrrrrrrdk.",
			".kRRrrrrrkkrrdk.",
			"..kRrrrrkGgkdk..",
			"...krrkkGggGkk..",
			"....krkGggggGk..",
			".....kk.kGgk....",
			"........kggk....",
			".........kk.....",
			"................",
		],
	},

	// 10. Brutal Might (focusLens) — Gleaming power sword + crisp solid upward power arrow (↑)
	// Unmistakably communicates "all weapons deal more damage & crit" with zero circular/aura ambiguity.
	focusLens: {
		palette: {
			k: "#140c0a",
			s: "#8694a8",
			S: "#d8e3f0",
			w: "#ffffff",
			g: "#d99f38",
			G: "#ffe48f",
			r: "#b5283a",
			R: "#ff5c6c",
		},
		grid: [
			"...kk......kkkk.",
			"..kGGk....kSSwwk",
			".kGwwGk..kSSwwSk",
			"kGGwwGGkkSSwwSk.",
			"kkkGGkkkSSwwSk..",
			"..kGGk.kSSwwSk..",
			"..kggkkSSwwSk...",
			"..kkkkkSwwSk....",
			"...kGGSSsk......",
			"...kGgGGk.......",
			"..krrkGGgk......",
			".krRrk.kk.......",
			".kggk...........",
			".kkkk...........",
			"................",
			"................",
		],
	},
};

const iconCanvasCache = new Map<SkillId, HTMLCanvasElement>();
const iconDataUrlCache = new Map<SkillId, string>();

export function getSkillIconCanvas(id: SkillId): HTMLCanvasElement | null {
	const cached = iconCanvasCache.get(id);
	if (cached) return cached;
	if (typeof document === "undefined") return null;

	const spec = ICON_SPECS[id];
	const h = spec.grid.length;
	const w = spec.grid[0]?.length ?? 16;
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	for (let y = 0; y < h; y += 1) {
		const row = spec.grid[y];
		for (let x = 0; x < w; x += 1) {
			const ch = row[x];
			if (!ch || ch === ".") continue;
			const col = spec.palette[ch];
			if (!col) continue;
			ctx.fillStyle = col;
			ctx.fillRect(x, y, 1, 1);
		}
	}

	iconCanvasCache.set(id, canvas);
	return canvas;
}

export function getSkillIconDataUrl(id: SkillId): string {
	const cached = iconDataUrlCache.get(id);
	if (cached) return cached;
	const canvas = getSkillIconCanvas(id);
	if (!canvas) return "";
	const url = canvas.toDataURL("image/png");
	iconDataUrlCache.set(id, url);
	return url;
}
