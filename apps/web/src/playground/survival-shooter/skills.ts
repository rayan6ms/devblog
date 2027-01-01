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
export const MIGHT_PCT_PER_LEVEL = 2;

/** Hard Vampire-Survivors-style loadout limits so every run requires real build choices. */
export const MAX_WEAPON_SLOTS = 4;
export const MAX_PASSIVE_SLOTS = 4;

/** Innate per-level progression so every level grants tangible resilience & damage. */
export function getPlayerLevelBonuses(level: number) {
	const lv = Math.max(1, Math.floor(level));
	const gained = lv - 1;
	const bonusMaxHp = gained * HP_PER_LEVEL;
	const fastLevels = Math.min(gained, 29); // +2%/lv through Lv 30, +1%/lv in Endless
	const endlessLevels = Math.max(0, gained - 29);
	const mightBonusPct = fastLevels * MIGHT_PCT_PER_LEVEL + endlessLevels;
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
	// --- 8 WEAPONS ---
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
			shortTag: "Evolved · Starlight Stream",
			color: "#9be7ff",
			accent: "#fff4c2",
			summary: "Unleashes a rapid gilded-starlight volley with piercing astral lances.",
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
			shortTag: "Evolved · Twin Barrage",
			color: "#ff6b81",
			accent: "#e5d4ff",
			summary: "Launches razor-fast spectral fans both ahead and behind you as you weave.",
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
			shortTag: "Evolved · Cursed Sanctum",
			color: "#ff5c72",
			accent: "#fae08c",
			summary:
				"A vast blood-gold ward pulses rapidly, curses foes (+25% dmg taken), and drains life.",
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
		shortTag: "Purple Poison Trail",
		summary: "Leaves a seeping trail of purple venom puddles behind you as you move.",
		synergyWith: "astralMagnet",
		evolution: {
			name: "Abyssal Mire",
			shortTag: "Evolved · Venomous Wake",
			color: "#c084fc",
			accent: "#f5d0fe",
			summary:
				"Paints a wide violet mire that slows pursuers and detonates foes who die inside it.",
			passiveId: "astralMagnet",
		},
	},

	// --- 8 PASSIVES ---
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
	const regenPerSec = [0, 0.35, 0.65, 1.0, 1.4, 1.8][l];
	const instantHeal = l === 5 ? 40 : l > 0 ? 20 : 0;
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
	evolved: Partial<Record<WeaponId, boolean>> = {},
): DraftChoice[] {
	type Candidate = {
		id: SkillId;
		nextLevel: number;
		weight: number;
		isEvolution: boolean;
	};
	const available: Candidate[] = [];

	const ownedWeapons = WEAPON_IDS.filter((id) => (owned[id] ?? 0) > 0).length;
	const ownedPassives = PASSIVE_IDS.filter((id) => (owned[id] ?? 0) > 0).length;
	const weaponSlotsFull = ownedWeapons >= MAX_WEAPON_SLOTS;
	const passiveSlotsFull = ownedPassives >= MAX_PASSIVE_SLOTS;

	for (const id of ALL_SKILL_IDS) {
		const def = SKILL_DEFS[id];
		const cur = owned[id] ?? 0;

		// Check if weapon is eligible to evolve!
		if (def.category === "weapon" && canEvolveWeapon(id as WeaponId, owned, evolved)) {
			available.push({
				id,
				nextLevel: def.maxLevel,
				weight: 7.5, // High priority so earned evolutions feel thrilling & reliable
				isEvolution: true,
			});
			continue;
		}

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

		available.push({ id, nextLevel: cur + 1, weight, isEvolution: false });
	}

	const picked: DraftChoice[] = [];
	const pool = [...available];
	while (picked.length < 3 && pool.length > 0) {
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
		const chosen = pool.splice(chosenIdx, 1)[0];
		const def = SKILL_DEFS[chosen.id];
		const currentLevel = owned[chosen.id] ?? 0;
		const synergyOwned = (owned[def.synergyWith] ?? 0) > 0;

		if (chosen.isEvolution && def.evolution) {
			const stats = describeEvolutionStats(chosen.id as WeaponId);
			picked.push({
				id: chosen.id,
				currentLevel,
				nextLevel: def.maxLevel,
				isNew: false,
				isMax: true,
				isEvolution: true,
				synergyId: def.synergyWith,
				synergyOwned: true,
				title: def.evolution.name,
				shortTag: def.evolution.shortTag,
				summary: def.evolution.summary,
				changes: stats.map((s) =>
					s.before ? `${s.label}: ${s.before} → ${s.value}` : `${s.label}: ${s.value}`,
				),
				stats,
			});
		} else {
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
	}

	return picked;
}
