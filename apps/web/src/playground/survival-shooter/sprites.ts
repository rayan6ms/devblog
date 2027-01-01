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
	wraith: SpriteFrameSet;
	charger: SpriteFrameSet;
	spitter: SpriteFrameSet;
	bloater: SpriteFrameSet;
	knight: SpriteFrameSet;
	necromancer: SpriteFrameSet;
	golem: SpriteFrameSet;
	boss: SpriteFrameSet;
	gem1: HTMLCanvasElement;
	gem2: HTMLCanvasElement;
	gem3: HTMLCanvasElement;
	gem4: HTMLCanvasElement;
	heart: HTMLCanvasElement;
	magnet: HTMLCanvasElement;
	chest: HTMLCanvasElement;
	chestOpen: HTMLCanvasElement;
	scythe: HTMLCanvasElement;
	evolvedScythe: HTMLCanvasElement;
	bossShard: HTMLCanvasElement[];
	spitterBolt: HTMLCanvasElement[];
	hexBolt: HTMLCanvasElement[];
	arcBolt: HTMLCanvasElement[];
	astralLance: HTMLCanvasElement[];
	dagger: HTMLCanvasElement;
	wraithDagger: HTMLCanvasElement;
	flask: HTMLCanvasElement;
	crucibleFlask: HTMLCanvasElement;
	frostShard: HTMLCanvasElement;
	axe: HTMLCanvasElement;
	deathAxe: HTMLCanvasElement[];
	cross: HTMLCanvasElement;
	heavenSword: HTMLCanvasElement;
	fireball: HTMLCanvasElement[];
	meteor: HTMLCanvasElement[];
	whipArc: HTMLCanvasElement[];
	sanguineArc: HTMLCanvasElement[];
	blightPool: HTMLCanvasElement[];
	cruciblePool: HTMLCanvasElement[];
	venomSmokeOuter: HTMLCanvasElement[];
	venomSmokeCore: HTMLCanvasElement[];
	abyssalSmokeOuter: HTMLCanvasElement[];
	abyssalSmokeCore: HTMLCanvasElement[];
	hellfirePillar: HTMLCanvasElement[];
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
					ch === "k" ? "#0c2238" : ch === "w" || ch === "e" || ch === "W" ? "#e0f2fe" : "#67c6e3";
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

// --- 6b. WRAITH: Spectral Banshee Phantom (16x18, 2-frame eerie ghostly float) ---
// Tattered pale cyan-violet shroud, glowing hollow eyes, wispy drifting tail — reads unmistakably as a ghost!
const WRAITH_PALETTE: Record<string, string> = {
	k: "#09101c", // deep phantom outline
	d: "#1d3a54", // deep shroud shadow
	m: "#3b7699", // mid etheric shroud
	l: "#8cd9f0", // bright ghostly cyan rim
	p: "#7c67b8", // subtle spectral violet underside
	w: "#ecfeff", // glowing eyes & icy highlight
};

const WRAITH_FRAME_1 = [
	".....kkkkkk.....",
	"....kllllllk....",
	"...klmmmmmmlk...",
	"..klmkkkkkkmlk..",
	"..kdkwdkkdwkdk..",
	"..kdkkkkkkkkdk..",
	"..kdmllllllmdk..",
	".kdmmllllllmmdk.",
	".kdm.kmmmmk.mdk.",
	".kpk.kmmmmk.kpk.",
	"..k..kdmmmk..k..",
	"....kddmmmdk....",
	"....kpdmmddk....",
	"...kppkddkppk...",
	"...kpk.kdk.kk...",
	"....k..kpk......",
	"........k.......",
	"................",
];

const WRAITH_FRAME_2 = [
	"................",
	".....kkkkkk.....",
	"....kllllllk....",
	"...klmmmmmmlk...",
	"..klmkkkkkkmlk..",
	"..kdkwdkkdwkdk..",
	"..kdkkkkkkkkdk..",
	"..kdmllllllmdk..",
	".kdmmllllllmmdk.",
	".kpk.kmmmmk.kpk.",
	"..k..kmmmmk..k..",
	"....kddmmmdk....",
	"...kppdmmddk....",
	"...kpk.kddkpk...",
	"....k..kpk.kk...",
	"......kpk.......",
	".......k........",
	"................",
];

// --- 6c. BLOATER: Cinder Husk / Volatile Fiend (18x18, 2-frame heavy lurch) ---
// Charred obsidian-ash hulk with glowing cracked molten amber-orange belly — telegraphs explosiveness at a glance!
const BLOATER_PALETTE: Record<string, string> = {
	k: "#0e0708", // soot outline
	d: "#291c22", // charred ash hide dark
	m: "#4a3238", // ashen skin mid
	l: "#735054", // highlight ridge
	r: "#b82820", // ember crack outer
	o: "#f26b21", // glowing molten belly
	y: "#fde047", // incandescent core
	w: "#fff9d6", // white-hot glint
};

const BLOATER_FRAME_1 = [
	".....kkkkkkkk.....",
	"....kllmmmmllk....",
	"...klmdykkydmlk...",
	"...kmddddddddmk...",
	"..kkmmddrrddmmkk..",
	".kllmmroooormmllk.",
	"kllmmrooyyoorrmllk",
	"kmmdmrooywyoorrmdk",
	"kmmdmrooyyyoorrmdk",
	"kdddkmroooormkdddk",
	".kddkmmrrrrmmkddk.",
	"..kk.kmmddmmk.kk..",
	".....kmdrrddk.....",
	"....kmmk..kmmk....",
	"....kddk..kddk....",
	"...kdddk..kdddk...",
	"...kkkk....kkkk...",
	"..................",
];

const BLOATER_FRAME_2 = [
	"..................",
	".....kkkkkkkk.....",
	"....kllmmmmllk....",
	"...klmdykkydmlk...",
	"...kmddddddddmk...",
	"..kkmmddrrddmmkk..",
	".kllmmroooormmllk.",
	"kllmmrooyyyoorrmlk",
	"kmmdmrooywyoorrmdk",
	"kmmdmrooyyyoorrmdk",
	"kdddkmroooormkdddk",
	".kddkmmrrrrmmkddk.",
	"..kk.kmmddmmk.kk..",
	".....kmdrrddk.....",
	".....kmmkkmmk.....",
	"....kddk..kddk....",
	"....kkkk..kkkk....",
	"..................",
];

// --- 6d. KNIGHT: Fallen Iron Templar (18x18, 2-frame disciplined armored march) ---
// Tall crimson helmet plume, dark riveted steel plate, glowing amber visor, antique-gold cross heater shield!
const KNIGHT_PALETTE: Record<string, string> = {
	k: "#0a0a12", // steel outline
	r: "#961e32", // crimson plume dark
	R: "#e63956", // crimson plume bright
	d: "#2e3545", // plate shadow
	s: "#5c6880", // steel plate mid
	S: "#a8b6cc", // polished steel rim
	w: "#eef2f7", // blade/steel glint
	g: "#c9963e", // antique gold cross trim
	G: "#fde08d", // visor / gold highlight
};

const KNIGHT_FRAME_1 = [
	".......kkkk.......",
	"......kRRrrk......",
	".....kRrrkkk......",
	".....kkkSSSkk.....",
	"....kSSssssSSk....",
	"....kSskGGksSk....",
	"....kSSssssSSk.k..",
	"..kkkkddssddkkkwk.",
	".kggggkssssskkwSk.",
	".kgSSgkssddskkwSk.",
	".kgGggkssssskkssk.",
	".kgSSgkddddddkgk..",
	"..kggk.kssssk.k...",
	"...kk..kssddk.....",
	"......kssk.kddk...",
	"......kddk..kddk..",
	"......kkkk...kkk..",
	"..................",
];

const KNIGHT_FRAME_2 = [
	".......kkkk.......",
	"......kRRrrk......",
	".....kRrrkkk......",
	".....kkkSSSkk.....",
	"....kSSssssSSk....",
	"....kSskGGksSk....",
	"....kSSssssSSk....",
	"..kkkkddssddkk.k..",
	".kggggkssssskkkwk.",
	".kgSSgkssddskkwSk.",
	".kgGggkssssskkwSk.",
	".kgSSgkddddddkssk.",
	"..kggk.kssssk.kgk.",
	"...kk..kssddk..k..",
	".....kddk.kssk....",
	"....kddk..kddk....",
	"....kkk...kkkk....",
	"..................",
];

// --- 6e. NECROMANCER: Crypt Necromancer (16x18, 2-frame arcane channeling sway) ---
// Horned royal-violet cowl, gold mantle clasps, glowing amethyst skull-staff that raises Crypt Bats!
const NECROMANCER_PALETTE: Record<string, string> = {
	k: "#0c0714", // deep outline
	d: "#271440", // dark robe shadow
	v: "#542785", // royal violet robe
	V: "#8b4ce0", // violet rim highlight
	p: "#d896ff", // glowing amethyst orb/eyes
	w: "#ffffff", // orb core
	g: "#c9963e", // antique gold collar/staff
	b: "#d6cec2", // tiny bone skull topper
};

const NECROMANCER_FRAME_1 = [
	"....kk....kk....",
	"....kVkkkkVk....",
	"....kVvvvvVk.kk.",
	"...kVvvkkvvVkppk",
	"...kvkpkpkvkkpwk",
	"...kvkkkkkvkkppk",
	"..kddvvggvvdkbk.",
	".kddvVVvvVVdkgk.",
	".kdv.kvvvvk.kgk.",
	"..k..kdvvdk.kgk.",
	"....kddvvddkkgk.",
	"...kddvVVvddkgk.",
	"...kddvvvvddkgk.",
	"..kddvVVvvvddkk.",
	"..kddddddddddk..",
	"...kkkkkkkkkk...",
	"................",
	"................",
];

const NECROMANCER_FRAME_2 = [
	"....kk....kk....",
	"....kVkkkkVk.kk.",
	"....kVvvvvVkpppk",
	"...kVvvkkvvVkpwk",
	"...kvkpkpkvkkppk",
	"...kvkkkkkvk.kbk",
	"..kddvvggvvdkgk.",
	".kddvVVvvVVdkgk.",
	".kdv.kvvvvk.kgk.",
	"..k..kdvvdk.kgk.",
	"....kddvvddkkgk.",
	"...kddvVVvddkgk.",
	"...kddvvvvddk.k.",
	"..kddvVVvvvddk..",
	"...kddddddddk...",
	"....kkkkkkkk....",
	"................",
	"................",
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

// Tier 3 Crimson Ruby Gem (9x9): bold faceted Vampire Survivors red gem for Elites & heavy foes
const RUBY_GEM_GRID = [
	"...kkk...",
	"..klllk..",
	".klwwmlk.",
	"klwmmmmmk",
	"klmmmmmmd",
	"kmmmmmdmk",
	".kmdmddk.",
	"..kdddk..",
	"...kkk...",
];

// Tier 4 Sovereign Star-Crystal (10x10): radiant gold-white star-cut mega XP gem (Bosses & merged XP pools)
const STAR_GEM_GRID = [
	"....kk....",
	"...kllk...",
	"..klwwlk..",
	".klwmmwlk.",
	"klwmwwmwlk",
	"klwmwwmwdk",
	".klmmmmddk",
	"..kdmdddk.",
	"...kdddk..",
	"....kkk...",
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

// Open Golden Treasure Chest (14x11) spilling blinding gold light & coins for the Jackpot burst!
const CHEST_OPEN_GRID = [
	".kkkkkkkkkkkk.",
	"kgbbggggggbbgk",
	"kggggggggggggk",
	"kddwwwwwwwwddk",
	"kdgwwwwwwwwgdk",
	".kggwwGGwwggk.",
	"kddgGwwwwGgddk",
	"kdddggggggdddk",
	"kddddgwwgddddk",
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

// Evolved Crimson Halberd (14x14 — larger, burning blood-crimson & gold gothic war-scythe)
const EVOLVED_SCYTHE_GRID = [
	".....kkkkkkkk.",
	"...kkwwRRRRRrk",
	"..kwwRRRrrrrdk",
	".kwRRrrkkkkkk.",
	"kwRRrkkGGgk...",
	"kRrrk.kGGgk...",
	".kkk..kddk....",
	".....kGddk....",
	"....kddk......",
	"...kddk.......",
	"..kGGk........",
	".kGwk.........",
	".kkk..........",
	"..............",
];

// --- COMBAT PROJECTILES (All pixel-art, facing +X, crisp dark outlines, 2-frame flicker) ---
// Dread Warden Boss Cursed Soul-Shard (15x9): jagged obsidian-rimmed blood-crystal spear with
// bone-gold rune core & tattered dark-crimson hellfire tail — zero smooth cartoon circles!
const BOSS_SHARD_FRAME_1 = [
	"......kkk......",
	"..kk.kdddkkk...",
	".kddkkdrRRrdkk.",
	"kddrrrRRGwwRRkk",
	".kdrRRRGwwwRRRk",
	"kddrrrRRGwwRRkk",
	".kddkkdrRRrdkk.",
	"..kk.kdddkkk...",
	"......kkk......",
];

const BOSS_SHARD_FRAME_2 = [
	".......kk......",
	"...kkkdddkk....",
	".kdrkddrRRrdkk.",
	"kddrrrRRGwwRRkk",
	"kddrRRRGwwwRRRk",
	"kddrrrRRGwwRRkk",
	".kdrkddrRRrdkk.",
	"...kkkdddkk....",
	".......kk......",
];

// Plague Cultist Spitter Noxious Blight Globule (13x9): jagged dripping bile fang, dark outline
const SPITTER_BOLT_FRAME_1 = [
	"....kk.......",
	"...kddkkk....",
	".kkddggGdkk..",
	"kddggGwwGgdk.",
	".kdgGwwwGggdk",
	"kddggGwwGgdk.",
	".kkddggGdkk..",
	"...kddkkk....",
	".....kk......",
];

const SPITTER_BOLT_FRAME_2 = [
	".....kk......",
	"..kkddkkk....",
	"kddgggGGdkk..",
	".kddgGwwGgdk.",
	"kddgGwwwGggdk",
	".kddgGwwGgdk.",
	"kddgggGGdkk..",
	"..kkddkkk....",
	"....kk.......",
];

// Crypt Necromancer Hex Bolt (13x9): jagged dark-violet amethyst arcane bolt, facing +X
const HEX_BOLT_FRAME_1 = [
	".....kk......",
	"..kkdddkkk...",
	".kddvvVVvdkk.",
	"kddvvVwwVVvdk",
	".kdvVwwwwVVvk",
	"kddvvVwwVVvdk",
	".kddvvVVvdkk.",
	"..kkdddkkk...",
	".....kk......",
];

const HEX_BOLT_FRAME_2 = [
	"......kk.....",
	"...kkdddkk...",
	"kddvvvVVvdkk.",
	".kddvVwwVVvdk",
	"kddvVwwwwVVvk",
	".kddvVwwVVvdk",
	"kddvvvVVvdkk.",
	"...kkdddkk...",
	"......kk.....",
];

// Arc Bolt (13x7): razor arcane arrow-lance with glowing cyan core & violet spark tail
const ARC_BOLT_FRAME_1 = [
	"......kkk....",
	"..kk.kccckk..",
	"kppkkccbwcckk",
	".kpccbbwwwwck",
	"kppkkccbwcckk",
	"..kk.kccckk..",
	"......kkk....",
];

const ARC_BOLT_FRAME_2 = [
	".......kk....",
	"...kkcccckk..",
	".kppkccbwcckk",
	"kppccbbwwwwck",
	".kppkccbwcckk",
	"...kkcccckk..",
	".......kk....",
];

// Evolved Astral Barrage Lance (16x9): gilded starlight spear with sweeping cyan-gold vanes
const ASTRAL_LANCE_FRAME_1 = [
	".......kkk......",
	".....kkGGgkk....",
	"..kk.kGccbckk...",
	"kcckkccbbwwbckk.",
	".kccbbbwwwwwwwck",
	"kcckkccbbwwbckk.",
	"..kk.kGccbckk...",
	".....kkGGgkk....",
	".......kkk......",
];

const ASTRAL_LANCE_FRAME_2 = [
	"........kk......",
	"....kkGGggkk....",
	".kckkGccbckkk...",
	".kcckccbbwwbckk.",
	"kcccbbbwwwwwwwck",
	".kcckccbbwwbckk.",
	".kckkGccbckkk...",
	"....kkGGggkk....",
	"........kk......",
];

// Phantom Dagger (14x7): crisp bevelled silver dagger with gold crossguard & crimson wrap
const DAGGER_GRID = [
	"....kk........",
	"...kggkkkk....",
	"krrkggSSwwkkk.",
	"kRRkgSSwwwwwSk",
	"krrkggssSSkkk.",
	"...kggkkkk....",
	"....kk........",
];

// Evolved Wraith Dagger (15x7): barbed crimson-violet spectral blade with bright white edge
const WRAITH_DAGGER_GRID = [
	"....kkk........",
	"..kkvVgkkkk....",
	"kRRkvVgVVwwkkk.",
	"krrkggVVwwwwwwk",
	"kRRkvVgvVwwkkk.",
	"..kkvVgkkkk....",
	"....kkk........",
];

// Alchemical Blight Flask (10x12): corked glass flask with bubbling green liquid
const FLASK_GRID = [
	"...kkkk...",
	"...kCCk...",
	"..kksskk..",
	"...kSSk...",
	"..kSggSk..",
	".kSggGggk.",
	"kSggwGgggk",
	"kdggGggggk",
	"kdggggggdk",
	".kddggddk.",
	"..kkkkkk..",
	"..........",
];

// Evolved Plague Crucible Flask (11x13): gilded ornate skull-flask with chartreuse-gold brew
const CRUCIBLE_FLASK_GRID = [
	"...kkkkk...",
	"...kGGGk...",
	"..kkgggkk..",
	"...kGGGk...",
	"..kGlllGk..",
	".kGllLllGk.",
	"kGllwLLllGk",
	"kdlLklkLldk",
	"kdlLLLLLldk",
	"kddlllllddk",
	".kkGGGGGkk.",
	"..kkkkkkk..",
	"...........",
];

// Glacial Cataclysm Frost Shard (13x7): jagged dark-blue outlined crystal ice splinter
const FROST_SHARD_GRID = [
	".....kkk.....",
	"...kkllckk...",
	".kkdcllwwckk.",
	"kdcllwwwwwwlk",
	".kkdcllwwckk.",
	"...kkllckk...",
	".....kkk.....",
];

// Executioner's Axe (14x14): heavy dark-steel double-beveled gothic war-axe with gleaming silver edge
const AXE_GRID = [
	"....kkkkkk....",
	"..kkwwSSsskk..",
	".kwwSSssddgsk.",
	"kwwSssddkkgssk",
	"kwwSsdskk.kssk",
	".kwwSsk.k..kk.",
	"..kkkk.kdk....",
	"......kdk.....",
	".....kdk......",
	"....kdk.......",
	"...kdk........",
	"..kggk........",
	"..kGgk........",
	"...kk.........",
];

// Evolved Death Spiral Reaper Axe (16x16, 2-frame blazing blood-crimson & gold battle-axe)
const DEATH_AXE_FRAME_1 = [
	"....kkkkkkkk....",
	"..kkRRwwGGRRkk..",
	".kRwwRrrGGrrRRk.",
	"kRwwRrrkGGkrrRRk",
	"kRwrRrkGwwGkrrdk",
	"kRrrrk.kGGk.krdk",
	".kRrk..kddk..kk.",
	"..kk...kGdk.....",
	"......kddk......",
	".....kddk.......",
	"....kGdk........",
	"...kddk.........",
	"..kGGk..........",
	".kGwwk..........",
	".kGGk...........",
	"..kk............",
];

const DEATH_AXE_FRAME_2 = [
	"...kkkkkkkkk....",
	"..kRGGwwRRGGkk..",
	".kRwwGrrRRrrRRk.",
	"kRwwRrrkGGkrrRRk",
	"kRwrRrkGwwGkrrdk",
	"kRrrrk.kGGk.krdk",
	".kRrk..kddk..kk.",
	"..kk...kGdk.....",
	"......kddk......",
	".....kddk.......",
	"....kGdk........",
	"...kddk.........",
	"..kGGk..........",
	".kGwwk..........",
	".kGGk...........",
	"..kk............",
];

// Silver Cross Boomerang (14x14): ornate spinning gothic silver-celestial cross with gold centerpiece
const CROSS_GRID = [
	".....kkkk.....",
	"....kSwwSk....",
	"....kSwcSk....",
	"....kSscSk....",
	".kkkkSscSkkkk.",
	"kSSwwsGGswwSSk",
	"kwwccGwwGccwwk",
	"kSSssgGGgssSSk",
	".kkkkSscSkkkk.",
	"....kSscSk....",
	"....kSwcSk....",
	"....kSwwSk....",
	".....kkkk.....",
	"..............",
];

// Evolved Heaven Sword (18x18): colossal gleaming radiant gold-and-white celestial broadsword
const HEAVEN_SWORD_GRID = [
	".............kkkk.",
	"............kGwwwk",
	"...........kGwGwwk",
	"..........kGwGwwGk",
	".........kGwGwwGk.",
	"........kGwGwwGk..",
	".......kGwGwwGk...",
	"..kkk.kGwGwwGk....",
	".kGwwkGwGwwGk.....",
	"..kGGgGwwGGk......",
	"...kggGGggk.......",
	"....kGGggk........",
	"...krrkGGgk.......",
	"..krRrk.kGGk......",
	".kGggk...kGwwk....",
	".kGwk.....kkk.....",
	"..kk..............",
	"..................",
];

// Ember Staff Fireball (15x9, 2-frame flickering jagged blazing orb, facing +X)
const FIREBALL_FRAME_1 = [
	".....kkkk......",
	"..kkkdrrdkkk...",
	".kdrkdrooOrrkk.",
	"kdrooOOyywwOork",
	".kdroOyywwwyOrk",
	"kdrooOOyywwOork",
	".kdrkdrooOrrkk.",
	"..kkkdrrdkkk...",
	".....kkkk......",
];

const FIREBALL_FRAME_2 = [
	"......kkk......",
	"...kkdrrdkkk...",
	"kdrkkdrooOrrkk.",
	".kdroOOyywwOork",
	"kddroOyywwwyOrk",
	".kdroOOyywwOork",
	"kdrkkdrooOrrkk.",
	"...kkdrrdkkk...",
	"......kkk......",
];

// Evolved Inferno Meteor (19x13, 2-frame colossal roaring molten hellfire meteor, facing +X)
const METEOR_FRAME_1 = [
	"........kkkkk......",
	".....kkkddrrrkkk...",
	"..kkkdrrroOOrrddkk.",
	".kdrkdrroOyyOorrrkk",
	"kdroorOOyywwwyOOrrk",
	".kdroOyywwwwwwyOork",
	"kdroOOywwwwwwwwyOrk",
	".kdroOyywwwwwwyOork",
	"kdroorOOyywwwyOOrrk",
	".kdrkdrroOyyOorrrkk",
	"..kkkdrrroOOrrddkk.",
	".....kkkddrrrkkk...",
	"........kkkkk......",
];

const METEOR_FRAME_2 = [
	".........kkkk......",
	"....kkkkddrrrkkk...",
	".kdrkdrrroOOrrddkk.",
	"kdrkkdrroOyyOorrrkk",
	".kdroOrOyywwwyOOrrk",
	"kddroOyywwwwwwyOork",
	"kdroOOywwwwwwwwyOrk",
	"kddroOyywwwwwwyOork",
	".kdroOrOyywwwyOOrrk",
	"kdrkkdrroOyyOorrrkk",
	".kdrkdrrroOOrrddkk.",
	"....kkkkddrrrkkk...",
	".........kkkk......",
];

// Dread Warden Boss Hellfire Pillar (18x28, 2-frame flickering gothic crimson-gold flame spire)
// Replaces crude flat rectangles on Boss Abyssal Sigil detonation!
const HELLFIRE_PILLAR_1 = [
	"........kk........",
	".......kddk.......",
	"......kdrdk.......",
	".....kdrRdk.......",
	"....kdrRRdk.kk....",
	"....kdrRRdkkdk....",
	"...kdrRRGRdkdk....",
	"...kdrRGGRrdk.....",
	"..kdrRRGGGRdk.....",
	"..kdrRGGwGRdk.....",
	".kdrRRGwwGRrdk....",
	".kdrRGGwwGRrdk.k..",
	".kdrRGwwwGRrdkkdk.",
	"kdrRRGwwwGRRrddk..",
	"kdrRGGwwwGGRrdk...",
	"kdrRGGwwwGGRrdk...",
	"kdrRRGwwwGRRrdk...",
	"kdrRRGwwwGRRrdk...",
	".kdrRGwwwGRRrdk...",
	".kdrRGGwGGRRrdk...",
	".kdrRRGGGRRRrdk...",
	"..kdrRRRRRRrrdk...",
	"..kdrRRRRRRrrdk...",
	".kddrrrrrrrrddk...",
	".kdddrRRRRrdddck..",
	"..kkdddddddddkk...",
	"....kkkkkkkkk.....",
	"..................",
];

const HELLFIRE_PILLAR_2 = [
	".........kk.......",
	"........kddk......",
	".......kdrdk......",
	"......kdrRdk......",
	"...kk.kdrRRdk.....",
	"...kdkkdrRRdk.....",
	"...kdkdrRRGRdk....",
	"....kdrRGGRrdk....",
	"....kdrRRGGGRdk...",
	"....kdrRGGwGRdk...",
	"...kdrRRGwwGRrdk..",
	".k.kdrRGGwwGRrdk..",
	"kdkkdrRGwwwGRrdk..",
	".kdddrRGwwwGRRrdk.",
	"..kdrRGGwwwGGRrdk.",
	"..kdrRGGwwwGGRrdk.",
	"..kdrRRGwwwGRRrdk.",
	"..kdrRRGwwwGRRrdk.",
	"..kdrRGwwwGRRrdk..",
	"..kdrRGGwGGRRrdk..",
	"..kdrRRGGGRRRrdk..",
	"..kdrRRRRRRrrdk...",
	"..kdrRRRRRRrrdk...",
	".kddrrrrrrrrddk...",
	".kdddrRRRRrdddck..",
	"..kkdddddddddkk...",
	"....kkkkkkkkk.....",
	"..................",
];

/**
 * Generates a crisp 2-frame pixel-art horizontal crescent whip wave sprite facing +X
 * (Hunter's Whip steel-crimson crack or Evolved Sanguine Lash blazing crimson-gold lash).
 * Crisp 1px dark outline, gleaming razor leading edge, tapered lash tail, zero smooth vector blur!
 */
function buildPixelWhipArcFrames(
	w: number,
	h: number,
	palette: {
		outline: string;
		shadow: string;
		mid: string;
		bright: string;
		core: string;
	},
): HTMLCanvasElement[] {
	const frames: HTMLCanvasElement[] = [];
	const midY = (h - 1) * 0.5;

	for (let f = 0; f < 2; f += 1) {
		const c = document.createElement("canvas");
		c.width = w;
		c.height = h;
		const ctx = c.getContext("2d");
		if (!ctx) {
			frames.push(c);
			continue;
		}

		// Mask levels: 0=empty, 1=shadow, 2=mid, 3=bright, 4=core
		const mask = new Uint8Array(w * h);
		for (let x = 2; x < w - 2; x += 1) {
			const t = (x - 2) / Math.max(1, w - 5); // 0 near hunter -> 1 at whip tip
			// Sweeping curved crescent spine with slight frame crackle offset
			const curve = Math.sin(t * Math.PI) * (h * 0.24) * (f === 0 ? -1 : -0.78);
			const wave = Math.sin(t * Math.PI * 3 + f * 1.9) * 0.7;
			const centerY = midY + curve + wave;
			// Tapered crescent thickness: thin at handle, bold cleave belly at 55-82%, whip crack point at tip
			const thickness = Math.pow(Math.sin(t * Math.PI), 0.72) * (h * 0.24) * (0.45 + 0.75 * t);

			for (let y = 1; y < h - 1; y += 1) {
				const dy = y - centerY;
				const absDy = Math.abs(dy);
				if (absDy <= thickness) {
					const norm = absDy / Math.max(0.5, thickness);
					// Leading upper/outer edge gleams brightest
					const leading = dy < 0 ? 0.24 : 0;
					const score = 1 - norm + leading + (t > 0.72 ? 0.2 : 0);
					let lvl = 1;
					if (score > 0.92) lvl = 4;
					else if (score > 0.66) lvl = 3;
					else if (score > 0.36) lvl = 2;
					mask[y * w + x] = lvl;
				}
			}
		}

		// Paint crisp 1px dark outline + stepped color bands
		for (let y = 0; y < h; y += 1) {
			for (let x = 0; x < w; x += 1) {
				const v = mask[y * w + x];
				if (v === 0) {
					const adj =
						(x > 0 && mask[y * w + x - 1] > 0) ||
						(x < w - 1 && mask[y * w + x + 1] > 0) ||
						(y > 0 && mask[(y - 1) * w + x] > 0) ||
						(y < h - 1 && mask[(y + 1) * w + x] > 0);
					if (adj) {
						ctx.fillStyle = palette.outline;
						ctx.fillRect(x, y, 1, 1);
					}
					continue;
				}
				ctx.fillStyle =
					v === 4
						? palette.core
						: v === 3
							? palette.bright
							: v === 2
								? palette.mid
								: palette.shadow;
				ctx.fillRect(x, y, 1, 1);
			}
		}

		// Crackling whip-tip pixel sparks
		const tipX = w - 4;
		const tipY = Math.round(midY + (f === 0 ? -2 : 1));
		ctx.fillStyle = palette.core;
		ctx.fillRect(tipX, tipY, 2, 2);
		ctx.fillStyle = palette.bright;
		ctx.fillRect(tipX - 3, tipY - 3, 1, 1);
		ctx.fillRect(tipX - 2, tipY + 3, 1, 1);

		frames.push(c);
	}

	return frames;
}

// 4x4 Bayer ordered-dithering threshold matrix (0..15) for seamless soft-edged pixel smoke clouds
const BAYER_4X4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/**
 * Builds 3 organic, soft-feathered Bayer-dithered pixel-art smoke puff variants (zero hard outline!)
 * so consecutive Nightshade Trail / Abyssal Mire nodes fuse into ONE continuous billowing smoke ribbon.
 */
function buildPixelSmokePuffs(
	color: string,
	highlightColor: string,
	radiusRatio: number,
	seedOffset: number,
): HTMLCanvasElement[] {
	const size = 36;
	const half = size * 0.5;
	const puffs: HTMLCanvasElement[] = [];

	for (let v = 0; v < 3; v += 1) {
		const c = document.createElement("canvas");
		c.width = size;
		c.height = size;
		const ctx = c.getContext("2d");
		if (!ctx) {
			puffs.push(c);
			continue;
		}

		// 4 overlapping cloud sub-lobes create an organic billowing smoke silhouette
		const lobes: Array<[number, number, number]> = [
			[half, half, 14.5 * radiusRatio],
			[
				half + Math.cos(v * 2.1 + seedOffset) * 4.5,
				half + Math.sin(v * 2.1 + seedOffset) * 3.8,
				11.2 * radiusRatio,
			],
			[
				half + Math.cos(v * 2.1 + 2.2 + seedOffset) * 5.2,
				half + Math.sin(v * 2.1 + 2.2 + seedOffset) * 4.2,
				10.4 * radiusRatio,
			],
			[
				half + Math.cos(v * 2.1 + 4.3 + seedOffset) * 4.8,
				half + Math.sin(v * 2.1 + 4.3 + seedOffset) * 4.5,
				9.8 * radiusRatio,
			],
		];

		for (let y = 0; y < size; y += 1) {
			for (let x = 0; x < size; x += 1) {
				let density = 0;
				for (let li = 0; li < lobes.length; li += 1) {
					const [lx, ly, lr] = lobes[li];
					const d = Math.hypot(x + 0.5 - lx, y + 0.5 - ly);
					if (d < lr) {
						const contrib = 1 - d / lr;
						if (contrib > density) density = contrib;
					}
				}
				if (density <= 0.04) continue;

				// Smoothstep falloff combined with 4x4 Bayer dithering -> wispy feathered pixel smoke!
				const smooth = density * density * (3 - 2 * density);
				const threshold = (BAYER_4X4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
				if (smooth > threshold * 0.92) {
					ctx.fillStyle = smooth > 0.68 && (x + y) % 2 === 0 ? highlightColor : color;
					ctx.fillRect(x, y, 1, 1);
				}
			}
		}

		puffs.push(c);
	}

	return puffs;
}

/**
 * Generates a crisp 2-frame 36x36 pixelated organic miasma/plague puddle sprite
 * with irregular stepped edges, dark seepage outline, discrete color bands, and pixel bubbles.
 * Completely eliminates smooth blurry radial-gradient circles on the gothic stone floor!
 */
function buildPixelPoolFrames(palette: {
	edge: string;
	outer: string;
	mid: string;
	inner: string;
	bubble: string;
	spark: string;
}): HTMLCanvasElement[] {
	const size = 36;
	const half = size * 0.5;
	const frames: HTMLCanvasElement[] = [];

	for (let f = 0; f < 2; f += 1) {
		const c = document.createElement("canvas");
		c.width = size;
		c.height = size;
		const ctx = c.getContext("2d");
		if (!ctx) {
			frames.push(c);
			continue;
		}

		// First pass: determine organic ragged mask using angular harmonics + deterministic noise
		const mask = new Uint8Array(size * size);
		for (let y = 0; y < size; y += 1) {
			for (let x = 0; x < size; x += 1) {
				const dx = x + 0.5 - half;
				const dy = y + 0.5 - half;
				const dist = Math.hypot(dx, dy);
				const ang = Math.atan2(dy, dx);
				// Organic jagged puddle boundary (non-circular, fits gothic flagstones)
				const lobe =
					Math.sin(ang * 3 + 0.4) * 1.45 +
					Math.cos(ang * 5 - 1.1) * 1.15 +
					Math.sin(ang * 7 + f * 0.5) * 0.65;
				const n = (hash2(x * 3 + 7, y * 5 + 19) - 0.5) * 1.3;
				const edgeR = 14.4 + lobe + n;
				if (dist <= edgeR) {
					const ratio = dist / Math.max(1, edgeR);
					mask[y * size + x] = ratio < 0.46 ? 3 : ratio < 0.78 ? 2 : 1;
				}
			}
		}

		// Second pass: paint crisp quantized bands + 1px dark seepage outline
		for (let y = 0; y < size; y += 1) {
			for (let x = 0; x < size; x += 1) {
				const v = mask[y * size + x];
				if (v === 0) {
					// Draw 1px dark outline if adjacent to puddle interior
					const adj =
						(x > 0 && mask[y * size + x - 1] > 0) ||
						(x < size - 1 && mask[y * size + x + 1] > 0) ||
						(y > 0 && mask[(y - 1) * size + x] > 0) ||
						(y < size - 1 && mask[(y + 1) * size + x] > 0);
					if (adj) {
						ctx.fillStyle = palette.edge;
						ctx.fillRect(x, y, 1, 1);
					}
					continue;
				}

				const dither = (x + y) % 2 === 0;
				const speckle = hash2(x + f * 29, y * 7 + 3);
				if (v === 3) {
					ctx.fillStyle = speckle > 0.72 ? palette.inner : palette.mid;
				} else if (v === 2) {
					ctx.fillStyle = dither && speckle > 0.5 ? palette.mid : palette.outer;
				} else {
					ctx.fillStyle = speckle > 0.62 ? palette.outer : palette.edge;
				}
				ctx.fillRect(x, y, 1, 1);
			}
		}

		// Third pass: animated pixel blisters / venom bubbles
		const bubbles: ReadonlyArray<readonly [number, number, number]> =
			f === 0
				? [
						[11, 12, 2],
						[22, 15, 2],
						[15, 23, 2],
						[20, 21, 1],
						[14, 15, 1],
					]
				: [
						[12, 11, 1],
						[23, 14, 2],
						[14, 22, 1],
						[19, 19, 2],
						[16, 13, 2],
					];
		for (let bi = 0; bi < bubbles.length; bi += 1) {
			const [bx, by, bs] = bubbles[bi];
			if (mask[by * size + bx] >= 2) {
				ctx.fillStyle = palette.edge;
				ctx.fillRect(bx - 1, by, bs + 2, bs);
				ctx.fillRect(bx, by - 1, bs, bs + 2);
				ctx.fillStyle = palette.bubble;
				ctx.fillRect(bx, by, bs, bs);
				ctx.fillStyle = palette.spark;
				ctx.fillRect(bx, by, 1, 1);
			}
		}

		frames.push(c);
	}

	return frames;
}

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
			const fillWrapped = (rx: number, ry: number, w: number, hh: number, color: string) => {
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
				fillWrapped(x + 3, y + 1, rw - 6, 1, `rgb(${cr + 5}, ${cg + 5}, ${cb + 6})`);
				fillWrapped(x + 2, y + rh - 2, rw - 4, 1, `rgb(${cr - 5}, ${cg - 5}, ${cb - 6})`);

				// Subtle chipped corner on select slabs
				if (h > 0.45 && h < 0.62) {
					fillWrapped(x + 1, y + 1, 2, 2, "#110f16");
				}

				// Subtle organic pixel speckles & pitting
				for (let s = 0; s < 6; s += 1) {
					const sx = x + 3 + Math.floor(hash2(rIdx * 17 + s, cIdx * 13 + 9) * (rw - 7));
					const sy = y + 3 + Math.floor(hash2(cIdx * 23 + s, rIdx * 7 + 5) * (rh - 7));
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
		wraith: buildFrameSet([WRAITH_FRAME_1, WRAITH_FRAME_2], WRAITH_PALETTE),
		charger: buildFrameSet([HOUND_FRAME_1, HOUND_FRAME_2], HOUND_PALETTE),
		spitter: buildFrameSet([CULTIST_FRAME_1, CULTIST_FRAME_2], CULTIST_PALETTE),
		bloater: buildFrameSet([BLOATER_FRAME_1, BLOATER_FRAME_2], BLOATER_PALETTE),
		knight: buildFrameSet([KNIGHT_FRAME_1, KNIGHT_FRAME_2], KNIGHT_PALETTE),
		necromancer: buildFrameSet([NECROMANCER_FRAME_1, NECROMANCER_FRAME_2], NECROMANCER_PALETTE),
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
		gem3: renderPixelGrid(RUBY_GEM_GRID, {
			k: "#1f060c",
			d: "#881337",
			m: "#e11d48",
			l: "#fb7185",
			w: "#fff1f2",
		}),
		gem4: renderPixelGrid(STAR_GEM_GRID, {
			k: "#261505",
			d: "#b45309",
			m: "#f59e0b",
			l: "#fde047",
			w: "#ffffff",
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
		chestOpen: renderPixelGrid(CHEST_OPEN_GRID, {
			k: "#1a0e08",
			d: "#5e3319",
			b: "#8a4d25",
			g: "#e3ab3b",
			G: "#fde047",
			w: "#fffbeb",
		}),
		scythe: renderPixelGrid(SCYTHE_GRID, {
			k: "#14101c",
			d: "#5c4128",
			g: "#d9a441",
			m: "#9aa5b5",
			l: "#d8e0eb",
			w: "#ffffff",
		}),
		evolvedScythe: renderPixelGrid(EVOLVED_SCYTHE_GRID, {
			k: "#16070c",
			d: "#5e1524",
			r: "#c92a47",
			R: "#ff667c",
			g: "#c9963e",
			G: "#fae08c",
			w: "#fff9e6",
		}),
		bossShard: [
			renderPixelGrid(BOSS_SHARD_FRAME_1, {
				k: "#0e050a",
				d: "#5c0f22",
				r: "#a81d39",
				R: "#e63956",
				G: "#f5b85b",
				w: "#fff4dc",
			}),
			renderPixelGrid(BOSS_SHARD_FRAME_2, {
				k: "#0e050a",
				d: "#5c0f22",
				r: "#a81d39",
				R: "#e63956",
				G: "#f5b85b",
				w: "#fff4dc",
			}),
		],
		spitterBolt: [
			renderPixelGrid(SPITTER_BOLT_FRAME_1, {
				k: "#08140d",
				d: "#1d5c32",
				g: "#4bbf5c",
				G: "#9cf272",
				w: "#ecffe0",
			}),
			renderPixelGrid(SPITTER_BOLT_FRAME_2, {
				k: "#08140d",
				d: "#1d5c32",
				g: "#4bbf5c",
				G: "#9cf272",
				w: "#ecffe0",
			}),
		],
		hexBolt: [
			renderPixelGrid(HEX_BOLT_FRAME_1, {
				k: "#0d0618",
				d: "#3b1766",
				v: "#7c3aed",
				V: "#c4b5fd",
				w: "#f5f3ff",
			}),
			renderPixelGrid(HEX_BOLT_FRAME_2, {
				k: "#0d0618",
				d: "#3b1766",
				v: "#7c3aed",
				V: "#c4b5fd",
				w: "#f5f3ff",
			}),
		],
		arcBolt: [
			renderPixelGrid(ARC_BOLT_FRAME_1, {
				k: "#09101d",
				p: "#8c6be6",
				c: "#49b8e0",
				b: "#9ee8ff",
				w: "#ffffff",
			}),
			renderPixelGrid(ARC_BOLT_FRAME_2, {
				k: "#09101d",
				p: "#8c6be6",
				c: "#49b8e0",
				b: "#9ee8ff",
				w: "#ffffff",
			}),
		],
		astralLance: [
			renderPixelGrid(ASTRAL_LANCE_FRAME_1, {
				k: "#140c06",
				g: "#c97a16",
				G: "#fde047",
				c: "#c084fc",
				b: "#fff4b8",
				w: "#ffffff",
			}),
			renderPixelGrid(ASTRAL_LANCE_FRAME_2, {
				k: "#140c06",
				g: "#c97a16",
				G: "#fde047",
				c: "#c084fc",
				b: "#fff4b8",
				w: "#ffffff",
			}),
		],
		dagger: renderPixelGrid(DAGGER_GRID, {
			k: "#0d0912",
			r: "#8f1e32",
			R: "#e0485e",
			g: "#d9a441",
			s: "#7d889e",
			S: "#c5d0e3",
			w: "#f8fafc",
		}),
		wraithDagger: renderPixelGrid(WRAITH_DAGGER_GRID, {
			k: "#061416",
			r: "#0f766e",
			R: "#2dd4bf",
			g: "#fde047",
			v: "#0891b2",
			V: "#99f6e4",
			w: "#ffffff",
		}),
		flask: renderPixelGrid(FLASK_GRID, {
			k: "#0b120d",
			C: "#b88450",
			s: "#8ea0b5",
			S: "#cedce8",
			d: "#246e35",
			g: "#52c461",
			G: "#a9f7a8",
			w: "#ffffff",
		}),
		crucibleFlask: renderPixelGrid(CRUCIBLE_FLASK_GRID, {
			k: "#0c120b",
			g: "#b37d2b",
			G: "#f5d073",
			d: "#236b2c",
			l: "#6ee85d",
			L: "#d9ff70",
			w: "#ffffff",
		}),
		frostShard: renderPixelGrid(FROST_SHARD_GRID, {
			k: "#081726",
			d: "#256996",
			c: "#67c6e3",
			l: "#c2f2ff",
			w: "#ffffff",
		}),
		axe: renderPixelGrid(AXE_GRID, {
			k: "#0c0d14",
			d: "#543b24",
			g: "#c9963e",
			G: "#f7dc88",
			s: "#64748b",
			S: "#cbd5e1",
			w: "#f8fafc",
		}),
		deathAxe: [
			renderPixelGrid(DEATH_AXE_FRAME_1, {
				k: "#14060b",
				d: "#521422",
				r: "#bd2241",
				R: "#ff5c72",
				g: "#c9963e",
				G: "#fcd36a",
				w: "#fff9e6",
			}),
			renderPixelGrid(DEATH_AXE_FRAME_2, {
				k: "#14060b",
				d: "#521422",
				r: "#bd2241",
				R: "#ff5c72",
				g: "#c9963e",
				G: "#fcd36a",
				w: "#fff9e6",
			}),
		],
		cross: renderPixelGrid(CROSS_GRID, {
			k: "#09111d",
			s: "#6b829e",
			S: "#c9d9eb",
			c: "#7dd3fc",
			g: "#c9963e",
			G: "#fde047",
			w: "#ffffff",
		}),
		heavenSword: renderPixelGrid(HEAVEN_SWORD_GRID, {
			k: "#140d07",
			r: "#8f1d32",
			R: "#e63956",
			g: "#b88228",
			G: "#fde047",
			w: "#ffffff",
		}),
		fireball: [
			renderPixelGrid(FIREBALL_FRAME_1, {
				k: "#160708",
				d: "#7a1919",
				r: "#d93624",
				o: "#f97316",
				O: "#fb923c",
				y: "#fde047",
				w: "#fffbeb",
			}),
			renderPixelGrid(FIREBALL_FRAME_2, {
				k: "#160708",
				d: "#7a1919",
				r: "#d93624",
				o: "#f97316",
				O: "#fb923c",
				y: "#fde047",
				w: "#fffbeb",
			}),
		],
		meteor: [
			renderPixelGrid(METEOR_FRAME_1, {
				k: "#14050d",
				d: "#5e0d2e",
				r: "#e11d48",
				o: "#fb7185",
				O: "#fde047",
				y: "#fef9c3",
				w: "#ffffff",
			}),
			renderPixelGrid(METEOR_FRAME_2, {
				k: "#14050d",
				d: "#5e0d2e",
				r: "#e11d48",
				o: "#fb7185",
				O: "#fde047",
				y: "#fef9c3",
				w: "#ffffff",
			}),
		],
		whipArc: buildPixelWhipArcFrames(48, 18, {
			outline: "#12070c",
			shadow: "#7c1d32",
			mid: "#d9465f",
			bright: "#e2e8f0",
			core: "#ffffff",
		}),
		sanguineArc: buildPixelWhipArcFrames(52, 22, {
			outline: "#180408",
			shadow: "#7a0826",
			mid: "#ff1e4d",
			bright: "#fde047",
			core: "#ffffff",
		}),
		blightPool: buildPixelPoolFrames({
			edge: "rgba(14, 34, 20, 0.72)",
			outer: "rgba(33, 88, 44, 0.56)",
			mid: "rgba(70, 166, 78, 0.58)",
			inner: "rgba(128, 224, 114, 0.62)",
			bubble: "rgba(169, 247, 168, 0.85)",
			spark: "rgba(235, 255, 232, 0.92)",
		}),
		cruciblePool: buildPixelPoolFrames({
			edge: "rgba(38, 28, 6, 0.84)",
			outer: "rgba(130, 108, 14, 0.66)",
			mid: "rgba(198, 214, 34, 0.7)",
			inner: "rgba(250, 240, 88, 0.78)",
			bubble: "rgba(255, 250, 170, 0.94)",
			spark: "rgba(255, 255, 240, 0.98)",
		}),
		venomSmokeOuter: buildPixelSmokePuffs(
			"rgba(64, 22, 108, 0.42)",
			"rgba(96, 36, 156, 0.48)",
			1.05,
			0.4,
		),
		venomSmokeCore: buildPixelSmokePuffs(
			"rgba(154, 72, 230, 0.46)",
			"rgba(208, 138, 255, 0.56)",
			0.68,
			2.1,
		),
		abyssalSmokeOuter: buildPixelSmokePuffs(
			"rgba(52, 8, 34, 0.58)",
			"rgba(142, 18, 84, 0.6)",
			1.12,
			1.3,
		),
		abyssalSmokeCore: buildPixelSmokePuffs(
			"rgba(244, 63, 142, 0.6)",
			"rgba(255, 168, 214, 0.68)",
			0.74,
			3.7,
		),
		hellfirePillar: [
			renderPixelGrid(HELLFIRE_PILLAR_1, {
				k: "#0f050a",
				c: "#2b0d17",
				d: "#6e1127",
				r: "#bd2241",
				R: "#f24461",
				G: "#f7c454",
				w: "#fff6d6",
			}),
			renderPixelGrid(HELLFIRE_PILLAR_2, {
				k: "#0f050a",
				c: "#2b0d17",
				d: "#6e1127",
				r: "#bd2241",
				R: "#f24461",
				G: "#f7c454",
				w: "#fff6d6",
			}),
		],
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
