// Handcrafted dark-fantasy gothic pixel-art sprite atlas with 2-3 frame animations,
// crisp dark outlines, 3-tone shading, cached hit-flash / chilled variants,
// architectural courtyard props, and a 256x256 seamless irregular ashlar masonry floor.

export type SpriteFrameSet = {
	frames: HTMLCanvasElement[];
	flashFrames: HTMLCanvasElement[];
	chillFrames: HTMLCanvasElement[];
	width: number;
	height: number;
};

export type SurvivalAtlas = {
	hero: SpriteFrameSet;
	swarmer: SpriteFrameSet;
	ghoul: SpriteFrameSet;
	charger: SpriteFrameSet;
	spitter: SpriteFrameSet;
	golem: SpriteFrameSet;
	boss: SpriteFrameSet;
	gem1: HTMLCanvasElement;
	gem2: HTMLCanvasElement;
	gem3: HTMLCanvasElement;
	heart: HTMLCanvasElement;
	magnet: HTMLCanvasElement;
	chest: HTMLCanvasElement;
	scythe: HTMLCanvasElement;
	brazier: HTMLCanvasElement[];
	pillar: HTMLCanvasElement;
	gravestone: HTMLCanvasElement;
	rubble: HTMLCanvasElement;
	floorTile: HTMLCanvasElement;
};

let cachedAtlas: SurvivalAtlas | null = null;

function renderPixelGrid(
	grid: readonly string[],
	palette: Record<string, string>,
	tintMode: "normal" | "flash" | "chill" = "normal",
): HTMLCanvasElement {
	const h = grid.length;
	const w = grid[0]?.length ?? 1;
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d");
	if (!ctx) return canvas;

	for (let y = 0; y < h; y += 1) {
		const row = grid[y];
		for (let x = 0; x < w; x += 1) {
			const ch = row[x];
			if (ch === "." || ch === " ") continue;
			const col = palette[ch];
			if (!col) continue;
			if (tintMode === "flash") {
				ctx.fillStyle = ch === "k" ? "#cbd5e1" : "#ffffff";
			} else if (tintMode === "chill") {
				ctx.fillStyle =
					ch === "k"
						? "#0c2238"
						: ch === "w" || ch === "e" || ch === "W"
							? "#e0f2fe"
							: "#67c6e3";
			} else {
				ctx.fillStyle = col;
			}
			ctx.fillRect(x, y, 1, 1);
		}
	}
	return canvas;
}

function buildFrameSet(
	grids: ReadonlyArray<readonly string[]>,
	palette: Record<string, string>,
): SpriteFrameSet {
	const frames = grids.map((g) => renderPixelGrid(g, palette, "normal"));
	const flashFrames = grids.map((g) => renderPixelGrid(g, palette, "flash"));
	const chillFrames = grids.map((g) => renderPixelGrid(g, palette, "chill"));
	return {
		frames,
		flashFrames,
		chillFrames,
		width: grids[0]?.[0]?.length ?? 16,
		height: grids[0]?.length ?? 16,
	};
}

// --- 1. HERO: Gothic Vampire Hunter (18x18, 4-frame idle + crisp running stride) ---
// High figure-ground readability: silver-rimmed wide hat, gleaming antique-gold hatband,
// crimson-scarlet cloak mantle, charcoal coat with gold clasp, silver flintlock pistol.
const HERO_PALETTE: Record<string, string> = {
	k: "#0a0810", // deep outline
	h: "#242236", // hat/coat shadow
	m: "#3c3a56", // coat mid
	l: "#7c7a99", // silver-slate rim highlight
	W: "#dce2eb", // crisp silver glint (hat rim / pistol barrel)
	r: "#a82436", // crimson mantle dark
	R: "#e6495c", // scarlet highlight
	s: "#e3ccb0", // face parchment
	e: "#ffea99", // warm lantern-lit eyes
	g: "#e5b85c", // antique gold hatband / buckle
	G: "#fff0b8", // bright gold glint
	b: "#1a1624", // boots
};

// Frame 0: Balanced idle / passing stance
const HERO_FRAME_IDLE = [
	"......kkkkkk......",
	".....klhhhhhk.....",
	"....kllmmmmhhk....",
	"...kgGGgggggggk...",
	".kkWllllllllllWkk.",
	".kkkkkkkkkkkkkkkk.",
	"....kkksseesskk...",
	"...krrrRRRRRRrrk..",
	"..krRRhmgggmmRRrk.",
	"..krRhhmmGmmhhRrk.",
	".krrhhmmmmmmhhkWWk",
	".krrkhhmhhmhhkWggk",
	"..kk.khhmhmhhk.kk.",
	".....khhkhhkhhk...",
	".....kbbk..kbbk...",
	".....kbbk..kbbk...",
	"......kk....kk....",
	"..................",
];

// Frame 1: Left-leg forward stride, crimson cloak streaming back, coat billowing
const HERO_FRAME_RUN_A = [
	"..................",
	"......kkkkkk......",
	".....klhhhhhk.....",
	"....kllmmmmhhk....",
	"...kgGGgggggggk...",
	".kkWllllllllllWkk.",
	".kkkkkkkkkkkkkkkk.",
	"....kkksseesskk...",
	"..krrrrRRRRRRrrk..",
	".krRRRhmgggmmRRrk.",
	"krrRRhhmmGmmhhkWWk",
	"krrk.khhmmmmhkWggk",
	".kk..khhmhmhhk.kk.",
	"....khhk.kkhhk....",
	"...kbbk....kbbk...",
	"...kkk......kbbk..",
	".............kk...",
	"..................",
];

// Frame 2: Mid-stride passing lift (taller, legs crossing under coat)
const HERO_FRAME_RUN_PASS = [
	"......kkkkkk......",
	".....klhhhhhk.....",
	"....kllmmmmhhk....",
	"...kgGGgggggggk...",
	".kkWllllllllllWkk.",
	".kkkkkkkkkkkkkkkk.",
	"....kkksseesskk...",
	"..krrrrRRRRRRrrk..",
	".krrRRhmgggmmRRrk.",
	".krrRhhmmGmmhhRrk.",
	".krrhhmmmmmmhhkWWk",
	"..kk.khhmhhmhkWggk",
	".....khhmhmhhk.kk.",
	"......khhkhhk.....",
	"......kbbkbbk.....",
	".......kbbkk......",
	"........kk........",
	"..................",
];

// Frame 3: Right-leg forward stride, cloak flaring, pistol pushed slightly forward
const HERO_FRAME_RUN_B = [
	"..................",
	"......kkkkkk......",
	".....klhhhhhk.....",
	"....kllmmmmhhk....",
	"...kgGGgggggggk...",
	".kkWllllllllllWkk.",
	".kkkkkkkkkkkkkkkk.",
	"....kkksseesskk...",
	"..krrrrRRRRRRrrk..",
	".krrRRhmgggmmRRrk.",
	"krrRhhmmmGmmhhkWWk",
	".krrkhhmmmmmhkWggk",
	"..kk.khhmhmhhk.kk.",
	".....khhkk.khhk...",
	"....kbbk....kbbk..",
	"...kbbk......kkk..",
	"....kk............",
	"..................",
];

// --- 2. SWARMER: Crimson Crypt Bat (16x12, 2-frame wingbeat) ---
const BAT_PALETTE: Record<string, string> = {
	k: "#0e0810",
	w: "#5e1c2c",
	m: "#8f273c",
	b: "#c73c50",
	e: "#f7d96e",
	f: "#f2ebe0",
};

const BAT_FRAME_1 = [
	"................",
	".kk..........kk.",
	"kmmk..k..k..kmmk",
	"kwmmkkbkkbkkmmwk",
	"kwwmmbbbbbbmmwwk",
	".kwwmbebbbemwwk.",
	"..kkwbbffbbwkk..",
	"....kbbbbbbk....",
	".....kmmmmk.....",
	"......kkkk......",
	"................",
	"................",
];

const BAT_FRAME_2 = [
	"................",
	"................",
	"......k..k......",
	".....kbkkbk.....",
	"...kkbbbbbbkk...",
	"..kmmbebbbemmk..",
	".kwmmbbffbbmmwk.",
	"kwwmkkbbbbkkmwwk",
	"kwwk..kmmk..kwwk",
	".kk....kk....kk.",
	"................",
	"................",
];

// --- 3. GHOUL: Catacomb Skeleton Warrior (16x18, 2-frame march) ---
// Tapered gothic skull, hollow dark sockets with ember pinpoints, tattered hood/mantle, rusty blade.
const SKELETON_PALETTE: Record<string, string> = {
	k: "#0d0b14",
	b: "#dcd4c4", // bone light
	s: "#9b9387", // bone shadow
	d: "#46414d", // rib / dark socket
	e: "#f05c4f", // ember eye pinpoint
	c: "#3a2942", // tattered crypt cloth dark
	C: "#593e66", // cloth highlight
	w: "#8e96a6", // rusty blade steel
	W: "#c4cbd6", // blade edge
};

const SKELETON_FRAME_1 = [
	".....kkkkkk.....",
	"....kbbbbbbk....",
	"...kbbbbssbbk...",
	"...kbdkbbkdbk...",
	"...kbekbbkebk...",
	"....kbbdkbbk....",
	".....kbsbsk..k..",
	"...kkkcccck.kWk.",
	"..kCCcbbbbckkWk.",
	"..kcckdsbdk.kwk.",
	"..ksk.kbbk..kbk.",
	"......kdsbk.kk..",
	".....kcbbcck....",
	".....kbbkkbk....",
	"....kbbk..ksk...",
	"....ksk....kk...",
	".....k..........",
	"................",
];

const SKELETON_FRAME_2 = [
	".....kkkkkk.....",
	"....kbbbbbbk....",
	"...kbbbbssbbk...",
	"...kbdkbbkdbk...",
	"...kbekbbkebk...",
	"....kbbdkbbk....",
	".....kbsbsk.....",
	"...kkkcccck..k..",
	"..kCCcbbbbckkWk.",
	"..kcckdsbdk.kWk.",
	"..ksk.kbbk..kwk.",
	"......kdsbk.kbk.",
	".....kcbbcck.kk.",
	".....kbbkkbk....",
	"....ksk..kbbk...",
	"....kk....ksk...",
	"...........k....",
	"................",
];

// --- 4. CHARGER: Hellhound (16x12, 2-frame gallop) ---
const HOUND_PALETTE: Record<string, string> = {
	k: "#10080c",
	d: "#4a1b19",
	m: "#8a2f22",
	b: "#c9532b",
	h: "#e8c88d",
	e: "#ffe270",
};

const HOUND_FRAME_1 = [
	".........kk..kk.",
	"........khhkkhhk",
	".......kbbmmmmk.",
	"..kkkkkbbmmemmk.",
	".kddmmmbbmmmmbbk",
	"kddmmmmmmmmmddkk",
	"kddmmmmmmmmddk..",
	".kddmmddddmmk...",
	"..kddk....kddk..",
	".kddk......kddk.",
	".kkk........kkk.",
	"................",
];

const HOUND_FRAME_2 = [
	".........kk..kk.",
	"........khhkkhhk",
	".......kbbmmmmk.",
	"..kkkkkbbmmemmk.",
	".kddmmmbbmmmmbbk",
	"kddmmmmmmmmmddkk",
	"kddmmmmmmmmddk..",
	".kddmmddddmmk...",
	"...kddk..kddk...",
	"...kddk..kddk...",
	"....kk....kk....",
	"................",
];

// --- 5. SPITTER: Plague Cultist (16x16, 2-frame sway) ---
const CULTIST_PALETTE: Record<string, string> = {
	k: "#0a0e0e",
	d: "#18332c",
	m: "#255245",
	l: "#3a7863",
	e: "#8df06c",
	w: "#e8ffd6",
	g: "#c89a4b",
};

const CULTIST_FRAME_1 = [
	"......kkkk......",
	".....kmmmmk.....",
	"....kmmllmmk....",
	"...kmkkkkkmmk...",
	"...kdkekekdkk...",
	"...kdkkkkkdkk...",
	"..kddmmggmmddk..",
	".kddmllmmllmmkk.",
	".kdm.kmmmmk.kek.",
	".kk..kdmmdk.kwek",
	"....kddmmddk.kk.",
	"...kddmllmddk...",
	"...kddmmmmddk...",
	"...kddddddddk...",
	"....kkkkkkkk....",
	"................",
];

const CULTIST_FRAME_2 = [
	"......kkkk......",
	".....kmmmmk.....",
	"....kmmllmmk....",
	"...kmkkkkkmmk...",
	"...kdkekekdkk...",
	"...kdkkkkkdkk...",
	"..kddmmggmmddk..",
	".kddmllmmllmmkk.",
	".kdm.kmmmmk.kwek",
	".kk..kdmmdk.kek.",
	"....kddmmddk.kk.",
	"...kddmllmddk...",
	"...kddmmmmddk...",
	"....kddddddk....",
	".....kkkkkk.....",
	"................",
];

// --- 6. GOLEM: Runed Stone Titan (20x18, 2-frame heavy stomp) ---
const GOLEM_PALETTE: Record<string, string> = {
	k: "#0c0c12",
	d: "#2c313d",
	m: "#485061",
	l: "#6d788c",
	g: "#c9963e",
	c: "#f0b44c",
	w: "#fff1c2",
};

const GOLEM_FRAME_1 = [
	"......kkkkkkkk......",
	"....kkllllllllkk....",
	"...kllmmmmmmmmllk...",
	"..klmddccmmccddmlk..",
	"..kmmddddddddddmmk..",
	".kkgggmmmmmmmmgggkk.",
	"kllmmgmmmmmmmmgmmllk",
	"klmmmgmmccccmmgmmmlk",
	"kmmddgmmcwwcmmgddmmk",
	"kmmddgmmccccmmgddmmk",
	"kddddgmmmmmmmmgddddk",
	".kddk.kggggggk.kddk.",
	".kddk.kmmmmmmk.kddk.",
	"..kk..kmmddmmk..kk..",
	".....kmmk..kmmk.....",
	".....kddk..kddk.....",
	"....kdddk..kdddk....",
	"....kkkk....kkkk....",
];

const GOLEM_FRAME_2 = [
	"......kkkkkkkk......",
	"....kkllllllllkk....",
	"...kllmmmmmmmmllk...",
	"..klmddccmmccddmlk..",
	"..kmmddddddddddmmk..",
	".kkgggmmmmmmmmgggkk.",
	"kllmmgmmmmmmmmgmmllk",
	"klmmmgmmccccmmgmmmlk",
	"kmmddgmmcwwcmmgddmmk",
	"kmmddgmmccccmmgddmmk",
	"kddddgmmmmmmmmgddddk",
	".kddk.kggggggk.kddk.",
	".kddk.kmmmmmmk.kddk.",
	"..kk..kmmddmmk..kk..",
	"....kmmk....kmmk....",
	"....kddk....kddk....",
	"....kkkk....kkkk....",
	"....................",
];

// --- 7. BOSS: Dread Warden Reaper (24x22, 2-frame ominous float) ---
const BOSS_PALETTE: Record<string, string> = {
	k: "#09060c",
	c: "#221526",
	m: "#3c2038",
	r: "#8c1d35",
	R: "#d63851",
	g: "#d9a441",
	G: "#fae08c",
	b: "#d6cec2",
	e: "#ff6b6b",
	w: "#ffffff",
};

const BOSS_FRAME_1 = [
	"........k..kk..k........",
	".......kgkkGGkkgk.......",
	".......kggggggggk.......",
	"......kkrrrrrrrrkk......",
	".....krrccccccccrrk.....",
	"....krcbbbbbbbbbbcrk....",
	"....kcbkewkbbkewkbck....",
	"....kcbbbbkkkkbbbbck....",
	".....kcbbkbbbbkbbck.....",
	"...kkccrrrrrrrrrrcckk...",
	"..kccmmrrggggggrrmmcck..",
	".kccmmmccrrRRrrccmmmcck.",
	".kcmcccmccrRRrccmcccmck.",
	"kcck..kmmccRRccmmk..kcck",
	"kck...kmmmccccmmmk...kck",
	".k....kcmccccccmck....k.",
	".....kccmmccccmmcck.....",
	".....kccmccccccmcck.....",
	"....kccmmccccccmmcck....",
	"....kcck.kcccck.kcck....",
	"....kkk...kcck...kkk....",
	"...........kk...........",
];

const BOSS_FRAME_2 = [
	"........................",
	"........k..kk..k........",
	".......kgkkGGkkgk.......",
	".......kggggggggk.......",
	"......kkrrrrrrrrkk......",
	".....krrccccccccrrk.....",
	"....krcbbbbbbbbbbcrk....",
	"....kcbkewkbbkewkbck....",
	"....kcbbbbkkkkbbbbck....",
	".....kcbbkbbbbkbbck.....",
	"...kkccrrrrrrrrrrcckk...",
	"..kccmmrrggggggrrmmcck..",
	".kccmmmccrrRRrrccmmmcck.",
	".kcmcccmccrRRrccmcccmck.",
	"kcck..kmmccRRccmmk..kcck",
	"kck...kmmmccccmmmk...kck",
	".k....kcmccccccmck....k.",
	".....kccmmccccmmcck.....",
	"....kccmmccccccmmcck....",
	"....kcck.kcccck.kcck....",
	".....kk...kcck...kk.....",
	"...........kk...........",
];

// --- PICKUPS & WEAPON SPRITES ---
const GEM_GRID = [
	"...kk...",
	"..kllk..",
	".klwwlk.",
	"klwmmmlk",
	"klmmmmmk",
	".kmdmdk.",
	"..kddk..",
	"...kk...",
];

const HEART_GRID = [
	".kkk.kkk.",
	"krrrkrrrk",
	"krwwrrrrk",
	"krwrrrrdk",
	"krrrrrrdk",
	".krrrrdk.",
	"..krrdk..",
	"...kdk...",
	"....k....",
];

const MAGNET_GRID = [
	"..kkkkk..",
	".krrrrrk.",
	"krrkkkrbk",
	"krrk.kbbk",
	"krrk.kbbk",
	"kwwk.kwwk",
	"kwwk.kwwk",
	".kk...kk.",
];

const CHEST_GRID = [
	"..kkkkkkkkkk..",
	".kggggggggggk.",
	"kgbbbggggbbbgk",
	"kggggggggggggk",
	"kgbbggwwggbbgk",
	"kdddgwwwwgdddk",
	"kdddggggggdddk",
	"kddddddddddddk",
	".kkkkkkkkkkkk.",
];

const SCYTHE_GRID = [
	"....kkkkkk..",
	"..kkwwwwllk.",
	".kwwlllmmmk.",
	"kwllmmkkkk..",
	"klmmkkggk...",
	".kkk.kggk...",
	".....kddk...",
	"....kddk....",
	"...kddk.....",
	"..kggk......",
	"..kkk.......",
];

// --- ARCHITECTURAL COURTYARD PROPS ---
// Tall wrought-iron standing tripod torch brazier (14x18, 3-frame flame)
const BRAZIER_FRAME_1 = [
	"......k.......",
	".....kyk......",
	"....kywyk.....",
	"...koywyyk....",
	"...kooyyok....",
	"..kkroorokk...",
	".kggggggggggk.",
	".kllggggggddk.",
	"..kddddddddk..",
	"...kkddddkk...",
	".....kddk.....",
	".....kggk.....",
	".....kddk.....",
	"....kddddk....",
	"...kddkkddk...",
	"..kddk..kddk..",
	"..kkk....kkk..",
	"..............",
];

const BRAZIER_FRAME_2 = [
	".......k......",
	"......kyk.....",
	".....kywyk....",
	"...kkywyyok...",
	"...koyyyook...",
	"..kkroorokk...",
	".kggggggggggk.",
	".kllggggggddk.",
	"..kddddddddk..",
	"...kkddddkk...",
	".....kddk.....",
	".....kggk.....",
	".....kddk.....",
	"....kddddk....",
	"...kddkkddk...",
	"..kddk..kddk..",
	"..kkk....kkk..",
	"..............",
];

const BRAZIER_FRAME_3 = [
	"......k.......",
	".....koyk.....",
	"....kywyk.....",
	"....koywyok...",
	"...koyyyook...",
	"..kkroorokk...",
	".kggggggggggk.",
	".kllggggggddk.",
	"..kddddddddk..",
	"...kkddddkk...",
	".....kddk.....",
	".....kggk.....",
	".....kddk.....",
	"....kddddk....",
	"...kddkkddk...",
	"..kddk..kddk..",
	"..kkk....kkk..",
	"..............",
];

// Broken gothic stone pillar ruin (16x26)
const PILLAR_GRID = [
	"....kkkkkk......",
	"...kllllllkk....",
	"..klmmllmmllk...",
	"..kmmllllmmmk...",
	".kkllmmmmmmddk..",
	".kllllmmmmdddk..",
	"..kkddddddddkk..",
	"...klmddmmddk...",
	"...klmdmmdmdk...",
	"...klmdmmggdk...",
	"...klmdmggmdk...",
	"...klmdmmdmdk...",
	"...klmddmdmdk...",
	"...klmdmmdmdk...",
	"...klmdmmdmdk...",
	"...klmdmddmdk...",
	"...klmdmmdmdk...",
	"...kggdmmdmdk...",
	"..kggmmddmmddk..",
	".kllllmmmmddddk.",
	".klmmmmmmmmdddk.",
	"kkllllllllmddddk",
	"kllmmmmmmmmddddk",
	"kddddddddddddddk",
	".kkkkkkkkkkkkkk.",
	"................",
];

// Ornate gothic arched gravestone with cross relief & moss (14x16)
const GRAVESTONE_GRID = [
	"....kkkkkk....",
	"..kkllllllkk..",
	".kllmmmmmmllk.",
	".klmmmlmmmmlk.",
	".klmmmddmmmlk.",
	".klmddddddmlk.",
	".klmmmddmmmlk.",
	".klmmmddmmmlk.",
	".kmmmmmmmmddk.",
	".kmmmddmmmddk.",
	".kmmddddmmddk.",
	".kggmmmmmmddk.",
	"kkggddddddddkk",
	"kggddddddddddk",
	".kkkkkkkkkkkk.",
	"..............",
];

// Mossy courtyard rubble & bone shard (14x8)
const RUBBLE_GRID = [
	".....kkk......",
	"....klmmk.....",
	".kkkmdmmdk.kk.",
	"klmmdmggdkkbbk",
	"kddddggggkddbk",
	"kddddddddddddk",
	".kkkkkkkkkkkk.",
	"..............",
];

function hash2(x: number, y: number): number {
	let n = Math.imul(x, 374_761_393) + Math.imul(y, 668_265_263);
	n = (n ^ (n >>> 13)) >>> 0;
	n = Math.imul(n, 1_274_126_177) >>> 0;
	return ((n ^ (n >>> 16)) >>> 0) / 4_294_967_296;
}

function buildGothicFloorTile(): HTMLCanvasElement {
	// 256x256 seamless irregular ashlar masonry floor (drawn at 2x = 512x512 world units!)
	// Varied slab heights & widths, subtle warm-charcoal slate, weathered cracks, soil gaps & moss.
	const size = 256;
	const c = document.createElement("canvas");
	c.width = size;
	c.height = size;
	const ctx = c.getContext("2d");
	if (!ctx) return c;

	// Deep warm catacomb earth & mortar base
	ctx.fillStyle = "#110f16";
	ctx.fillRect(0, 0, size, size);

	// 10 varied row heights summing exactly to 256px (seamless vertical wrap)
	const rowHeights = [24, 30, 22, 28, 24, 32, 22, 26, 24, 24];
	// Per-row varied slab width patterns, each summing exactly to 256px (seamless horizontal wrap)
	const rowWidths: readonly (readonly number[])[] = [
		[44, 32, 52, 28, 48, 52],
		[36, 48, 32, 44, 56, 40],
		[52, 28, 40, 48, 36, 52],
		[32, 56, 36, 44, 40, 48],
		[48, 36, 44, 32, 52, 44],
		[40, 44, 56, 36, 44, 36],
		[28, 52, 36, 48, 40, 52],
		[44, 36, 48, 40, 52, 36],
		[56, 32, 40, 44, 36, 48],
		[36, 48, 32, 52, 44, 44],
	];

	let y = 0;
	for (let rIdx = 0; rIdx < rowHeights.length; rIdx += 1) {
		const rh = rowHeights[rIdx];
		const widths = rowWidths[rIdx];
		// Subtle horizontal stagger that wraps cleanly modulo 256
		let x = (rIdx * 37) % size;

		for (let cIdx = 0; cIdx < widths.length; cIdx += 1) {
			const rw = widths[cIdx];
			const h = hash2(rIdx * 31 + cIdx * 7 + 13, cIdx * 19 + rIdx * 5 + 41);

			// ~6% chance of a worn sunken earth/cobble patch instead of intact flagstone
			const isSunken = h < 0.06;

			// Helper to draw a rect wrapped horizontally across x = 0..256
			const fillWrapped = (
				rx: number,
				ry: number,
				w: number,
				hh: number,
				color: string,
			) => {
				if (w <= 0 || hh <= 0) return;
				ctx.fillStyle = color;
				const wx = ((rx % size) + size) % size;
				if (wx + w <= size) {
					ctx.fillRect(wx, ry, w, hh);
				} else {
					const first = size - wx;
					ctx.fillRect(wx, ry, first, hh);
					ctx.fillRect(0, ry, w - first, hh);
				}
			};

			if (isSunken) {
				// Worn dark soil & tiny pebble patch
				fillWrapped(x + 2, y + 2, rw - 4, rh - 4, "#15121a");
				for (let p = 0; p < 5; p += 1) {
					const px = x + 4 + Math.floor(hash2(rIdx + p * 3, cIdx * 11) * (rw - 10));
					const py = y + 4 + Math.floor(hash2(cIdx + p * 7, rIdx * 13) * (rh - 10));
					fillWrapped(px, py, 3, 2, "#221f2b");
				}
			} else {
				// Muted gothic slate with gentle natural color variation
				const delta = Math.floor((h - 0.5) * 9);
				const warm = h > 0.65 ? 2 : 0;
				const cr = 24 + delta + warm;
				const cg = 23 + delta;
				const cb = 31 + delta - warm;

				// Main stone body (with 1px mortar inset)
				fillWrapped(x + 1, y + 1, rw - 2, rh - 2, `rgb(${cr}, ${cg}, ${cb})`);

				// Subtle weathered top highlight & bottom lip (gentle contrast, no harsh bathroom grid!)
				fillWrapped(
					x + 3,
					y + 1,
					rw - 6,
					1,
					`rgb(${cr + 5}, ${cg + 5}, ${cb + 6})`,
				);
				fillWrapped(
					x + 2,
					y + rh - 2,
					rw - 4,
					1,
					`rgb(${cr - 5}, ${cg - 5}, ${cb - 6})`,
				);

				// Subtle chipped corner on select slabs
				if (h > 0.45 && h < 0.62) {
					fillWrapped(x + 1, y + 1, 2, 2, "#110f16");
				}

				// Subtle organic pixel speckles & pitting
				for (let s = 0; s < 6; s += 1) {
					const sx =
						x + 3 + Math.floor(hash2(rIdx * 17 + s, cIdx * 13 + 9) * (rw - 7));
					const sy =
						y + 3 + Math.floor(hash2(cIdx * 23 + s, rIdx * 7 + 5) * (rh - 7));
					fillWrapped(
						sx,
						sy,
						s % 3 === 0 ? 2 : 1,
						1,
						s % 2 === 0 ? "rgba(255,255,255,0.025)" : "rgba(0,0,0,0.14)",
					);
				}

				// Organic moss creeping from mortar seam (~14% of slabs, varied positions)
				if (h > 0.86) {
					const mx = x + 2 + Math.floor(hash2(rIdx, cIdx + 99) * Math.max(2, rw - 10));
					const atTop = hash2(cIdx, rIdx + 51) > 0.5;
					const my = atTop ? y + 1 : y + rh - 4;
					fillWrapped(mx, my, 5, 2, "#1f3028");
					fillWrapped(mx + 1, my + (atTop ? 2 : -1), 3, 1, "#2a4236");
				}

				// Subtle fracture crack (~18% of slabs)
				if (h > 0.14 && h < 0.32) {
					const cx0 = x + Math.floor(rw * 0.3);
					const cy0 = y + Math.floor(rh * 0.35);
					fillWrapped(cx0, cy0, 4, 1, "#14121c");
					fillWrapped(cx0 + 3, cy0 + 1, 4, 1, "#14121c");
					fillWrapped(cx0 + 6, cy0 + 2, 2, 2, "#14121c");
				}
			}

			x = (x + rw) % size;
		}
		y += rh;
	}

	return c;
}

export function getSurvivalAtlas(): SurvivalAtlas {
	if (cachedAtlas) return cachedAtlas;

	const brazierPal = {
		k: "#0b0810",
		d: "#272433",
		g: "#595368",
		l: "#847c96",
		r: "#b33b24",
		o: "#e3722b",
		y: "#f7c448",
		w: "#fff7cc",
	};

	const stonePal = {
		k: "#0c0b13",
		d: "#242332",
		m: "#3b3a4f",
		l: "#5b5973",
		g: "#273d32",
		b: "#cfc6b4",
	};

	cachedAtlas = {
		hero: buildFrameSet(
			[HERO_FRAME_IDLE, HERO_FRAME_RUN_A, HERO_FRAME_RUN_PASS, HERO_FRAME_RUN_B],
			HERO_PALETTE,
		),
		swarmer: buildFrameSet([BAT_FRAME_1, BAT_FRAME_2], BAT_PALETTE),
		ghoul: buildFrameSet([SKELETON_FRAME_1, SKELETON_FRAME_2], SKELETON_PALETTE),
		charger: buildFrameSet([HOUND_FRAME_1, HOUND_FRAME_2], HOUND_PALETTE),
		spitter: buildFrameSet([CULTIST_FRAME_1, CULTIST_FRAME_2], CULTIST_PALETTE),
		golem: buildFrameSet([GOLEM_FRAME_1, GOLEM_FRAME_2], GOLEM_PALETTE),
		boss: buildFrameSet([BOSS_FRAME_1, BOSS_FRAME_2], BOSS_PALETTE),
		gem1: renderPixelGrid(GEM_GRID, {
			k: "#091524",
			d: "#1d6396",
			m: "#3b9de0",
			l: "#7dd3fc",
			w: "#f0f9ff",
		}),
		gem2: renderPixelGrid(GEM_GRID, {
			k: "#081f16",
			d: "#157a52",
			m: "#2bbd7e",
			l: "#7bf0b8",
			w: "#ecfdf5",
		}),
		gem3: renderPixelGrid(GEM_GRID, {
			k: "#261607",
			d: "#b56918",
			m: "#e8a02e",
			l: "#fcd36a",
			w: "#fefce8",
		}),
		heart: renderPixelGrid(HEART_GRID, {
			k: "#1f080e",
			d: "#8f1d32",
			r: "#e03e52",
			w: "#ffd6dc",
		}),
		magnet: renderPixelGrid(MAGNET_GRID, {
			k: "#0d0f1a",
			r: "#d94350",
			b: "#3b82d6",
			w: "#e2e8f0",
		}),
		chest: renderPixelGrid(CHEST_GRID, {
			k: "#1a0e08",
			d: "#5e3319",
			b: "#8a4d25",
			g: "#e3ab3b",
			w: "#fff4bd",
		}),
		scythe: renderPixelGrid(SCYTHE_GRID, {
			k: "#14101c",
			d: "#5c4128",
			g: "#d9a441",
			m: "#9aa5b5",
			l: "#d8e0eb",
			w: "#ffffff",
		}),
		brazier: [
			renderPixelGrid(BRAZIER_FRAME_1, brazierPal),
			renderPixelGrid(BRAZIER_FRAME_2, brazierPal),
			renderPixelGrid(BRAZIER_FRAME_3, brazierPal),
		],
		pillar: renderPixelGrid(PILLAR_GRID, stonePal),
		gravestone: renderPixelGrid(GRAVESTONE_GRID, stonePal),
		rubble: renderPixelGrid(RUBBLE_GRID, stonePal),
		floorTile: buildGothicFloorTile(),
	};

	return cachedAtlas;
}
