// Handcrafted 16x16 dark-fantasy pixel-art item icons for every weapon, passive, and evolution.
// Matches the pixel-art sprite atlas in sprites.ts (crisp 1px dark outlines, 3-tone shading)
// and renders cleanly at integer pixel scales via cached offscreen canvases.

import type { SkillId, WeaponId } from "./types";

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

	// 7. Sanctum Aura — Dark gothic crimson-gold runic ward ring pulsing outward
	crimsonAura: {
		palette: {
			k: "#14070c",
			d: "#6e1628",
			r: "#c9304a",
			R: "#ff6b7f",
			g: "#d9a441",
			G: "#ffea99",
			w: "#ffffff",
		},
		grid: [
			".....kkkkkk.....",
			"...kkdrrrrdkk...",
			"..kdrRkkkkRrd...",
			".kdrRk.gg.kRdk..",
			".krRk.kGGk.kRrk.",
			"kdrk.kGwwGk.krd.",
			"krRk.kGwwGk.kRrk",
			"krgk..kGGk..kgrk",
			"krgk..kGGk..kgrk",
			"krRk.kGwwGk.kRrk",
			"kdrk.kGwwGk.krd.",
			".krRk.kGGk.kRrk.",
			".kdrRk.gg.kRdk..",
			"..kdrRkkkkRrd...",
			"...kkdrrrrdkk...",
			".....kkkkkk.....",
		],
	},

	// 8. Nightshade Trail — Seeping purple-violet venom trail with glowing amethyst bubbles
	venomTrail: {
		palette: {
			k: "#13081c",
			d: "#4c1d78",
			p: "#8b3fd9",
			P: "#c084fc",
			m: "#f0abfc",
			w: "#ffffff",
		},
		grid: [
			".........kk.....",
			"........kPPk....",
			"....kk...kk..kk.",
			"...kPmk.....kPmk",
			"....kk..kkk..kk.",
			".......kPPPk....",
			".....kkpPPppk...",
			"....kppPmwPppk..",
			"...kdpPPPPPppdk.",
			"..kdppPppPPppdk.",
			".kdpppPpppppddk.",
			"kdpppPPppPppddk.",
			"kddpppPppppdddk.",
			".kddddddddddddk.",
			"..kkkkkkkkkkkk..",
			"................",
		],
	},

	// 9. Swift Boots — Winged emerald speed boot with golden trim & speed feather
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

	// 10. Astral Magnet — Classic U-shaped horseshoe magnet pulling a glowing cyan XP gem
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

	// 11. Vital Heart — Gleaming ruby RPG heart with a crisp emerald healing cross (+)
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

	// 12. Brutal Might (focusLens) — Gleaming power sword + crisp upward power arrow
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

	// 13. Iron Aegis — Gothic riveted steel heater shield with antique-gold cross crest
	ironAegis: {
		palette: {
			k: "#0b0d14",
			d: "#364154",
			s: "#687891",
			S: "#b4c3d9",
			w: "#f1f5f9",
			g: "#c9963e",
			G: "#fae08c",
		},
		grid: [
			"....kkkkkkkk....",
			"..kkSSwwwwSSkk..",
			".kSSssgGGgssSSk.",
			".kSsssgGGgsssSk.",
			".kSssdgGGgdssSk.",
			".kSgGGGwwGGGgSk.",
			".kSggggGGggggSk.",
			".kSssdgGGgdssSk.",
			"..kSsddgGgddsSk.",
			"..kSsddgGgddsSk.",
			"...kSsdddddsSk..",
			"...kSsdddddsSk..",
			"....kSsdddsSk...",
			".....kSSdSSk....",
			"......kkSkk.....",
			"........k.......",
		],
	},

	// 14. Chrono Glass — Ornate gothic antique-gold hourglass with glowing cyan time-sands
	chronoHourglass: {
		palette: {
			k: "#100c14",
			g: "#b88230",
			G: "#f2ca6b",
			s: "#8ea8c2",
			c: "#4fc3e8",
			C: "#b8f2ff",
			w: "#ffffff",
		},
		grid: [
			"..kkkkkkkkkkkk..",
			"..kGGGGGGGGGGk..",
			"..kggggggggggk..",
			"...ksCCCCCCsk...",
			"...ksCwCCCcsk...",
			"....kscCCcsk....",
			".....ksccsk.....",
			"......kCck......",
			".....ksCsk......",
			"....ksccssk.....",
			"...kscCCCCsk....",
			"...ksCCwCCCsk...",
			"..kggggggggggk..",
			"..kGGGGGGGGGGk..",
			"..kkkkkkkkkkkk..",
			"................",
		],
	},

	// 15. Ritual Censer — Hanging gothic golden censer with rising arcane flame/incense
	ritualCenser: {
		palette: {
			k: "#120c0e",
			g: "#a87429",
			G: "#ebc060",
			Y: "#fff3b8",
			s: "#7d7791",
			p: "#c084fc",
			P: "#f3d9ff",
		},
		grid: [
			"......kkkk......",
			".....kGssGk..kk.",
			"....kk.ks.k.kPPk",
			"..kk...ks..k.kk.",
			".kPPk..ks.......",
			"..kk..kGGk..kk..",
			".....kGYYGk.kpk.",
			"...kkGggggGkk...",
			"..kGGgppppgGGk..",
			"..kggGggggGggk..",
			"...kggggggggk...",
			"....kGGggGGk....",
			".....kggggk.....",
			"......kGGk......",
			".......kk.......",
			"................",
		],
	},

	// 16. Blood Chalice — Ornate vampire golden goblet brimming with crimson blood
	soulChalice: {
		palette: {
			k: "#16070d",
			r: "#8f192d",
			R: "#e63956",
			p: "#ff8fa3",
			g: "#b37c29",
			G: "#f0c25b",
			w: "#fff5d6",
		},
		grid: [
			"................",
			"..kkkkkkkkkkkk..",
			".kRRppRRRRRRrrk.",
			".kGrrrrrrrrrrGk.",
			"..kGGrrrrrrGGk..",
			"..kGGgRRRRgGGk..",
			"...kGGggggGGk...",
			"....kGGwwGGk....",
			".....kggggk.....",
			"......kGGk......",
			"......kggk......",
			".....kGggGk.....",
			"...kkGGggGGkk...",
			"..kGGGGGGGGGGk..",
			"..kkkkkkkkkkkk..",
			"................",
		],
	},
};

// Mythic 16x16 icons for Evolved Weapons (gleaming gold/crimson/spectral upgrades)
const EVOLVED_ICON_SPECS: Record<WeaponId, IconSpec> = {
	// Astral Barrage — Twin gilded-starlight lances streaking in parallel
	arcBolt: {
		palette: {
			k: "#090f1c",
			c: "#4fc3e8",
			b: "#b8f2ff",
			g: "#e5b85c",
			G: "#fff2a8",
			w: "#ffffff",
		},
		grid: [
			"..........kkkk..",
			".........kGwwGk.",
			"....kkkk.kcbwwk.",
			"...kGwwGkcbwcbk.",
			"..kcbwwkcbccbk..",
			".kcbwcbkcccbk...",
			".kcbccbkccbk.kk.",
			"kcccbkkcbkk.kGGk",
			"kccbk.kk...kGwwk",
			"kcbk......kcbwk.",
			".kk..kk..kcbck..",
			"....kGGkkcbck...",
			"...kGwwkccbk....",
			"..kcbwkkcbk.....",
			"..kkkk..kk......",
			"................",
		],
	},

	// Crimson Halberds — Blazing blood-crimson & antique-gold twin scythe halo
	solarBlades: {
		palette: {
			k: "#16070c",
			d: "#7a1426",
			r: "#d9324b",
			R: "#ff6b7f",
			g: "#e5b85c",
			G: "#fff2b8",
			w: "#ffffff",
		},
		grid: [
			"....kkkkkkkk....",
			"..kkRRGwwGRRkk..",
			".kRRrrrrrrrrRRk.",
			"kRrdGkkkkkkGdrRk",
			"krdk..kGGk..kdrk",
			"kdk...kGwk...kdk",
			".k..R..kk..R..k.",
			"...R........R...",
			"...R........R...",
			".k..R..kk..R..k.",
			"kdk...kGwk...kdk",
			"krdk..kGGk..kdrk",
			"kRrdGkkkkkkGdrRk",
			".kRRrrrrrrrrRRk.",
			"..kkRRGwwGRRkk..",
			"....kkkkkkkk....",
		],
	},

	// Tempest Sovereign — Forked gilded-violet royal thunderbolt with gold crown sparks
	stormCoil: {
		palette: {
			k: "#120921",
			d: "#6a3ec4",
			v: "#c084fc",
			g: "#e5b85c",
			G: "#fef08a",
			w: "#ffffff",
		},
		grid: [
			".......kkkkkk...",
			"......kGvwwGGk..",
			".....kGvwwwvk...",
			"....kGvwwwvk.kk.",
			"...kGvwwwvk.kGGk",
			"..kGvwwwvkkkkkk.",
			".kGvwwwwwwwwGGk.",
			".kkddvvwwwwGGk..",
			".....kGvwwwvk...",
			"....kGvwwwvk.kk.",
			"...kGvwwwvk.kGGk",
			"..kGvwwwvk.kGvk.",
			".kGvwwwvk..kk...",
			".kGvGGvk........",
			".kkkkkk.........",
			"................",
		],
	},

	// Glacial Cataclysm — Razor-spiked crystalline diamond frost star
	frostNova: {
		palette: {
			k: "#071626",
			d: "#226794",
			c: "#5cc8f2",
			l: "#cbf4ff",
			w: "#ffffff",
		},
		grid: [
			".......kk.......",
			"......kwwk......",
			"..kk..klwk..kk..",
			".kllkkclwckkllk.",
			"..kdlclwwlcldk..",
			"...kdclwwlcdk...",
			".kkdclwllwlcdkk.",
			"kwwwlwwddwwlwwwk",
			"kwwwlwwddwwlwwwk",
			".kkdclwllwlcdkk.",
			"...kdclwwlcdk...",
			"..kdlclwwlcldk..",
			".kllkkclwckkllk.",
			"..kk..klwk..kk..",
			"......kwwk......",
			".......kk.......",
		],
	},

	// Plague Crucible — Gilded cursed skull-flask brimming with volatile chartreuse-gold venom
	blightFlask: {
		palette: {
			k: "#0b140d",
			g: "#c9963e",
			G: "#fae08c",
			d: "#237835",
			l: "#6ee85d",
			L: "#d9ff70",
			w: "#ffffff",
		},
		grid: [
			".....kkkkkk.....",
			".....kGGGGk.kk..",
			".....kggggkkLLk.",
			"....kkGGGGk.kk..",
			".....kggggk.....",
			"....kGllllGk....",
			"...kGllLLllGk...",
			"..kGllwLLlllGk..",
			"..kdlLklkklLdk..",
			"..kdlLllllLLdk..",
			"..kdlllkkllldk..",
			"..kddllllllddk..",
			"...kddddddddk...",
			"...kkGGGGGGkk...",
			"....kkkkkkkk....",
			"................",
		],
	},

	// Wraith Volley — Crossed spectral crimson-violet twin phantom daggers
	phantomDaggers: {
		palette: {
			k: "#140712",
			v: "#9f4ee8",
			V: "#e0b3ff",
			w: "#ffffff",
			r: "#c92a47",
			R: "#ff6b81",
			g: "#f0c25b",
		},
		grid: [
			".kkk........kkk.",
			".kVwk......kwVk.",
			"..kVwwk..kwwVk..",
			"...kVvSkkSvVk...",
			"....kVwwwwVk....",
			".....kVwwVk.....",
			"....kVwwwwVk....",
			"...kggVwwVggk...",
			"..kRgkVwwVkgRk..",
			".kRrk.kggk.krRk.",
			".krk.kRkkRk.krk.",
			"..k..krkkrk..k..",
			"......k..k......",
			"................",
			"................",
			"................",
		],
	},

	// Soul Requiem — Blazing blood-gold cathedral seal radiating crimson soul-wisps
	crimsonAura: {
		palette: {
			k: "#16060b",
			d: "#7a1126",
			r: "#d92b49",
			R: "#ff6b7f",
			g: "#e5b85c",
			G: "#fff2b8",
			w: "#ffffff",
		},
		grid: [
			"......kkkk......",
			"...kkkGwwGkkk...",
			"..kGrrGwwGrrGk..",
			".kGrRkGkkGkRrgk.",
			".krRk.kRRk.kRrk.",
			"kGrk.kRwwRk.krGk",
			"kwwGkRwGGwRkGwwk",
			"kwwGkRwGGwRkGwwk",
			"kGrk.kRwwRk.krGk",
			".krRk.kRRk.kRrk.",
			".kGrRkGkkGkRrgk.",
			"..kGrrGwwGrrGk..",
			"...kkkGwwGkkk...",
			"......kkkk......",
			"................",
			"................",
		],
	},

	// Abyssal Mire — Royal void-violet skull-mire bursting with magenta & lavender fumes
	venomTrail: {
		palette: {
			k: "#12061c",
			d: "#3b1066",
			p: "#8b3fd9",
			P: "#d88aff",
			m: "#ff9ef5",
			w: "#ffffff",
		},
		grid: [
			"....kk....kk....",
			"...kmmk..kmmk...",
			"....kk.kk.kk....",
			"......kPmk...kk.",
			"..kk..kPPk..kmmk",
			".kPmk.kppk...kk.",
			"..kk.kPPPPk.....",
			"...kkpPwwPpk....",
			"..kdpPPmmPPpdk..",
			".kdppPpkpPppddk.",
			"kdpppPPPPPpppdk.",
			"kdpppPpmpPpppdk.",
			"kddpppPPPPppddk.",
			".kddddddddddddk.",
			"..kkkkkkkkkkkk..",
			"................",
		],
	},
};

const iconCanvasCache = new Map<string, HTMLCanvasElement>();
const iconDataUrlCache = new Map<string, string>();

export function getSkillIconCanvas(id: SkillId, evolved = false): HTMLCanvasElement | null {
	const key = evolved ? `${id}:evo` : id;
	const cached = iconCanvasCache.get(key);
	if (cached) return cached;
	if (typeof document === "undefined") return null;

	const spec =
		evolved && id in EVOLVED_ICON_SPECS ? EVOLVED_ICON_SPECS[id as WeaponId] : ICON_SPECS[id];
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

	iconCanvasCache.set(key, canvas);
	return canvas;
}

export function getSkillIconDataUrl(id: SkillId, evolved = false): string {
	const key = evolved ? `${id}:evo` : id;
	const cached = iconDataUrlCache.get(key);
	if (cached) return cached;
	const canvas = getSkillIconCanvas(id, evolved);
	if (!canvas) return "";
	const url = canvas.toDataURL("image/png");
	iconDataUrlCache.set(key, url);
	return url;
}
