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
	gargoyle: SpriteFrameSet;
	bloater: SpriteFrameSet;
	knight: SpriteFrameSet;
	vampire: SpriteFrameSet;
	necromancer: SpriteFrameSet;
	executioner: SpriteFrameSet;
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
	chakram: HTMLCanvasElement;
	prismStar: HTMLCanvasElement[];
	bone: HTMLCanvasElement;
	ossuarySkull: HTMLCanvasElement[];
	ravenFeather: HTMLCanvasElement;
	eclipseFeather: HTMLCanvasElement;
	raven: HTMLCanvasElement[];
	eclipseRaven: HTMLCanvasElement[];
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

// --- 1. HERO: Gothic Vampire Hunter (22x24, 4-frame idle + crisp running stride) ---
// Iconic plumed witch-hunter tricorn, shadowed determined gaze, billowing scarlet hunter mantle,
// crisscrossed brass-buckled leather bandolier, steel-indigo tailcoat, and silver-bracered hunter gloves.
const HERO_PALETTE: Record<string, string> = {
	k: "#09070f", // deep obsidian outline & brim shadow
	h: "#272742", // deep steel-indigo coat & hat shadow
	m: "#464870", // hunter trenchcoat mid
	l: "#8d94bf", // moonlight steel-slate rim highlight
	W: "#eef4ff", // crisp silver hat-rim & bracer glint
	r: "#a31b34", // rich crimson mantle & scarf shadow
	R: "#f03c5d", // vivid scarlet cloak & feather plume
	p: "#ff99ab", // bright feather plume tip & cloak highlight
	s: "#edd4b6", // warm hunter visage
	e: "#fff9d6", // piercing determined eyes under shadowed brim
	g: "#d99b38", // antique gold hatband, buckles & boot cuffs
	G: "#fde68a", // gleaming gold clasp specular
	u: "#75472a", // leather cross-bandolier & hunter gloves
	b: "#1d1a2c", // tall leather hunter boots
};

// Frame 0: Balanced hunter stance (scarlet plume arched, crimson mantle poised, tall boots planted)
const HERO_FRAME_IDLE = [
	"......kkkkk...........",
	"....kkRpRRkk..........",
	"...kRRrkkllhhk........",
	"..kRrk.kllmmhhk.......",
	"..krk..kggGGgggk......",
	"...k.kkWllllllWkk.....",
	"....kllkkkkkkkkllk....",
	".....kkkskekekkkk.....",
	".....krrksssskrk......",
	"...kkrrRRRRRRrrkk.....",
	"..krrRRhhmggmhhRrk....",
	".krrRRhhmugGmmhhRrk...",
	".krrkhhmmmuummhhkWuk..",
	"krrk.khhmmumhhk.kuuk..",
	"krk..khhmGGmhhk..kk...",
	".k...khhmmmmhhk.......",
	".....khhmhhmhhk.......",
	".....khhk..khhk.......",
	".....kbgk..kbgk.......",
	".....kbbk..kbbk.......",
	".....kbbk..kbbk.......",
	"......kk....kk........",
	"......................",
	"......................",
];

// Frame 1: Left-leg forward stride, scarlet mantle & hat plume streaming back-left
const HERO_FRAME_RUN_A = [
	"......................",
	".....kkkkkk...........",
	"...kkRpRRRkk..........",
	"..kRRrkkllhhk.........",
	".kRrk..kllmmhhk.......",
	"..kk...kggGGgggk......",
	".....kkWllllllWkk.....",
	"....kllkkkkkkkkllk....",
	".....kkkskekekkkk.....",
	"...krrrrksssskrk......",
	"..krrrrRRRRRRrrkk.....",
	".krrrRRhhmggmhhRrk....",
	"krrrRRhhmugGmmhhWuk...",
	"krrkhhmmmuummhhkuuk...",
	"krk..khhmGGmhhk..kk...",
	".k...khhmmmmhhk.......",
	"....khhmhk.khhmhk.....",
	"....khhk....khhk......",
	"...kbgk......kbgk.....",
	"...kbbk......kbbk.....",
	"...kkk........kbbk....",
	"...............kk.....",
	"......................",
	"......................",
];

// Frame 2: Mid-stride passing lift (taller silhouette, legs crossing cleanly under flaring coat)
const HERO_FRAME_RUN_PASS = [
	"......kkkkk...........",
	"....kkRpRRkk..........",
	"...kRRrkkllhhk........",
	"..kRrk.kllmmhhk.......",
	"..krk..kggGGgggk......",
	"...k.kkWllllllWkk.....",
	"....kllkkkkkkkkllk....",
	".....kkkskekekkkk.....",
	"...krrrrksssskrk......",
	"..krrrrRRRRRRrrkk.....",
	".krrrRRhhmggmhhRrk....",
	".krrkhhmmugGmmhhRrk...",
	"..kk.khhmmuummhhkWuk..",
	".....khhmGGmhhk.kuuk..",
	".....khhmmmmhhk..kk...",
	"......khhmhhhk........",
	"......khhkhhk.........",
	"......kbgkbgk.........",
	"......kbbkbbk.........",
	".......kbbkk..........",
	"........kk............",
	"......................",
	"......................",
	"......................",
];

// Frame 3: Right-leg forward stride, scarlet cape flaring wide, opposite arm swing
const HERO_FRAME_RUN_B = [
	"......................",
	".....kkkkkk...........",
	"...kkRpRRRkk..........",
	"..kRRrkkllhhk.........",
	".kRrk..kllmmhhk.......",
	"..kk...kggGGgggk......",
	".....kkWllllllWkk.....",
	"....kllkkkkkkkkllk....",
	".....kkkskekekkkk.....",
	"...krrrrksssskrk......",
	"..krrrrRRRRRRrrkk.....",
	".krrrRRhhmggmhhRrk....",
	"krrrRhhmmugGmmhhRrk...",
	".krrkhhmmuummhhkWuk...",
	"..kk.khhmGGmhhk.kk....",
	".....khhmmmmhhk.......",
	"....khhmhk.kmhhk......",
	"....khhk....khhk......",
	"...kbgk......kbgk.....",
	"...kbbk......kbbk.....",
	"...kbbk.......kkk.....",
	"....kk................",
	"......................",
	"......................",
];

// --- 2. SWARMER: Gothic Crypt Bat (22x14, 2-frame wide scalloped crimson wingbeat) ---
// Tall pointed ears, blazing amber eyes, open snarling maw with twin ivory fangs & glowing scarlet scalloped wings!
const BAT_PALETTE: Record<string, string> = {
	k: "#0b060d", // deep outline & snarling mouth void
	d: "#3d1120", // dark crimson fur shadow & wing bones
	p: "#751e34", // furry ruby-crimson body
	l: "#c4455d", // crisp ear, brow & wing-bone highlight
	r: "#9e1c38", // deep crimson wing webbing
	R: "#f54967", // glowing translucent scarlet membrane
	e: "#fde047", // blazing golden-amber eyes
	f: "#ffffff", // razor-sharp twin vampire fangs
};

const BAT_FRAME_1 = [
	".kkk..............kkk.",
	"klllkk..k....k..kklllk",
	"kdlRRlkklk..klkklRRldk",
	".kdRRrklppkkpplkrRRdk.",
	".kdRrrkppppppppkrrRdk.",
	"..kdrkkeppppppekkrdk..",
	"...kdkppkfkkfkppkdk...",
	"....k.kppkkkkppk.k....",
	".......kppppppk.......",
	"........kddddk........",
	".........kddk.........",
	"..........kk..........",
	"......................",
	"......................",
];

const BAT_FRAME_2 = [
	"......................",
	"........k....k........",
	".......klk..klk.......",
	"....kkklppkkpplkkk....",
	"..kklllpppppppplllkk..",
	".kdlRRkeppppppekRRldk.",
	"kdlRRrppkfkkfkpprRRldk",
	"kdRRrk.kppkkppk.krRRdk",
	"kdRrk...kppppk...krRdk",
	".kdk....kddddk....kdk.",
	"..k......kddk......k..",
	"..........kk..........",
	"......................",
	"......................",
];

// --- 3. GHOUL: Catacomb Skeleton Raider (20x20, 2-frame armed 3/4 march with scimitar slash) ---
// Sculpted 3/4 cranium with ember eye sockets, exposed pale ribcage, tattered violet burial shroud,
// cracked iron-rimmed wooden buckler & curved notched scimitar swinging between poised and slash frames!
const SKELETON_PALETTE: Record<string, string> = {
	k: "#0a0812", // deep gothic outline & hollow socket
	b: "#eee6d8", // bleached catacomb bone highlight
	s: "#a69d91", // aged bone shadow
	d: "#433d4f", // deep rib shadow & sword hilt
	e: "#ff5247", // burning ember eye glow
	c: "#3b2647", // tattered burial shroud dark
	C: "#6e4c85", // tattered burial shroud highlight
	u: "#7a4e32", // cracked wooden buckler planks
	w: "#8b96a8", // notched blade steel & iron buckler rim
	W: "#eef4fc", // honed curved scimitar edge
};

const SKELETON_FRAME_1 = [
	"......kkkkk.....kk..",
	".....kbbbbbk...kWWk.",
	"....kbbbssbbk.kWWwk.",
	"....kskekbkek.kWwk..",
	".....kbbdkbbk.kWwk..",
	".....kbsbsbk..kwk...",
	"..kkkcccccckk.kwk...",
	".kCCccbbbbcckkdwk...",
	"kCwwckdbdbkckkbbk...",
	"kwuuwkbbbbk..ksk....",
	"kwuuwkdkdk....k.....",
	".kwwkccbbcck........",
	"..kk.kbsbsbk........",
	"....kbbk..kbbk......",
	"...ksk.....ksk......",
	"...kbbk.....kbbk....",
	"...ksk.......ksk....",
	"....k.........k.....",
	"....................",
	"....................",
];

const SKELETON_FRAME_2 = [
	"....................",
	"......kkkkk......kkk",
	".....kbbbbbk....kWWk",
	"....kbbbssbbk..kWwk.",
	"....kskekbkek.kWwk..",
	".....kbbdkbbk.kwk...",
	".....kbsbsbk.kwk....",
	"..kkkcccccckkdwk....",
	".kCCccbbbbcckbbk....",
	"kCwwckdbdbkcksk.....",
	"kwuuwkbbbbk..k......",
	"kwuuwkdkdk..........",
	".kwwkccbbcck........",
	"..kk.kbsbsbk........",
	".....ksk.kbbk.......",
	".....kbbk.ksk.......",
	".....ksk..kbbk......",
	"......k....ksk......",
	"............k.......",
	"....................",
];

// --- 4. CHARGER: Abyssal Hellhound (24x16, 2-frame ferocious flame-maned gallop) ---
// Charred crimson-obsidian dire hound in full bounding stride: pinned ears, open fanged maw, roaring dorsal flame-mane & whipping flame tail!
const HOUND_PALETTE: Record<string, string> = {
	k: "#0a060a", // abyssal outline & jaw void
	d: "#301620", // charred crimson-black shadow
	m: "#5e2934", // dark demonic mahogany-crimson hide
	l: "#964c54", // warm ember-lit fur ridge
	r: "#e03124", // molten crimson ember & maw glow
	o: "#fb851e", // blazing hellfire orange
	y: "#fde047", // incandescent eye & flame tips
	w: "#fff7d6", // razor-sharp ivory fangs
};

const HOUND_FRAME_1 = [
	"..............kk.kk.....",
	".........kk..kllkdlk....",
	"........kyorkkllmllkk...",
	".kk....kororrrllmylllkk.",
	"kyok..krrkdlmllllmllllkk",
	".korkkddmllmmmmmlmmkkwkk",
	"..kdmddmmmmmmmddmkrkk.k.",
	"...kddmmmmmddddmmkkwkk..",
	"..kddmmk.....kkmmmmlk...",
	".kddmk........kdmkkmlk..",
	"kddk...........kdk..klmk",
	"krk.............kk...krk",
	".k....................k.",
	"........................",
	"........................",
	"........................",
];

const HOUND_FRAME_2 = [
	"........................",
	".......kk....kk.kk......",
	"......kyok..kllkdlk.....",
	"..kk..kororkkllmllkk....",
	".kyokkororrrllmylllkk...",
	"..korkrrkdlmllllmllllkk.",
	"...kdmddmllmmmmmlmmkkwkk",
	"....kddmmmmmmmddmkrkk.k.",
	"....kddmmmmmdddmmkkwkk..",
	".....kddmmk...kkmmmlk...",
	"......kddmmk..kdmmlk....",
	".......kddmk.klmmk......",
	"........kddk.klmk.......",
	".........krk.krk........",
	"..........k...k.........",
	"........................",
];

// --- 5. SPITTER: Plague Doctor Cultist (22x20, 2-frame swaying alchemist with dripping brass censer) ---
// Wide-brimmed gothic plague hat, curved ivory beak mask, glowing toxic lime lens, layered emerald capelet & crooked brass blight censer-staff!
const CULTIST_PALETTE: Record<string, string> = {
	k: "#080d0b", // deep gothic outline
	d: "#18382d", // deep emerald cloak shadow
	m: "#2a6650", // rich viridian alchemist coat
	l: "#4da881", // bright emerald-jade capelet & hat brim rim
	s: "#9aa8a0", // shadowed bone beak
	S: "#e3ede7", // crisp pale ivory plague beak
	e: "#8df052", // glowing toxic plague lens, belt vial & censer brew
	w: "#f2ffe0", // blazing specular core & flare
	g: "#d49a3a", // antique brass hatband, clasps & censer staff
};

const CULTIST_FRAME_1 = [
	".....kkkkk.....kkkk...",
	"....kllmmlk...kggggk..",
	"..kkmmggmmkk.kgk..kgk.",
	".kllllmmllllkkgk.keek.",
	"..kkmdkgeSkkkkgk.kewk.",
	"...kddkSSSSk.kgk.keek.",
	"....kdkkssSSkkgk..gk..",
	"..kkllmggmkk.kgk..k...",
	".kllmllggllmkkdk......",
	".kdmllllmmmmllgk......",
	"kddmddmmmemmmkgk......",
	"kddmmmmmmgmmmkgk......",
	"kddmmlmmmmmdkkgk......",
	".kddmmmmmmmdk.gk......",
	".kddmmlmmmmdk.gk......",
	"..kddmmmmddk..gk......",
	"..kddkdmmdk...gk......",
	"..kdk.kddk....k.......",
	"...k...kk.............",
	"......................",
];

const CULTIST_FRAME_2 = [
	"...............kkkk...",
	".....kkkkk....kggggk..",
	"....kllmmlk..kgk..kgk.",
	"..kkmmggmmkk.kgk.kewk.",
	".kllllmmllllkkgk.kwwk.",
	"..kkmdkgwSkkkkgk.keek.",
	"...kddkSSSSk.kgk..gk..",
	"....kdkkssSSkkgk..ek..",
	"..kkllmggmkk.kgk..k...",
	".kllmllggllmkkdk......",
	".kdmllllmmmmllgk......",
	"kddmddmmmemmmkgk......",
	"kddmmmmmmgmmmkgk......",
	".kddmmlmmmmdkkgk......",
	".kddmmmmmmmdk.gk......",
	"..kddmmlmmddk.gk......",
	"..kddkdmmdk...k.......",
	"...kk.kddk............",
	".......kk.............",
	"......................",
];

// --- 6. GOLEM: Runed Stone Titan (24x22, 2-frame heavy mossy monolith stomp) ---
// Towering craggy blue-basalt boulder shoulders, ancient crypt moss, recessed glowing monolith head, diamond gold rune-heart & crushing boulder fists!
const GOLEM_PALETTE: Record<string, string> = {
	k: "#090b12", // deep stone fissure & outline
	d: "#252e40", // dark basalt stone shadow
	m: "#4a5a75", // carved monolith mid-stone
	l: "#8599b8", // crisp chiseled boulder ridge
	s: "#bfd0eb", // sharp top-edge rock glint
	v: "#3d7850", // ancient crypt moss
	g: "#d48c28", // carved rune outer gold
	c: "#fbbf24", // glowing golden rune core & eyes
	w: "#fff8d6", // incandescent rune heart & flare
};

const GOLEM_FRAME_1 = [
	"...kkkkk.........kkk....",
	"..ksvvllk..kkkk.ksslk...",
	".kslvvmmlkkssllkklmmlk..",
	"kslmmmmmlkllmmllkllmmlk.",
	"klmmgmmmlkmckckmkllmmdk.",
	"kmmdggmmmmddddddkmmmdmk.",
	"kdmddmmmmllmmgmmllmmddk.",
	"kdddkmmmmlmmgcgcmlmkddk.",
	"kddmkmmmmmmgcwcwgmklmdk.",
	"kdddkmmmmmmmgcgmmkklgmk.",
	"klmdkkmmddmmmgmmmkkmmmk.",
	"kmmddkkmmdddmmmmk.kmmmk.",
	"kddddk.kmmddmmddk.kdddk.",
	".kkkk..kmmmddddmk..kkk..",
	"......kllmmk..kvmmk.....",
	".....kmmmk....kmmk......",
	"....kddmmk.....kmmk.....",
	"....kdddk......kddk.....",
	"...kddddk......kdddk....",
	"...kkkkk.......kkkkk....",
	"........................",
	"........................",
];

const GOLEM_FRAME_2 = [
	"........................",
	"...kkkkk.........kkk....",
	"..ksvvllk..kkkk.ksslk...",
	".kslvvmmlkkssllkklmmlk..",
	"kslmmmmmlkllmmllkllmmlk.",
	"klmmgmmmlkmwkwkmkllmmdk.",
	"kmmdggmmmmddddddkmmmdmk.",
	"kdmddmmmmllmmgmmllmmddk.",
	"kdddkmmmmlmmgcwcmlmkddk.",
	"kddmkmmmmmmgcwwwgmklmdk.",
	"klmdkmmmmmmmgcwgmkklgmk.",
	"kmmddkkmmddmmgmmmkkmmmk.",
	"kddddkkmmdddmmmmk.kdddk.",
	".kkkk..kmmddmmddk..kkk..",
	".......kmmmddddmk.......",
	".......kmmmk.kvmmk......",
	"......kddmmk.kmmk.......",
	"......kdddk..kddk.......",
	".....kddddk..kdddk......",
	".....kkkkk...kkkkk......",
	"........................",
	"........................",
];

// --- 6b. WRAITH: Spectral Banshee Phantom (20x20, 2-frame haunting ghostly glide) ---
// Draped gothic cowl with blazing hollow eyes, reaching tattered spectral claw, and sweeping cyan-to-violet comet tail!
const WRAITH_PALETTE: Record<string, string> = {
	k: "#080b16", // abyssal phantom outline & hollow cowl void
	v: "#2d1e54", // deep twilight violet tail fade
	p: "#6547a6", // spectral violet shadow & wispy edge
	d: "#205075", // deep etheric teal-blue fold
	m: "#469bc2", // mid ghostly cyan shroud
	l: "#92e4fa", // bright luminous cyan rim
	c: "#dcf8ff", // pale icy highlight & claw glow
	w: "#ffffff", // blazing spectral eyes
};

const WRAITH_FRAME_1 = [
	"......kkkk..........",
	"....kkclllk.........",
	"...kclmllmlk........",
	"..kdlmkkkkmlk.......",
	"..kdmkkkwkwkk.......",
	"...kdkkkkkkk........",
	"...kdlmmkkkk........",
	"..kdlmmmlllk...kk...",
	".kpdmmllmmllkklclk..",
	"kvpdmmmlmmmlllmlkck.",
	"kppdmmddppmk.kdk..k.",
	".kpkpmddppk..kpk....",
	"..k.kppdppk...k.....",
	"...kppvppk..........",
	"..kppvvpk...........",
	".kppvvpk............",
	"kppvkk..............",
	"kvk.................",
	".k..................",
	"....................",
];

const WRAITH_FRAME_2 = [
	"....................",
	"......kkkk..........",
	"....kkclllk.........",
	"...kclmllmlk........",
	"..kdlmkkkkmlk.......",
	"..kdmkkkwkwkk.......",
	"...kdkkkkkkk........",
	"...kdlmmkkkk........",
	"..kdlmmmlllkk..kk...",
	".kpdmmllmmllkklclk..",
	"kvpdmmmlmmmlllmlkck.",
	"kppdmmddppmk.kdk..k.",
	".kpkpmddppk..kpk....",
	"..k.kppvppk...k.....",
	"...kppvvpk..........",
	"...kvppvk...........",
	"..kvvvkk............",
	".kvkk...............",
	"..kk................",
	"....................",
];

// --- 6c. BLOATER: Cinder Husk / Volatile Fiend (20x20, 2-frame heavy lurch with swelling magma sacs) ---
// Hunched volcanic pumice-ash boomer with rupturing lava hump, distended pulsing molten belly, glowing ember jaw & lurching stride!
const BLOATER_PALETTE: Record<string, string> = {
	k: "#0b070a", // charred soot outline & deep crust crease
	d: "#2b242e", // dark volcanic ash hide
	m: "#524654", // charred pumice mid-skin
	l: "#857685", // crisp ashen rim highlight
	r: "#c92a1d", // deep molten ember rim
	o: "#f97316", // blazing lava bulge
	y: "#fde047", // incandescent volatile core
	w: "#fffef0", // white-hot rupture peak
};

const BLOATER_FRAME_1 = [
	"...kkkkkk...........",
	"..krooyookk.........",
	".kroywyyorkkkk......",
	".kroyyyorkllllk.....",
	"kdmrooorlkmykyk.....",
	"kdmrrmmllkmdmkk.....",
	"kddmmrmmmkddork.....",
	"kddmmroooormmllkk...",
	"kmdmrooyyoorrmmmlk..",
	"kmdrooywyoorrmkmmk..",
	"kdkmrooyyyoorrkddk..",
	".kkdmrrooooorrmkk...",
	"..kddmmrrrrrmmk.....",
	"...kddmmddmmmk......",
	"..kddmk..kmmmk......",
	".kddmk....kmmk......",
	".kddk......kddk.....",
	"..kk........kk......",
	"....................",
	"....................",
];

const BLOATER_FRAME_2 = [
	"..kkkkkkk...........",
	".krooywookk.........",
	"kroywwyyorkkkk......",
	"kroywyyorkllllk.....",
	"kdmrooyorkmykyk.....",
	"kdmrrmmllkmdmkk.....",
	"kddmmrrooyddork.....",
	"kddmmrooyyormmllkk..",
	"kmdmrooywyyorrmmmlk.",
	"kmdrooywwyyorrmkmmk.",
	"kdkmrooyyyyoorrkddk.",
	".kkdmrrooooorrmmkk..",
	"..kddmmrrrrrmmk.....",
	"...kddmmddmmmk......",
	"....kddmkmmmk.......",
	"....kddkkmmk........",
	"...kddk..kddk.......",
	"...kkk....kkk.......",
	"....................",
	"....................",
];

// --- 6d. KNIGHT: Fallen Iron Templar (22x20, 2-frame disciplined armored march with broadsword swing) ---
// Sweeping crimson plume, visored steel greathelm with blazing amber eyes, crimson-gold cross kite shield & gleaming long broadsword!
const KNIGHT_PALETTE: Record<string, string> = {
	k: "#090a12", // deep plate outline & visor void
	r: "#991b32", // deep crimson plume & heraldic shield field
	R: "#f03a5c", // vivid crimson plume gleam
	d: "#2d3547", // dark iron plate shadow
	s: "#63738f", // burnished steel mid-plate
	S: "#b6c5de", // polished silver-steel highlight
	w: "#f5f9ff", // razor blade edge & armor specular
	g: "#d49535", // antique Templar gold trim, belt & hilt
	G: "#fde08d", // blazing visor glow & gold cross highlight
};

const KNIGHT_FRAME_1 = [
	"...kkkkk.........k....",
	"..kRRrrrkk......kwk...",
	".kRrrkkSSSkk....kwSk..",
	".krk..kSssSSk...kwSk..",
	"..k...kskGkGk...kwSk..",
	"......kSssSSk...kwSk..",
	"..kkkkkddssdk...kwSk..",
	".kggggkSssssSk.kgggk..",
	".kgrGgkssSSssk.kSgk...",
	".kgGGgkssSSsskkkgk....",
	".kgrGgkssggsskkdk.....",
	".kgrrgkddddddkkk......",
	"..kggkksssssk.........",
	"...kk.kssddsk.........",
	".....kSSk.kddk........",
	"....kssk...kddk.......",
	"....kddk...kddk.......",
	"....kkkk....kkk.......",
	"......................",
	"......................",
];

const KNIGHT_FRAME_2 = [
	"......................",
	"....kkkkk..........kk.",
	"..kkRRrrrk........kwSk",
	".kRrrkkSSSkk.....kwSk.",
	".krk..kSssSSk...kwSk..",
	"..k...kskGwGk...kwSk..",
	"......kSssSSk..kwSk...",
	"..kkkkkddssdk..kgsk...",
	".kggggkSssssSkkggGk...",
	".kgrGgkssSSsskkSgk....",
	".kgGGgkssSSssk.kdk....",
	".kgrGgkssggssk..k.....",
	".kgrrgkddddddk........",
	"..kggk.kssssk.........",
	"...kk..kssddk.........",
	"......kddk.kSSk.......",
	".....kddk..kddk.......",
	".....kkk...kkkk.......",
	"......................",
	"......................",
];

// --- 6e. NECROMANCER: Crypt Necromancer (22x20, 2-frame arcane channeling sway) ---
// Pointed royal-violet cowl, embroidered gold stole, sweeping cloak & twin bone-horn summoning staff with synced eye/orb flare!
const NECROMANCER_PALETTE: Record<string, string> = {
	k: "#090612", // abyssal outline & deep cowl void
	d: "#2b1647", // deep crypt-violet shadow
	v: "#5e2b97", // royal amethyst-violet robe
	V: "#9c5ef0", // vivid violet cloth highlight
	p: "#e09cff", // glowing necromantic amethyst aura & eyes
	w: "#ffffff", // blazing orb core & summoning eye flare
	g: "#d49535", // antique gold trim & staff shaft
	y: "#fae08c", // burnished gold clasp, staff collar & embroidery glint
	b: "#e8dfd2", // pale crypt-bone horn prongs & skeletal hand
};

const NECROMANCER_FRAME_1 = [
	"....kkk......k....k...",
	"...kVVkk....kbk..kbk..",
	"....kVvvkk..kbkppkbk..",
	"...kVvvvVk..kbkpwkbk..",
	"...kvkkkkVk..kbbppk...",
	"...kvkpkpkk...kbbk....",
	"....kvkkkkk...kyyk....",
	"..kkVvvygvvkk..kgk....",
	".kVvvvVggVvvkk.kgk....",
	"kVdvvvvgvvvvVVkbbk....",
	"kddvvvygvvvvkkkgk.....",
	"kddvvvvgvvvdk.kgk.....",
	"kddvvvygvvvdk.kgk.....",
	"kddvvvvgvvvdk.kgk.....",
	".kddvvygvvvdk.kgk.....",
	".kdvvvvgvvdk..kgk.....",
	".kddkkdvvgdk..kgk.....",
	".kdk..kdddk....k......",
	"..k....kkk............",
	"......................",
];

const NECROMANCER_FRAME_2 = [
	".............k..p.k...",
	"....kkk.....kbk..kbk..",
	"...kVVkk....kbkpwkbk..",
	"....kVvvkk..kbkwwkbk..",
	"...kVvvvVk...kbbppk...",
	"...kvkkkkVk...kbbk....",
	"...kvkwkwkk...kyyk....",
	"....kvkkkkk....kgk....",
	"..kkVvvygvvkk..kgk....",
	".kVvvvVggVvvkkbbk.....",
	"kVdvvvvgvvvvVVkkgk....",
	"kddvvvygvvvvk.kgk.....",
	"kddvvvvgvvvdk.kgk.....",
	".kddvvygvvvdk.kgk.....",
	".kddvvvgvvvdk.kgk.....",
	"..kdvvvgvvdk..kgk.....",
	"..kddkdvvgdk...k......",
	"...kk.kdddk...........",
	".......kkk............",
	"......................",
];

// --- 6f. GARGOYLE: Stone Cathedral Gargoyle (24x20, 2-frame wide-winged swoop) ---
// Weathered gothic cathedral limestone demon with outward-curving stone horns, flaring ruby eyes, massive scalloped bat-wings & clawed talons!
const GARGOYLE_PALETTE: Record<string, string> = {
	k: "#0b090c", // deep chiseled outline & wing crease
	d: "#3d373a", // deep carved stone shadow
	m: "#6e6664", // weathered cathedral stone mid
	l: "#a69c94", // sunlit chiseled stone edge
	w: "#e3dbd0", // sharp horn, wing-spine & talon highlight
	r: "#b81d3d", // deep ruby eye embers
	e: "#ff3b5f", // blazing ruby eyes
	p: "#ffd6df", // fierce white-pink eye flare on downstroke
};

const GARGOYLE_FRAME_1 = [
	".kkk....k......k....kkk.",
	"kwwllkkkwk....kwkkkllwwk",
	"kllmmllkllk..kllkllmmllk",
	"kdmmdmmlkllllllklmmdmmdk",
	".kdmdmmmdmmllmmddmmdmdk.",
	".kddkmmkrekmmkerkmmkddk.",
	"..kk.kdmmkdkkdkmmdk.kk..",
	".....kkdmmllllmmdkk.....",
	"......kmmlmddmlmmk......",
	".....kllmkmmmmkmllk.....",
	"....kllmk.kddk.kmllk....",
	"....kwmk.kmmddk.kmwk....",
	".....kk..kdmmdk..kk.....",
	"........kdk..kdk........",
	".......kdk....kdk.......",
	"......kwlk....klwk......",
	".......kk......kk.......",
	"........................",
	"........................",
	"........................",
];

const GARGOYLE_FRAME_2 = [
	"........................",
	"........k......k........",
	".......kwk....kwk.......",
	"........kllmmllk........",
	".......kmmllllmmk.......",
	"...kkkkkdepkkpedkkkkk...",
	"..kkwwllkmdkkdkmllwwkk..",
	".kwwlmmllmmllmmllmmlwwk.",
	"kllmmdmmmlmddmlmmmdmmllk",
	"kdmmdkmmkmmmmmmkmmkdmmdk",
	"kdmk.kdkkllmmllkkdk.kmdk",
	".kk...k.kwmddmwk.k...kk.",
	".........kdmmdk.........",
	"........kdk..kdk........",
	".......kdk....kdk.......",
	"......kwlk....klwk......",
	".......kk......kk.......",
	"........................",
	"........................",
	"........................",
];

// --- 6g. VAMPIRE: Crimson Count Aristocrat (24x20, 2-frame gothic opera-cape glide with silver dueling rapier) ---
// Tall crimson-lined Dracula collar, widow's-peak pale visage, gold cravat brooch, billowing indigo-scarlet cape & poised/lunging needle rapier!
const VAMPIRE_PALETTE: Record<string, string> = {
	k: "#08060d", // deep gothic outline
	c: "#26203e", // midnight indigo opera cloak & hair
	m: "#4e4275", // moonlight-lit velvet rim & hair sheen
	r: "#9e1732", // deep blood-scarlet cape lining
	R: "#f0385a", // vivid crimson collar, lining gleam & eyes
	p: "#cbbec0", // gaunt pale cheek shadow
	s: "#f5efe9", // stark alabaster vampire skin
	g: "#f2be4b", // gleaming gold cravat brooch & rapier guard
	w: "#f0f7ff", // razor-sharp silver rapier blade gleam
};

const VAMPIRE_FRAME_1 = [
	"....kk....kkk...........",
	"...kmRk..kcmck..........",
	"..kmRrk.kcmmcck.........",
	"..kcRrk.ksksssk.........",
	"...kcRrk.pRsRsk.........",
	"...kcrRkkppsssk......kk.",
	"..kmcrRrkcggcrk.....kwk.",
	".kmccrRrrkggRrk....kwk..",
	".kmccrRrcmmmRrk...kwk...",
	"kmcccrRrcmmmRrrk.kwk....",
	"kmccrRrcmmmmRrrkkgk.....",
	"kcccrRrcmmmmrRckskgk....",
	"kcccrRrcccccrrckkggk....",
	".kccrRccccccrrck.kk.....",
	".kccrkcckcckcrk.........",
	"..kck.kckcck.k..........",
	"..kk...k.kk.............",
	"........................",
	"........................",
	"........................",
];

const VAMPIRE_FRAME_2 = [
	"........................",
	"....kk....kkk...........",
	"...kmRk..kcmck..........",
	"..kmRrk.kcmmcck.........",
	"..kcRrk.ksksssk.........",
	"...kcRrk.pRsRsk.........",
	"...kcrRkkppsssk.........",
	"..kmcrRrkcggcrk.........",
	".kmccrRrrkggRrk.........",
	".kmccrRrcmmmRrk..kk.....",
	"kmcccrRrcmmmRrrkkgkkkkkk",
	".kmccrRrcmmmRrrkskgwwwwk",
	".kcccrRrcmmmrRckkkggkkkk",
	"..kccrRrccccrrck..kk....",
	"..kccrRcccccrrck........",
	"...kccrkcckcckrk........",
	"...kck..kckcck.k........",
	"...kk....k.kk...........",
	"........................",
	"........................",
];

// --- 6h. EXECUTIONER: Gothic Hooded Executioner Juggernaut (22x20, 2-frame heavy march with colossal bearded greataxe) ---
const EXECUTIONER_PALETTE: Record<string, string> = {
	k: "#09060b",
	d: "#201a28", // deep hood & cloth shadow
	m: "#3b314a", // hood & tunic mid
	l: "#605275", // crisp hood rim highlight (pops off stone floor)
	r: "#7f1d2d", // bloodstained leather apron dark
	R: "#c92a42", // fresh crimson blood splash & blade streak
	u: "#5c3924", // oak haft & leather straps dark
	U: "#a66d46", // oak haft highlight & belt buckle
	s: "#6b798f", // heavy forged axe & pauldron steel
	S: "#cbd5e1", // honed steel bevel
	w: "#f8fafc", // razor white axe edge & steel rivets
	e: "#fbbf24", // narrow glowing eye slits
};

const EXECUTIONER_FRAME_1 = [
	".......kk......kkkk...",
	"......klmk...kkSSwwk..",
	".....klmmmk.kssSSwwwk.",
	"....klmdmdmkssSSswwwk.",
	"....kmdedekmsssSkwwRk.",
	"....kmdddddkkUuskRwwk.",
	"..kkkllmmllk.kUk.kSk..",
	".kSsmmUrrUmSkkUk..k...",
	"kSssmmrRRrmssSUk......",
	"kssmmkrrrrkmmkSk......",
	".kmmkkrRRrkmmkUk......",
	"..kk.kUUuUk.kkUk......",
	".....krrrrk..ksk......",
	"....kddrrddk..kk......",
	"....kmmddmmk..........",
	"...kmmk..kmmk.........",
	"..kmmk....kmmk........",
	".kSsdk.....kddk.......",
	".kkkk.......kkk.......",
	"......................",
];

const EXECUTIONER_FRAME_2 = [
	"......................",
	".......kk.............",
	"......klmk......kkkk..",
	".....klmmmk...kkSSwwk.",
	"....klmdmdmk.kssSSwwwk",
	"....kmdedekmkssSSswwwk",
	"....kmdddddkkUusSkwwRk",
	"..kkkllmmllk.kUk.kRwwk",
	".kSsmmUrrUmSkkUk..kSk.",
	"kSssmmrRRrmssSUk...k..",
	"kssmmkrrrrkmmkSk......",
	".kmmkkrRRrkmmkUk......",
	"..kk.kUUuUk.kkUk......",
	".....krrrrk..ksk......",
	"....kddrrddk..kk......",
	"....kmmddmmk..........",
	"....kmmkkmmk..........",
	"....kddk.kSsdk........",
	"....kkk...kkkk........",
	"......................",
];

// --- 7. BOSS: Dread Warden Arch-Reaper (28x28, 2-frame ominous float with colossal crimson-edged war-scythe) ---
// Towering 3-pronged gold Dread Crown, gaunt grim skull with clenched teeth & flaring eyes, spiked pauldrons, skeletal claws & deep-hooked crescent war-scythe!
const BOSS_PALETTE: Record<string, string> = {
	k: "#08050b", // abyssal outline & hollow sockets
	c: "#281933", // deep plum-obsidian overlord cloak
	m: "#4f325c", // moonlight-lit cloak rim & iron haft
	r: "#9c1934", // blood-crimson cathedral mantle & rune dark
	R: "#f0385a", // vivid crimson gleam & scythe blood-edge
	g: "#c98f32", // antique iron-gold crown, clasps & haft rings
	G: "#fde08d", // gleaming gold crown spikes, pauldrons & pommel
	B: "#a89e94", // shadowed skull bone & skeletal jaw
	b: "#ebe3d5", // bleached reaper skull & skeletal claws
	s: "#94a3b8", // razor scythe steel mid
	w: "#ffffff", // razor scythe edge & blazing eye core
};

const BOSS_FRAME_1 = [
	"........k..k..k.....kkkkkk..",
	".......kGkkgkkGk..kkwwwwsskk",
	".......kgGgrgGgk.kwwssssrRsk",
	"......kkrrggggrkkwwsskkkrRsk",
	".....krrmcccccckGsskk..kkrsk",
	"....krmccbbbbbbkGgk.....kssk",
	"....kmcbkRwkRwkGgk.......ksk",
	"....kccbBkkBkkBgk........kwk",
	".....kcBkbkbkBkmk.........k.",
	"...kkGmmrrrrrrmGkk..........",
	"..kGGgmmrrGGrrmgGGk.........",
	".kmgmmccrrRrrrccmmgk........",
	".kmmccccmrrRrmccmgk.........",
	"krmcccmccrRRrccmkmk.........",
	"kbbck.kmmrRRrmmbbgk.........",
	"kbBk..kmmcrRrcmmkmk.........",
	".kk...kcmccccmck.mk.........",
	".....kccmmccmmck.gk.........",
	".....kccmccccmck.mk.........",
	"....kccmmccccmmk.mk.........",
	"....kccmccccccmk.mk.........",
	"...kccmmk.kcckck.gk.........",
	"...kcck...kcmkck.Gk.........",
	"..kcck....kcck.kGRk.........",
	"..kkk......kk...kk..........",
	"............................",
	"............................",
	"............................",
];

const BOSS_FRAME_2 = [
	"....................kkkkkk..",
	"........k..k..k...kkwwwwsskk",
	".......kGkkgkkGk.kwwssssRRsk",
	".......kgGgrgGgkkwwsskkkRRsk",
	"......kkrrggggrkGsskk..kkRsk",
	".....krrmcccccckGgk.....kssk",
	"....krmccbbbbbbkGgk......ksk",
	"....kmcbkwwkwwkmgk.......kwk",
	"....kccbBkkBkkBkmk........k.",
	".....kcBkbkbkBkGkk..........",
	"...kkGmmrrrrrrmgGGk.........",
	"..kGGgmmrrGGrrmmmgk.........",
	".kmgmmccrrRrrrccmgk.........",
	".kmmccccmrrRrmccbbk.........",
	"krmcccmccrRRrccmkgk.........",
	"kbbk..kmmrRRrmmckmk.........",
	"kbBk..kmmcrRrcmckmk.........",
	".kk...kcmccccmck.gk.........",
	".....kccmmccmmck.mk.........",
	".....kccmccccmck.mk.........",
	"....kccmmccccmmk.mk.........",
	".....kccmk.kcckk.gk.........",
	"....kcck...kcmkk.Gk.........",
	"....kkk....kcck.kGRk........",
	"............kk...kk.........",
	"............................",
	"............................",
	"............................",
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

// Diagonal Gothic Lodestone Magnet Pickup (14x14 — beveled crimson/sapphire poles with crackling cyan arc)
const MAGNET_GRID = [
	"......kkk.....",
	".....kwwsk.c..",
	"....kwwsk.cwc.",
	"...kRRrk..c...",
	"..kRRrkk...kkk",
	".kRRrk...kwwsk",
	"kRRrk...kwwsk.",
	"kRrrk..kBBbk..",
	"krrrk.kBBbk...",
	".krrkkBBbk....",
	"..krrBBbk.....",
	"...krbbk......",
	"....kkk.......",
	"..............",
];

// Ornate Gothic Relic Treasure Chest (18x14 closed, 18x16 open spilling gold coins & ruby jewels!)
const CHEST_GRID = [
	"...kkkkkkkkkkkk...",
	"..kggGggggggGggk..",
	".kGgwBbgGGgbBwgGk.",
	"kgGgBBBgGGgBBBgGgk",
	"kggkbbbgGGgbbbkggk",
	"kgokdddkggkdddkogk",
	"kkkkkkkkRRkkkkkkkk",
	"kgokddkgrrgkddkogk",
	"kggkbbkggggkbbkggk",
	"kgokbbkkoookbbkogk",
	"kggkddkddddkddkggk",
	"kookggoooooooggook",
	".kkkkkkkkkkkkkkkk.",
	"..................",
];

// Open Golden Treasure Chest (18x16) with hinged mahogany lid & asymmetric overflowing coin + ruby hoard!
const CHEST_OPEN_GRID = [
	"..kkkkkkkkkkkkkk..",
	".kggBBBBBBBBBBggk.",
	"kGgkbbbbbbbbbbkgGk",
	"kgokddddddddddkogk",
	"kggkkkkkGGkkkkkggk",
	"kdkgGGwGGGGwGggkdk",
	"kggkGRrGGwGGoGkggk",
	"kGgkgrgGGGGwGGkGgk",
	"kkkkkkkkGGkkkkkkkk",
	"kgokddkggggkddkogk",
	"kggkbbkkoookbbkggk",
	"kgokbbkddddkbbkogk",
	"kggkddkddddkddkggk",
	"kookggoooooooggook",
	".kkkkkkkkkkkkkkkk.",
	"..................",
];

// Solar Blades Scythe (13x13 — blazing solar-gold curved reaper blade on crimson-wrapped haft)
const SCYTHE_GRID = [
	"...kkkkkkk...",
	".kkwwGGGggk..",
	"kwwGGggddgGk.",
	"kwGdkkkkkdGwk",
	"kdk......kGuk",
	".k......kruk.",
	".......kruk..",
	"......kruk...",
	".....kruk....",
	"....krruk....",
	"...kGggk.....",
	"...kGGk......",
	"....kk.......",
];

// Evolved Crimson Halberd (16x15 — spear-tipped gothic crimson & gold halberd with bearded axe blade & back-fluke)
const EVOLVED_SCYTHE_GRID = [
	".............kk.",
	"....kkkk....kGwk",
	"..kkwwRRk..kwGwk",
	".kwwRRrrkkkwGgk.",
	"kwRRrrddkkGGgk..",
	"kwRrrddkGGggkkk.",
	"kRrrdkkGGggGRrwk",
	"kRddk.kggkdkkRkk",
	".kdk.kugk..kkk..",
	"..k.kugk........",
	"...kugk.........",
	"..kugk..........",
	".kGGk...........",
	".kGwk...........",
	"..kk............",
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

// Arc Bolt (18x9, 2-frame crackling arcane lightning bolt with alternating electric plasma sparks)
const ARC_BOLT_FRAME_1 = [
	".......p..........",
	"...........kkk....",
	"...kkk...kkcbck...",
	"kkppcckkkccbbwckk.",
	"kppcccwwwwwwwwwwwk",
	".kkppcccbbwwwcckk.",
	"....kkpkccbbckk...",
	"......k..kkkk...c.",
	"..................",
];

const ARC_BOLT_FRAME_2 = [
	"..................",
	"......k..kkkk...c.",
	"....kkpkccbbckk...",
	".kkppcccbbwwwcckk.",
	"kppcccwwwwwwwwwwwk",
	"kkppcckkkccbbwckk.",
	"...kkk...kkcbck...",
	"...........kkk....",
	".......p..........",
];

// Evolved Astral Barrage Lance (22x11, 2-frame shimmering solar-gold starlight javelin with swept astral wings & undulating amethyst wake)
const ASTRAL_LANCE_FRAME_1 = [
	".......kk.............",
	"......kGbk......G.....",
	".......kGGkk..........",
	".kkk....kgGbkkkkkkk...",
	"kvuVkkkkkGGbGGbbwwbkk.",
	"kuvvVVGGwwwwwwwwwwwwwk",
	".kkvuVkkkgGGgGGbbwGkk.",
	"....kk..kggGkkkkkkk...",
	".......kggkk..........",
	"....V.kggk............",
	".......kk.............",
];

const ASTRAL_LANCE_FRAME_2 = [
	".......kk.............",
	"....V.kGGk............",
	".......kGbkk..........",
	"....kk..kgGGkkkkkkk...",
	".kkvuVkkkGGbGGbbwwbkk.",
	"kuvvVVGGwwwwwwwwwwwwwk",
	"kvuVkkkkkgGGgGGbbwGkk.",
	".kkk....kggGkkkkkkk...",
	".......kggkk..........",
	"......kggk......G.....",
	".......kk.............",
];

// Phantom Dagger (18x7): sleek beveled steel throwing stiletto with sculpted gold crossguard & crimson wrap
const DAGGER_GRID = [
	"......kk..........",
	".....kGGk.........",
	".kkkkkGgSSwwwwSkk.",
	"kGRrrRggSSwwwwwwwk",
	".kkkkkdgssSSSSskk.",
	".....kdgk.........",
	"......kk..........",
];

// Evolved Wraith Dagger (20x9): sweeping crescent-guard spectral teal-cyan soulblade with glowing diamond pommel
const WRAITH_DAGGER_GRID = [
	".......kkk..........",
	"......kGGVk.........",
	"..kk.kGgk.kkkkkkk...",
	".kVtkkGgRRVVwwwwVkk.",
	"kVRRttGgGVVwwwwwwwwk",
	".kvtkkdgtvRRVVVVRkk.",
	"..kk.kdgk.kkkkkkk...",
	"......kdgRk.........",
	".......kkk..........",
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

// Evolved Plague Crucible (12x13): gilded cast-iron crucible overflowing with boiling chartreuse venom
const CRUCIBLE_FLASK_GRID = [
	"....kk..kk..",
	"...kwLkkLLk.",
	"..kLllLLlLk.",
	".kkGGGGGGkk.",
	"kGgMmlLggGgk",
	"kgkMmlLmmkgk",
	".kkMmldmmkk.",
	"..kMmmmmmk..",
	"..kMmmmmmk..",
	"..kmGGGGmk..",
	"..kugwwguk..",
	".kugkmmkguk.",
	".kkk.kk.kkk.",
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

// Executioner's Axe (15x15): heavy bearded dark-steel gothic war-axe with gilded collar & back-spike
const AXE_GRID = [
	"....kkkkk......",
	"..kkwwSSskk..kk",
	".kwwSSssmmkkSwk",
	"kwSSssmmmmkSgk.",
	"kwSssmmkkggGkk.",
	"kwSsmk..kGggSk.",
	"kwSsk..kbuGkSwk",
	".kwk..kbuk..kkk",
	"..k..kbuk......",
	"....kbuk.......",
	"...kbuk........",
	"..kbuk.........",
	".kGgk..........",
	".kggk..........",
	"..kk...........",
];

// Evolved Death Spiral Reaper Axe (16x16, 2-frame blazing gothic double-bitted crimson & gold battle-axe)
const DEATH_AXE_FRAME_1 = [
	".......kk.......",
	".kk...kGwk...kk.",
	"kwwk..kGGk..kwwk",
	"kwRrk.kggk.krRwk",
	"kwRRokGwwGkoRRwk",
	"kwRrokgGGgkorRwk",
	"kwRRrdkGGkdrRRwk",
	"kwRrk.kggk.krRwk",
	"kwwk..kugk..kwwk",
	".kk...kugk...kk.",
	"......kugk......",
	"......kugk......",
	"......kugk......",
	".....kGwwGk.....",
	".....kggggk.....",
	"......kkkk......",
];

const DEATH_AXE_FRAME_2 = [
	"..k....kk....k..",
	".kok..kwwk..kok.",
	"kwGk..kGwk..kGwk",
	"kwRok.kGGk.koRwk",
	"kwGrokGwwGkorGwk",
	"kwRrokGwwGkorRwk",
	"kwRoGdkGGkdGoRwk",
	"kwRrk.kggk.krRwk",
	"kwwk..kugk..kwwk",
	".kk...kugk...kk.",
	"......kugk......",
	"......kugk......",
	"......kugk......",
	".....kGwwGk.....",
	".....kGggGk.....",
	"......kkkk......",
];

// Silver Cross Boomerang (15x15 odd-centered): sculpted flared gothic Maltese silver cross with golden diamond heart
const CROSS_GRID = [
	"....kkkkkkk....",
	"...kwllwllSk...",
	"....kSwlwSk....",
	"....kSscsSk....",
	".kk..kSsSk..kk.",
	"kwSkkkSGSkkkSsk",
	"klwwsSGwGSswwlk",
	"kSclSGwwwGSlcSk",
	"klsssSGgGSssslk",
	"ksSkkksgskkkSwk",
	".kk..kSsSk..kk.",
	"....kSscsSk....",
	"....kSwlwSk....",
	"...kSllwllwk...",
	"....kkkkkkk....",
];

// Evolved Heaven Sword (20x20): radiant platinum-and-gold celestial claymore with swept seraph wings & ruby heart
const HEAVEN_SWORD_GRID = [
	".................kk.",
	"...............kkwwk",
	"..............klwwlk",
	".............klwwlk.",
	"......kk....klwGlsk.",
	".....kwwk..klwGlsk..",
	"....kwwwk.klwGlsk...",
	"....kGGk.klwGlsk....",
	"...kwGGkklwGlsk.....",
	"...kGGGGwwGlsk......",
	"...kGGdwwGlsk.......",
	"...kgGGRGllk.kk.....",
	"...kgGGRrlgkkGwk....",
	"....kggdddgggGGk....",
	"...kRrddgggGGGk.....",
	".kkRgrkddgGGkk......",
	"kwGrrk.kkkkk........",
	"kGRdk...............",
	"kGddk...............",
	".kkk................",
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

// Runetracer Prism (13x13 odd-centered): blazing faceted sky-blue & incandescent white 4-point diamond prism
const CHAKRAM_GRID = [
	"......k......",
	".....klk.....",
	"....klwck....",
	"...klwwcck...",
	"..klwwwccdk..",
	".klwwwwwccdk.",
	"klwwwwwwwccdk",
	".kcwwwwwcddk.",
	"..kccwwwddk..",
	"...kccwddk...",
	"....kcddk....",
	".....knk.....",
	"......k......",
];

// Evolved Prism Supernova Star (16x16, 2-frame blazing solar-gold, cyan & magenta starburst)
const PRISM_STAR_1 = [
	".......kk.......",
	"......kGwk......",
	".....kGwwGk.....",
	"..kk.kGccGk.kk..",
	".kmmkGcwccGkmmk.",
	"..kmGccwwccGmk..",
	".kGGcwwwwwwcGGk.",
	"kGwwcwwwwwwcwwGk",
	"kGwwcwwwwwwcwwGk",
	".kGGcwwwwwwcGGk.",
	"..kmGccwwccGmk..",
	".kmmkGcwccGkmmk.",
	"..kk.kGccGk.kk..",
	".....kGwwGk.....",
	"......kGwk......",
	".......kk.......",
];

const PRISM_STAR_2 = [
	".......kk.......",
	"......kcck......",
	".....kGwwGk.....",
	".kkk.kGmmGk.kkk.",
	".kGwkGmwmmGkwGk.",
	"..kGGmmwwmmGGk..",
	".kccGwwwwwwGcck.",
	"kcwwGwwwwwwGwwck",
	"kcwwGwwwwwwGwwck",
	".kccGwwwwwwGcck.",
	"..kGGmmwwmmGGk..",
	".kGwkGmwmmGkwGk.",
	".kkk.kGmmGk.kkk.",
	".....kGwwGk.....",
	"......kcck......",
	".......kk.......",
];

// Crypt Bone (14x14): chunky twin-condyle aged ivory catacomb bone
const BONE_GRID = [
	".......kkk....",
	"......kwwbk...",
	"......kwwbsk..",
	"......kbbsskk.",
	".....kbsbwwwk.",
	"....kwwbbbbssk",
	"...kwwbbbsddk.",
	"..kwwbbbsdk...",
	".kwwbbbsdk....",
	"kwwbbbbsk.....",
	"kbbssbbbk.....",
	".kkksbbwk.....",
	"...kbwwk......",
	"....kkk.......",
];

// Evolved Ossuary Storm Flaming Skull (16x16, 2-frame roaring emerald-gold phantom skull)
const OSSUARY_SKULL_1 = [
	".......kk.......",
	"....k.kegk..k...",
	"...kgkkGLgkkgk..",
	"..keLgGGGLggLek.",
	".keLGgGwwGgGLek.",
	".kgGbbbbbbbbGgk.",
	"keGbwwbbbbssbGek",
	"kgGbkkLbbLkkbGgk",
	".kbbkGkbbkGksbk.",
	".kbsbkkbbkkbsbk.",
	"..kbbbskkssbbk..",
	"...kbsbbbbssk...",
	"...kbbkbbkbbk...",
	"....kbsbbbsk....",
	".....kkkkkk.....",
	"................",
];

const OSSUARY_SKULL_2 = [
	"....k......k....",
	"...kgk.kk.kgk...",
	"..keLgkegkgLek..",
	".keLGGgGLgGGLek.",
	".kgGGgGwwGgGGgk.",
	"keLGbbbbbbbbGLek",
	"kgGbwwbbbbssbGgk",
	"keGbkkLbbLkkbGek",
	".kbbkwkbbkwksbk.",
	".kbsbkkbbkkbsbk.",
	"..kbbbskkssbbk..",
	"...kbsbbbbssk...",
	"...kbbkbbkbbk...",
	"....kbsbbbsk....",
	".....kkkkkk.....",
	"................",
];

// Dusk Raven Shadow Feather (18x7, facing +X — slender quill stem, staggered barb notches & needle-sharp tip)
const RAVEN_FEATHER_GRID = [
	".....kk..kkkkk....",
	"....kdvkkvVVVVkk..",
	"kkkkdvvvvVVVVwwkk.",
	"kwwwVwwwwwwwwwwwwk",
	"kkkkdvvvVVVkvwwkk.",
	"....kdvvvVk.kVkk..",
	".....kkkkk...kk...",
];

// Evolved Eclipse Sovereign Golden Plume (20x9, facing +X — royal eclipse-violet to solar-gold razor quill)
const ECLIPSE_FEATHER_GRID = [
	"......kk..kkkkkk....",
	".....kppkkggGGGGkk..",
	"....kpoggkggGGGGwkk.",
	"kkkkpoogggggGGwwwwkk",
	"kwwwGwwwwwwwwwwwwwwk",
	"kkkkpoogggGGkGwwwwkk",
	"....kpogggGGkGGGwkk.",
	".....kppggGk.kGGkk..",
	"......kkkkk...kkk...",
];

// Orbiting Familiar: Dusk Raven & Solar Arch-Raven (16x14, 2-frame soaring side-profile wingbeat, facing +X)
const RAVEN_FRAME_1 = [
	"..kkk...........",
	".kVVvk..........",
	"..kVVvkk........",
	"...kVvvvk..kkk..",
	"...kVvvvukkvVuk.",
	"....kVvuukuoeuk.",
	"..kkk.kVuuusSSwk",
	".kuuukkvuuusskkk",
	"kuouuukuuuuuok..",
	".kkoouuuuuook...",
	"....kkkoookk....",
	".......kkk......",
	"................",
	"................",
];

const RAVEN_FRAME_2 = [
	"................",
	"................",
	"................",
	"...........kkk..",
	"....kkkk..kvVuk.",
	"..kkVvvukkuoeuk.",
	".kuuuvuuuuusSSwk",
	"kuouuuVvvuuusskk",
	".kkoouVVvuook...",
	"....kVVvvuk.....",
	"...kVVvvuk......",
	"..kVVvukk.......",
	".kVVvk..........",
	"..kkk...........",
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
// Tall gothic wrought-iron standing tripod brazier (16x22, 3-frame roaring flame + rising embers)
const BRAZIER_FRAME_1 = [
	"...........y....",
	"......k.........",
	".....kok........",
	"....koyok.......",
	"....koyyok..k...",
	"...korywyokkok..",
	"...korywwyoork..",
	"..kkrooyyyoorkk.",
	".krrrooyyyoorrrk",
	".kbbggggggggbbk.",
	".kllgbggggbggdk.",
	"..kggddddddddk..",
	"...kkddggddkk...",
	".....kllgdk.....",
	".....kggddk.....",
	"....kllggddk....",
	".....kggddk.....",
	"....klgddggk....",
	"...klgkddkgdk...",
	"..klgdkddkdgdk..",
	"..kkkk.kk.kkkk..",
	"................",
];

const BRAZIER_FRAME_2 = [
	"......k....o....",
	".....kyk........",
	".....koyk.......",
	"...k.koyok......",
	"..kokkoyyyk.....",
	"...korywwyok....",
	"...korywwyook...",
	"..kkrooyyyoorkk.",
	".krrrooyyyoorrrk",
	".kbbggggggggbbk.",
	".kllgbggggbggdk.",
	"..kggddddddddk..",
	"...kkddggddkk...",
	".....kllgdk.....",
	".....kggddk.....",
	"....kllggddk....",
	".....kggddk.....",
	"....klgddggk....",
	"...klgkddkgdk...",
	"..klgdkddkdgdk..",
	"..kkkk.kk.kkkk..",
	"................",
];

const BRAZIER_FRAME_3 = [
	"....o...........",
	".........k......",
	"........kok.....",
	".......koyok....",
	"....k..koyyok...",
	"...kokkoywyork..",
	"...krooywwyork..",
	"..kkrooyyyoorkk.",
	".krrrooyyyoorrrk",
	".kbbggggggggbbk.",
	".kllgbggggbggdk.",
	"..kggddddddddk..",
	"...kkddggddkk...",
	".....kllgdk.....",
	".....kggddk.....",
	"....kllggddk....",
	".....kggddk.....",
	"....klgddggk....",
	"...klgkddkgdk...",
	"..klgdkddkdgdk..",
	"..kkkk.kk.kkkk..",
	"................",
];

// Shattered gothic cathedral stone column with jagged broken crown, carved collar band, fluted shaft & crypt moss (18x26)
const PILLAR_GRID = [
	"....kkk...........",
	"...kssmk..........",
	"...kslmdkkk.......",
	"...kslmddlmkk.....",
	"...kslmdllmdmkk...",
	"...kslmdllmdGgk...",
	"..kkllmmllmmgGdk..",
	"..ksllmmmmmmdddk..",
	"...kddddddddmdk...",
	"...kslmdllmdmdk...",
	"...kslmdllmdGgk...",
	"...kslmdllmgGdk...",
	"...klmdkddggmdk...",
	"...kslmdllmdmdk...",
	"...kslmdllmdmdk...",
	"...kslmdllmdmdk...",
	"...klmmdllmdmdk...",
	"...kGgmdllmdmdk...",
	"..kggGmdllmmddkk..",
	".kssllmmmmmmddddk.",
	".kslmmmmmmmmddddk.",
	"kkssllllmmmmddddkk",
	"kslmmmmmmmmmmddddk",
	"kggGdddddddddddddk",
	".kkkkkkkkkkkkkkkk.",
	"..................",
];

// Pointed gothic cathedral headstone with chipped corner, carved cross relief, fracture & crypt moss (16x20)
const GRAVESTONE_GRID = [
	"......kkkk......",
	"....kksllskk....",
	"...kslmmmmddk...",
	"..kslmmllmmddk..",
	"..klmmlddlmmkk..",
	".kslmmlddlmmk...",
	".klmlddddddlmk..",
	".klmlllddlmmddk.",
	".klmmmlddlmmddk.",
	".klmmmlddlmmddk.",
	".klmmmmddmmmddk.",
	".klmmkmmmmmmddk.",
	".klmmmkddmmmddk.",
	".kggmmmmkmmmddk.",
	".kGggmmmmmmmddk.",
	"kkggGdddddddddkk",
	"ksllmmmmmmdddddk",
	"kddddddddddddddk",
	".kkkkkkkkkkkkkk.",
	"................",
];

// Craggy fractured cathedral stone rubble with crypt moss & scattered masonry chips (20x12)
const RUBBLE_GRID = [
	".....kkkkk..........",
	"....kslllmk.........",
	"...klmmmmddk........",
	"...klmkmmddk........",
	"..kklmgGmmddk.kkk...",
	"..klmdGggmddkkslmk..",
	"..kmddkggmddkkmddk..",
	".kkddksllllmkkdddk..",
	"klmkdkmmmmddk.kkk...",
	"kddk.kddddddk..klmk.",
	".kk...kkkkkk...kddk.",
	"................kk..",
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
		k: "#0a070f",
		d: "#2b283b",
		g: "#585370",
		l: "#8c86ab",
		b: "#b8743b",
		r: "#c93122",
		o: "#f97316",
		y: "#fde047",
		w: "#fffbe6",
	};

	const stonePal = {
		k: "#0b0a12",
		d: "#252436",
		m: "#44435c",
		l: "#71708f",
		s: "#9493b3",
		g: "#284737",
		G: "#467859",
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
		gargoyle: buildFrameSet([GARGOYLE_FRAME_1, GARGOYLE_FRAME_2], GARGOYLE_PALETTE),
		bloater: buildFrameSet([BLOATER_FRAME_1, BLOATER_FRAME_2], BLOATER_PALETTE),
		knight: buildFrameSet([KNIGHT_FRAME_1, KNIGHT_FRAME_2], KNIGHT_PALETTE),
		vampire: buildFrameSet([VAMPIRE_FRAME_1, VAMPIRE_FRAME_2], VAMPIRE_PALETTE),
		necromancer: buildFrameSet([NECROMANCER_FRAME_1, NECROMANCER_FRAME_2], NECROMANCER_PALETTE),
		executioner: buildFrameSet([EXECUTIONER_FRAME_1, EXECUTIONER_FRAME_2], EXECUTIONER_PALETTE),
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
			k: "#090b14",
			r: "#9e1c36",
			R: "#f03c58",
			b: "#1d4ed8",
			B: "#60a5fa",
			s: "#94a3b8",
			w: "#f8fafc",
			c: "#38bdf8",
		}),
		chest: renderPixelGrid(CHEST_GRID, {
			k: "#10080a",
			d: "#381c18",
			b: "#6e3724",
			B: "#a35838",
			o: "#a6681c",
			g: "#eba934",
			G: "#fde047",
			w: "#fffef2",
			r: "#b81c3e",
			R: "#ff617d",
		}),
		chestOpen: renderPixelGrid(CHEST_OPEN_GRID, {
			k: "#10080a",
			d: "#381c18",
			b: "#6e3724",
			B: "#a35838",
			o: "#a6681c",
			g: "#eba934",
			G: "#fde047",
			w: "#fffef2",
			r: "#b81c3e",
			R: "#ff617d",
		}),
		scythe: renderPixelGrid(SCYTHE_GRID, {
			k: "#140b06",
			u: "#7d2030",
			r: "#d43b52",
			d: "#a87020",
			g: "#e8b954",
			G: "#fef08a",
			w: "#ffffff",
		}),
		evolvedScythe: renderPixelGrid(EVOLVED_SCYTHE_GRID, {
			k: "#14050a",
			u: "#5e1524",
			d: "#85142a",
			r: "#e62e4e",
			R: "#ff7890",
			g: "#b87c22",
			G: "#fde047",
			w: "#ffffff",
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
				k: "#070d1c",
				p: "#9366f5",
				c: "#38bdf8",
				b: "#bae6fd",
				w: "#ffffff",
			}),
			renderPixelGrid(ARC_BOLT_FRAME_2, {
				k: "#070d1c",
				p: "#9366f5",
				c: "#38bdf8",
				b: "#bae6fd",
				w: "#ffffff",
			}),
		],
		astralLance: [
			renderPixelGrid(ASTRAL_LANCE_FRAME_1, {
				k: "#120916",
				u: "#5b21b6",
				v: "#a855f7",
				V: "#e9d5ff",
				g: "#d97706",
				G: "#fde047",
				b: "#fef9c3",
				w: "#ffffff",
			}),
			renderPixelGrid(ASTRAL_LANCE_FRAME_2, {
				k: "#120916",
				u: "#5b21b6",
				v: "#a855f7",
				V: "#e9d5ff",
				g: "#d97706",
				G: "#fde047",
				b: "#fef9c3",
				w: "#ffffff",
			}),
		],
		dagger: renderPixelGrid(DAGGER_GRID, {
			k: "#0d0912",
			r: "#8f1d32",
			R: "#e84a63",
			d: "#9c661c",
			g: "#d9a036",
			G: "#fde047",
			s: "#6e7c96",
			S: "#c3d0e6",
			w: "#ffffff",
		}),
		wraithDagger: renderPixelGrid(WRAITH_DAGGER_GRID, {
			k: "#051216",
			t: "#0d5760",
			v: "#0891b2",
			R: "#2dd4bf",
			V: "#99f6e4",
			w: "#ffffff",
			d: "#9c661c",
			g: "#d99b26",
			G: "#fde047",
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
			k: "#0b120c",
			m: "#29303b",
			M: "#576475",
			u: "#8f5b14",
			g: "#d99b29",
			G: "#fde047",
			d: "#1f6b2e",
			l: "#5ee04f",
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
			k: "#0b0d14",
			u: "#4a301d",
			b: "#855836",
			g: "#c9963e",
			G: "#fde047",
			m: "#334155",
			s: "#64748b",
			S: "#cbd5e1",
			w: "#ffffff",
		}),
		deathAxe: [
			renderPixelGrid(DEATH_AXE_FRAME_1, {
				k: "#14060b",
				u: "#59222e",
				d: "#8c162c",
				r: "#e02b4b",
				R: "#ff6b7f",
				o: "#f97316",
				g: "#c98b2c",
				G: "#fde047",
				w: "#fffbeb",
			}),
			renderPixelGrid(DEATH_AXE_FRAME_2, {
				k: "#14060b",
				u: "#59222e",
				d: "#8c162c",
				r: "#e02b4b",
				R: "#ff6b7f",
				o: "#f97316",
				g: "#c98b2c",
				G: "#fde047",
				w: "#fffbeb",
			}),
		],
		cross: renderPixelGrid(CROSS_GRID, {
			k: "#09111d",
			s: "#6b829e",
			S: "#cbd5e1",
			c: "#38bdf8",
			l: "#bae6fd",
			g: "#d99b29",
			G: "#fde047",
			w: "#ffffff",
		}),
		heavenSword: renderPixelGrid(HEAVEN_SWORD_GRID, {
			k: "#110b12",
			d: "#8c5516",
			g: "#d99a26",
			G: "#fde047",
			s: "#7c94b8",
			l: "#d6ecff",
			w: "#ffffff",
			r: "#8f1d32",
			R: "#f43f5e",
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
		chakram: renderPixelGrid(CHAKRAM_GRID, {
			k: "#071020",
			n: "#1d4ed8",
			d: "#0284c7",
			c: "#38bdf8",
			l: "#bae6fd",
			w: "#ffffff",
		}),
		prismStar: [
			renderPixelGrid(PRISM_STAR_1, {
				k: "#0b0818",
				G: "#fde047",
				c: "#38bdf8",
				m: "#f43f8e",
				w: "#ffffff",
			}),
			renderPixelGrid(PRISM_STAR_2, {
				k: "#0b0818",
				G: "#fde047",
				c: "#38bdf8",
				m: "#f43f8e",
				w: "#ffffff",
			}),
		],
		bone: renderPixelGrid(BONE_GRID, {
			k: "#120f14",
			d: "#7d7163",
			s: "#bab09e",
			b: "#ede6d6",
			w: "#ffffff",
		}),
		ossuarySkull: [
			renderPixelGrid(OSSUARY_SKULL_1, {
				k: "#08140c",
				e: "#15803d",
				g: "#22c55e",
				L: "#86efac",
				G: "#fde047",
				s: "#94a69b",
				b: "#e6ece4",
				w: "#ffffff",
			}),
			renderPixelGrid(OSSUARY_SKULL_2, {
				k: "#08140c",
				e: "#15803d",
				g: "#22c55e",
				L: "#86efac",
				G: "#fde047",
				s: "#94a69b",
				b: "#e6ece4",
				w: "#ffffff",
			}),
		],
		ravenFeather: renderPixelGrid(RAVEN_FEATHER_GRID, {
			k: "#0b0514",
			d: "#33125c",
			v: "#7c3aed",
			V: "#c4b5fd",
			w: "#f5f3ff",
		}),
		eclipseFeather: renderPixelGrid(ECLIPSE_FEATHER_GRID, {
			k: "#120714",
			p: "#7e22ce",
			o: "#c2590c",
			g: "#f59e0b",
			G: "#fde047",
			w: "#ffffff",
		}),
		raven: [
			renderPixelGrid(RAVEN_FRAME_1, {
				k: "#080410",
				o: "#231242",
				u: "#4c1d95",
				v: "#7c3aed",
				V: "#c4b5fd",
				s: "#94a3b8",
				S: "#e2e8f0",
				w: "#ffffff",
				e: "#fde047",
			}),
			renderPixelGrid(RAVEN_FRAME_2, {
				k: "#080410",
				o: "#231242",
				u: "#4c1d95",
				v: "#7c3aed",
				V: "#c4b5fd",
				s: "#94a3b8",
				S: "#e2e8f0",
				w: "#ffffff",
				e: "#fde047",
			}),
		],
		eclipseRaven: [
			renderPixelGrid(RAVEN_FRAME_1, {
				k: "#140a04",
				o: "#92400e",
				u: "#ea9215",
				v: "#fde047",
				V: "#fffbeb",
				s: "#cbd5e1",
				S: "#f8fafc",
				w: "#ffffff",
				e: "#9333ea",
			}),
			renderPixelGrid(RAVEN_FRAME_2, {
				k: "#140a04",
				o: "#92400e",
				u: "#ea9215",
				v: "#fde047",
				V: "#fffbeb",
				s: "#cbd5e1",
				S: "#f8fafc",
				w: "#ffffff",
				e: "#9333ea",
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
