// Handcrafted dark-fantasy retro-3D pixel-art sprite atlas for Labyrinth Explorer:
// Multi-frame enemies (walk/hover + attack windup + hit-flash), pickups,
// animated gothic exit portal archway, enemy plasma bolts, and FPS weapon viewmodel.

import { clamp } from "./types";

export type EnemySpriteSet = {
	walk: [HTMLCanvasElement, HTMLCanvasElement];
	attack: HTMLCanvasElement;
	flash: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
	width: number;
	height: number;
};

export type LabyrinthAtlas = {
	stalker: EnemySpriteSet;
	wraith: EnemySpriteSet;
	brute: EnemySpriteSet;
	shard: [HTMLCanvasElement, HTMLCanvasElement];
	medkit: HTMLCanvasElement;
	portal: [HTMLCanvasElement, HTMLCanvasElement, HTMLCanvasElement];
	fireball: [HTMLCanvasElement, HTMLCanvasElement];
	weaponIdle: HTMLCanvasElement;
	weaponFire: HTMLCanvasElement;
	muzzleFlash: HTMLCanvasElement;
};

let cachedAtlas: LabyrinthAtlas | null = null;

function renderGrid(
	grid: readonly string[],
	palette: Record<string, string>,
	flash = false,
): HTMLCanvasElement {
	const h = grid.length;
	const w = grid[0]?.length ?? 1;
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	const ctx = c.getContext("2d");
	if (!ctx) return c;

	for (let y = 0; y < h; y += 1) {
		const row = grid[y];
		for (let x = 0; x < w; x += 1) {
			const ch = row[x];
			if (ch === "." || ch === " ") continue;
			const col = palette[ch];
			if (!col) continue;
			ctx.fillStyle = flash ? (ch === "k" ? "#e2e8f0" : "#ffffff") : col;
			ctx.fillRect(x, y, 1, 1);
		}
	}
	return c;
}

function buildEnemySet(
	walkA: readonly string[],
	walkB: readonly string[],
	attack: readonly string[],
	palette: Record<string, string>,
): EnemySpriteSet {
	return {
		walk: [renderGrid(walkA, palette), renderGrid(walkB, palette)],
		attack: renderGrid(attack, palette),
		flash: [
			renderGrid(walkA, palette, true),
			renderGrid(walkB, palette, true),
			renderGrid(attack, palette, true),
		],
		width: walkA[0]?.length ?? 24,
		height: walkA.length,
	};
}

// ============================================================================
// 1. CRIMSON STALKER (28x32): Tall hooded gothic revenant with grim shadowed face & twin curved sabers
// ============================================================================
const STALKER_PAL: Record<string, string> = {
	k: "#08050a", // deep ink outline
	v: "#120a14", // pitch hood interior shadow
	d: "#241728", // dark leather armor
	a: "#3f2e47", // armor edge highlight
	c: "#4f1020", // deep crimson cloak
	r: "#8c1a30", // crimson mid
	R: "#d1344c", // scarlet highlight
	g: "#c9963e", // antique brass clasp
	G: "#f2d27c", // brass glint
	e: "#ff3b4e", // blazing crimson eye
	E: "#ffe066", // bright eye pinpoint
	m: "#6c7a91", // blade steel
	W: "#eef4fc", // razor edge
};

const STALKER_WALK_A = [
	"...........kkkkkk...........",
	"..........kccrrcck..........",
	".........kcrrRRrrck.........",
	"........kcrRrrrrRrrk........",
	".......kcrRkkkkkkRrrk.......",
	".......kcrkvvvvvvkrck.......",
	"......kcrkvvvvvvvvkrck......",
	"......kckvveEvveEvvkck......",
	"......kckvvvevvevvvkck......",
	"......kcckvvvvvvvvkcck......",
	".....kcrrkkvvkkvvkkrrck.....",
	"....kcrrRRkkggggkkRRrrck....",
	"...kcrrRRdkkaGgaakdRRrrck...",
	"..kcrrRddkdaaaaaadkddRrrck..",
	"..kcrRddkddkddddkddkddRrck..",
	".kWkccddkdkddggddkdkddcckWk.",
	".kWmkcckddkddddddkddkcckmWk.",
	"kWWmkcckddkddddddkddkcckmWWk",
	"kWmmkckcrrkddkkddkrcckckmmWk",
	".kmmkckcrrkddkkddkrcckckmmk.",
	"..kk.kckcrkddkkddkrckck.kk..",
	".....kckcrkdd..ddkrckck.....",
	".....kckcckda..adkcckck.....",
	"......kkckkdd..ddkkckk......",
	".......kckkdd..ddkkck.......",
	"........k.kdd..ddk.k........",
	"..........kdd..ddk..........",
	".........kddk..kddk.........",
	".........kdk....kdk.........",
	"........kddk....kddk........",
	"........kkk......kkk........",
	"............................",
];

const STALKER_WALK_B = [
	"............................",
	"...........kkkkkk...........",
	"..........kccrrcck..........",
	".........kcrrRRrrck.........",
	"........kcrRrrrrRrrk........",
	".......kcrRkkkkkkRrrk.......",
	".......kcrkvvvvvvkrck.......",
	"......kcrkvvvvvvvvkrck......",
	"......kckvveEvveEvvkck......",
	"......kckvvvevvevvvkck......",
	"......kcckvvvvvvvvkcck......",
	".....kcrrkkvvkkvvkkrrck.....",
	"....kcrrRRkkggggkkRRrrck....",
	"...kcrrRRdkkaGgaakdRRrrck...",
	"..kcrrRddkdaaaaaadkddRrrck..",
	"..kcrRddkddkddddkddkddRrck..",
	"..kkccddkdkddggddkdkddcckk..",
	".kWmkcckddkddddddkddkcckmWk.",
	".kWWkcckddkddddddkddkcckWWk.",
	"..kWmkckcrrkddkkddkrcckmWk..",
	"...kmkckcrrkddkkddkrcckmk...",
	"....kkckcrkddkkddkrckckk....",
	".....kckcckdd..ddkcckck.....",
	"......kkckkda..adkkckk......",
	".......kckkdd..ddkkck.......",
	"........k.kdd..ddk.k........",
	"..........kdd..ddk..........",
	"..........kdd..ddk..........",
	"..........kdk..kdk..........",
	"..........kdd..ddk..........",
	"..........kkk..kkk..........",
	"............................",
];

const STALKER_ATTACK = [
	"............................",
	"...........kkkkkk...........",
	"..........kccrrcck..........",
	".........kcrrRRrrck.........",
	"..k.....kcrRrrrrRrrk.....k..",
	".kWk...kcrRkkkkkkRrrk...kWk.",
	"kWWmk..kcrkvvvvvvkrck..kmWWk",
	"kWmmk.kcrkvvvvvvvvkrck.kmmWk",
	".kmmk.kckvvEEvvEEvvkck.kmmk.",
	"..kmmkkckvvvevvevvvkckkmmk..",
	"...kkccrrkvvvvvvvvkrrcckk...",
	"....kcrrRRkkggggkkRRrrck....",
	"....kcrrRdkkaGgaakdRrrck....",
	"....kccrddkdaaaaadkdrcck....",
	".....kccddkddddddkddcck.....",
	".....kcckddkddggddkddcck....",
	"....kcckcrkddddddkrckcck....",
	"....kckcrrkddkkddkrcckck....",
	"...kcckcrrkddkkddkrcckcck...",
	"...kck.kcrkdd..ddkrck.kck...",
	"...kk..kcckda..adkcck..kk...",
	".......kckkdd..ddkkck.......",
	"........k.kdd..ddk.k........",
	".........kddk..kddk.........",
	"........kddk....kddk........",
	"........kdk......kdk........",
	".......kddk......kddk.......",
	".......kkk........kkk.......",
	"............................",
	"............................",
	"............................",
	"............................",
];

// ============================================================================
// 2. ARCANE WRAITH (24x26): Floating crowned eldritch lich-eye with orbiting rune shards
// ============================================================================
const WRAITH_PAL: Record<string, string> = {
	k: "#080510",
	d: "#201036", // void robe dark
	p: "#4c1d7a", // royal violet mid
	P: "#8b46d4", // arcane lilac highlight
	g: "#d9a441", // tarnished gold crown
	G: "#fae28c", // bright gold
	e: "#f472b6", // magenta eye glow
	E: "#fde047", // cast flare gold
	w: "#ffffff", // white hot iris
	c: "#67e8f9", // floating cyan rune shard
};

const WRAITH_HOVER_A = [
	".......k..kkkk..k.......",
	"......kgkkGggGkkgk......",
	"......kgggggggggk.......",
	".....kkppppppppppkk.....",
	"....kppPPddddddPPppk....",
	"...kppPddddddddddPppk...",
	"..kppdddkkkkkkkkdddppk..",
	".kckpddkkeeeeeeekkddpkck",
	"kcckpddkeewwwwwweekddpkc",
	".kckpddkewwwwwwwwekddpkc",
	"..kkpddkkeewwwwweekddpkk",
	"...kpdddkkeeeeeeekddpk..",
	"...kppdddkkkkkkkkddppk..",
	"....kppPPddddddddPPpk...",
	"....kpppPPddddddPPppk...",
	".....kddppPPddPPppdk....",
	".....kdddpppPPpppddk....",
	"......kdddppppppddk.....",
	"......kddkppddppkdk.....",
	".......kk.kppddpk.k.....",
	"..........kpdkdpk.......",
	"..........kdk.kdk.......",
	"..........kk...k........",
	"........................",
	"........................",
	"........................",
];

const WRAITH_HOVER_B = [
	"........................",
	".......k..kkkk..k.......",
	"......kgkkGggGkkgk......",
	"......kgggggggggk.......",
	".....kkppppppppppkk.....",
	"....kppPPddddddPPppk....",
	"...kppPddddddddddPppk...",
	"..kppdddkkkkkkkkdddppk..",
	"..kpdddkeekeeeekkeddpk..",
	".kckpddkeewwwwwweekddpkc",
	"kcckpddkewwwwwwwwekddpkc",
	".kckpddkkeewwwwweekddpkc",
	"..kkpdddkkeeeeeeekddpkk.",
	"...kppdddkkkkkkkkddppk..",
	"....kppPPddddddddPPpk...",
	"....kpppPPddddddPPppk...",
	".....kddppPPddPPppdk....",
	".....kdddpppPPpppddk....",
	"......kddkppddppkdk.....",
	".......kdkppddppkdk.....",
	"........k.kppkppk.k.....",
	"..........kdk.kdk.......",
	"...........k...k........",
	"........................",
	"........................",
	"........................",
];

const WRAITH_CAST = [
	".......k..kkkk..k.......",
	"......kgkkGggGkkgk......",
	"......kgggggggggk.......",
	"..k..kkppppppppppkk..k..",
	".kckkppPPddddddPPppkkck.",
	"kcckppPddddddddddPppkcck",
	".kckpdddkkkkkkkkdddppkck",
	"..kkpddkkEEEEEEkkddppkk.",
	"...kpddkEEwwwwwEEkddpk..",
	"...kpddkEwwwwwwwEkddpk..",
	"...kpddkEEwwwwwEEkddpk..",
	"...kpdddkkEEEEEEkdddpk..",
	"..kckppdddkkkkkkdddppkck",
	".kcckppPPddddddddPPppkcc",
	"..kk.kpppPPddddPPpppk.kk",
	".....kddppPPddPPppddk...",
	".....kdddpppPPpppddk....",
	"......kdddppppppddk.....",
	".......kdkppddppkdk.....",
	"........k.kppkppk.k.....",
	"..........kdk.kdk.......",
	"...........k...k........",
	"........................",
	"........................",
	"........................",
	"........................",
];

// ============================================================================
// 3. IRON BRUTE (28x30): Horned dark-iron juggernaut with molten chest furnace & warhammer
// ============================================================================
const BRUTE_PAL: Record<string, string> = {
	k: "#09070a",
	d: "#27222b", // dark iron shadow
	m: "#484252", // gunmetal armor mid
	l: "#797387", // steel highlight
	b: "#6e3824", // dark bronze pauldron
	B: "#a85c36", // bronze highlight
	h: "#d4c3a3", // bone horn
	o: "#ea580c", // molten orange
	y: "#fde047", // furnace yellow-gold
	w: "#fffbeb", // white-hot core
};

const BRUTE_STOMP_A = [
	".......kk..........kk.......",
	"......khhk........khhk......",
	"......khhkk.kkkk.kkhhk......",
	".......khhkmmmmmmkhhk.......",
	"........kkmllllllmkk........",
	"........kmdkkkkkkdmk........",
	"........kdkoywwyokdk........",
	"........kmdkkkkkkdmk........",
	"...kkkkkkmmddddddmmkkkkkk...",
	"..kbbBBbbkmmmmmmmmkbbBBbbk..",
	".kbBBbbBBkmmllllmmkBBbbBBbk.",
	".kbbBBBBbkmdkkkkdmkbBBBBbbk.",
	"kbbbBBBBbkdkoyyokdkbBBBBbbbk",
	"kdbbbbbbbkdkowwokdkbbbbbbbdk",
	".kddddbdkkdkoyyokdkkdbddddk.",
	"..kmmddk.kmdkkkkdmk.kddmmk..",
	".kmmllmk.kmmmmmmmmk.kmllmmk.",
	".kmmddmk.kmmllllmmk.kmddmmk.",
	"kmmddk...kddbbbbddk...kddmmk",
	"kddmk....kddmmmmddk....kmddk",
	".kkk.....kmmmkkmmmk.....kkk.",
	"........kmmllkkllmmk........",
	"........kmmddkkddmmk........",
	".......kmmddk..kddmmk.......",
	".......kdddk....kdddk.......",
	"......kddddk....kddddk......",
	"......kddddk.....kkkk.......",
	".......kkkk.................",
	"............................",
	"............................",
];

const BRUTE_STOMP_B = [
	"............................",
	".......kk..........kk.......",
	"......khhk........khhk......",
	"......khhkk.kkkk.kkhhk......",
	".......khhkmmmmmmkhhk.......",
	"........kkmllllllmkk........",
	"........kmdkkkkkkdmk........",
	"........kdkoywwyokdk........",
	"........kmdkkkkkkdmk........",
	"...kkkkkkmmddddddmmkkkkkk...",
	"..kbbBBbbkmmmmmmmmkbbBBbbk..",
	".kbBBbbBBkmmllllmmkBBbbBBbk.",
	".kbbBBBBbkmdkkkkdmkbBBBBbbk.",
	"kbbbBBBBbkdkoyyokdkbBBBBbbbk",
	"kdbbbbbbbkdkowwokdkbbbbbbbdk",
	".kddddbdkkdkoyyokdkkdbddddk.",
	"..kmmddk.kmdkkkkdmk.kddmmk..",
	".kmmllmk.kmmmmmmmmk.kmllmmk.",
	".kmmddmk.kmmllllmmk.kmddmmk.",
	"kmmddk...kddbbbbddk...kddmmk",
	".kddmk...kddmmmmddk...kmddk.",
	"..kkk....kmmmkkmmmk....kkk..",
	"........kmmllkkllmmk........",
	"........kmmddkkddmmk........",
	".......kmmddk..kddmmk.......",
	".......kdddk....kdddk.......",
	".......kkkk....kddddk.......",
	"...............kddddk.......",
	"................kkkk........",
	"............................",
];

const BRUTE_SMASH = [
	".....kk..............kk.....",
	"....kmmk..kk....kk..kmmk....",
	"...kmmlmkhhk....khhkmllmk...",
	"...kmmddkhhkkkkkkhhkddmmk...",
	"...kmmddkkmmllllmmkkddmmk...",
	"....kddk.kmdkkkkdmk.kddk....",
	"...kbbBbkdkoywwyokdkbBbbk...",
	"..kbBBBBbkmdkkkkdmkbBBBBbk..",
	"..kbbBBBBkmmddddmmkBBBBbbk..",
	"..kdbbbbbkmmllllmmkbbbbbdk..",
	"...kddddkkmdkkkkdmkdkdddk...",
	"....kkkk.kdkowwokdk.kkkk....",
	".........kdkoyyokdk.........",
	".........kdkowwokdk.........",
	".........kmdkkkkdmk.........",
	".........kmmmmmmmmk.........",
	"........kmmllllllmmk........",
	"........kddbbbbbbddk........",
	"........kddmmmmmmddk........",
	".......kmmmmkkkkmmmmk.......",
	".......kmmllk..kllmmk.......",
	".......kmmddk..kddmmk.......",
	"......kmmddk....kddmmk......",
	"......kdddk......kdddk......",
	".....kddddk......kddddk.....",
	".....kddddk......kddddk.....",
	"......kkkk........kkkk......",
	"............................",
	"............................",
	"............................",
];

// ============================================================================
// 4. AETHER SHARD (16x22) & MEDKIT VIAL (16x20)
// ============================================================================
const SHARD_PAL: Record<string, string> = {
	k: "#08121f",
	d: "#0e4d78",
	m: "#2596d6",
	l: "#7dd3fc",
	w: "#f0f9ff",
	g: "#d9a441",
	G: "#fde68a",
};

const SHARD_A = [
	".......kk.......",
	"......kllk......",
	".....klwwlk.....",
	"....kllwwmlk....",
	"....klwwwmmk....",
	"...kllwwmmmdk...",
	"...klwwmmmddk...",
	"..kllwmmmmdddk..",
	"..klwwmmmmdddk..",
	"..klwmmmmmdddk..",
	"..kggGgggggggk..",
	"..kggGgggggggk..",
	"..klmmmmmddddk..",
	"...kmmmmddddk...",
	"...kmmmdddddk...",
	"....kmmddddk....",
	"....kmddddk.....",
	".....kdddk......",
	"......kdk.......",
	".......k........",
	"................",
	"................",
];

const SHARD_B = [
	".......kk.......",
	"......kwwk......",
	".....klwwlk.....",
	"....kllwwllk....",
	"....kllwwwlk....",
	"...kllwwwmmlk...",
	"...kllwwmmmkk...",
	"..kllwwwmmmdkk..",
	"..klwwwmmmmddk..",
	"..klwwmmmmmddk..",
	"..kGGgGGGGgggk..",
	"..kggGgggggggk..",
	"..klmmmmmddddk..",
	"...kmmmmddddk...",
	"...kmmmdddddk...",
	"....kmmddddk....",
	"....kmddddk.....",
	".....kdddk......",
	"......kdk.......",
	".......k........",
	"................",
	"................",
];

const MEDKIT_PAL: Record<string, string> = {
	k: "#07140d",
	g: "#c9963e",
	G: "#fde68a",
	s: "#475569",
	d: "#0d5c38",
	m: "#1fa362",
	l: "#6ee7b7",
	w: "#f8fafc",
};

const MEDKIT_GRID = [
	".....kkkkkk.....",
	".....kgGGgk.....",
	".....kggggk.....",
	"......kssk......",
	".....kksskk.....",
	"...kkllllllkk...",
	"..kllmmmmmmddk..",
	".klmmmwmmmmmddk.",
	".klmmwwwmmmmddk.",
	".klmwwwwwmmmddk.",
	".klmwwwwwmmmddk.",
	".klmmwwwmmmmddk.",
	".klmmmwmmmmmddk.",
	".kmmmmmmmmmmddk.",
	"..kmmmmmmmdddk..",
	"..kddddddddddk..",
	"...kddddddddk...",
	"....kkkkkkkk....",
	"................",
	"................",
];

// ============================================================================
// 5. ENEMY PLASMA FIREBALL (14x14, 2 frames)
// ============================================================================
const FIREBALL_PAL: Record<string, string> = {
	k: "#16061f",
	d: "#701a75",
	m: "#c026d3",
	l: "#f0abfc",
	w: "#ffffff",
	y: "#fef08a",
};

const FIREBALL_A = [
	".....k..k.....",
	"...kkdkkdkk...",
	"..kdmmmmmmdk..",
	".kdmllmmllmdk.",
	".kdmlwyywlmdk.",
	"kdmllwywwllmdk",
	"kdmllwwwwllmdk",
	"kdmllwywwllmdk",
	".kdmlwyywlmdk.",
	".kdmllmmllmdk.",
	"..kdmmmmmmdk..",
	"...kkdkkdkk...",
	".....k..k.....",
	"..............",
];

const FIREBALL_B = [
	"....k....k....",
	"..kkdk..kdkk..",
	".kdmmmdmmmdk..",
	".kdmllmmllmdk.",
	"kdmllwywwllmdk",
	"kdmlwwyywwlmdk",
	"kdmlwyyyywlmdk",
	"kdmlwwyywwlmdk",
	"kdmllwywwllmdk",
	".kdmllmmllmdk.",
	"..kdmmmdmmmdk.",
	"..kkdk..kdkk..",
	"....k....k....",
	"..............",
];

// ============================================================================
// 6. EXIT PORTAL ARCHWAY (36x42, 3 animated vortex frames)
// ============================================================================
function buildPortalFrame(frameIdx: number): HTMLCanvasElement {
	const w = 36;
	const h = 42;
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	const ctx = c.getContext("2d");
	if (!ctx) return c;

	const cx = 17.5;
	const cy = 22;

	for (let y = 0; y < h; y += 1) {
		for (let x = 0; x < w; x += 1) {
			const dx = x - cx;
			const adx = Math.abs(dx);

			// Pedestal base (y: 36..41)
			if (y >= 36) {
				if (adx <= 16.5) {
					const edge = y === 36 || y === 41 || adx >= 15.5;
					ctx.fillStyle = edge
						? "#0a0d14"
						: y === 37
							? "#69778c"
							: adx < 10
								? "#2b3648"
								: "#3b475c";
					ctx.fillRect(x, y, 1, 1);
				}
				continue;
			}

			// Pointed gothic stone arch outer & inner silhouettes
			const archOuterY = 2 + Math.pow(adx / 15.5, 1.7) * 14;
			const archInnerY = 8 + Math.pow(adx / 10.2, 1.7) * 11;
			const inOuter = adx <= 15.5 && y >= archOuterY;
			const inInner = adx <= 10.2 && y >= archInnerY && y < 36;

			if (!inOuter) continue;

			if (!inInner) {
				// Carved stone archway frame with brass rune inlays
				const isOuterOutline =
					adx >= 14.5 || y < archOuterY + 1.2 || adx <= 11.1 && y >= archInnerY - 1.2;
				const isRune =
					!isOuterOutline &&
					adx >= 12.1 &&
					adx <= 13.6 &&
					(y % 6 === 2 || y % 6 === 3);
				const isKeystone = adx <= 2.5 && y >= 3 && y <= 7;

				if (isOuterOutline) {
					ctx.fillStyle = "#090c12";
				} else if (isKeystone) {
					ctx.fillStyle = y <= 5 ? "#fde68a" : "#d9a441";
				} else if (isRune) {
					ctx.fillStyle = frameIdx === 1 ? "#a7f3d0" : "#34d399";
				} else {
					const stoneHi = dx < 0 ? "#5a687d" : "#384354";
					const blockLine = y % 7 === 0 ? "#1f2733" : stoneHi;
					ctx.fillStyle = blockLine;
				}
				ctx.fillRect(x, y, 1, 1);
			} else {
				// Swirling emerald-cyan arcane portal vortex
				const vx = dx / 10.2;
				const vy = (y - cy) / 14;
				const r = Math.hypot(vx, vy);
				const ang = Math.atan2(vy, vx) + r * 3.8 - frameIdx * 2.09;
				const swirl = Math.sin(ang * 3);

				if (r < 0.28 + 0.05 * Math.sin(frameIdx * 2)) {
					ctx.fillStyle = "#ecfdf5";
				} else if (r < 0.56) {
					ctx.fillStyle = swirl > 0 ? "#6ee7b7" : "#34d399";
				} else if (r < 0.84) {
					ctx.fillStyle = swirl > -0.2 ? "#10b981" : "#059669";
				} else {
					ctx.fillStyle = swirl > 0.2 ? "#047857" : "#064e3b";
				}
				ctx.fillRect(x, y, 1, 1);
			}
		}
	}
	return c;
}

// ============================================================================
// 7. FIRST-PERSON RUNIC RAIL-CARBINE VIEWMODEL (68x54 classic FPS foreshortened perspective)
// ============================================================================
// Classic boomer-shooter perspective: barrel foreshortened forward toward center crosshair,
// heavy chamfered receiver, twin brass bands, ventilated shroud, iron sights, armored gauntlets!
function buildWeaponViewmodel(firing: boolean): HTMLCanvasElement {
	const w = 68;
	const h = 54;
	const c = document.createElement("canvas");
	c.width = w;
	c.height = h;
	const ctx = c.getContext("2d");
	if (!ctx) return c;

	const px = (x: number, y: number, col: string) => {
		const ix = Math.round(x);
		const iy = Math.round(y);
		if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
			ctx.fillStyle = col;
			ctx.fillRect(ix, iy, 1, 1);
		}
	};

	const outline = "#07080d";
	const bore = "#04060b";
	const metalShadow = firing ? "#253145" : "#171c29";
	const metalDark = firing ? "#36465f" : "#252c3e";
	const metalMid = firing ? "#5b7191" : "#3f4a63";
	const metalHi = firing ? "#a5c8eb" : "#6c7b99";
	const metalRim = firing ? "#e0f2fe" : "#a3b3cf";
	const brassDark = firing ? "#9e6b24" : "#6e4716";
	const brassMid = firing ? "#e6b44c" : "#b8862d";
	const brassHi = firing ? "#fff1b8" : "#f0d382";
	const gloveDark = "#17121b";
	const gloveMid = "#2c2233";
	const gloveHi = "#493954";

	// Perspective projection along barrel:
	// y = 6 (muzzle tip at x=25) -> y = 53 (rear receiver/gauntlet at x=43)
	for (let y = 0; y < h; y += 1) {
		const t = clamp((y - 6) / 44, 0, 1.1); // 0 = muzzle, 1 = rear stock
		const centerX = 24.5 + t * 14.5; // slight natural FPS angle from right toward center

		// 1. Armored gloved supporting fingers & grip wrap (y: 34..53)
		if (y >= 34) {
			const gLeft = centerX - 18.5 - (y - 34) * 0.22;
			const gRight = centerX + 19.5 + (y - 34) * 0.12;
			for (let x = Math.floor(gLeft); x <= Math.ceil(gRight); x += 1) {
				if (x < 0 || x >= w) continue;
				const edge = x <= gLeft + 1.2 || x >= gRight - 1.2 || y === 34;
				const cuff = y >= 47;
				const plate = !cuff && (y === 38 || y === 42);
				const col = edge
					? outline
					: cuff
						? x % 4 === 0
							? brassMid
							: brassDark
						: plate
							? gloveHi
							: x < centerX
								? gloveMid
								: gloveDark;
				px(x, y, col);
			}
		}

		// 2. Main foreshortened weapon chassis (y: 6..53)
		if (y >= 6) {
			// Smoothly widens in perspective as barrel approaches the camera!
			let halfW = 5.2 + t * 10.8;
			// Flared muzzle brake collar (y: 6..11)
			if (y >= 6 && y <= 10) halfW += 1.2;
			// Broad armored receiver cheeks (y: 28..53)
			if (y >= 28) halfW += Math.min(3.5, (y - 28) * 0.25);

			const leftX = centerX - halfW;
			const rightX = centerX + halfW;

			for (let x = Math.floor(leftX); x <= Math.ceil(rightX); x += 1) {
				const dx = x - centerX;
				const adx = Math.abs(dx);
				if (adx > halfW) continue;

				const isOutline =
					adx >= halfW - 1.15 || y === 6;
				if (isOutline) {
					px(x, y, outline);
					continue;
				}

				// Dark recessed muzzle bore face at very top (y: 7..9)
				if (y >= 7 && y <= 9 && adx <= 3.1) {
					px(x, y, firing ? "#e0f2fe" : bore);
					continue;
				}

				// Twin antique-brass bands (muzzle collar + receiver junction)
				const isBrassBand =
					(y >= 10 && y <= 12) || (y >= 31 && y <= 33);

				// Recessed glowing energy spine channel (y: 13..30) — filled live with ammo gauge in renderer!
				const chanW = 1.6 + t * 2.2;
				const isChannel = y >= 13 && y <= 30 && adx <= chanW;
				const isChannelBorder =
					y >= 12 && y <= 31 && adx <= chanW + 1.25 && !isChannel;

				// Chamfered side cooling vents on left & right flanks
				const isVent =
					y >= 15 &&
					y <= 28 &&
					(y % 4 === 0 || y % 4 === 1) &&
					adx >= chanW + 2.8 &&
					adx <= halfW - 2.6;

				// Rear iron-sight channel & upper receiver bevel
				const isTopPlane = adx <= halfW * 0.52;
				const isLeftFlank = dx < -halfW * 0.52;

				if (isChannel) {
					px(x, y, firing ? "#bae6fd" : "#060e1a");
				} else if (isChannelBorder) {
					px(x, y, outline);
				} else if (isVent) {
					px(x, y, firing ? "#38bdf8" : bore);
				} else if (isBrassBand) {
					px(
						x,
						y,
						isTopPlane ? brassHi : isLeftFlank ? brassMid : brassDark,
					);
				} else {
					let col = metalMid;
					if (isTopPlane) {
						col = Math.abs(adx - halfW * 0.5) < 1.2 ? metalRim : metalHi;
					} else if (isLeftFlank) {
						col = dx < -halfW + 3.2 ? metalDark : metalMid;
					} else {
						col = dx > halfW - 3.2 ? metalShadow : metalDark;
					}

					// Engraved brass bolts on receiver shoulders
					if (
						(y === 37 || y === 43) &&
						Math.abs(adx - (halfW - 4.2)) < 1.0
					) {
						col = brassHi;
					}
					px(x, y, col);
				}
			}

			// 3. Twin raised rear iron sight ears flanking the top receiver (y: 30..36)
			if (y >= 30 && y <= 36) {
				for (const side of [-1, 1] as const) {
					const earCenter = centerX + side * (halfW - 2.2);
					for (let ex = Math.floor(earCenter - 2.2); ex <= Math.ceil(earCenter + 2.2); ex += 1) {
						const edge =
							y === 30 ||
							Math.abs(ex - earCenter) > 1.3;
						px(ex, y, edge ? outline : side < 0 ? metalRim : metalHi);
					}
				}
			}
		}

		// 4. Crisp front glowing sight bead right above muzzle (y: 4..6)
		if (y >= 4 && y <= 6) {
			for (let x = 23; x <= 26; x += 1) {
				const isEdge = y === 4 || x === 23 || x === 26;
				px(x, y, isEdge ? outline : firing ? "#ffffff" : "#67e8f9");
			}
		}
	}

	return c;
}

function buildMuzzleFlashSprite(): HTMLCanvasElement {
	const size = 26;
	const c = document.createElement("canvas");
	c.width = size;
	c.height = size;
	const ctx = c.getContext("2d");
	if (!ctx) return c;
	const cx = 12.5;
	const cy = 12.5;

	for (let y = 0; y < size; y += 1) {
		for (let x = 0; x < size; x += 1) {
			const dx = x - cx;
			const dy = y - cy;
			const r = Math.hypot(dx, dy);
			const ang = Math.atan2(dy, dx);
			// Crisp 8-pointed pixel starburst
			const spike = 0.52 + 0.48 * Math.pow(Math.abs(Math.cos(ang * 4)), 2.2);
			const maxR = 12.2 * spike;
			if (r > maxR) continue;
			const t = r / maxR;
			if (t < 0.36) ctx.fillStyle = "#ffffff";
			else if (t < 0.65) ctx.fillStyle = "#bae6fd";
			else if (t < 0.85) ctx.fillStyle = "#38bdf8";
			else ctx.fillStyle = "#0284c7";
			ctx.fillRect(x, y, 1, 1);
		}
	}
	return c;
}

export function getLabyrinthAtlas(): LabyrinthAtlas {
	if (cachedAtlas) return cachedAtlas;

	cachedAtlas = {
		stalker: buildEnemySet(
			STALKER_WALK_A,
			STALKER_WALK_B,
			STALKER_ATTACK,
			STALKER_PAL,
		),
		wraith: buildEnemySet(
			WRAITH_HOVER_A,
			WRAITH_HOVER_B,
			WRAITH_CAST,
			WRAITH_PAL,
		),
		brute: buildEnemySet(
			BRUTE_STOMP_A,
			BRUTE_STOMP_B,
			BRUTE_SMASH,
			BRUTE_PAL,
		),
		shard: [renderGrid(SHARD_A, SHARD_PAL), renderGrid(SHARD_B, SHARD_PAL)],
		medkit: renderGrid(MEDKIT_GRID, MEDKIT_PAL),
		portal: [buildPortalFrame(0), buildPortalFrame(1), buildPortalFrame(2)],
		fireball: [
			renderGrid(FIREBALL_A, FIREBALL_PAL),
			renderGrid(FIREBALL_B, FIREBALL_PAL),
		],
		weaponIdle: buildWeaponViewmodel(false),
		weaponFire: buildWeaponViewmodel(true),
		muzzleFlash: buildMuzzleFlashSprite(),
	};
	return cachedAtlas;
}
