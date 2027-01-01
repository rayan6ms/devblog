import {
	type DraftChoice,
	type PassiveId,
	type SkillDef,
	type SkillId,
	type SkillStatDelta,
	type WeaponId,
	clamp,
} from "./types";

export const BASE_MOVE_SPEED = 182;
export const BASE_PICKUP_RADIUS = 84;
export const BASE_MAX_HP = 100;
export const BASE_CRIT_CHANCE = 0.06;
export const HP_PER_LEVEL = 3;
export const MIGHT_PCT_PER_LEVEL = 1.5;

/** Hard Vampire-Survivors-style loadout limits so every run requires real build choices. */
export const MAX_WEAPON_SLOTS = 4;
export const MAX_PASSIVE_SLOTS = 4;

/** Starting Vampire-Survivors-style draft control charges per run. */
export const STARTING_REROLLS = 3;
export const STARTING_SKIPS = 3;
export const STARTING_BANISHES = 3;

/**
 * Balanced milestone draft-control rewards earned every 8 levels (Lv 8, 16, 24, 32...):
 * cycles cleanly through +1 Reroll -> +1 Banish -> +1 Skip so longer runs & larger pools stay strategic.
 */
export function getLevelDraftMilestone(level: number): "reroll" | "banish" | "skip" | null {
	if (level < 8 || level % 8 !== 0) return null;
	const cycle = (level / 8 - 1) % 3;
	return cycle === 0 ? "reroll" : cycle === 1 ? "banish" : "skip";
}

/** Innate per-level progression so every level grants tangible resilience & damage. */
export function getPlayerLevelBonuses(level: number) {
	const lv = Math.max(1, Math.floor(level));
	const gained = lv - 1;
	const bonusMaxHp = gained * HP_PER_LEVEL;
	const fastLevels = Math.min(gained, 29); // +1.5%/lv through Lv 30, +0.75%/lv in Endless
	const endlessLevels = Math.max(0, gained - 29);
	const mightBonusPct = Math.round(fastLevels * MIGHT_PCT_PER_LEVEL + endlessLevels * 0.75);
	return {
		bonusMaxHp,
		mightBonusPct,
		mightMult: 1 + mightBonusPct / 100,
	};
}

export function getPlayerMaxHp(level: number, vitalHeartLv: number): number {
	return (
		BASE_MAX_HP +
		getPlayerLevelBonuses(level).bonusMaxHp +
		getVitalHeartStats(vitalHeartLv).bonusMaxHp
	);
}

export const SKILL_DEFS: Record<SkillId, SkillDef> = {
	// --- 12 WEAPONS ---
	arcBolt: {
		id: "arcBolt",
		name: "Arc Bolt",
		category: "weapon",
		color: "#67c6e3",
		accent: "#d1f0fa",
		maxLevel: 5,
		shortTag: "Auto-Aim",
		summary: "Fires glowing arcane bolts at the nearest enemy.",
		synergyWith: "chronoHourglass",
		evolution: {
			name: "Astral Barrage",
			shortTag: "Evolved · Celestial Starlight",
			color: "#fde047",
			accent: "#fff9db",
			summary: "Unleashes a rapid solar-gold starlight volley with piercing astral spears.",
			passiveId: "chronoHourglass",
		},
	},
	solarBlades: {
		id: "solarBlades",
		name: "Solar Blades",
		category: "weapon",
		color: "#e5b85c",
		accent: "#fae8b4",
		maxLevel: 5,
		shortTag: "Orbiting",
		summary: "Spinning scythes orbit around you, slicing and pushing back light foes.",
		synergyWith: "ironAegis",
		evolution: {
			name: "Crimson Halberds",
			shortTag: "Evolved · Blood Ring",
			color: "#f2576b",
			accent: "#ffd599",
			summary: "Six blazing crimson-gold reaper scythes whirl at furious speed around you.",
			passiveId: "ironAegis",
		},
	},
	stormCoil: {
		id: "stormCoil",
		name: "Storm Coil",
		category: "weapon",
		color: "#b794f6",
		accent: "#e8ddff",
		maxLevel: 5,
		shortTag: "Chain Lightning",
		summary: "Strikes a nearby foe with lightning that arcs across a pack.",
		synergyWith: "focusLens",
		evolution: {
			name: "Tempest Sovereign",
			shortTag: "Evolved · Overcharged Storm",
			color: "#d6bcfa",
			accent: "#fde68a",
			summary: "Twin golden-violet storm arcs chain across packs and detonate thunder at the end.",
			passiveId: "focusLens",
		},
	},
	frostNova: {
		id: "frostNova",
		name: "Frost Nova",
		category: "weapon",
		color: "#8cd9f0",
		accent: "#dff6fc",
		maxLevel: 5,
		shortTag: "Freeze Ring",
		summary: "Bursts an icy shockwave around you that damages and slows foes.",
		synergyWith: "ritualCenser",
		evolution: {
			name: "Glacial Cataclysm",
			shortTag: "Evolved · Shatter Ring",
			color: "#a8ecff",
			accent: "#ffffff",
			summary: "Unleashes a vast crystalline shockwave that fires 8 piercing frost shards outward.",
			passiveId: "ritualCenser",
		},
	},
	blightFlask: {
		id: "blightFlask",
		name: "Blight Flask",
		category: "weapon",
		color: "#62c96b",
		accent: "#d3f7d6",
		maxLevel: 5,
		shortTag: "Plague Pool",
		summary: "Hurls glass flasks that shatter into bubbling corrosive plague pools.",
		synergyWith: "vitalHeart",
		evolution: {
			name: "Plague Crucible",
			shortTag: "Evolved · Volatile Mire",
			color: "#8df06c",
			accent: "#fef08a",
			summary: "Hurls cursed crucibles that leave seething plague zones erupting in toxic bursts.",
			passiveId: "vitalHeart",
		},
	},
	phantomDaggers: {
		id: "phantomDaggers",
		name: "Phantom Daggers",
		category: "weapon",
		color: "#e05263",
		accent: "#fcd4d9",
		maxLevel: 5,
		shortTag: "Forward Volley",
		summary: "Throws a spread of piercing daggers in the direction you move.",
		synergyWith: "swiftBoots",
		evolution: {
			name: "Wraith Volley",
			shortTag: "Evolved · Spectral Fan",
			color: "#2dd4bf",
			accent: "#ccfbf1",
			summary: "Launches ghostly teal-cyan phantom fans both ahead and behind you as you weave.",
			passiveId: "swiftBoots",
		},
	},
	crimsonAura: {
		id: "crimsonAura",
		name: "Sanctum Aura",
		category: "weapon",
		color: "#d9485b",
		accent: "#f7c2b0",
		maxLevel: 5,
		shortTag: "Damage Aura",
		summary: "A dark gothic rune ring around you pulses constant damage to nearby enemies.",
		synergyWith: "soulChalice",
		evolution: {
			name: "Soul Requiem",
			shortTag: "Evolved · Spectral Hexagram",
			color: "#c084fc",
			accent: "#fef08a",
			summary:
				"A vast spectral violet-gold cathedral ward curses foes (+25% dmg taken) and drains life.",
			passiveId: "soulChalice",
		},
	},
	venomTrail: {
		id: "venomTrail",
		name: "Nightshade Trail",
		category: "weapon",
		color: "#a855f7",
		accent: "#e9d5ff",
		maxLevel: 5,
		shortTag: "Purple Poison Smoke",
		summary: "Trails a billowing cloud of purple poison smoke behind you as you move.",
		synergyWith: "astralMagnet",
		evolution: {
			name: "Abyssal Mire",
			shortTag: "Evolved · Void-Magenta Rift",
			color: "#f43f8e",
			accent: "#fde047",
			summary:
				"Billows an abyssal magenta-crimson miasma that slows pursuers and detonates dying foes.",
			passiveId: "astralMagnet",
		},
	},
	bloodWhip: {
		id: "bloodWhip",
		name: "Hunter's Whip",
		category: "weapon",
		color: "#e6495c",
		accent: "#ffd1dc",
		maxLevel: 5,
		shortTag: "Horizontal Slash",
		summary: "Cracks a sweeping steel whip horizontally, cleaving packs on your sides.",
		synergyWith: "warBracer",
		evolution: {
			name: "Sanguine Lash",
			shortTag: "Evolved · Crimson Cleave",
			color: "#ff5c72",
			accent: "#ffe49e",
			summary: "Unleashes twin crimson-gold whip waves with high crits that drain life on strikes.",
			passiveId: "warBracer",
		},
	},
	ironAxe: {
		id: "ironAxe",
		name: "Executioner's Axe",
		category: "weapon",
		color: "#b4c3d9",
		accent: "#f1f5f9",
		maxLevel: 5,
		shortTag: "Arcing Cleave",
		summary: "Hurls heavy spinning war-axes in high arcs that cleave straight through packs.",
		synergyWith: "duskSeal",
		evolution: {
			name: "Death Spiral",
			shortTag: "Evolved · Reaper Ring",
			color: "#f2576b",
			accent: "#fcd36a",
			summary: "Launches a full 360° ring of giant flaming reaper axes that pierce endlessly.",
			passiveId: "duskSeal",
		},
	},
	silverCross: {
		id: "silverCross",
		name: "Silver Cross",
		category: "weapon",
		color: "#7dd3fc",
		accent: "#fef9c3",
		maxLevel: 5,
		shortTag: "Boomerang",
		summary: "Throws spinning silver crosses that boomerang back through enemies twice.",
		synergyWith: "fortuneClover",
		evolution: {
			name: "Heaven Sword",
			shortTag: "Evolved · Radiant Blade",
			color: "#fde047",
			accent: "#ffffff",
			summary: "Hurls massive gleaming broadswords that boomerang back with devastating crits.",
			passiveId: "fortuneClover",
		},
	},
	emberStaff: {
		id: "emberStaff",
		name: "Ember Staff",
		category: "weapon",
		color: "#f97316",
		accent: "#fde68a",
		maxLevel: 5,
		shortTag: "Explosive Fireball",
		summary: "Fires heavy fireballs at nearby foes that erupt in a fiery splash blast.",
		synergyWith: "echoRing",
		evolution: {
			name: "Inferno Meteor",
			shortTag: "Evolved · Piercing Blaze",
			color: "#ff6b35",
			accent: "#fff0b8",
			summary: "Launches colossal hellfire meteors that tear straight through hordes in flame.",
			passiveId: "echoRing",
		},
	},
	runeChakram: {
		id: "runeChakram",
		name: "Runetracer",
		category: "weapon",
		color: "#38bdf8",
		accent: "#e0f2fe",
		maxLevel: 5,
		shortTag: "Wall Ricochet",
		summary: "Fires blazing rune prisms that pierce mobs and ricochet off screen edges.",
		synergyWith: "mirrorShard",
		evolution: {
			name: "Prism Supernova",
			shortTag: "Evolved · Explosive Ricochet",
			color: "#fde047",
			accent: "#ffffff",
			summary:
				"Blazing solar-cyan star prisms bounce endlessly and erupt in prism blasts off walls.",
			passiveId: "mirrorShard",
		},
	},
	cryptBone: {
		id: "cryptBone",
		name: "Crypt Bone",
		category: "weapon",
		color: "#e2d9c8",
		accent: "#ffffff",
		maxLevel: 5,
		shortTag: "Mob Ricochet",
		summary: "Hurls spinning cursed bones that bounce directly from enemy to enemy.",
		synergyWith: "cursedSkull",
		evolution: {
			name: "Ossuary Storm",
			shortTag: "Evolved · Phantom Skulls",
			color: "#4ade80",
			accent: "#fef08a",
			summary: "Hurls flaming emerald-gold skulls that chain-ricochet rapidly and burst on impact.",
			passiveId: "cursedSkull",
		},
	},
	duskFamiliar: {
		id: "duskFamiliar",
		name: "Dusk Raven",
		category: "weapon",
		color: "#a78bfa",
		accent: "#ede9fe",
		maxLevel: 5,
		shortTag: "Orbiting Familiar",
		summary: "A gothic raven orbits you, pelting nearby packs with explosive shadow feathers.",
		synergyWith: "royalCrown",
		evolution: {
			name: "Eclipse Sovereign",
			shortTag: "Evolved · Twin Arch-Ravens",
			color: "#fbbf24",
			accent: "#f5d0fe",
			summary:
				"Twin solar-gold & obsidian arch-ravens circle you, unleashing dual feather barrages.",
			passiveId: "royalCrown",
		},
	},

	// --- 15 PASSIVES ---
	swiftBoots: {
		id: "swiftBoots",
		name: "Swift Boots",
		category: "passive",
		color: "#5ec49b",
		accent: "#ccf2e2",
		maxLevel: 5,
		shortTag: "Move Speed",
		summary: "Increases movement speed so you can kite swarms and dodge boss attacks.",
		synergyWith: "phantomDaggers",
	},
	astralMagnet: {
		id: "astralMagnet",
		name: "Astral Magnet",
		category: "passive",
		color: "#6aa4e8",
		accent: "#d6e8fc",
		maxLevel: 5,
		shortTag: "XP Magnet",
		summary: "Pulls XP gems from farther away and boosts all XP earned.",
		synergyWith: "venomTrail",
	},
	vitalHeart: {
		id: "vitalHeart",
		name: "Vital Heart",
		category: "passive",
		color: "#d9485b",
		accent: "#f7ccd2",
		maxLevel: 5,
		shortTag: "Max HP & Regen",
		summary: "Raises Max HP, heals you immediately, and regenerates health over time.",
		synergyWith: "blightFlask",
	},
	focusLens: {
		id: "focusLens",
		name: "Brutal Might",
		category: "passive",
		color: "#e59c45",
		accent: "#fce3bd",
		maxLevel: 5,
		shortTag: "All Damage & Crit",
		summary: "Makes all your weapons deal higher damage and land more critical hits.",
		synergyWith: "stormCoil",
	},
	ironAegis: {
		id: "ironAegis",
		name: "Iron Aegis",
		category: "passive",
		color: "#94a3b8",
		accent: "#e2e8f0",
		maxLevel: 5,
		shortTag: "Armor & Thorns",
		summary: "Reduces incoming damage and blasts nearby attackers with retaliatory iron shards.",
		synergyWith: "solarBlades",
	},
	chronoHourglass: {
		id: "chronoHourglass",
		name: "Chrono Glass",
		category: "passive",
		color: "#67c6e3",
		accent: "#e0f7ff",
		maxLevel: 5,
		shortTag: "Cooldown Haste",
		summary: "Shortens cooldowns across all timed weapons and pulses.",
		synergyWith: "arcBolt",
	},
	ritualCenser: {
		id: "ritualCenser",
		name: "Ritual Censer",
		category: "passive",
		color: "#e5b85c",
		accent: "#fff0b8",
		maxLevel: 5,
		shortTag: "Weapon Area",
		summary: "Expands the radius of auras, frost waves, poison pools, trails, and orbits.",
		synergyWith: "frostNova",
	},
	soulChalice: {
		id: "soulChalice",
		name: "Blood Chalice",
		category: "passive",
		color: "#c0395b",
		accent: "#ffd1dc",
		maxLevel: 5,
		shortTag: "Boss Slaying & Siphon",
		summary: "Deals bonus damage to Elites & Bosses and restores HP every few kills.",
		synergyWith: "crimsonAura",
	},
	warBracer: {
		id: "warBracer",
		name: "War Bracer",
		category: "passive",
		color: "#d99b52",
		accent: "#fce7c2",
		maxLevel: 5,
		shortTag: "Speed, Reach & Pierce",
		summary: "Accelerates projectiles, extends whip reach, and adds extra pierce at high levels.",
		synergyWith: "bloodWhip",
	},
	duskSeal: {
		id: "duskSeal",
		name: "Dusk Seal",
		category: "passive",
		color: "#a78bfa",
		accent: "#ede9fe",
		maxLevel: 5,
		shortTag: "Duration & Knockback",
		summary: "Makes smoke trails, plague pools, and chills last longer with stronger knockback.",
		synergyWith: "ironAxe",
	},
	fortuneClover: {
		id: "fortuneClover",
		name: "Gilded Clover",
		category: "passive",
		color: "#4ade80",
		accent: "#fef08a",
		maxLevel: 5,
		shortTag: "Crit Mastery & Luck",
		summary: "Boosts critical hit chance, critical damage, and heart/magnet drop luck.",
		synergyWith: "silverCross",
	},
	echoRing: {
		id: "echoRing",
		name: "Echo Ring",
		category: "passive",
		color: "#60a5fa",
		accent: "#e0f2fe",
		maxLevel: 5,
		shortTag: "Bonus Projectiles",
		summary: "Adds extra projectiles, blades, or chains to your weapons plus bonus damage.",
		synergyWith: "emberStaff",
	},
	mirrorShard: {
		id: "mirrorShard",
		name: "Astral Prism",
		category: "passive",
		color: "#38bdf8",
		accent: "#f0f9ff",
		maxLevel: 5,
		shortTag: "Evasion & Haste",
		summary: "Grants a chance to phase-dodge incoming hits and trims weapon cooldowns.",
		synergyWith: "runeChakram",
	},
	cursedSkull: {
		id: "cursedSkull",
		name: "Cursed Skull",
		category: "passive",
		color: "#c084fc",
		accent: "#fef08a",
		maxLevel: 5,
		shortTag: "Power & Curse",
		summary: "Greatly boosts damage & area while drawing denser hordes for faster XP.",
		synergyWith: "cryptBone",
	},
	royalCrown: {
		id: "royalCrown",
		name: "Sovereign Crown",
		category: "passive",
		color: "#fbbf24",
		accent: "#fef9c3",
		maxLevel: 5,
		shortTag: "XP Gain & Jackpots",
		summary: "Dramatically boosts XP earned from all gems and raises multi-item chest odds.",
		synergyWith: "duskFamiliar",
	},
};

export const WEAPON_IDS: readonly WeaponId[] = [
	"arcBolt",
	"solarBlades",
	"stormCoil",
	"frostNova",
	"blightFlask",
	"phantomDaggers",
	"crimsonAura",
	"venomTrail",
	"bloodWhip",
	"ironAxe",
	"silverCross",
	"emberStaff",
	"runeChakram",
	"cryptBone",
	"duskFamiliar",
];

export const PASSIVE_IDS: readonly PassiveId[] = [
	"swiftBoots",
	"astralMagnet",
	"vitalHeart",
	"focusLens",
	"ironAegis",
	"chronoHourglass",
	"ritualCenser",
	"soulChalice",
	"warBracer",
	"duskSeal",
	"fortuneClover",
	"echoRing",
	"mirrorShard",
	"cursedSkull",
	"royalCrown",
];

export const ALL_SKILL_IDS: readonly SkillId[] = [...WEAPON_IDS, ...PASSIVE_IDS];

export function isWeaponId(id: SkillId): id is WeaponId {
	return SKILL_DEFS[id].category === "weapon";
}

export function canEvolveWeapon(
	weaponId: WeaponId,
	owned: Partial<Record<SkillId, number>>,
	evolved: Partial<Record<WeaponId, boolean>>,
): boolean {
	if (evolved[weaponId]) return false;
	const def = SKILL_DEFS[weaponId];
	if (!def.evolution) return false;
	const weaponLv = owned[weaponId] ?? 0;
	const passiveLv = owned[def.evolution.passiveId] ?? 0;
	return weaponLv >= def.maxLevel && passiveLv >= 1;
}

export function getEligibleEvolutions(
	owned: Partial<Record<SkillId, number>>,
	evolved: Partial<Record<WeaponId, boolean>>,
): WeaponId[] {
	const list: WeaponId[] = [];
	for (let i = 0; i < WEAPON_IDS.length; i += 1) {
		const id = WEAPON_IDS[i];
		if (canEvolveWeapon(id, owned, evolved)) list.push(id);
	}
	return list;
}

// --- Single-source-of-truth stat calculators used by both simulation & draft cards ---

export function getArcBoltStats(lv: number, evolved = false) {
	if (evolved) {
		return { count: 5, damage: 42, cooldown: 0.34, pierce: 4, knockback: 64, speed: 590 };
	}
	const l = clamp(lv, 1, 5);
	const count = l === 1 ? 1 : l === 2 || l === 3 ? 2 : l === 4 ? 3 : 4;
	const damage = [16, 20, 24, 28, 33][l - 1];
	const cooldown = [0.72, 0.65, 0.58, 0.52, 0.46][l - 1];
	const pierce = l >= 5 ? 3 : l >= 3 ? 2 : 1;
	return { count, damage, cooldown, pierce, knockback: 56, speed: 470 };
}

export function getSolarBladesStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 6,
			damage: 52,
			radius: 104,
			rotSpeed: 4.8,
			knockback: 68,
			hitCooldown: 0.28,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [2, 3, 3, 4, 5][l - 1];
	const damage = [16, 20, 25, 30, 36][l - 1];
	const radius = 66 + l * 6;
	const rotSpeed = 2.45 + l * 0.34;
	const knockback = 48 + l * 6;
	const hitCooldown = 0.4;
	return { count, damage, radius, rotSpeed, knockback, hitCooldown };
}

export function getStormCoilStats(lv: number, evolved = false) {
	if (evolved) {
		return { arcs: 2, jumps: 10, damage: 68, cooldown: 1.0, range: 440, blastRadius: 78 };
	}
	const l = clamp(lv, 1, 5);
	const arcs = l === 5 ? 2 : 1;
	const jumps = [4, 5, 5, 6, 7][l - 1];
	const damage = [26, 32, 38, 44, 52][l - 1];
	const cooldown = [2.05, 1.85, 1.65, 1.48, 1.3][l - 1];
	const range = 290 + l * 26;
	return { arcs, jumps, damage, cooldown, range, blastRadius: 0 };
}

export function getFrostNovaStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			damage: 86,
			radius: 232,
			cooldown: 2.05,
			chillDuration: 4.0,
			knockback: 84,
			shardCount: 8,
			shardDamage: 46,
		};
	}
	const l = clamp(lv, 1, 5);
	const damage = [22, 30, 38, 48, 60][l - 1];
	const radius = [118, 138, 158, 178, 198][l - 1];
	const cooldown = [3.85, 3.5, 3.15, 2.8, 2.45][l - 1];
	const chillDuration = [1.9, 2.2, 2.5, 2.9, 3.3][l - 1];
	const knockback = 62 + l * 6;
	return { damage, radius, cooldown, chillDuration, knockback, shardCount: 0, shardDamage: 0 };
}

export function getBlightFlaskStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 3,
			poolDps: 92,
			poolRadius: 106,
			poolDuration: 5.6,
			cooldown: 1.85,
			burstDamage: 52,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = l >= 5 ? 3 : l >= 3 ? 2 : 1;
	const poolDps = [24, 32, 40, 50, 62][l - 1];
	const poolRadius = [56, 64, 72, 80, 88][l - 1];
	const poolDuration = [3.2, 3.6, 4.0, 4.4, 4.9][l - 1];
	const cooldown = [3.2, 2.9, 2.65, 2.4, 2.15][l - 1];
	return { count, poolDps, poolRadius, poolDuration, cooldown, burstDamage: 0 };
}

export function getPhantomDaggersStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 6,
			rearCount: 4,
			damage: 46,
			cooldown: 0.52,
			pierce: 4,
			knockback: 52,
			speed: 650,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [2, 3, 4, 5, 6][l - 1];
	const damage = [18, 22, 26, 31, 37][l - 1];
	const cooldown = [1.08, 0.98, 0.88, 0.78, 0.68][l - 1];
	const pierce = l >= 5 ? 4 : l >= 3 ? 3 : 2;
	return { count, rearCount: 0, damage, cooldown, pierce, knockback: 46, speed: 560 };
}

export function getCrimsonAuraStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			radius: 132,
			damage: 38,
			tickInterval: 0.32,
			knockback: 44,
			curseDuration: 2.4,
			healEveryKills: 10,
		};
	}
	const l = clamp(lv, 1, 5);
	const radius = [70, 80, 90, 100, 112][l - 1];
	const damage = [9, 13, 17, 22, 27][l - 1];
	const tickInterval = [0.55, 0.5, 0.46, 0.42, 0.38][l - 1];
	const knockback = [24, 28, 32, 36, 40][l - 1];
	return { radius, damage, tickInterval, knockback, curseDuration: 0, healEveryKills: 0 };
}

export function getVenomTrailStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			poolDps: 88,
			poolRadius: 54,
			poolDuration: 5.6,
			dropDistance: 16,
			slowFactor: 0.68,
			burstDamage: 62,
			burstRadius: 78,
		};
	}
	const l = clamp(lv, 1, 5);
	const poolDps = [22, 30, 38, 48, 60][l - 1];
	const poolRadius = [30, 34, 38, 42, 46][l - 1];
	const poolDuration = [3.0, 3.4, 3.8, 4.3, 4.8][l - 1];
	const dropDistance = [20, 19, 18, 17, 16][l - 1];
	const slowFactor = [0.88, 0.85, 0.81, 0.78, 0.74][l - 1];
	return {
		poolDps,
		poolRadius,
		poolDuration,
		dropDistance,
		slowFactor,
		burstDamage: 0,
		burstRadius: 0,
	};
}

export function getSwiftBootsStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const bonusPct = l * 9;
	return {
		bonusPct,
		moveSpeed: Math.round(BASE_MOVE_SPEED * (1 + bonusPct / 100)),
	};
}

export function getAstralMagnetStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const radiusPct = l * 30;
	const xpBonusPct = l * 9;
	return {
		radiusPct,
		pickupRadius: Math.round(BASE_PICKUP_RADIUS * (1 + radiusPct / 100)),
		xpBonusPct,
		xpMult: 1 + xpBonusPct / 100,
	};
}

export function getVitalHeartStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const bonusMaxHp = l * 20;
	const maxHp = BASE_MAX_HP + bonusMaxHp;
	const regenPerSec = [0, 0.3, 0.55, 0.85, 1.2, 1.55][l];
	const instantHeal = l === 5 ? 30 : l > 0 ? 15 : 0;
	return { bonusMaxHp, maxHp, regenPerSec, instantHeal };
}

export function getFocusLensStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const dmgBonusPct = l * 12;
	const critBonusPct = l * 5;
	return {
		dmgBonusPct,
		dmgMult: 1 + dmgBonusPct / 100,
		critBonusPct,
		critChance: BASE_CRIT_CHANCE + critBonusPct / 100,
	};
}

export function getIronAegisStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const armor = [0, 2, 4, 6, 8, 10][l];
	const thornsDamage = [0, 28, 45, 64, 86, 110][l];
	const thornsRadius = 96;
	return { armor, thornsDamage, thornsRadius };
}

export function getChronoHourglassStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const hastePct = [0, 6, 12, 17, 23, 28][l];
	return {
		hastePct,
		cooldownMult: 1 - hastePct / 100,
	};
}

export function getRitualCenserStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const areaPct = [0, 10, 19, 28, 36, 45][l];
	return {
		areaPct,
		areaMult: 1 + areaPct / 100,
	};
}

export function getBloodWhipStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			slashes: 2, // dual left + right massive double-tier waves
			bothSides: true,
			damage: 64,
			width: 192,
			height: 58,
			cooldown: 0.92,
			knockback: 72,
			bonusCrit: 0.28,
			healOnCritEvery: 3,
		};
	}
	const l = clamp(lv, 1, 5);
	const bothSides = l >= 2;
	const slashes = l >= 4 ? 2 : 1; // stacked dual-tier slash at Lv 4-5
	const damage = [24, 28, 34, 40, 48][l - 1];
	const width = [128, 138, 148, 160, 174][l - 1];
	const height = [40, 42, 46, 48, 52][l - 1];
	const cooldown = [1.32, 1.24, 1.15, 1.08, 0.98][l - 1];
	return {
		slashes,
		bothSides,
		damage,
		width,
		height,
		cooldown,
		knockback: 58,
		bonusCrit: 0.08,
		healOnCritEvery: 0,
	};
}

export function getIronAxeStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 8,
			damage: 78,
			cooldown: 1.55,
			pierce: 99,
			knockback: 66,
			speed: 375,
			gravity: 0, // Death Spiral flies straight outward in a 360° reaper ring!
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [1, 2, 2, 3, 4][l - 1];
	const damage = [34, 42, 50, 60, 72][l - 1];
	const cooldown = [2.05, 1.9, 1.75, 1.62, 1.48][l - 1];
	const pierce = [3, 4, 5, 6, 7][l - 1];
	return { count, damage, cooldown, pierce, knockback: 62, speed: 430, gravity: 780 };
}

export function getSilverCrossStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 3,
			damage: 72,
			cooldown: 1.15,
			pierce: 99,
			knockback: 58,
			speed: 480,
			returnAccel: 620,
			bonusCrit: 0.35,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [1, 1, 2, 2, 3][l - 1];
	const damage = [24, 30, 36, 44, 54][l - 1];
	const cooldown = [1.85, 1.68, 1.54, 1.4, 1.25][l - 1];
	const pierce = 99;
	return {
		count,
		damage,
		cooldown,
		pierce,
		knockback: 50,
		speed: 390,
		returnAccel: 540,
		bonusCrit: 0.1,
	};
}

export function getEmberStaffStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 4,
			damage: 84,
			splashRadius: 72,
			cooldown: 1.42,
			pierce: 12,
			knockback: 68,
			speed: 410,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [2, 2, 3, 3, 4][l - 1];
	const damage = [28, 36, 44, 54, 66][l - 1];
	const splashRadius = [44, 50, 56, 62, 70][l - 1];
	const cooldown = [2.25, 2.05, 1.88, 1.72, 1.56][l - 1];
	return { count, damage, splashRadius, cooldown, pierce: 1, knockback: 62, speed: 355 };
}

export function getSoulChaliceStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const eliteBonusPct = [0, 10, 18, 27, 36, 45][l];
	const killsPerHeal = [0, 30, 25, 21, 17, 14][l];
	const healAmount = l > 0 ? 2 : 0;
	return {
		eliteBonusPct,
		eliteMult: 1 + eliteBonusPct / 100,
		killsPerHeal,
		healAmount,
	};
}

export function getWarBracerStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const projSpeedPct = [0, 12, 22, 32, 42, 52][l];
	const reachPct = [0, 8, 14, 20, 26, 32][l];
	const bonusPierce = l >= 5 ? 2 : l >= 3 ? 1 : 0;
	return {
		projSpeedPct,
		projSpeedMult: 1 + projSpeedPct / 100,
		reachPct,
		reachMult: 1 + reachPct / 100,
		bonusPierce,
	};
}

export function getDuskSealStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const durationPct = [0, 12, 22, 32, 42, 52][l];
	const knockbackPct = [0, 12, 22, 32, 40, 48][l];
	return {
		durationPct,
		durationMult: 1 + durationPct / 100,
		knockbackPct,
		knockbackMult: 1 + knockbackPct / 100,
	};
}

export function getFortuneCloverStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const critBonusPct = [0, 7, 13, 19, 25, 32][l];
	const critMult = [1.8, 1.9, 2.0, 2.12, 2.24, 2.36][l];
	const luckPct = [0, 20, 40, 60, 80, 100][l];
	return {
		critBonusPct,
		critBonus: critBonusPct / 100,
		critMult,
		luckPct,
		luckMult: 1 + luckPct / 100,
	};
}

export function getEchoRingStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const bonusAmount = [0, 1, 1, 1, 2, 2][l];
	const bonusDmgPct = [0, 0, 6, 12, 12, 18][l];
	return {
		bonusAmount,
		bonusDmgPct,
		dmgMult: 1 + bonusDmgPct / 100,
	};
}

export function getRuneChakramStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 4,
			damage: 66,
			bounces: 10,
			cooldown: 1.35,
			speed: 520,
			life: 3.4,
			blastRadius: 68,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [1, 2, 2, 3, 4][l - 1];
	const damage = [22, 28, 34, 42, 52][l - 1];
	const bounces = [3, 4, 4, 5, 6][l - 1];
	const cooldown = [2.1, 1.92, 1.76, 1.6, 1.44][l - 1];
	return { count, damage, bounces, cooldown, speed: 430, life: 2.8, blastRadius: 0 };
}

export function getCryptBoneStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 4,
			damage: 64,
			bounces: 8,
			cooldown: 1.12,
			speed: 480,
			splashRadius: 52,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [1, 2, 2, 3, 4][l - 1];
	const damage = [22, 28, 34, 42, 50][l - 1];
	const bounces = [3, 4, 5, 6, 7][l - 1];
	const cooldown = [1.85, 1.68, 1.54, 1.4, 1.26][l - 1];
	return { count, damage, bounces, cooldown, speed: 405, splashRadius: 0 };
}

export function getDuskFamiliarStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			birds: 2,
			volleyCount: 3,
			damage: 58,
			splashRadius: 56,
			cooldown: 0.78,
			speed: 470,
			orbitRadius: 74,
		};
	}
	const l = clamp(lv, 1, 5);
	const volleyCount = [2, 2, 3, 3, 4][l - 1];
	const damage = [18, 24, 30, 38, 46][l - 1];
	const splashRadius = [34, 38, 42, 46, 50][l - 1];
	const cooldown = [1.45, 1.32, 1.2, 1.08, 0.96][l - 1];
	return { birds: 1, volleyCount, damage, splashRadius, cooldown, speed: 410, orbitRadius: 64 };
}

export function getMirrorShardStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const dodgePct = [0, 5, 10, 15, 20, 25][l];
	const hastePct = [0, 3, 6, 9, 12, 15][l];
	return {
		dodgePct,
		dodgeChance: dodgePct / 100,
		hastePct,
		cooldownMult: 1 - hastePct / 100,
	};
}

export function getCursedSkullStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const dmgPct = [0, 10, 20, 30, 40, 50][l];
	const areaPct = [0, 6, 12, 18, 24, 30][l];
	const cursePct = [0, 8, 15, 22, 29, 36][l];
	return {
		dmgPct,
		dmgMult: 1 + dmgPct / 100,
		areaPct,
		areaMult: 1 + areaPct / 100,
		cursePct,
		spawnMult: 1 + cursePct / 100,
	};
}

export function getRoyalCrownStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const xpPct = [0, 14, 28, 42, 56, 70][l];
	const luckPct = [0, 12, 24, 36, 48, 60][l];
	return {
		xpPct,
		xpMult: 1 + xpPct / 100,
		luckPct,
		luckMult: 1 + luckPct / 100,
	};
}

function fmtSec(sec: number): string {
	return `${sec.toFixed(2).replace(/0$/, "").replace(/\.$/, "")}s`;
}

export function describeEvolutionStats(id: WeaponId): SkillStatDelta[] {
	switch (id) {
		case "arcBolt": {
			const p = getArcBoltStats(5, false);
			const n = getArcBoltStats(5, true);
			return [
				{ label: "Lances", before: `${p.count}`, value: `${n.count}` },
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) },
				{ label: "Pierce", before: `${p.pierce}`, value: `${n.pierce}` },
			];
		}
		case "solarBlades": {
			const p = getSolarBladesStats(5, false);
			const n = getSolarBladesStats(5, true);
			return [
				{ label: "Halberds", before: `${p.count}`, value: `${n.count}` },
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Hit Rate", value: "+50%" },
			];
		}
		case "stormCoil": {
			const p = getStormCoilStats(5, false);
			const n = getStormCoilStats(5, true);
			return [
				{ label: "Chains", before: `${p.jumps}`, value: `${n.jumps} foes` },
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Bonus", value: "Thunder Blast" },
			];
		}
		case "frostNova": {
			const p = getFrostNovaStats(5, false);
			const n = getFrostNovaStats(5, true);
			return [
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Shards", value: `${n.shardCount} piercing` },
				{ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) },
			];
		}
		case "blightFlask": {
			const p = getBlightFlaskStats(5, false);
			const n = getBlightFlaskStats(5, true);
			return [
				{ label: "Plague", before: `${p.poolDps}/s`, value: `${n.poolDps}/s` },
				{ label: "Area", value: "+24%" },
				{ label: "Bonus", value: "Spore Bursts" },
			];
		}
		case "phantomDaggers": {
			const p = getPhantomDaggersStats(5, false);
			const n = getPhantomDaggersStats(5, true);
			return [
				{ label: "Volley", before: `${p.count}`, value: `${n.count}F + ${n.rearCount}R` },
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) },
			];
		}
		case "crimsonAura": {
			const p = getCrimsonAuraStats(5, false);
			const n = getCrimsonAuraStats(5, true);
			return [
				{ label: "Pulse", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Curse", value: "+25% dmg taken" },
				{ label: "Siphon", value: "Life Drain" },
			];
		}
		case "venomTrail": {
			const p = getVenomTrailStats(5, false);
			const n = getVenomTrailStats(5, true);
			return [
				{ label: "Venom", before: `${p.poolDps}/s`, value: `${n.poolDps}/s` },
				{ label: "Slow", value: "32%" },
				{ label: "Bonus", value: "Toxic Detonation" },
			];
		}
		case "bloodWhip": {
			const p = getBloodWhipStats(5, false);
			const n = getBloodWhipStats(5, true);
			return [
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Crit", value: "+28%" },
				{ label: "Siphon", value: "Crit Life Drain" },
			];
		}
		case "ironAxe": {
			const p = getIronAxeStats(5, false);
			const n = getIronAxeStats(5, true);
			return [
				{ label: "Axes", before: `${p.count}`, value: `${n.count} (360°)` },
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Pierce", value: "Infinite" },
			];
		}
		case "silverCross": {
			const p = getSilverCrossStats(5, false);
			const n = getSilverCrossStats(5, true);
			return [
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Crit", value: "+35%" },
				{ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) },
			];
		}
		case "emberStaff": {
			const p = getEmberStaffStats(5, false);
			const n = getEmberStaffStats(5, true);
			return [
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Pierce", before: "1", value: `${n.pierce}` },
				{ label: "Bonus", value: "Blazing Trail" },
			];
		}
		case "runeChakram": {
			const p = getRuneChakramStats(5, false);
			const n = getRuneChakramStats(5, true);
			return [
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Bounces", before: `${p.bounces}`, value: `${n.bounces}` },
				{ label: "Bonus", value: "Wall Blast" },
			];
		}
		case "cryptBone": {
			const p = getCryptBoneStats(5, false);
			const n = getCryptBoneStats(5, true);
			return [
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Ricochets", before: `${p.bounces}`, value: `${n.bounces}` },
				{ label: "Bonus", value: "Skull Splash" },
			];
		}
		case "duskFamiliar": {
			const p = getDuskFamiliarStats(5, false);
			const n = getDuskFamiliarStats(5, true);
			return [
				{ label: "Ravens", before: "1", value: `${n.birds}` },
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) },
			];
		}
	}
}

export function describeSkillStats(id: SkillId, nextLevel: number): SkillStatDelta[] {
	const isNew = nextLevel <= 1;
	const prev = Math.max(0, nextLevel - 1);

	switch (id) {
		case "arcBolt": {
			const n = getArcBoltStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
					{ label: "Bolts", value: `${n.count}` },
				];
			}
			const p = getArcBoltStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Bolts", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.pierce !== p.pierce)
				out.push({ label: "Pierce", before: `${p.pierce}`, value: `${n.pierce}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "solarBlades": {
			const n = getSolarBladesStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Scythes", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Effect", value: "Knockback" },
				];
			}
			const p = getSolarBladesStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Scythes", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			out.push({
				label: "Spin Speed",
				value: `+${Math.round(((n.rotSpeed - p.rotSpeed) / p.rotSpeed) * 100)}%`,
			});
			return out;
		}
		case "stormCoil": {
			const n = getStormCoilStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Chains", value: `${n.jumps} foes` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
				];
			}
			const p = getStormCoilStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.arcs !== p.arcs) out.push({ label: "Bolts", before: `${p.arcs}`, value: `${n.arcs}` });
			if (n.jumps !== p.jumps)
				out.push({ label: "Chains", before: `${p.jumps}`, value: `${n.jumps}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "frostNova": {
			const n = getFrostNovaStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Slow", value: `${n.chillDuration.toFixed(1)}s` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
				];
			}
			const p = getFrostNovaStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.radius !== p.radius) {
				out.push({
					label: "Area",
					value: `+${Math.round(((n.radius - p.radius) / p.radius) * 100)}%`,
				});
			}
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "blightFlask": {
			const n = getBlightFlaskStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Flasks", value: `${n.count}` },
					{ label: "Plague", value: `${n.poolDps}/s` },
					{ label: "Duration", value: `${n.poolDuration.toFixed(1)}s` },
				];
			}
			const p = getBlightFlaskStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Flasks", before: `${p.count}`, value: `${n.count}` });
			if (n.poolDps !== p.poolDps)
				out.push({ label: "Plague", before: `${p.poolDps}/s`, value: `${n.poolDps}/s` });
			if (n.poolRadius !== p.poolRadius) {
				out.push({
					label: "Pool Area",
					value: `+${Math.round(((n.poolRadius - p.poolRadius) / p.poolRadius) * 100)}%`,
				});
			}
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "phantomDaggers": {
			const n = getPhantomDaggersStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Daggers", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Pierce", value: `${n.pierce} foes` },
				];
			}
			const p = getPhantomDaggersStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Daggers", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.pierce !== p.pierce)
				out.push({ label: "Pierce", before: `${p.pierce}`, value: `${n.pierce}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "crimsonAura": {
			const n = getCrimsonAuraStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Damage", value: `${n.damage}/pulse` },
					{ label: "Radius", value: `${n.radius}` },
					{ label: "Interval", value: fmtSec(n.tickInterval) },
				];
			}
			const p = getCrimsonAuraStats(prev);
			return [
				{ label: "Damage", before: `${p.damage}`, value: `${n.damage}` },
				{ label: "Radius", before: `${p.radius}`, value: `${n.radius}` },
				{ label: "Interval", before: fmtSec(p.tickInterval), value: fmtSec(n.tickInterval) },
			];
		}
		case "venomTrail": {
			const n = getVenomTrailStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Venom", value: `${n.poolDps}/s` },
					{ label: "Duration", value: `${n.poolDuration.toFixed(1)}s` },
					{ label: "Slow", value: `${Math.round((1 - n.slowFactor) * 100)}%` },
				];
			}
			const p = getVenomTrailStats(prev);
			return [
				{ label: "Venom", before: `${p.poolDps}/s`, value: `${n.poolDps}/s` },
				{
					label: "Width",
					value: `+${Math.round(((n.poolRadius - p.poolRadius) / p.poolRadius) * 100)}%`,
				},
				{
					label: "Slow",
					before: `${Math.round((1 - p.slowFactor) * 100)}%`,
					value: `${Math.round((1 - n.slowFactor) * 100)}%`,
				},
			];
		}
		case "swiftBoots": {
			const n = getSwiftBootsStats(nextLevel);
			if (isNew) {
				return [{ label: "Move Speed", value: `+${n.bonusPct}%` }];
			}
			const p = getSwiftBootsStats(prev);
			return [
				{
					label: "Move Speed",
					before: `+${p.bonusPct}%`,
					value: `+${n.bonusPct}%`,
				},
			];
		}
		case "astralMagnet": {
			const n = getAstralMagnetStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Pickup Range", value: `+${n.radiusPct}%` },
					{ label: "XP Bonus", value: `+${n.xpBonusPct}%` },
				];
			}
			const p = getAstralMagnetStats(prev);
			return [
				{ label: "Pickup Range", before: `+${p.radiusPct}%`, value: `+${n.radiusPct}%` },
				{ label: "XP Bonus", before: `+${p.xpBonusPct}%`, value: `+${n.xpBonusPct}%` },
			];
		}
		case "vitalHeart": {
			const n = getVitalHeartStats(nextLevel);
			const p = getVitalHeartStats(prev);
			return [
				{
					label: "Max HP",
					before: isNew ? undefined : `+${p.bonusMaxHp}`,
					value: `+${n.bonusMaxHp}`,
				},
				{ label: "Heal Now", value: `+${n.instantHeal} HP` },
				{
					label: "Regen",
					before: isNew ? undefined : `${p.regenPerSec.toFixed(2)}/s`,
					value: `${n.regenPerSec.toFixed(2)}/s`,
				},
			];
		}
		case "focusLens": {
			const n = getFocusLensStats(nextLevel);
			if (isNew) {
				return [
					{ label: "All Damage", value: `+${n.dmgBonusPct}%` },
					{ label: "Crit Chance", value: `+${n.critBonusPct}%` },
				];
			}
			const p = getFocusLensStats(prev);
			return [
				{ label: "All Damage", before: `+${p.dmgBonusPct}%`, value: `+${n.dmgBonusPct}%` },
				{ label: "Crit Chance", before: `+${p.critBonusPct}%`, value: `+${n.critBonusPct}%` },
			];
		}
		case "ironAegis": {
			const n = getIronAegisStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Armor", value: `-${n.armor} dmg` },
					{ label: "Thorns", value: `${n.thornsDamage}` },
				];
			}
			const p = getIronAegisStats(prev);
			return [
				{ label: "Armor", before: `-${p.armor}`, value: `-${n.armor} dmg` },
				{ label: "Thorns", before: `${p.thornsDamage}`, value: `${n.thornsDamage}` },
			];
		}
		case "chronoHourglass": {
			const n = getChronoHourglassStats(nextLevel);
			if (isNew) {
				return [{ label: "Cooldowns", value: `-${n.hastePct}%` }];
			}
			const p = getChronoHourglassStats(prev);
			return [
				{
					label: "Cooldowns",
					before: `-${p.hastePct}%`,
					value: `-${n.hastePct}%`,
				},
			];
		}
		case "ritualCenser": {
			const n = getRitualCenserStats(nextLevel);
			if (isNew) {
				return [{ label: "Weapon Area", value: `+${n.areaPct}%` }];
			}
			const p = getRitualCenserStats(prev);
			return [
				{
					label: "Weapon Area",
					before: `+${p.areaPct}%`,
					value: `+${n.areaPct}%`,
				},
			];
		}
		case "soulChalice": {
			const n = getSoulChaliceStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Boss/Elite Dmg", value: `+${n.eliteBonusPct}%` },
					{ label: "Siphon", value: `+${n.healAmount} HP / ${n.killsPerHeal} kills` },
				];
			}
			const p = getSoulChaliceStats(prev);
			return [
				{
					label: "Boss/Elite Dmg",
					before: `+${p.eliteBonusPct}%`,
					value: `+${n.eliteBonusPct}%`,
				},
				{
					label: "Siphon",
					before: `${p.killsPerHeal}k`,
					value: `+${n.healAmount} HP / ${n.killsPerHeal}k`,
				},
			];
		}
		case "bloodWhip": {
			const n = getBloodWhipStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Reach", value: `${n.width}` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
				];
			}
			const p = getBloodWhipStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.bothSides && !p.bothSides) out.push({ label: "Arc", value: "Both Sides" });
			if (n.slashes !== p.slashes)
				out.push({ label: "Waves", before: `${p.slashes}`, value: `${n.slashes}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "ironAxe": {
			const n = getIronAxeStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Axes", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Pierce", value: `${n.pierce}` },
				];
			}
			const p = getIronAxeStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Axes", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.pierce !== p.pierce)
				out.push({ label: "Pierce", before: `${p.pierce}`, value: `${n.pierce}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "silverCross": {
			const n = getSilverCrossStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Crosses", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Effect", value: "Boomerang" },
				];
			}
			const p = getSilverCrossStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Crosses", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "emberStaff": {
			const n = getEmberStaffStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Fireballs", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Splash", value: `${n.splashRadius}` },
				];
			}
			const p = getEmberStaffStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Fireballs", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.splashRadius !== p.splashRadius)
				out.push({ label: "Splash", before: `${p.splashRadius}`, value: `${n.splashRadius}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "warBracer": {
			const n = getWarBracerStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Proj Speed", value: `+${n.projSpeedPct}%` },
					{ label: "Reach", value: `+${n.reachPct}%` },
				];
			}
			const p = getWarBracerStats(prev);
			const out: SkillStatDelta[] = [
				{ label: "Proj Speed", before: `+${p.projSpeedPct}%`, value: `+${n.projSpeedPct}%` },
				{ label: "Reach", before: `+${p.reachPct}%`, value: `+${n.reachPct}%` },
			];
			if (n.bonusPierce !== p.bonusPierce)
				out.push({ label: "Pierce", before: `+${p.bonusPierce}`, value: `+${n.bonusPierce}` });
			return out;
		}
		case "duskSeal": {
			const n = getDuskSealStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Duration", value: `+${n.durationPct}%` },
					{ label: "Knockback", value: `+${n.knockbackPct}%` },
				];
			}
			const p = getDuskSealStats(prev);
			return [
				{ label: "Duration", before: `+${p.durationPct}%`, value: `+${n.durationPct}%` },
				{ label: "Knockback", before: `+${p.knockbackPct}%`, value: `+${n.knockbackPct}%` },
			];
		}
		case "fortuneClover": {
			const n = getFortuneCloverStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Crit Chance", value: `+${n.critBonusPct}%` },
					{ label: "Crit Dmg", value: `${n.critMult.toFixed(2)}×` },
					{ label: "Drop Luck", value: `+${n.luckPct}%` },
				];
			}
			const p = getFortuneCloverStats(prev);
			return [
				{ label: "Crit Chance", before: `+${p.critBonusPct}%`, value: `+${n.critBonusPct}%` },
				{
					label: "Crit Dmg",
					before: `${p.critMult.toFixed(2)}×`,
					value: `${n.critMult.toFixed(2)}×`,
				},
				{ label: "Drop Luck", before: `+${p.luckPct}%`, value: `+${n.luckPct}%` },
			];
		}
		case "echoRing": {
			const n = getEchoRingStats(nextLevel);
			if (isNew) {
				return [{ label: "Projectiles", value: `+${n.bonusAmount}` }];
			}
			const p = getEchoRingStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.bonusAmount !== p.bonusAmount)
				out.push({
					label: "Projectiles",
					before: `+${p.bonusAmount}`,
					value: `+${n.bonusAmount}`,
				});
			if (n.bonusDmgPct !== p.bonusDmgPct)
				out.push({
					label: "All Damage",
					before: `+${p.bonusDmgPct}%`,
					value: `+${n.bonusDmgPct}%`,
				});
			return out;
		}
		case "runeChakram": {
			const n = getRuneChakramStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Prisms", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Bounces", value: `${n.bounces}` },
				];
			}
			const p = getRuneChakramStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Prisms", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.bounces !== p.bounces)
				out.push({ label: "Bounces", before: `${p.bounces}`, value: `${n.bounces}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "cryptBone": {
			const n = getCryptBoneStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Bones", value: `${n.count}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Ricochets", value: `${n.bounces}` },
				];
			}
			const p = getCryptBoneStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.count !== p.count)
				out.push({ label: "Bones", before: `${p.count}`, value: `${n.count}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.bounces !== p.bounces)
				out.push({ label: "Ricochets", before: `${p.bounces}`, value: `${n.bounces}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "duskFamiliar": {
			const n = getDuskFamiliarStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Feathers", value: `${n.volleyCount}` },
					{ label: "Damage", value: `${n.damage}` },
					{ label: "Cooldown", value: fmtSec(n.cooldown) },
				];
			}
			const p = getDuskFamiliarStats(prev);
			const out: SkillStatDelta[] = [];
			if (n.volleyCount !== p.volleyCount)
				out.push({ label: "Feathers", before: `${p.volleyCount}`, value: `${n.volleyCount}` });
			if (n.damage !== p.damage)
				out.push({ label: "Damage", before: `${p.damage}`, value: `${n.damage}` });
			if (n.cooldown !== p.cooldown)
				out.push({ label: "Cooldown", before: fmtSec(p.cooldown), value: fmtSec(n.cooldown) });
			return out;
		}
		case "mirrorShard": {
			const n = getMirrorShardStats(nextLevel);
			if (isNew) {
				return [
					{ label: "Dodge", value: `+${n.dodgePct}%` },
					{ label: "Cooldowns", value: `-${n.hastePct}%` },
				];
			}
			const p = getMirrorShardStats(prev);
			return [
				{ label: "Dodge", before: `+${p.dodgePct}%`, value: `+${n.dodgePct}%` },
				{ label: "Cooldowns", before: `-${p.hastePct}%`, value: `-${n.hastePct}%` },
			];
		}
		case "cursedSkull": {
			const n = getCursedSkullStats(nextLevel);
			if (isNew) {
				return [
					{ label: "All Damage", value: `+${n.dmgPct}%` },
					{ label: "Area", value: `+${n.areaPct}%` },
					{ label: "Curse", value: `+${n.cursePct}%` },
				];
			}
			const p = getCursedSkullStats(prev);
			return [
				{ label: "All Damage", before: `+${p.dmgPct}%`, value: `+${n.dmgPct}%` },
				{ label: "Area", before: `+${p.areaPct}%`, value: `+${n.areaPct}%` },
				{ label: "Curse", before: `+${p.cursePct}%`, value: `+${n.cursePct}%` },
			];
		}
		case "royalCrown": {
			const n = getRoyalCrownStats(nextLevel);
			if (isNew) {
				return [
					{ label: "XP Gain", value: `+${n.xpPct}%` },
					{ label: "Chest Luck", value: `+${n.luckPct}%` },
				];
			}
			const p = getRoyalCrownStats(prev);
			return [
				{ label: "XP Gain", before: `+${p.xpPct}%`, value: `+${n.xpPct}%` },
				{ label: "Chest Luck", before: `+${p.luckPct}%`, value: `+${n.luckPct}%` },
			];
		}
	}
}

export function describeSkillUpgrade(id: SkillId, nextLevel: number): string[] {
	return describeSkillStats(id, nextLevel).map((s) =>
		s.before ? `${s.label}: ${s.before} → ${s.value}` : `${s.label}: ${s.value}`,
	);
}

export function xpRequiredForLevel(level: number): number {
	const l = Math.max(1, Math.floor(level));
	// Classic Vampire Survivors-style piecewise linear tiers with clean milestone bumps:
	// - Lv 1..11:  4 + (l - 1) * 6    (4, 10, 16, ..., 64)   — snappy early build assembly (Lv 7-8 by 1:00)
	// - Lv 12..21: 76 + (l - 12) * 12 (76, 88, ..., 184)     — rhythmic mid-game climb (Lv 19-22 by 3:00)
	// - Lv 22..34: 205 + (l - 22) * 22 (205, 227, ..., 469)  — earned late-game mastery (Lv 31-36 by 5:00)
	// - Lv 35+:    505 + (l - 35) * 32                       — sustainable Endless cadence
	if (l < 12) return 4 + (l - 1) * 6;
	if (l < 22) return 76 + (l - 12) * 12;
	if (l < 35) return 205 + (l - 22) * 22;
	return 505 + (l - 35) * 32;
}

export function buildDraftChoices(
	owned: Partial<Record<SkillId, number>>,
	playerLevel: number,
	_evolved: Partial<Record<WeaponId, boolean>> = {},
	banned: Partial<Record<SkillId, boolean>> = {},
	excludeIds?: ReadonlySet<SkillId>,
): DraftChoice[] {
	type Candidate = {
		id: SkillId;
		nextLevel: number;
		weight: number;
	};
	const available: Candidate[] = [];

	const ownedWeapons = WEAPON_IDS.filter((id) => (owned[id] ?? 0) > 0).length;
	const ownedPassives = PASSIVE_IDS.filter((id) => (owned[id] ?? 0) > 0).length;
	const weaponSlotsFull = ownedWeapons >= MAX_WEAPON_SLOTS;
	const passiveSlotsFull = ownedPassives >= MAX_PASSIVE_SLOTS;

	for (const id of ALL_SKILL_IDS) {
		const def = SKILL_DEFS[id];
		const cur = owned[id] ?? 0;

		// Evolutions are exclusively unlocked through Golden Treasure Chests (Vampire Survivors rules).
		// Permanently banished skills never appear in drafts again for this run.
		if (banned[id]) continue;

		if (cur >= def.maxLevel) continue;

		// Enforce hard weapon & passive slot limits
		if (cur === 0) {
			if (def.category === "weapon" && weaponSlotsFull) continue;
			if (def.category === "passive" && passiveSlotsFull) continue;
		}

		let weight = 1;
		if (def.category === "weapon") {
			if (cur === 0 && ownedWeapons < 2 && playerLevel <= 4) {
				weight = 3.0;
			} else if (cur === 0 && ownedWeapons < 3 && playerLevel <= 6) {
				weight = 2.2;
			} else if (cur > 0) {
				// Slight boost if synergy passive is owned (encourages completing evolutions)
				const hasSynergy = (owned[def.synergyWith] ?? 0) > 0;
				weight = hasSynergy ? 2.0 : 1.6;
			} else {
				const hasSynergy = (owned[def.synergyWith] ?? 0) > 0;
				weight = hasSynergy ? 1.45 : 1.0;
			}
		} else {
			const hasSynergyWeapon = (owned[def.synergyWith] ?? 0) > 0;
			if (cur === 0 && hasSynergyWeapon) {
				// Gently surface passives that pair with your weapons without guaranteeing every draft
				weight = 1.65;
			} else if (cur > 0) {
				weight = 1.3;
			}
		}

		available.push({ id, nextLevel: cur + 1, weight });
	}

	const drawWeighted = (pool: Candidate[]): Candidate => {
		const totalWeight = pool.reduce((s, item) => s + item.weight, 0);
		let roll = Math.random() * totalWeight;
		let chosenIdx = 0;
		for (let i = 0; i < pool.length; i += 1) {
			roll -= pool[i].weight;
			if (roll <= 0) {
				chosenIdx = i;
				break;
			}
		}
		return pool.splice(chosenIdx, 1)[0];
	};

	// When rerolling, prioritize unseen candidates first so a Reroll always surfaces fresh options
	const freshPool =
		excludeIds && excludeIds.size > 0
			? available.filter((c) => !excludeIds.has(c.id))
			: [...available];
	const fallbackPool =
		excludeIds && excludeIds.size > 0 ? available.filter((c) => excludeIds.has(c.id)) : [];

	const picked: DraftChoice[] = [];
	while (picked.length < 3 && (freshPool.length > 0 || fallbackPool.length > 0)) {
		const chosen = freshPool.length > 0 ? drawWeighted(freshPool) : drawWeighted(fallbackPool);
		const def = SKILL_DEFS[chosen.id];
		const currentLevel = owned[chosen.id] ?? 0;
		const synergyOwned = (owned[def.synergyWith] ?? 0) > 0;

		const stats = describeSkillStats(chosen.id, chosen.nextLevel);
		picked.push({
			id: chosen.id,
			currentLevel,
			nextLevel: chosen.nextLevel,
			isNew: currentLevel === 0,
			isMax: chosen.nextLevel >= def.maxLevel,
			isEvolution: false,
			synergyId: def.synergyWith,
			synergyOwned,
			title: def.name,
			shortTag: def.shortTag,
			summary: def.summary,
			changes: stats.map((s) =>
				s.before ? `${s.label}: ${s.before} → ${s.value}` : `${s.label}: ${s.value}`,
			),
			stats,
		});
	}

	return picked;
}

/** Returns true only when at least one eligible non-banned option exists outside the current draft hand. */
export function canRerollDraft(
	owned: Partial<Record<SkillId, number>>,
	_evolved: Partial<Record<WeaponId, boolean>>,
	banned: Partial<Record<SkillId, boolean>>,
	currentChoices: readonly DraftChoice[],
): boolean {
	if (currentChoices.length === 0) return false;
	const shown = new Set<SkillId>(currentChoices.map((c) => c.id));
	const ownedWeapons = WEAPON_IDS.filter((id) => (owned[id] ?? 0) > 0).length;
	const ownedPassives = PASSIVE_IDS.filter((id) => (owned[id] ?? 0) > 0).length;
	const weaponSlotsFull = ownedWeapons >= MAX_WEAPON_SLOTS;
	const passiveSlotsFull = ownedPassives >= MAX_PASSIVE_SLOTS;

	for (const id of ALL_SKILL_IDS) {
		if (shown.has(id)) continue;
		const def = SKILL_DEFS[id];
		if (banned[id]) continue;
		const cur = owned[id] ?? 0;
		if (cur >= def.maxLevel) continue;
		if (cur === 0) {
			if (def.category === "weapon" && weaponSlotsFull) continue;
			if (def.category === "passive" && passiveSlotsFull) continue;
		}
		return true;
	}
	return false;
}
