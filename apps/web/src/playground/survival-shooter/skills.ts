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

/** Hard Vampire-Survivors-style loadout limits so every run requires real build choices. */
export const MAX_WEAPON_SLOTS = 4;
export const MAX_PASSIVE_SLOTS = 4;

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
				"A vast blood-gold ward pulses rapidly, curses foes (+20% dmg taken), and drains life.",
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
		return { count: 5, damage: 38, cooldown: 0.3, pierce: 4, knockback: 68, speed: 580 };
	}
	const l = clamp(lv, 1, 5);
	const count = l === 1 ? 1 : l === 2 || l === 3 ? 2 : l === 4 ? 3 : 4;
	const damage = [16, 20, 23, 27, 32][l - 1];
	const cooldown = [0.72, 0.65, 0.58, 0.52, 0.45][l - 1];
	const pierce = l >= 5 ? 3 : l >= 3 ? 2 : 1;
	return { count, damage, cooldown, pierce, knockback: 60, speed: 470 };
}

export function getSolarBladesStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 6,
			damage: 44,
			radius: 102,
			rotSpeed: 4.9,
			knockback: 72,
			hitCooldown: 0.28,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [2, 3, 3, 4, 5][l - 1];
	const damage = [14, 18, 22, 26, 31][l - 1];
	const radius = 64 + l * 6;
	const rotSpeed = 2.4 + l * 0.34;
	const knockback = 52 + l * 7;
	const hitCooldown = 0.42;
	return { count, damage, radius, rotSpeed, knockback, hitCooldown };
}

export function getStormCoilStats(lv: number, evolved = false) {
	if (evolved) {
		return { arcs: 2, jumps: 9, damage: 54, cooldown: 1.08, range: 430, blastRadius: 72 };
	}
	const l = clamp(lv, 1, 5);
	const arcs = l === 5 ? 2 : 1;
	const jumps = [3, 4, 4, 5, 6][l - 1];
	const damage = [20, 25, 29, 34, 40][l - 1];
	const cooldown = [2.25, 2.0, 1.74, 1.54, 1.35][l - 1];
	const range = 285 + l * 25;
	return { arcs, jumps, damage, cooldown, range, blastRadius: 0 };
}

export function getFrostNovaStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			damage: 58,
			radius: 230,
			cooldown: 2.3,
			chillDuration: 4.0,
			knockback: 86,
			shardCount: 8,
			shardDamage: 34,
		};
	}
	const l = clamp(lv, 1, 5);
	const damage = [16, 21, 27, 33, 40][l - 1];
	const radius = [115, 134, 152, 172, 194][l - 1];
	const cooldown = [4.4, 3.95, 3.55, 3.15, 2.8][l - 1];
	const chillDuration = [1.8, 2.1, 2.4, 2.8, 3.2][l - 1];
	const knockback = 64 + l * 6;
	return { damage, radius, cooldown, chillDuration, knockback, shardCount: 0, shardDamage: 0 };
}

export function getBlightFlaskStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 3,
			poolDps: 66,
			poolRadius: 104,
			poolDuration: 5.5,
			cooldown: 1.9,
			burstDamage: 36,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = l >= 5 ? 3 : l >= 3 ? 2 : 1;
	const poolDps = [20, 26, 31, 37, 45][l - 1];
	const poolRadius = [54, 62, 68, 76, 84][l - 1];
	const poolDuration = [3.1, 3.5, 3.8, 4.3, 4.8][l - 1];
	const cooldown = [3.4, 3.05, 2.8, 2.45, 2.18][l - 1];
	return { count, poolDps, poolRadius, poolDuration, cooldown, burstDamage: 0 };
}

export function getPhantomDaggersStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			count: 6,
			rearCount: 4,
			damage: 44,
			cooldown: 0.5,
			pierce: 4,
			knockback: 54,
			speed: 640,
		};
	}
	const l = clamp(lv, 1, 5);
	const count = [2, 3, 3, 4, 6][l - 1];
	const damage = [18, 22, 26, 30, 36][l - 1];
	const cooldown = [1.12, 1.0, 0.88, 0.78, 0.66][l - 1];
	const pierce = l >= 3 ? 3 : 2;
	return { count, rearCount: 0, damage, cooldown, pierce, knockback: 48, speed: 560 };
}

export function getCrimsonAuraStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			radius: 126,
			damage: 28,
			tickInterval: 0.34,
			knockback: 42,
			curseDuration: 2.2,
			healEveryKills: 10,
		};
	}
	const l = clamp(lv, 1, 5);
	const radius = [68, 78, 88, 98, 108][l - 1];
	const damage = [8, 11, 14, 18, 22][l - 1];
	const tickInterval = [0.56, 0.52, 0.48, 0.44, 0.4][l - 1];
	const knockback = [26, 30, 33, 36, 40][l - 1];
	return { radius, damage, tickInterval, knockback, curseDuration: 0, healEveryKills: 0 };
}

export function getVenomTrailStats(lv: number, evolved = false) {
	if (evolved) {
		return {
			poolDps: 62,
			poolRadius: 44,
			poolDuration: 5.4,
			dropDistance: 24,
			slowFactor: 0.72,
			burstDamage: 38,
			burstRadius: 72,
		};
	}
	const l = clamp(lv, 1, 5);
	const poolDps = [18, 24, 30, 37, 45][l - 1];
	const poolRadius = [24, 28, 31, 35, 38][l - 1];
	const poolDuration = [2.8, 3.2, 3.6, 4.1, 4.6][l - 1];
	const dropDistance = [34, 32, 30, 28, 26][l - 1];
	const slowFactor = [0.9, 0.87, 0.84, 0.8, 0.77][l - 1];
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
	const xpBonusPct = l * 7;
	return {
		radiusPct,
		pickupRadius: Math.round(BASE_PICKUP_RADIUS * (1 + radiusPct / 100)),
		xpBonusPct,
		xpMult: 1 + xpBonusPct / 100,
	};
}

export function getVitalHeartStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const maxHp = BASE_MAX_HP + l * 20;
	const regenPerSec = [0, 0.25, 0.5, 0.75, 1.05, 1.35][l];
	const instantHeal = l === 5 ? 36 : l > 0 ? 18 : 0;
	return { maxHp, regenPerSec, instantHeal };
}

export function getFocusLensStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const dmgBonusPct = l * 11;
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
	const thornsDamage = [0, 24, 38, 54, 72, 95][l];
	const thornsRadius = 92;
	return { armor, thornsDamage, thornsRadius };
}

export function getChronoHourglassStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const hastePct = [0, 6, 11, 16, 21, 26][l];
	return {
		hastePct,
		cooldownMult: 1 - hastePct / 100,
	};
}

export function getRitualCenserStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const areaPct = [0, 10, 18, 26, 34, 42][l];
	return {
		areaPct,
		areaMult: 1 + areaPct / 100,
	};
}

export function getSoulChaliceStats(lv: number) {
	const l = clamp(lv, 0, 5);
	const eliteBonusPct = [0, 8, 15, 22, 29, 36][l];
	const killsPerHeal = [0, 28, 23, 19, 15, 12][l];
	const healAmount = l >= 4 ? 2 : l > 0 ? 1 : 0;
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
				{ label: "Curse", value: "+20% dmg taken" },
				{ label: "Siphon", value: "Life Drain" },
			];
		}
		case "venomTrail": {
			const p = getVenomTrailStats(5, false);
			const n = getVenomTrailStats(5, true);
			return [
				{ label: "Venom", before: `${p.poolDps}/s`, value: `${n.poolDps}/s` },
				{ label: "Slow", value: "28%" },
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
				{ label: "Max HP", before: `${p.maxHp}`, value: `${n.maxHp}` },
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
	// Brisk early leveling (Lv 2 at ~6s, Lv 6 around 55s), smooth ramp so a 5-min run finishes around Lv 19-24
	return Math.round(5 + (level - 1) * 6 + Math.pow(level - 1, 1.62) * 1.75);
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
			if (cur === 0 && ownedWeapons < 3 && playerLevel <= 5) {
				weight = 2.3;
			} else if (cur > 0) {
				// Slight boost if synergy passive is owned (encourages completing evolutions)
				const hasSynergy = (owned[def.synergyWith] ?? 0) > 0;
				weight = hasSynergy ? 1.95 : 1.55;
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
