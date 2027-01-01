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

	// 7. Sanctum Aura — Concentric pulsing crimson gothic damage-aura rings radiating outward
	crimsonAura: {
		palette: {
			k: "#14060b",
			d: "#6e1326",
			r: "#c92b48",
			R: "#ff667c",
			g: "#e5b85c",
			G: "#fff0b3",
			w: "#ffffff",
		},
		grid: [
			"....kkkkkkkk....",
			"..kkdRRRRRRdkk..",
			".kdrRkkkkkkRrdk.",
			".krRk..kk..kRrk.",
			"kdrk.kkddkk.krdk",
			"krRk.kdRRdk.kRrk",
			"krk.kdRggRdk.krk",
			"kRk.kRgwwgRk.kRk",
			"kRk.kRgwwgRk.kRk",
			"krk.kdRggRdk.krk",
			"krRk.kdRRdk.kRrk",
			"kdrk.kkddkk.krdk",
			".krRk..kk..kRrk.",
			".kdrRkkkkkkRrdk.",
			"..kkdRRRRRRdkk..",
			"....kkkkkkkk....",
		],
	},

	// 8. Nightshade Trail — Billowing curling purple poison smoke plumes & toxic vapor wisps
	venomTrail: {
		palette: {
			k: "#12071c",
			d: "#4a1b75",
			p: "#8b3fd9",
			P: "#c084fc",
			l: "#e9d5ff",
			w: "#ffffff",
		},
		grid: [
			".......kkkk.....",
			".....kkPPPPkk...",
			"....kPPllllPPk..",
			"...kPPlwwPPppk..",
			"..kkPPPPPppdkk..",
			".kPPkkpppddk.kk.",
			"kPllPk.kkdk.kPPk",
			"kPPppk.kPPk..kk.",
			".kppdkkPllPk....",
			"..kkkPPPPPppk...",
			".kkpPllPPPppdk..",
			"kppPPPPpppppddk.",
			"kddpppppppppddk.",
			".kddddpppppdddk.",
			"..kkkkddddddkk..",
			"......kkkkkk....",
		],
	},

	// 9. Hunter's Whip — Sweeping diagonal S-curved cracking leather & steel whip with bright flash tip
	bloodWhip: {
		palette: {
			k: "#14080d",
			u: "#5c3622",
			U: "#945a38",
			g: "#d9a441",
			r: "#a82038",
			R: "#f24c66",
			s: "#cbd5e1",
			w: "#ffffff",
		},
		grid: [
			"............kk..",
			".....kkkk..kwwk.",
			"...kkRRsskk.kk..",
			"..kRRwwssRRkkw..",
			".kRrk..kkRRsswk.",
			".kRk......kkwwk.",
			".kRrk..kkk..kk..",
			"..kRRkkRRrk.....",
			"...kkRRrkk......",
			"....kRrk........",
			"...kgggkk.......",
			"..kUUuk.........",
			".kUUuk..........",
			"kgguk...........",
			"kkkk............",
			"................",
		],
	},

	// 10. Executioner's Axe — Heavy gothic double-beveled iron war-axe with gleaming edge
	ironAxe: {
		palette: {
			k: "#0c0d14",
			d: "#543b24",
			b: "#825c39",
			g: "#d9a441",
			s: "#64748b",
			S: "#cbd5e1",
			w: "#ffffff",
		},
		grid: [
			".....kkkkkk.....",
			"...kkwwSSsskk...",
			"..kwwSSssddgsk..",
			".kwwSssddkkgssk.",
			".kwwSsdsk..kssk.",
			"..kwwSsk.kk.kk..",
			"...kkkk.kdbk....",
			".......kdbk.....",
			"......kdbk......",
			".....kdbk.......",
			"....kdbk........",
			"...kdbk.........",
			"..kggk..........",
			"..kggk..........",
			"...kk...........",
			"................",
		],
	},

	// 11. Silver Cross — Gleaming celestial silver boomerang cross with golden heart
	silverCross: {
		palette: {
			k: "#09111d",
			s: "#6b829e",
			S: "#c9d9eb",
			c: "#7dd3fc",
			g: "#c9963e",
			G: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"......kkkk......",
			".....kSwwSk.....",
			".....kSwcSk.....",
			".....kSscSk.....",
			".....kSscSk.....",
			".kkkkkSscSkkkkk.",
			"kSSwwwsGGswwwSSk",
			"kwwcccGwwGcccwwk",
			"kSSsssgGGgsssSSk",
			".kkkkkSscSkkkkk.",
			".....kSscSk.....",
			".....kSscSk.....",
			".....kSwcSk.....",
			".....kSwwSk.....",
			"......kkkk......",
			"................",
		],
	},

	// 12. Ember Staff — Bold roaring fireball blazing atop a gilded dark obsidian fire-staff
	emberStaff: {
		palette: {
			k: "#140708",
			d: "#47271c",
			b: "#7d452c",
			g: "#d9a441",
			r: "#c92626",
			o: "#f97316",
			y: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"........kk..k...",
			"......kkrrkkyk..",
			".....kdroorrok..",
			"....kdrooyyyork.",
			"....kdrooywwwrk.",
			"....kdrooywwwrk.",
			".....kdroyyyork.",
			"......kgrrrrgk..",
			"......kggggggk..",
			".....kdbkkkk....",
			"....kdbk........",
			"...kdbk.........",
			"..kdbk..........",
			".kggk...........",
			".kkk............",
			"................",
		],
	},

	// 13. Runetracer — Gleaming sky-blue ricocheting diamond rune prism with motion streak
	runeChakram: {
		palette: {
			k: "#081424",
			d: "#0369a1",
			c: "#38bdf8",
			l: "#bae6fd",
			w: "#ffffff",
		},
		grid: [
			".......kk.......",
			"......kcck......",
			".....kcwwck.....",
			"....kcwllwck....",
			"...kcwlkkwlck...",
			"..kcwlk..kwlck..",
			".kcwlk.kk.kwlck.",
			"kcwlk.kwwk.kwlck",
			"kcwlk.kwwk.kwlck",
			".kcwlk.kk.kwlck.",
			"..kcwlk..kwlck..",
			"...kcwlkkwlck...",
			"....kcwllwck....",
			".....kcwwck.....",
			"......kcck......",
			".......kk.......",
		],
	},

	// 14. Crypt Bone — Spinning crossed ivory catacomb bone with ricochet arcs
	cryptBone: {
		palette: {
			k: "#120f14",
			s: "#9c9487",
			b: "#e2dacb",
			w: "#ffffff",
			c: "#7dd3fc",
		},
		grid: [
			".........kkkk...",
			"........kbbwwk..",
			"....kk..kbbwsk..",
			"...kcck.kbbwk...",
			"....kk.kbbwk....",
			"......kbbwk.....",
			".....kbbwk......",
			"....kbbwk.......",
			"...kbbwk....kk..",
			"..kbbwk....kcck.",
			".kbbwsk.....kk..",
			"kbbwwk..........",
			"kbbwsk..........",
			".kkkk...........",
			"................",
			"................",
		],
	},

	// 15. Dusk Raven — Winged gothic obsidian-violet raven familiar perched with glowing eye
	duskFamiliar: {
		palette: {
			k: "#0a0612",
			d: "#241838",
			m: "#5b21b6",
			v: "#a78bfa",
			e: "#e879f9",
			g: "#d9a441",
			w: "#f5f3ff",
		},
		grid: [
			".kk..........kk.",
			"kvwk........kwvk",
			"kmmvk..kkk..kmmk",
			"kddmmkkdddkkmmmk",
			".kddmmddeddmddk.",
			"..kddmddddmddkkk",
			"...kddmmmmddkggk",
			"....kddmmddk.kk.",
			".....kddddk.....",
			"....kmmkkmmk....",
			"....kdk..kdk....",
			".....k....k.....",
			"................",
			"................",
			"................",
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

	// 12. Brutal Might (focusLens) — Bold blazing greatsword wreathed in fiery power aura
	focusLens: {
		palette: {
			k: "#140908",
			s: "#7c8ba3",
			S: "#dce5f2",
			w: "#ffffff",
			g: "#d9962b",
			G: "#fde047",
			r: "#c92639",
			o: "#f97316",
		},
		grid: [
			"..........kkkk..",
			"........kkGwwGk.",
			".......kGoSwwSk.",
			"......kGoSwwSk..",
			".....kGrSwwSk...",
			"....kGrSwwSk....",
			"...kGrSwwSk.....",
			".kkk.kSwwSk.....",
			".kGGkSwwSk......",
			"..kGGSSsk.......",
			"...kGgGGk.......",
			"..krrkGGgk......",
			".krrrk.kk.......",
			".kGGk...........",
			".kkk............",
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

	// 15. Ritual Censer — Golden gothic thurible radiating expanding golden-amber Area rings outward
	ritualCenser: {
		palette: {
			k: "#120c0e",
			g: "#a87429",
			G: "#f0c25b",
			Y: "#fff3b8",
			s: "#87829c",
			a: "#f59e0b",
			w: "#ffffff",
		},
		grid: [
			"......kkkk......",
			".....kGssGk.....",
			"..kk...ks...kk..",
			".kYYk..ks..kYYk.",
			"kYaak.kGGk.kaaYk",
			"kYak.kGYYGk.kaYk",
			"kYakkkggggkkkaYk",
			"kYakGggwwggGkaYk",
			"kYakGggggggGkaYk",
			"kYaakggggggkaaYk",
			".kYYkkGggGkkYYk.",
			"..kk..kggk..kk..",
			".....kGggGk.....",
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

	// 17. War Bracer — Angled armored bronze-and-steel gauntlet bracer with gleaming speed chevrons
	warBracer: {
		palette: {
			k: "#120a07",
			d: "#54321e",
			b: "#8c5632",
			s: "#64748b",
			S: "#cbd5e1",
			g: "#d99b38",
			G: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"........kkkkk...",
			"......kkGGwwGk..",
			".....kGssSSssGk.",
			"....kGssGwwGssGk",
			"...kGssgGbbGgsk.",
			"..kGssgbGGGGbsk.",
			".kGssgbbgGGgbbk.",
			".kssgbbGwwGbbdk.",
			".kssgbbgGGgbbdk.",
			"..ksgbbbbbbbddk.",
			"..kggbbbbbbddk..",
			".kGGgddbbdddk...",
			".kGggkddddkk....",
			"..kkkk.kkk......",
			"................",
			"................",
		],
	},

	// 18. Dusk Seal — Bound violet twilight grimoire/spellbook stamped with a gleaming golden crescent moon
	duskSeal: {
		palette: {
			k: "#0e071a",
			d: "#3b1766",
			v: "#6d28d9",
			V: "#a78bfa",
			p: "#e8dfc8",
			g: "#d9a441",
			G: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"...kkkkkkkkkk...",
			"..kGGvvvvvvGGk..",
			".kGvvVVVVVVvvGk.",
			".kGvVvvvvvvVvGk.",
			".kGvvvGGGGvvvGk.",
			".kGvvGGwwvvvvGk.",
			".kGvvGGvvvvvvGk.",
			".kGvvGGvvvvvvGk.",
			".kGvvGGwwvvvvGk.",
			".kGvvvGGGGvvvGk.",
			".kGvVvvvvvvVvGk.",
			".kGGddddddddGGk.",
			".kppppppppppppk.",
			".kGddddddddddGk.",
			"..kkkkkkkkkkkk..",
			"................",
		],
	},

	// 19. Gilded Clover — Lucky emerald four-leaf clover with antique gold trim & sparkle
	fortuneClover: {
		palette: {
			k: "#09140c",
			d: "#186634",
			g: "#34c759",
			G: "#86efac",
			y: "#e5b85c",
			w: "#fef9c3",
		},
		grid: [
			"....kkk..kkk....",
			"...kGGgkkgGGk...",
			"..kGgwGkkGgGGk..",
			"..kGGggkkggGGk..",
			".kkkggdyydggkkk.",
			"kGGggdywwydggGGk",
			"kGgwGdywwydGgGGk",
			"kGGggdywwydggGGk",
			".kkkggdyydggkkk.",
			"..kGGggkkggGGk..",
			"..kGgggkkgggGk..",
			"...kkkdkkdkkk...",
			"......kddk......",
			".....kddk.......",
			".....kkk........",
			"................",
		],
	},

	// 20. Echo Ring — Twin overlapping gleaming gold-and-sapphire duplicator rings with twin sparks
	echoRing: {
		palette: {
			k: "#090e1a",
			g: "#b88228",
			G: "#f5cc64",
			b: "#2563eb",
			B: "#60a5fa",
			c: "#bae6fd",
			w: "#ffffff",
		},
		grid: [
			"....kk....kk....",
			"...kBwk..kBwk...",
			"..kBBcwkkBBcwk..",
			".kkGbbGkkGbbGkk.",
			"kGGkGGkGGkGGkGGk",
			"kGk..kGkkGk..kGk",
			"kGk..kGkkGk..kGk",
			"kGk..kGkkGk..kGk",
			"kGGk.kGkkGk.kGGk",
			".kGGkkGkkGkkGGk.",
			"..kGGgk..kgGGk..",
			"...kkk....kkk...",
			"....k..kk..k....",
			"...kwwk..kwwk...",
			"....kk....kk....",
			"................",
		],
	},

	// 21. Astral Prism — Faceted gleaming cyan-and-white crystal shard reflecting light
	mirrorShard: {
		palette: {
			k: "#081422",
			d: "#0369a1",
			c: "#38bdf8",
			l: "#bae6fd",
			p: "#c084fc",
			w: "#ffffff",
		},
		grid: [
			".......kk.......",
			"......kwwk......",
			".....klwwck.....",
			"....kllwwcck....",
			"...kllwwwccdk...",
			"..kllwwwwccddk..",
			"..klpwwwwccddk..",
			".klppwwwwccdddk.",
			".klppwwwcccdddk.",
			"..klpwwccccddk..",
			"..kllwcccccddk..",
			"...kllccccddk...",
			"....kllccddk....",
			".....klccdk.....",
			"......kddk......",
			".......kk.......",
		],
	},

	// 22. Cursed Skull — Menacing violet-and-gold cursed cranium with glowing amethyst eyes
	cursedSkull: {
		palette: {
			k: "#100618",
			d: "#4c1d95",
			v: "#9333ea",
			b: "#e2d9f3",
			s: "#9b8eb8",
			g: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"....kkkkkkkk....",
			"...kbbbbbbbbk...",
			"..kbwwbbbbssbk..",
			".kbbwbbbbbbssbk.",
			".kbbbbbbbbbbssk.",
			".kbbkkbbbbkkssk.",
			".kbbgvkbbkvgssk.",
			".kbbkkbbbbkkssk.",
			"..kbbbbkkbbssk..",
			"..kbbbksskbssk..",
			"...kbbbbbbbkk...",
			"...kbkbkbkbk....",
			"...kbbbbbbbk....",
			"....kkkkkkk.....",
			"................",
			"................",
		],
	},

	// 23. Sovereign Crown — Gleaming antique-gold royal crown inset with ruby & sapphire jewels
	royalCrown: {
		palette: {
			k: "#170e06",
			d: "#a16207",
			g: "#eab308",
			G: "#fef08a",
			r: "#e11d48",
			c: "#38bdf8",
			w: "#ffffff",
		},
		grid: [
			"................",
			"................",
			"..kk...kk...kk..",
			".kGwk.kGwk.kGwk.",
			".kGGk.kGGk.kGGk.",
			".kGgkkGggGkkGgk.",
			".kGggGggggGggGk.",
			".kGggGgrrgGggGk.",
			".kGgcGgwwgGcgGk.",
			".kGggGgrrgGggGk.",
			".kGggggggggggGk.",
			".kddddddddddddk.",
			".kGGGGGGGGGGGGk.",
			"..kkkkkkkkkkkk..",
			"................",
			"................",
		],
	},
};

// Mythic 16x16 icons for Evolved Weapons (gleaming gold/crimson/spectral upgrades)
const EVOLVED_ICON_SPECS: Record<WeaponId, IconSpec> = {
	// Astral Barrage — Twin blazing solar-gold & violet starlight lances streaking in parallel
	arcBolt: {
		palette: {
			k: "#140c06",
			c: "#c084fc",
			b: "#fff4b8",
			g: "#c97a16",
			G: "#fde047",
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

	// Wraith Volley — Crossed ghostly spectral teal-cyan twin phantom daggers
	phantomDaggers: {
		palette: {
			k: "#061416",
			v: "#0891b2",
			V: "#99f6e4",
			w: "#ffffff",
			r: "#0f766e",
			R: "#2dd4bf",
			g: "#fde047",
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

	// Soul Requiem — Haunted spectral violet-gold cathedral hexagram radiating soul-wisps
	crimsonAura: {
		palette: {
			k: "#10061c",
			d: "#4c1d95",
			r: "#9333ea",
			R: "#e879f9",
			g: "#d9a441",
			G: "#fef08a",
			w: "#e0f2fe",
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

	// Abyssal Mire — Billowing hot void-magenta & dark-crimson rift smoke crackling with solar-gold sparks
	venomTrail: {
		palette: {
			k: "#160512",
			d: "#5c0b3a",
			p: "#be185d",
			P: "#f43f8e",
			m: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"......kkkk..kk..",
			"....kkPPPPkkmmk.",
			"...kPPmmmmPPk...",
			"..kPPmwwPPppk...",
			".kkPPPPPppdkk...",
			"kPPkkpppddk.kk..",
			"kPmmPk.kkdkkPPk.",
			"kPPppk.kPPk.kk..",
			".kppdkkPmmPk....",
			"..kkkPPPPPppk...",
			".kkpPmmPPPppdk..",
			"kppPPPPpppppddk.",
			"kddpppppppppddk.",
			".kddddpppppdddk.",
			"..kkkkddddddkk..",
			"......kkkkkk....",
		],
	},

	// Sanguine Lash — Blazing double-curved molten gold & blood-ruby whip lash with crackling flash tip
	bloodWhip: {
		palette: {
			k: "#180408",
			d: "#7a0826",
			r: "#d91b42",
			R: "#ff3d63",
			g: "#d99b29",
			G: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"...........kkk..",
			"....kkkkk.kGwwk.",
			"..kkGGwwGkk.kk..",
			".kGGwwRRGGkkw...",
			"kGRrk.kkGGwwGk..",
			"kGRk.....kkGwwk.",
			"kGRrk..kkk..kk..",
			".kGGRkkGGRk.....",
			"..kkGGRrkk......",
			"...kGRrk........",
			"..kGGGGkk.......",
			".kGrrk..........",
			".kGrrk..........",
			"kGGgk...........",
			"kkkk............",
			"................",
		],
	},

	// Death Spiral — Giant blazing blood-crimson & gold twin-edged reaper war-axe
	ironAxe: {
		palette: {
			k: "#14060b",
			d: "#591322",
			r: "#bd2241",
			R: "#ff5c72",
			g: "#c9963e",
			G: "#fcd36a",
			w: "#fff9e6",
		},
		grid: [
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
		],
	},

	// Heaven Sword — Gleaming golden-white winged celestial broadsword
	silverCross: {
		palette: {
			k: "#140d07",
			r: "#8f1d32",
			R: "#e63956",
			g: "#b88228",
			G: "#fde047",
			w: "#ffffff",
		},
		grid: [
			"...........kkkk.",
			"..........kGwwwk",
			".........kGwGwwk",
			"........kGwGwwGk",
			".......kGwGwwGk.",
			"......kGwGwwGk..",
			"..kkk.kGwGwwGk..",
			".kGwwkGwGwwGk...",
			"..kGGgGwwGGk....",
			"...kggGGggk.....",
			"....kGGggk......",
			"...krrkGGgk.....",
			"..krRrk.kGGk....",
			".kGggk...kGwk...",
			".kGwk.....kk....",
			"..kk............",
		],
	},

	// Inferno Meteor — Colossal blazing molten meteor tearing through flames
	emberStaff: {
		palette: {
			k: "#140607",
			d: "#631317",
			r: "#c92626",
			o: "#f97316",
			O: "#ffb347",
			y: "#fef08a",
			w: "#ffffff",
		},
		grid: [
			".........kkkk...",
			".......kkddrrk..",
			".....kkdrooOrrk.",
			"...kkdroOyyOork.",
			"..kdroOyywwyOork",
			".kdroOyywwwwyOrk",
			"kddroOywwwwwwyOk",
			"kdroOOywwwwwwyOk",
			".kdroOyywwwwyOrk",
			"..kdroOyywwyOork",
			"...kkdroOyyOork.",
			".....kkdrooOrrk.",
			".......kkddrrk..",
			".........kkkk...",
			"................",
			"................",
		],
	},

	// Prism Supernova — Blazing solar-gold, cyan & hot-magenta celestial starburst
	runeChakram: {
		palette: {
			k: "#0b0818",
			G: "#fde047",
			c: "#38bdf8",
			m: "#f43f8e",
			w: "#ffffff",
		},
		grid: [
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
		],
	},

	// Ossuary Storm — Flaming emerald-gold cursed phantom skull bursting with bonefire
	cryptBone: {
		palette: {
			k: "#09160d",
			g: "#22c55e",
			G: "#fef08a",
			b: "#e2e8f0",
			w: "#ffffff",
		},
		grid: [
			".....kk..kk.....",
			"....kggkkggk....",
			"...kgGGggGGgk...",
			"..kgGbbbbbbGgk..",
			"..kGbwbwwbwbGk..",
			"..kGbkbkkbkbGk..",
			"..kGbggbbggbGk..",
			"...kbbbbbbbbk...",
			"...kbbkbbkbbk...",
			"....kbkbbkbk....",
			"....kbbbbbbk....",
			".....kkkkkk.....",
			"................",
			"................",
			"................",
			"................",
		],
	},

	// Eclipse Sovereign — Radiant solar-gold & obsidian twin arch-raven wings
	duskFamiliar: {
		palette: {
			k: "#140b05",
			d: "#92400e",
			g: "#f59e0b",
			G: "#fde047",
			v: "#9333ea",
			w: "#ffffff",
		},
		grid: [
			".kk..........kk.",
			"kGwk........kwGk",
			"kggGk..kkk..kggk",
			"kddggkkGwwkkgggk",
			".kddggGwvwGgddk.",
			"..kddgGGGGgddkkk",
			"...kddggggddkwwk",
			"....kddggddk.kk.",
			".....kddddk.....",
			"....kggkkggk....",
			"....kdk..kdk....",
			".....k....k.....",
			"................",
			"................",
			"................",
			"................",
		],
	},
};

// Crisp 16x16 category icons (Amber Broadsword for Weapons, Sky-Blue Relic Shield for Passives)
const CATEGORY_ICON_SPECS: Record<"weapon" | "passive", IconSpec> = {
	weapon: {
		palette: {
			k: "#140d06",
			d: "#92400e",
			g: "#f59e0b",
			G: "#fde047",
			w: "#fffbeb",
		},
		grid: [
			"...........kkkk.",
			"..........kGwwwk",
			".........kGwGwwk",
			"........kGwGwwGk",
			".......kGwGwwGk.",
			"......kGwGwwGk..",
			".....kGwGwwGk...",
			"..kkkGwGwwGk....",
			".kGGgGwwGGk.....",
			"..kggGGggk......",
			"...kGGggk.......",
			"..kddkGGgk......",
			".kddk..kGGk.....",
			"kGGk....kk......",
			"kkk.............",
			"................",
		],
	},
	passive: {
		palette: {
			k: "#081422",
			d: "#0369a1",
			c: "#38bdf8",
			l: "#bae6fd",
			w: "#ffffff",
		},
		grid: [
			"....kkkkkkkk....",
			"..kkllwwwwllkk..",
			".kllccwllwccclk.",
			".klccclwwlccclk.",
			".klccclwwlccclk.",
			".klcwlwwwwlwcclk",
			".klccclwwlccclk.",
			".klccclwwlccclk.",
			"..klccdllldcclk.",
			"..klccdddddcclk.",
			"...klcddddcclk..",
			"...klcddddcclk..",
			"....klcdddcclk..",
			".....kllcllk....",
			"......kkckk.....",
			"........k.......",
		],
	},
};

const categoryCanvasCache = new Map<"weapon" | "passive", HTMLCanvasElement>();

export function getCategoryIconCanvas(category: "weapon" | "passive"): HTMLCanvasElement | null {
	const cached = categoryCanvasCache.get(category);
	if (cached) return cached;
	if (typeof document === "undefined") return null;

	const spec = CATEGORY_ICON_SPECS[category];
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

	categoryCanvasCache.set(category, canvas);
	return canvas;
}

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
